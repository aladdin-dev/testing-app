import { app } from '../stores/app.svelte';
import type { Participant, Session, Test } from '../types';
import { evaluateAnswers } from '../grading';
import { LocalHostTransport } from '../p2p/local';
import { PeerHostTransport } from '../p2p/peer';
import type { PeerLink } from '../p2p/link';
import {
  PROTOCOL_VERSION,
  isFinishReason,
  sanitizeAnswers,
  sanitizeLayout,
  sanitizeViolations,
  type ErrorMessage,
  type Message,
  type ResultMessage,
  type WelcomeMessage,
} from '../p2p/protocol';
import { normalizeName, generateRoomCode } from '../utils';
import { toPublicTest } from '../test';
import {
  MAX_LEAVE_EXITS,
  annulMessage,
  annulTeacherText,
  decideLeave,
  leaveTimeoutMsFromSec,
  leaveWarningText,
  type LeaveAnnulReason,
} from '../leave';
import {
  nextServerKey,
  serverKeyOf,
  serverLabel,
  serverSignal,
  type ServerKey,
} from '../p2p/signaling';

export type RoomHostState = 'starting' | 'online' | 'offline' | 'closed' | 'switching';

const HELLO_TIMEOUT = 15_000;
const HEARTBEAT_TIMEOUT_MS = 12_000;
const WATCHDOG_INTERVAL = 1_000;

/**
 * Клиент учителя: держит комнату, принимает учеников по WebRTC (через облако
 * PeerJS) и локально по BroadcastChannel, ведёт журнал и считает итоговые оценки.
 * Все данные остаются на устройстве учителя.
 */
export class RoomHost {
  readonly code: string;
  session = $state<Session | null>(null);
  state = $state<RoomHostState>('starting');
  error = $state<string | null>(null);
  localReady = $state(false);
  signalLabel = $state('xfenix.ru');
  connectedPeers = $state(0);
  serverKey = $state<ServerKey>('x');
  serverName = $state('xfenix.ru');
  /** Код новой комнаты после автоматического переключения на резервный сервер. */
  nextCode = $state<string | null>(null);

  #peer: PeerHostTransport | null = null;
  #local: LocalHostTransport | null = null;
  #links = new Map<string, PeerLink>();
  #linkStudents = new Map<string, string>();
  #studentLinks = new Map<string, string>();
  #leaveTimers = new Map<string, ReturnType<typeof setTimeout>>();
  #seenStudents = new Set<string>();
  #watchdog: ReturnType<typeof setInterval> | null = null;
  #destroyed = false;
  #starting = false;
  #shuttingDown = false;

  constructor(code: string) {
    this.code = code;
  }

  /* ------------------------------- запуск ------------------------------- */

