import { createLayout } from '../shuffle';
import type {
  AnnulledInfo,
  AnswerMap,
  FinishReason,
  GradeResult,
  Layout,
  LeaveWarning,
  PublicTest,
  SignalServer,
  Violation,
} from '../types';
import { normalizeName, randomString } from '../utils';
import { LEAVE_LIMIT_MS } from '../leave';
import { PeerGuestTransport } from '../p2p/peer';
import { LocalGuestTransport, localTransportSupported } from '../p2p/local';
import { serverKeyOf, serverSignal } from '../p2p/signaling';
import type { PeerLink } from '../p2p/link';
import {
  PROTOCOL_VERSION,
  sanitizeAnswers,
  sanitizeLayout,
  type Message,
  type ResultMessage,
} from '../p2p/protocol';
import { readSessionValue, removeSessionValue, storageKeys, writeSessionValue } from '../storage';

export type StudentPhase =
  | 'idle'
  | 'connecting'
  | 'reconnecting'
  | 'testing'
  | 'grading'
  | 'finished'
  | 'error';

export type SavedAttempt = {
  code: string;
  studentId: string;
  token: string;
  name: string;
  answers: AnswerMap;
  layout: Layout | null;
  startedAt: number;
  finished: boolean;
};

const WELCOME_TIMEOUT = 15_000;
const MAX_RETRIES = 60;

/**
 * Клиент ученика: ищет комнату учителя, получает тест, отправляет прогресс
 * и итог. Прогресс дублируется в sessionStorage — перезагрузка страницы
 * не сбрасывает ответы.
 */
export class StudentSession {
  readonly code: string;
  signal: SignalServer | null = null;

  phase = $state<StudentPhase>('idle');
  error = $state<string | null>(null);
  test = $state<PublicTest | null>(null);
  layout = $state<Layout | null>(null);
  answers = $state<AnswerMap>({});
  startedAt = $state(0);
  result = $state<GradeResult | null>(null);
  resultTitle = $state('');
  finishReason = $state<FinishReason | null>(null);
  finishedAt = $state(0);
  leaveWarning = $state<LeaveWarning | null>(null);
  leaveCount = $state(0);
  leaveTimeoutMs = $state(LEAVE_LIMIT_MS);
  annulled = $state<AnnulledInfo | null>(null);
  transportKind = $state<'p2p' | 'local' | null>(null);
  studentId = $state('');
  name = $state('');
  resumeAvailable = $state(false);
  teacherOffline = $state(false);
  savedAttempt = $state<SavedAttempt | null>(null);

  #token = '';
  #current = 0;
  #link: PeerLink | null = null;
  #peer: PeerGuestTransport | null = null;
  #local: LocalGuestTransport | null = null;
  #welcomeTimer: ReturnType<typeof setTimeout> | null = null;
  #resultTimer: ReturnType<typeof setTimeout> | null = null;
  #retryTimer: ReturnType<typeof setTimeout> | null = null;
  #heartbeat: ReturnType<typeof setInterval> | null = null;
  #progressTimer: ReturnType<typeof setTimeout> | null = null;
  #retryCount = 0;
  #lastProgressAt = 0;
  #destroyed = false;
  #finishing = false;
  #suppressClose = false;
  #pendingFinish: { answers: AnswerMap; reason: FinishReason; events: Violation[] } | null = null;

  constructor(code: string, signal: SignalServer | null = null) {
    this.code = code.toUpperCase();
    this.signal = signal;
    const saved = readSessionValue<SavedAttempt | null>(storageKeys.studentSession(this.code), null);
    if (saved && saved.code === this.code) {
      this.savedAttempt = saved;
      this.name = saved.name;
      this.studentId = saved.studentId;
      this.#token = saved.token;
      this.answers = saved.answers ?? {};
      this.layout = saved.layout ?? null;
      this.startedAt = saved.startedAt ?? 0;
      this.resumeAvailable = !saved.finished;
      if (saved.finished) this.savedAttempt = null;
    }
  }

  get answerCount(): number {
    return Object.values(this.answers).filter((ids) => ids.length > 0).length;
  }

