import type { Participant, Session, Settings, Test } from '../types';
import {
  loadSessions,
  loadSettings,
  loadTests,
  storageKeys,
  writeLocal,
} from '../storage';
import { generateRoomCode, normalizeRoomCode } from '../utils';
import { evaluateAnswers } from '../grading';

export type ToastTone = 'success' | 'error' | 'info';
export type Toast = { id: number; text: string; tone: ToastTone };

export type StudentAttempt = {
  sessionCode: string;
  testTitle: string;
  at: number;
  grade: number | null;
  percent: number | null;
  status: Participant['status'];
};

export type StudentAggregate = {
  key: string;
  name: string;
  attempts: StudentAttempt[];
  finishedCount: number;
  lastAt: number;
  lastGrade: number | null;
  lastPercent: number | null;
  lastTestTitle: string;
  averagePercent: number | null;
};

const MAX_SESSIONS = 40;
/** Комната живёт не дольше урока: восстановиться можно в течение часа. */
export const ROOM_TTL_MS = 60 * 60 * 1000;

/**
 * Единое хранилище приложения. Всё живёт в localStorage на устройстве:
 * ни сервера, ни базы данных, ни аккаунтов.
 */
class AppStore {
  tests = $state<Test[]>([]);
  sessions = $state<Session[]>([]);
  settings = $state<Settings>({ teacherName: '', signal: null, leaveTimeoutSec: 5 });
  toast = $state<Toast | null>(null);
  ready = $state(false);
  /** Тикер, чтобы баннер «Вернуться в комнату» сам скрывался через час. */
  clock = $state(Date.now());

  #saveTimer: ReturnType<typeof setTimeout> | null = null;
  #toastTimer: ReturnType<typeof setTimeout> | null = null;
  #toastId = 0;

  constructor() {
    if (typeof window === 'undefined') return;
    this.tests = loadTests();
    this.sessions = loadSessions();
    this.settings = loadSettings();
    this.#pruneSessions();
    if (this.#expireRooms()) this.saveSessionsNow();
    this.ready = true;
    window.setInterval(() => {
      this.clock = Date.now();
      if (this.#expireRooms()) this.saveSessionsNow();
    }, 30_000);
  }

  /* ------------------------------ тесты ------------------------------ */

  findTest(id: string): Test | undefined {
    return this.tests.find((test) => test.id === id);
  }

  saveTest(test: Test): void {
    const index = this.tests.findIndex((item) => item.id === test.id);
    const next = { ...test, updatedAt: Date.now() };
    if (index >= 0) {
      this.tests[index] = next;
    } else {
      this.tests = [next, ...this.tests];
    }
    this.tests = [...this.tests].sort((a, b) => b.updatedAt - a.updatedAt);
    writeLocal(storageKeys.tests, this.tests);
  }

  /** Добавляет импортированные копии тестов и сохраняет список один раз. */
  importTests(tests: Test[]): void {
    if (tests.length === 0) return;
    this.tests = [...tests, ...this.tests].sort((a, b) => b.updatedAt - a.updatedAt);
    writeLocal(storageKeys.tests, $state.snapshot(this.tests));
  }

  deleteTest(id: string): void {
    this.tests = this.tests.filter((test) => test.id !== id);
    writeLocal(storageKeys.tests, this.tests);
  }

  /* ----------------------------- сессии ------------------------------ */

  findSession(code: string): Session | undefined {
    const upper = code.toUpperCase();
    return this.sessions.find((session) => session.code === upper);
  }

  /** В комнате есть ученики, которые ещё проходят тест или потеряли связь. */
  hasActiveParticipants(session: Session): boolean {
    return session.participants.some(
      (participant) => participant.status === 'testing' || participant.status === 'left',
    );
  }

  /**
   * Комната, в которую имеет смысл возвращаться: не завершена, открыта меньше
   * часа и в ней остались ученики. Именно такие комнаты показываются учителю.
   */
  resumableSession(): Session | undefined {
    return this.sessions.find(
      (session) =>
        !session.endedAt &&
        this.clock - session.createdAt < ROOM_TTL_MS &&
        this.hasActiveParticipants(session),
    );
  }

  /** Закрывает устаревшую комнату: незавершённые попытки получают «Тест прерван». */
  expireRoom(code: string): boolean {
    const session = this.findSession(code);
    if (!session || session.endedAt) return false;
    this.#expireSession(session, Date.now());
    this.saveSessionsNow();
    return true;
  }

  #expireSession(session: Session, now: number): void {
    for (const participant of session.participants) {
      if (participant.status !== 'testing' && participant.status !== 'left') continue;
      const evaluation = evaluateAnswers(session.test, participant.answers, participant.layout);
      participant.status = 'disqualified';
      participant.finishedAt = now;
      participant.result = {
        percent: evaluation.percent,
        grade: 2,
        correctCount: evaluation.correctCount,
        total: evaluation.total,
        unanswered: evaluation.unanswered,
        reason: 'left',
        finishedAt: now,
      };
      participant.violations.push({ kind: 'left-page', at: now });
    }
    session.endedAt = now;
  }

  #expireRooms(): boolean {
    const now = Date.now();
    let changed = false;
    for (const session of this.sessions) {
      if (session.endedAt) continue;
      if (now - session.createdAt < ROOM_TTL_MS) continue;
      this.#expireSession(session, now);
      changed = true;
    }
    return changed;
  }