  async start(): Promise<void> {
    if (this.#starting || this.#destroyed) return;
    this.#starting = true;
    const session = app.findSession(this.code);
    if (!session) {
      this.error = 'Сессия не найдена на этом устройстве. Создайте новую комнату.';
      this.state = 'offline';
      this.#starting = false;
      return;
    }
    this.session = session;
    if (session.endedAt) {
      this.state = 'closed';
      this.#starting = false;
      return;
    }
    if (Date.now() - session.createdAt > 60 * 60 * 1000) {
      app.expireRoom(this.code);
      this.state = 'closed';
      this.error = 'Комната открыта больше часа назад. Начните новый тест.';
      this.#starting = false;
      return;
    }

    // Возврат учителя в комнату: старые отметки «вышел» относятся к простою
    // комнаты, а не к новому нарушению. Ждём переподключения учеников.
    this.#shuttingDown = false;
    this.#seenStudents.clear();
    for (const participant of session.participants) {
      if (participant.status === 'left') {
        participant.status = 'testing';
        participant.awaySince = undefined;
      }
    }
    app.saveSessionsNow();

    const customSignal = app.settings.signal;
    this.serverKey = serverKeyOf(this.code);
    this.serverName = customSignal?.host ?? serverLabel(this.serverKey);
    this.signalLabel = this.serverName;

    this.#local = new LocalHostTransport(this.code);
    this.#local.onLink = (link) => this.#acceptLink(link);
    this.localReady = this.#local.start();

    if (!navigator.onLine) {
      this.state = 'offline';
      this.error = 'Нет подключения к интернету. Ученики на этом устройстве могут подключиться локально.';
      this.#startWatchdog();
      this.#starting = false;
      return;
    }

    this.#peer = new PeerHostTransport(this.code, customSignal ?? serverSignal(this.serverKey));
    this.#peer.onLink = (link) => this.#acceptLink(link);
    this.#peer.onError = (message) => {
      this.error = message;
    };

    try {
      await this.#peer.start(8_000);
      if (this.#destroyed) return;
      this.state = 'online';
      this.error = null;
    } catch (error) {
      if (this.#destroyed) return;
      if (this.#switchToFallback()) {
        this.#starting = false;
        return;
      }
      this.state = 'offline';
      this.error = error instanceof Error ? error.message : 'Не удалось открыть комнату';
    }

    this.#startWatchdog();
    this.#starting = false;
  }

  /**
   * Пробует следующий резервный сервер. Код комнаты меняется, а префикс кода
   * (X-/W-) сообщает ученикам, к какому серверу подключаться.
   */
  #switchToFallback(): boolean {
    if (app.settings.signal || !this.session) return false;
    if (this.session.participants.length > 0) return false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
    const next = nextServerKey(this.serverKey);
    if (!next) return false;

    const oldCode = this.code;
    const created = app.createSession(this.session.test, { code: generateRoomCode(next) });
    if (this.session.participants.length === 0) app.deleteSession(oldCode);

    this.serverKey = next;
    this.serverName = serverLabel(next);
    this.signalLabel = this.serverName;
    this.nextCode = created.code;
    this.state = 'switching';
    this.error = null;
    return true;
  }

  /** Повторная попытка открыть комнату на текущем сервере сигнализации. */
  async retrySignaling(): Promise<void> {
    if (this.#starting) return;
    this.#starting = true;
    this.state = 'starting';
    this.error = null;
    this.#peer?.stop();
    const customSignal = app.settings.signal;
    const peer = new PeerHostTransport(this.code, customSignal ?? serverSignal(this.serverKey));
    peer.onLink = (link) => this.#acceptLink(link);
    peer.onError = (message) => {
      this.error = message;
    };
    this.#peer = peer;
    try {
      await peer.start(8_000);
      this.state = 'online';
      this.error = null;
    } catch (error) {
      if (this.#switchToFallback()) {
        this.#starting = false;
        return;
      }
      this.state = 'offline';
      this.error = error instanceof Error ? error.message : 'Не удалось открыть комнату';
    }
    this.#starting = false;
  }

  /* ----------------------------- подключения ---------------------------- */

  #acceptLink(link: PeerLink): void {
    if (this.#destroyed || this.state === 'closed') {
      link.close();
      return;
    }
    const previous = this.#links.get(link.remoteId);
    if (previous && previous !== link) previous.close();

    this.#links.set(link.remoteId, link);
    this.connectedPeers = this.#links.size;
    link.onMessage = (message) => this.#handleMessage(link, message);
    link.onClose = () => this.#handleLinkClose(link);

    setTimeout(() => {
      if (!this.#linkStudents.has(link.remoteId)) link.close();
    }, HELLO_TIMEOUT);
  }

  #handleLinkClose(link: PeerLink): void {
    this.#links.delete(link.remoteId);
    this.connectedPeers = this.#links.size;
    const studentId = this.#linkStudents.get(link.remoteId);
    this.#linkStudents.delete(link.remoteId);
    if (!studentId) return;
    const mapped = this.#studentLinks.get(studentId);
    // Старое соединение закрылось уже после переподключения — не трогаем ученика.
    if (mapped && mapped !== link.remoteId) return;
    if (mapped === link.remoteId) this.#studentLinks.delete(studentId);
    const participant = this.#findParticipant(studentId);
    if (!participant) return;
    if (this.#shuttingDown) return;
    if (participant.status === 'testing') {
      this.#beginLeave(participant, 'connection');
    } else if (participant.status === 'left') {
      this.#ensureLeaveTimer(participant);
    }
  }

  /* ------------------------------ сообщения ----------------------------- */

  #handleMessage(link: PeerLink, message: Message): void {
    if (message.type === 'hello') {
      this.#handleHello(link, message.studentId, message.token, message.name);
      return;
    }
    const studentId = this.#linkStudents.get(link.remoteId);
    if (!studentId) {
      link.close();
      return;
    }
    const participant = this.#findParticipant(studentId);
    if (!participant) {
      link.close();
      return;
    }

    switch (message.type) {
      case 'heartbeat':
        participant.lastSeenAt = Date.now();
        // Heartbeat не означает возврат: уход закрывает только STUDENT_RETURNED.
        break;

      case 'STUDENT_LEFT':
        this.#beginLeave(participant, 'visibility');
        break;

      case 'STUDENT_RETURNED':
        this.#returnParticipant(participant, Date.now());
        break;

      case 'progress': {
        if (participant.status !== 'testing') return;
        participant.answers = sanitizeAnswers(message.answers);
        const layout = sanitizeLayout(message.layout);
        if (layout) participant.layout = layout;
        participant.current = Number.isFinite(message.current) ? message.current : 0;
        participant.lastSeenAt = Date.now();
        participant.awaySince = undefined;
        app.scheduleSessionsSave();
        break;
      }

      case 'violation': {
        if (participant.status !== 'testing') return;
        const [violation] = sanitizeViolations([
          { kind: message.kind, at: message.at, awayMs: message.awayMs },
        ]);
        if (violation) participant.violations.push(violation);
        participant.lastSeenAt = Date.now();
        app.scheduleSessionsSave();
        break;
      }

      case 'finish': {
        this.#finishParticipant(participant, message.answers, message.layout, message.events, message.reason);
        break;
      }

      case 'leave': {
        this.#beginLeave(participant, 'visibility');
        break;
      }

      default:
        break;
    }
  }

  #leaveTimeoutMs(): number {
    return leaveTimeoutMsFromSec(app.settings.leaveTimeoutSec);
  }