  get deadline(): number | null {
    if (!this.test?.timeLimitMin || !this.startedAt) return null;
    return this.startedAt + this.test.timeLimitMin * 60_000;
  }

  /* -------------------------------- вход -------------------------------- */

  async join(rawName: string): Promise<void> {
    if (this.phase === 'connecting' || this.phase === 'testing') return;
    const name = normalizeName(rawName);
    if (name.length < 2 || !name.includes(' ')) {
      this.error = 'Укажите фамилию и имя — например, «Иванов Иван».';
      this.phase = 'error';
      return;
    }
    this.name = name;
    if (!this.studentId) {
      this.studentId = `st_${randomString(12)}`;
      this.#token = randomString(24);
    }
    this.answers = {};
    this.layout = null;
    this.startedAt = 0;
    this.result = null;
    this.resultTitle = '';
    this.finishReason = null;
    this.leaveWarning = null;
    this.leaveCount = 0;
    this.leaveTimeoutMs = LEAVE_LIMIT_MS;
    this.annulled = null;
    this.#pendingFinish = null;
    this.resumeAvailable = false;
    await this.#connect(true);
  }

  async resume(): Promise<void> {
    const saved = this.savedAttempt;
    if (!saved) return;
    this.studentId = saved.studentId;
    this.#token = saved.token;
    this.name = saved.name;
    this.answers = saved.answers ?? {};
    this.layout = saved.layout ?? null;
    this.startedAt = saved.startedAt ?? 0;
    this.result = null;
    this.resultTitle = '';
    this.finishReason = null;
    this.leaveWarning = null;
    this.leaveCount = 0;
    this.leaveTimeoutMs = LEAVE_LIMIT_MS;
    this.annulled = null;
    await this.#connect(true);
  }

  async retry(): Promise<void> {
    this.#retryCount = 0;
    this.error = null;
    await this.#connect(true);
  }

  /** Новый ученик на этом устройстве (сбрасывает сохранённую попытку). */
  resetSaved(): void {
    removeSessionValue(storageKeys.studentSession(this.code));
    this.savedAttempt = null;
    this.resumeAvailable = false;
    this.studentId = '';
    this.#token = '';
    this.name = '';
    this.answers = {};
    this.layout = null;
    this.startedAt = 0;
    this.result = null;
    this.resultTitle = '';
    this.finishReason = null;
    this.leaveWarning = null;
    this.leaveCount = 0;
    this.leaveTimeoutMs = LEAVE_LIMIT_MS;
    this.annulled = null;
  }

  /* ------------------------------ соединение ---------------------------- */

  async #connect(initial: boolean): Promise<void> {
    if (this.#destroyed) return;
    this.#clearRetry();
    this.#closeTransports();
    this.phase = initial ? 'connecting' : 'reconnecting';
    this.error = null;

    try {
      const link = await this.#openLink();
      if (this.#destroyed) {
        link.close();
        return;
      }
      this.#link = link;
      link.onMessage = (message) => this.#handleMessage(message);
      link.onClose = () => this.#handleLinkClose();
      this.#sendHello();
      this.#startWelcomeTimer(initial);
      this.#startHeartbeat();
    } catch (error) {
      this.#handleConnectError(error, initial);
    }
  }

  async #openLink(): Promise<PeerLink> {
    if (localTransportSupported()) {
      const local = new LocalGuestTransport(this.code);
      try {
        const link = await local.connect(this.studentId, this.#token, this.name, 1500);
        this.#local = local;
        this.transportKind = 'local';
        return link;
      } catch {
        local.destroy();
        this.#local = null;
      }
    }
    const peer = new PeerGuestTransport();
    this.#peer = peer;
    try {
      const link = await peer.connect(this.code, this.signal ?? serverSignal(serverKeyOf(this.code)));
      this.transportKind = 'p2p';
      return link;
    } catch (error) {
      peer.destroy();
      this.#peer = null;
      throw error;
    }
  }