  createSession(test: Test, options: { code?: string } = {}): Session {
    // Комнат должно быть не больше одной: пустые и устаревшие открытые сессии закрываем.
    this.#expireRooms();
    const now = Date.now();
    for (const existing of this.sessions) {
      if (!existing.endedAt && !this.hasActiveParticipants(existing)) existing.endedAt = now;
    }

    let code = options.code ? normalizeRoomCode(options.code) : generateRoomCode('x');
    let guard = 0;
    while (this.sessions.some((session) => session.code === code) && guard < 50) {
      const prefix = /^W-/i.test(code) ? 'w' : 'x';
      code = generateRoomCode(prefix);
      guard += 1;
    }
    const session: Session = {
      code,
      test: structuredClone($state.snapshot(test)) as Test,
      createdAt: now,
      participants: [],
    };
    this.sessions = [session, ...this.sessions];
    this.#pruneSessions();
    this.saveSessionsNow();
    return session;
  }

  upsertSession(session: Session): void {
    const index = this.sessions.findIndex((item) => item.code === session.code);
    if (index >= 0) {
      this.sessions[index] = session;
      this.sessions = [...this.sessions];
    } else {
      this.sessions = [session, ...this.sessions];
    }
    this.scheduleSessionsSave();
  }

  /** Изменение живой сессии с сохранением в localStorage. */
  touchSession(code: string, mutate: (session: Session) => void): void {
    const session = this.findSession(code);
    if (!session) return;
    mutate(session);
    this.sessions = [...this.sessions];
    this.scheduleSessionsSave();
  }

  endSession(code: string): void {
    this.touchSession(code, (session) => {
      if (!session.endedAt) session.endedAt = Date.now();
    });
    this.saveSessionsNow();
  }

  deleteSession(code: string): void {
    this.sessions = this.sessions.filter((session) => session.code !== code);
    this.saveSessionsNow();
  }

  scheduleSessionsSave(): void {
    if (this.#saveTimer) clearTimeout(this.#saveTimer);
    this.#saveTimer = setTimeout(() => {
      this.#saveTimer = null;
      this.saveSessionsNow();
    }, 250);
  }

  saveSessionsNow(): void {
    if (this.#saveTimer) {
      clearTimeout(this.#saveTimer);
      this.#saveTimer = null;
    }
    writeLocal(storageKeys.sessions, $state.snapshot(this.sessions));
  }

  #pruneSessions(): void {
    if (this.sessions.length <= MAX_SESSIONS) return;
    const sorted = [...this.sessions].sort((a, b) => b.createdAt - a.createdAt);
    this.sessions = sorted.slice(0, MAX_SESSIONS);
  }

  /* ---------------------------- настройки ---------------------------- */

  saveSettings(settings: Settings): void {
    this.settings = settings;
    writeLocal(storageKeys.settings, $state.snapshot(settings));
  }

  clearHistory(): void {
    this.sessions = [];
    this.saveSessionsNow();
  }

  /* ----------------------------- ученики ----------------------------- */

  students(): StudentAggregate[] {
    const map = new Map<string, StudentAggregate>();
    for (const session of this.sessions) {
      for (const participant of session.participants) {
        const key = participant.name.toLowerCase();
        let aggregate = map.get(key);
        if (!aggregate) {
          aggregate = {
            key,
            name: participant.name,
            attempts: [],
            finishedCount: 0,
            lastAt: participant.finishedAt ?? participant.joinedAt,
            lastGrade: null,
            lastPercent: null,
            lastTestTitle: session.test.title,
            averagePercent: null,
          };
          map.set(key, aggregate);
        }
        const at = participant.finishedAt ?? participant.joinedAt;
        const grade = participant.result?.grade ?? null;
        const percent = participant.result?.percent ?? null;
        aggregate.attempts.push({
          sessionCode: session.code,
          testTitle: session.test.title,
          at,
          grade,
          percent,
          status: participant.status,
        });
        if (participant.status === 'finished' && grade !== null) aggregate.finishedCount += 1;
        if (at >= aggregate.lastAt) {
          aggregate.lastAt = at;
          aggregate.lastGrade = grade;
          aggregate.lastPercent = percent;
          aggregate.lastTestTitle = session.test.title;
          aggregate.name = participant.name;
        }
      }
    }

    for (const aggregate of map.values()) {
      aggregate.attempts.sort((a, b) => b.at - a.at);
      const percents = aggregate.attempts
        .map((attempt) => attempt.percent)
        .filter((percent): percent is number => percent !== null);
      aggregate.averagePercent = percents.length
        ? Math.round(percents.reduce((sum, percent) => sum + percent, 0) / percents.length)
        : null;
    }
    return [...map.values()].sort((a, b) => b.lastAt - a.lastAt);
  }

  /* ------------------------------ уведомления ------------------------- */

  showToast(text: string, tone: ToastTone = 'info'): void {
    this.#toastId += 1;
    this.toast = { id: this.#toastId, text, tone };
    if (this.#toastTimer) clearTimeout(this.#toastTimer);
    this.#toastTimer = setTimeout(() => {
      this.toast = null;
    }, 4200);
  }

  clearToast(): void {
    this.toast = null;
  }
}

export const app = new AppStore();