  #beginLeave(participant: Participant, source: 'visibility' | 'connection'): void {
    const session = this.session;
    if (!session || session.endedAt) return;
    if (participant.status === 'left') {
      this.#ensureLeaveTimer(participant);
      return;
    }
    if (participant.status !== 'testing') return;

    const now = Date.now();
    const limitMs = this.#leaveTimeoutMs();
    participant.status = 'left';
    participant.awaySince = now;
    participant.lastSeenAt = now;
    participant.leaveLimitMs = limitMs;
    participant.leaveCount = (participant.leaveCount ?? 0) + 1;
    const count = participant.leaveCount;
    participant.violations.push({
      kind: source === 'visibility' ? 'hidden' : 'left-page',
      at: now,
    });
    const decision = decideLeave(count, 0, limitMs);
    app.scheduleSessionsSave();

    if (decision.kind === 'annul') {
      this.#annulParticipant(participant, decision.reason, 0, limitMs);
      return;
    }

    this.#sendWarning(participant, count, limitMs);
    this.#ensureLeaveTimer(participant);
    app.showToast(
      `${participant.name}: вышел со страницы (уход ${count}/${MAX_LEAVE_EXITS}). Ожидаем возвращения до ${Math.round(limitMs / 1_000)} с.`,
      decision.kind === 'last' ? 'error' : 'info',
    );
  }

  /** Возврат ученика. Возвращает false, если учитель уже аннулировал тест. */
  #returnParticipant(participant: Participant, now: number): boolean {
    if (participant.status !== 'left') return participant.status === 'testing';

    this.#clearLeaveTimer(participant.id);
    const limitMs = participant.leaveLimitMs ?? this.#leaveTimeoutMs();
    const away = participant.awaySince ? Math.max(0, now - participant.awaySince) : 0;
    const count = participant.leaveCount ?? 0;
    const decision = decideLeave(count, away, limitMs);

    if (decision.kind === 'annul') {
      this.#annulParticipant(participant, decision.reason, away, limitMs);
      return false;
    }

    participant.status = 'testing';
    participant.awaySince = undefined;
    participant.lastSeenAt = now;

    const leaveViolation = [...participant.violations]
      .reverse()
      .find(
        (violation) =>
          (violation.kind === 'hidden' || violation.kind === 'left-page') &&
          violation.awayMs === undefined,
      );
    if (leaveViolation) leaveViolation.awayMs = away;

    if (count > 0) this.#sendWarning(participant, count, limitMs);
    app.scheduleSessionsSave();
    app.showToast(
      `${participant.name}: вернулся. Уходов: ${count}/${MAX_LEAVE_EXITS}`,
      'info',
    );
    return true;
  }

  #sendWarning(
    participant: Participant,
    count: number,
    timeoutMs = participant.leaveLimitMs ?? this.#leaveTimeoutMs(),
  ): void {
    this.#sendTo(participant.id, {
      v: PROTOCOL_VERSION,
      type: 'STUDENT_WARNING',
      violations: count,
      max: MAX_LEAVE_EXITS,
      last: count >= MAX_LEAVE_EXITS,
      message: leaveWarningText(count, timeoutMs),
      leaveTimeoutMs: timeoutMs,
    });
  }

  #ensureLeaveTimer(participant: Participant): void {
    if (!participant.awaySince || this.#leaveTimers.has(participant.id)) return;
    const limitMs = participant.leaveLimitMs ?? this.#leaveTimeoutMs();
    const since = participant.awaySince;
    const delay = Math.max(0, limitMs - (Date.now() - since)) + 25;
    const timer = setTimeout(() => {
      this.#leaveTimers.delete(participant.id);
      if (participant.status !== 'left' || participant.awaySince !== since) return;
      const away = Date.now() - since;
      if (away >= limitMs) {
        this.#annulParticipant(participant, 'left-timeout', away, limitMs);
      }
    }, delay);
    this.#leaveTimers.set(participant.id, timer);
  }

  #clearLeaveTimer(studentId: string): void {
    const timer = this.#leaveTimers.get(studentId);
    if (timer) clearTimeout(timer);
    this.#leaveTimers.delete(studentId);
  }

  #clearAllLeaveTimers(): void {
    for (const timer of this.#leaveTimers.values()) clearTimeout(timer);
    this.#leaveTimers.clear();
  }

  #annulParticipant(
    participant: Participant,
    reason: LeaveAnnulReason,
    awayMs: number,
    timeoutMs = participant.leaveLimitMs ?? this.#leaveTimeoutMs(),
  ): void {
    const session = this.session;
    if (!session || session.endedAt) return;
    if (participant.status === 'finished' || participant.status === 'disqualified') return;

    this.#clearLeaveTimer(participant.id);
    const now = Date.now();
    const away = participant.awaySince
      ? Math.max(awayMs, now - participant.awaySince)
      : awayMs;
    const evaluation = evaluateAnswers(session.test, participant.answers, participant.layout);

    const leaveViolation = [...participant.violations]
      .reverse()
      .find(
        (violation) =>
          (violation.kind === 'hidden' || violation.kind === 'left-page') &&
          violation.awayMs === undefined,
      );
    if (leaveViolation) leaveViolation.awayMs = away;

    const count = participant.leaveCount ?? 0;
    participant.status = 'disqualified';
    participant.finishedAt = now;
    participant.awaySince = undefined;
    participant.lastSeenAt = now;
    participant.leaveLimitMs = timeoutMs;
    participant.annulReason = reason;
    participant.result = {
      percent: evaluation.percent,
      grade: 2,
      correctCount: evaluation.correctCount,
      total: evaluation.total,
      unanswered: evaluation.unanswered,
      reason: 'left',
      finishedAt: now,
    };

    // Ученику уходит только причина и оценка 2, без разбора и правильных ответов.
    this.#sendAnnulled(participant);
    app.showToast(
      `${participant.name}: тест аннулирован — ${annulTeacherText(reason, timeoutMs)}.`,
      'error',
    );
    app.saveSessionsNow();
  }

  #sendAnnulled(participant: Participant): void {
    const timeoutMs = participant.leaveLimitMs ?? this.#leaveTimeoutMs();
    const reason = participant.annulReason ?? 'left';
    this.#sendTo(participant.id, {
      v: PROTOCOL_VERSION,
      type: 'STUDENT_ANNULLED',
      reason,
      message: annulMessage(reason, timeoutMs),
      violations: participant.leaveCount ?? 0,
      grade: 2,
    });
  }

  #handleHello(link: PeerLink, studentId: string, token: string, rawName: string): void {
    const session = this.session;
    if (!session || this.#destroyed) {
      this.#sendError(link, 'no-session', 'Комната закрыта.');
      return;
    }
    if (session.endedAt) {
      this.#sendError(link, 'closed', 'Учитель уже завершил этот тест.');
      return;
    }
    if (!/^[A-Za-z0-9_-]{4,64}$/.test(studentId) || typeof token !== 'string' || token.length < 6) {
      this.#sendError(link, 'bad-hello', 'Некорректные данные подключения.');
      return;
    }
    const name = normalizeName(rawName).slice(0, 80);
    if (name.length < 2) {
      this.#sendError(link, 'bad-name', 'Укажите фамилию и имя.');
      return;
    }

    let participant = this.#findParticipant(studentId);
    const now = Date.now();

    if (participant) {
      if (participant.token !== token) {
        this.#sendError(link, 'bad-token', 'Не удалось восстановить попытку. Начните заново.');
        return;
      }
    } else {
      participant = {
        id: studentId,
        token,
        name,
        status: 'testing',
        answers: {},
        layout: null,
        current: 0,
        joinedAt: now,
        startedAt: now,
        lastSeenAt: now,
        violations: [],
        transport: link.transport,
        leaveCount: 0,
      };
      session.participants.push(participant);
    }

    this.#linkStudents.set(link.remoteId, participant.id);
    const previousLinkId = this.#studentLinks.get(participant.id);
    this.#studentLinks.set(participant.id, link.remoteId);
    this.#seenStudents.add(participant.id);
    if (previousLinkId && previousLinkId !== link.remoteId) {
      this.#links.get(previousLinkId)?.close();
    }

    if (participant.status === 'disqualified') {
      this.#sendAnnulled(participant);
      return;
    }
    if (participant.status === 'finished') {
      if (participant.result) {
        // Вернувшийся ученик получает официальный итог и разбор от учителя.
        this.#sendResult(participant);
      } else {
        this.#sendError(link, 'already-finished', 'Этот тест уже завершён.');
      }
      return;
    }

    if (participant.status === 'left') {
      // Вернулся до истечения порога — фиксируем возврат и предупреждаем.
      if (!this.#returnParticipant(participant, now)) return;
    }

    participant.name = name;
    participant.transport = link.transport;
    participant.lastSeenAt = now;
    participant.awaySince = undefined;
    participant.status = 'testing';

    const welcome: WelcomeMessage = {
      v: PROTOCOL_VERSION,
      type: 'welcome',
      code: this.code,
      test: toPublicTest($state.snapshot(session.test) as Test),
      studentId: participant.id,
      startedAt: participant.startedAt,
      resumed: Boolean(participant.answers && Object.keys(participant.answers).length) || participant.startedAt < now - 2000,
      answers: $state.snapshot(participant.answers),
      layout: participant.layout ? ($state.snapshot(participant.layout) as Participant['layout']) : null,
      leaveTimeoutMs: this.#leaveTimeoutMs(),
    };
    link.send(welcome);
    app.saveSessionsNow();
  }

  #sendError(link: PeerLink, code: string, message: string): void {
    const error: ErrorMessage = { v: PROTOCOL_VERSION, type: 'error', code, message };
    link.send(error);
    setTimeout(() => link.close(), 400);
  }

  /* ------------------------------- итоги -------------------------------- */

  #finishParticipant(
    participant: Participant,
    answers: unknown,
    layout: unknown,
    events: unknown,
    reason: unknown,
  ): void {
    const session = this.session;
    if (!session) return;
    if (participant.status === 'left' && participant.awaySince) {
      const limitMs = participant.leaveLimitMs ?? this.#leaveTimeoutMs();
      const away = Date.now() - participant.awaySince;
      if (away >= limitMs) {
        this.#annulParticipant(participant, 'left-timeout', away, limitMs);
        return;
      }
    }
    this.#clearLeaveTimer(participant.id);
    if (participant.status === 'disqualified') {
      this.#sendAnnulled(participant);
      return;
    }
    if (participant.status === 'finished') {
      this.#sendResult(participant);
      return;
    }
    const finishReason = isFinishReason(reason) ? reason : 'manual';
    const cleanAnswers = sanitizeAnswers(answers);
    const cleanLayout = sanitizeLayout(layout) ?? participant.layout;
    const evaluation = evaluateAnswers(session.test, cleanAnswers, cleanLayout);
    const now = Date.now();

    participant.answers = cleanAnswers;
    participant.layout = cleanLayout;
    if (finishReason === 'left') {
      participant.status = 'disqualified';
      participant.annulReason = 'left';
      participant.leaveLimitMs = participant.leaveLimitMs ?? this.#leaveTimeoutMs();
      if (participant.leaveCount === undefined) participant.leaveCount = 0;
      if (!participant.awaySince) participant.leaveCount += 1;
    } else {
      participant.status = 'finished';
    }
    participant.finishedAt = now;
    participant.lastSeenAt = now;
    participant.awaySince = undefined;
    participant.result = {
      percent: evaluation.percent,
      grade: finishReason === 'left' ? 2 : evaluation.grade,
      correctCount: evaluation.correctCount,
      total: evaluation.total,
      unanswered: evaluation.unanswered,
      reason: finishReason,
      finishedAt: now,
    };
    participant.violations.push(...sanitizeViolations(events));
    if (participant.status === 'disqualified') {
      this.#sendAnnulled(participant);
    } else {
      this.#sendResult(participant);
    }
    app.saveSessionsNow();
  }

  #sendResult(participant: Participant): void {
    const session = this.session;
    if (!session || !participant.result) return;
    if (participant.status === 'disqualified') {
      // Ученик не должен получить разбор с правильными ответами.
      this.#sendAnnulled(participant);
      return;
    }
    const evaluation = evaluateAnswers(session.test, participant.answers, participant.layout);
    const result = {
      ...evaluation,
      percent: participant.result.percent,
      grade: participant.result.grade,
      correctCount: participant.result.correctCount,
      total: participant.result.total,
      unanswered: participant.result.unanswered,
    };
    const message: ResultMessage = {
      v: PROTOCOL_VERSION,
      type: 'result',
      studentId: participant.id,
      status: participant.status,
      testTitle: session.test.title,
      summary: participant.result,
      result,
    };
    this.#sendTo(participant.id, message);
  }

  #sendTo(studentId: string, message: Message): void {
    const linkId = this.#studentLinks.get(studentId);
    if (!linkId) return;
    const link = this.#links.get(linkId);
    if (link?.open) link.send(message);
  }

  /* --------------------------- завершение теста -------------------------- */

  /** Завершает тест для всех: выставляет итоги по текущим ответам и закрывает комнату. */
  endForAll(): void {
    const session = this.session;
    if (!session || session.endedAt) return;
    this.#clearAllLeaveTimers();
    const now = Date.now();
    for (const participant of session.participants) {
      if (participant.status === 'finished' || participant.status === 'disqualified') continue;
      if (participant.status === 'left' && !participant.answers) continue;
      const evaluation = evaluateAnswers(session.test, participant.answers, participant.layout);
      participant.status = 'finished';
      participant.finishedAt = now;
      participant.result = {
        percent: evaluation.percent,
        grade: evaluation.grade,
        correctCount: evaluation.correctCount,
        total: evaluation.total,
        unanswered: evaluation.unanswered,
        reason: 'closed',
        finishedAt: now,
      };
      this.#sendResult(participant);
      this.#sendTo(participant.id, {
        v: PROTOCOL_VERSION,
        type: 'closed',
        message: 'Учитель завершил тест.',
      });
    }
    session.endedAt = now;
    this.state = 'closed';
    app.saveSessionsNow();
    setTimeout(() => this.#closeLinks(), 1200);
  }

  #closeLinks(): void {
    for (const link of this.#links.values()) {
      try {
        link.close();
      } catch {
        /* ignore */
      }
    }
    this.#links.clear();
    this.#linkStudents.clear();
    this.#studentLinks.clear();
    this.connectedPeers = 0;
  }

  removeParticipant(studentId: string): void {
    const session = this.session;
    if (!session) return;
    this.#clearLeaveTimer(studentId);
    this.#seenStudents.delete(studentId);
    const linkId = this.#studentLinks.get(studentId);
    if (linkId) {
      const link = this.#links.get(linkId);
      link?.close();
    }
    session.participants = session.participants.filter((participant) => participant.id !== studentId);
    this.#studentLinks.delete(studentId);
    app.saveSessionsNow();
  }

  /* ------------------------------- служебное ----------------------------- */

  #findParticipant(studentId: string): Participant | null {
    return this.session?.participants.find((participant) => participant.id === studentId) ?? null;
  }

  #startWatchdog(): void {
    this.#stopWatchdog();
    this.#watchdog = setInterval(() => {
      const session = this.session;
      if (!session || session.endedAt) return;
      for (const participant of session.participants) {
        if (!this.#seenStudents.has(participant.id)) continue;
        if (participant.status === 'left') {
          this.#ensureLeaveTimer(participant);
          continue;
        }
        if (participant.status !== 'testing') continue;
        const linkId = this.#studentLinks.get(participant.id);
        const link = linkId ? this.#links.get(linkId) : null;
        if (!link?.open) {
          this.#beginLeave(participant, 'connection');
          continue;
        }
        // Ученик мог «зависнуть» или остановить вкладку без visibilitychange.
        if (Date.now() - participant.lastSeenAt > HEARTBEAT_TIMEOUT_MS) {
          this.#beginLeave(participant, 'connection');
        }
      }
    }, WATCHDOG_INTERVAL);
  }

  #stopWatchdog(): void {
    if (this.#watchdog) clearInterval(this.#watchdog);
    this.#watchdog = null;
  }

  destroy(): void {
    if (this.#destroyed) return;
    this.#destroyed = true;
    this.#shuttingDown = true;
    this.#clearAllLeaveTimers();
    this.#stopWatchdog();
    this.#closeLinks();
    this.#peer?.stop();
    this.#peer = null;
    this.#local?.destroy();
    this.#local = null;

    const session = this.session;
    if (session && !session.endedAt) {
      // Если в комнате не осталось активных учеников, нет смысла её хранить.
      if (app.hasActiveParticipants(session)) {
        app.saveSessionsNow();
      } else {
        app.endSession(session.code);
      }
    } else {
      app.saveSessionsNow();
    }
  }
}