  #sendHello(): void {
    this.#link?.send({
      v: PROTOCOL_VERSION,
      type: 'hello',
      studentId: this.studentId,
      token: this.#token,
      name: this.name,
    });
  }

  #handleConnectError(error: unknown, initial: boolean): void {
    const message = error instanceof Error ? error.message : 'Не удалось подключиться к комнате.';
    this.#closeTransports();
    if (this.phase === 'grading' || this.phase === 'finished') {
      this.teacherOffline = true;
      return;
    }
    if (initial) {
      this.phase = 'error';
      this.error = message;
      this.resumeAvailable = Boolean(this.savedAttempt);
    } else {
      this.teacherOffline = true;
      this.#scheduleRetry();
    }
  }

  #scheduleRetry(): void {
    if (this.#destroyed) return;
    if (this.phase === 'grading' || this.phase === 'finished') {
      this.teacherOffline = true;
      return;
    }
    this.#retryCount += 1;
    if (this.#retryCount > MAX_RETRIES) {
      this.phase = 'error';
      this.error = 'Не удалось восстановить связь с учителем. Проверьте интернет и попробуйте снова.';
      return;
    }
    this.phase = 'reconnecting';
    const delay = Math.min(8000, 1000 * 1.6 ** (this.#retryCount - 1));
    this.#clearRetry();
    this.#retryTimer = setTimeout(() => {
      this.#retryTimer = null;
      void this.#connect(false);
    }, delay);
  }

  #clearRetry(): void {
    if (this.#retryTimer) clearTimeout(this.#retryTimer);
    this.#retryTimer = null;
  }

  #handleLinkClose(): void {
    if (this.#suppressClose || this.#destroyed) return;
    if (this.phase === 'finished' || this.phase === 'grading') {
      if (this.phase === 'grading') this.teacherOffline = true;
      this.#closeTransports();
      return;
    }
    this.teacherOffline = true;
    this.#scheduleRetry();
  }

  #startWelcomeTimer(initial: boolean): void {
    if (this.#welcomeTimer) clearTimeout(this.#welcomeTimer);
    this.#welcomeTimer = setTimeout(() => {
      this.#welcomeTimer = null;
      if (this.phase !== 'connecting' && this.phase !== 'reconnecting') return;
      this.#handleConnectError(new Error('Учитель не ответил. Проверьте код комнаты.'), initial);
    }, WELCOME_TIMEOUT);
  }

  #startHeartbeat(): void {
    if (this.#heartbeat) clearInterval(this.#heartbeat);
    this.#heartbeat = setInterval(() => {
      if (this.#link?.open) {
        this.#link.send({ v: PROTOCOL_VERSION, type: 'heartbeat', at: Date.now() });
      }
    }, 4000);
  }

  /* ------------------------------- сообщения ---------------------------- */

  #handleMessage(message: Message): void {
    if (message.type === 'welcome') {
      if (this.#welcomeTimer) clearTimeout(this.#welcomeTimer);
      this.#welcomeTimer = null;
      if (message.code !== this.code) return;

      const wasFinished = this.phase === 'finished';
      const wasGrading = this.phase === 'grading';
      const test = message.test;
      if (!test || !Array.isArray(test.questions)) {
        this.#failPermanently('Учитель прислал некорректный тест.');
        return;
      }

      if (!this.test) this.test = test;
      const incomingAnswers = sanitizeAnswers(message.answers);
      this.answers = { ...incomingAnswers, ...this.answers };
      const incomingLayout = sanitizeLayout(message.layout);
      this.layout = this.layout ?? incomingLayout ?? createLayout(test);
      this.startedAt = message.startedAt || this.startedAt || Date.now();
      this.leaveTimeoutMs = message.leaveTimeoutMs || LEAVE_LIMIT_MS;
      this.teacherOffline = false;
      this.#retryCount = 0;
      this.error = null;

      if (wasFinished) {
        this.phase = 'finished';
        return;
      }

      if (wasGrading) {
        // Переподключились во время проверки: повторяем финиш, ждём итог учителя.
        this.#sendPendingFinish();
        return;
      }

      this.phase = 'testing';
      this.#save(false);
      if (Object.keys(this.answers).length > 0) this.#sendProgress(true);
      return;
    }

    if (message.type === 'result') {
      this.#applyTeacherResult(message);
      return;
    }

    if (message.type === 'STUDENT_WARNING') {
      if (this.phase !== 'finished' && !this.annulled) {
        this.leaveWarning = {
          violations: message.violations,
          max: message.max,
          last: message.last,
          message: message.message,
        };
        this.leaveCount = message.violations;
        this.leaveTimeoutMs = message.leaveTimeoutMs || this.leaveTimeoutMs;
      }
      return;
    }

    if (message.type === 'STUDENT_ANNULLED') {
      if (this.phase === 'finished') return;
      if (this.#resultTimer) clearTimeout(this.#resultTimer);
      this.#resultTimer = null;
      if (this.#welcomeTimer) clearTimeout(this.#welcomeTimer);
      this.#welcomeTimer = null;
      this.annulled = {
        reason: message.reason,
        message: message.message,
        violations: message.violations,
        grade: message.grade,
      };
      this.result = null;
      this.resultTitle = '';
      this.finishReason = null;
      this.leaveWarning = null;
      this.phase = 'finished';
      this.teacherOffline = false;
      this.#finishing = false;
      this.#pendingFinish = null;
      this.#save(true);
      this.#closeTransports();
      return;
    }

    if (message.type === 'closed') {
      this.finish(this.answers, 'closed', []);
      return;
    }

    if (message.type === 'error') {
      if (message.code === 'already-finished') {
        if (this.phase === 'grading') this.teacherOffline = true;
        else this.#failPermanently('Этот тест уже завершён. Результат — у учителя.');
        this.#closeTransports();
        return;
      }
      this.#failPermanently(message.message);
    }
  }

  #applyTeacherResult(message: ResultMessage): void {
    if (!message.result || !Array.isArray(message.result.reviews)) return;
    if (this.#resultTimer) clearTimeout(this.#resultTimer);
    this.#resultTimer = null;
    if (this.#welcomeTimer) clearTimeout(this.#welcomeTimer);
    this.#welcomeTimer = null;

    if (message.status === 'disqualified') {
      // Защита от старого/ошибочного сообщения: разбор с правильными ответами не показываем.
      this.annulled = {
        reason: message.summary?.reason === 'left' ? 'left' : 'left-timeout',
        message: 'Тест аннулирован.',
        violations: 0,
        grade: 2,
      };
      this.result = null;
      this.resultTitle = '';
      this.finishReason = null;
      this.phase = 'finished';
      this.teacherOffline = false;
      this.#finishing = false;
      this.#pendingFinish = null;
      this.#save(true);
      this.#closeTransports();
      return;
    }

    this.result = message.result;
    this.resultTitle = message.testTitle || this.test?.title || 'Тест';
    this.finishReason = message.summary?.reason ?? this.finishReason;
    this.finishedAt = message.summary?.finishedAt ?? (this.finishedAt || Date.now());
    this.phase = 'finished';
    this.teacherOffline = false;
    this.#finishing = false;
    this.#pendingFinish = null;
    this.#save(true);
    this.#closeTransports();
  }

  #failPermanently(message: string): void {
    this.phase = 'error';
    this.error = message;
    this.#clearRetry();
    if (this.#welcomeTimer) clearTimeout(this.#welcomeTimer);
    this.#welcomeTimer = null;
    this.#closeTransports();
  }

  /* -------------------------------- прогресс ---------------------------- */

  /** Ученик ушёл со страницы. Время и решение считает учитель. */
  leaveTest(): void {
    if (this.phase !== 'testing') return;
    this.#link?.send({
      v: PROTOCOL_VERSION,
      type: 'STUDENT_LEFT',
      timestamp: Date.now(),
    });
  }

  /** Ученик вернулся. Учитель проверит, не истёк ли разрешённый порог. */
  returnToTest(): void {
    if (this.phase !== 'testing') return;
    this.#link?.send({
      v: PROTOCOL_VERSION,
      type: 'STUDENT_RETURNED',
      timestamp: Date.now(),
    });
  }

  dismissLeaveWarning(): void {
    this.leaveWarning = null;
  }

  updateProgress(answers: AnswerMap, current: number): void {
    if (this.phase !== 'testing') return;
    this.answers = answers;
    this.#current = current;
    this.#save(false);
    this.#sendProgress(false);
  }

  #sendProgress(force: boolean): void {
    if (!this.#link?.open) return;
    const send = () => {
      this.#progressTimer = null;
      this.#lastProgressAt = Date.now();
      this.#link?.send({
        v: PROTOCOL_VERSION,
        type: 'progress',
        answers: $state.snapshot(this.answers),
        layout: this.layout ? $state.snapshot(this.layout) : null,
        current: this.#current,
      });
    };
    if (force) {
      if (this.#progressTimer) clearTimeout(this.#progressTimer);
      send();
      return;
    }
    const elapsed = Date.now() - this.#lastProgressAt;
    if (elapsed > 500) {
      send();
    } else if (!this.#progressTimer) {
      this.#progressTimer = setTimeout(send, 500 - elapsed);
    }
  }

  /* ------------------------------- финиш -------------------------------- */

  finish(answers: AnswerMap, reason: FinishReason, events: Violation[]): void {
    if (!this.test || this.phase === 'finished' || this.phase === 'grading' || this.#finishing) {
      return;
    }
    this.#finishing = true;
    this.answers = $state.snapshot(answers);
    this.finishReason = reason;
    this.phase = 'grading';
    this.teacherOffline = !this.#link?.open;
    this.finishedAt = Date.now();
    // До получения официального итога попытку можно восстановить.
    this.#save(false);

    const payload = {
      answers: this.answers,
      reason,
      events: events.map((event) => ({ ...event })),
    };
    this.#pendingFinish = payload;
    this.#sendPendingFinish();

    if (this.#resultTimer) clearTimeout(this.#resultTimer);
    this.#resultTimer = setTimeout(() => {
      this.#resultTimer = null;
      if (this.phase !== 'grading') return;
      this.teacherOffline = true;
      this.#closeTransports();
    }, 20_000);
  }

  #sendPendingFinish(): void {
    if (!this.#pendingFinish) return;
    if (!this.#link?.open) {
      this.teacherOffline = true;
      return;
    }
    this.#link.send({
      v: PROTOCOL_VERSION,
      type: 'finish',
      answers: this.#pendingFinish.answers,
      layout: this.layout ? $state.snapshot(this.layout) : null,
      events: this.#pendingFinish.events,
      reason: this.#pendingFinish.reason,
    });
  }

  /* ------------------------------- служебное ----------------------------- */

  #save(finished: boolean): void {
    const attempt: SavedAttempt = {
      code: this.code,
      studentId: this.studentId,
      token: this.#token,
      name: this.name,
      answers: $state.snapshot(this.answers),
      layout: this.layout ? ($state.snapshot(this.layout) as Layout) : null,
      startedAt: this.startedAt,
      finished,
    };
    writeSessionValue(storageKeys.studentSession(this.code), attempt);
    this.savedAttempt = attempt;
  }

  #closeTransports(): void {
    if (this.#resultTimer) clearTimeout(this.#resultTimer);
    this.#resultTimer = null;
    if (this.#progressTimer) clearTimeout(this.#progressTimer);
    this.#progressTimer = null;
    if (this.#heartbeat) clearInterval(this.#heartbeat);
    this.#heartbeat = null;
    const link = this.#link;
    this.#link = null;
    if (link) {
      this.#suppressClose = true;
      try {
        link.close();
      } catch {
        /* ignore */
      }
      this.#suppressClose = false;
    }
    this.#local?.destroy();
    this.#local = null;
    this.#peer?.destroy();
    this.#peer = null;
  }

  destroy(): void {
    if (this.#destroyed) return;
    this.#destroyed = true;
    this.#clearRetry();
    if (this.#resultTimer) clearTimeout(this.#resultTimer);
    this.#resultTimer = null;
    if (this.#welcomeTimer) clearTimeout(this.#welcomeTimer);
    this.#welcomeTimer = null;
    this.#closeTransports();
  }
}
