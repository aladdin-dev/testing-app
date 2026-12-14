import type {
  Option,
  Participant,
  Question,
  ResultSummary,
  Session,
  Settings,
  Test,
  Violation,
} from './types';
import { normalizeLeaveTimeoutSec } from './leave';
import { isValidRoomCode, normalizeName } from './utils';

const PREFIX = 'testclass.v1';

export const storageKeys = {
  tests: `${PREFIX}.tests`,
  sessions: `${PREFIX}.sessions`,
  settings: `${PREFIX}.settings`,
  studentSession: (code: string) => `${PREFIX}.student.${code}`,
} as const;

/* ------------------------------- базовое ------------------------------- */

export function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeLocal(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function readSessionValue<T>(key: string, fallback: T): T {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeSessionValue(key: string, value: unknown): boolean {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeSessionValue(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/* ----------------------------- нормализация ---------------------------- */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function truthy(value: unknown): boolean {
  return value === true;
}

function normalizeOption(raw: unknown, index: number): Option | null {
  if (!isRecord(raw)) return null;
  const optionText = text(raw.text).trim();
  if (!optionText) return null;
  return {
    id: text(raw.id) || `opt_${index}_${Math.random().toString(36).slice(2, 8)}`,
    text: optionText,
    correct: truthy(raw.correct),
  };
}

function normalizeQuestion(raw: unknown, index: number): Question | null {
  if (!isRecord(raw)) return null;
  const questionText = text(raw.text).trim();
  if (!questionText) return null;
  const options = Array.isArray(raw.options)
    ? raw.options.map(normalizeOption).filter((option): option is Option => Boolean(option))
    : [];
  if (options.length < 2) return null;
  return {
    id: text(raw.id) || `q_${index}_${Math.random().toString(36).slice(2, 8)}`,
    text: questionText,
    multiple: truthy(raw.multiple),
    options,
  };
}

export function normalizeTest(raw: unknown): Test | null {
  if (!isRecord(raw)) return null;
  const title = text(raw.title).trim();
  if (!title) return null;
  const questions = Array.isArray(raw.questions)
    ? raw.questions.map(normalizeQuestion).filter((q): q is Question => Boolean(q))
    : [];
  if (questions.length === 0) return null;
  const limit = raw.timeLimitMin;
  return {
    id: text(raw.id) || `test_${Date.now().toString(36)}`,
    title,
    description: text(raw.description).trim() || undefined,
    timeLimitMin: typeof limit === 'number' && limit > 0 ? Math.round(limit) : null,
    questions,
    createdAt: num(raw.createdAt, Date.now()),
    updatedAt: num(raw.updatedAt, Date.now()),
  };
}

function normalizeViolation(raw: unknown): Violation | null {
  if (!isRecord(raw)) return null;
  const kind = text(raw.kind);
  if (!kind) return null;
  return {
    kind: kind as Violation['kind'],
    at: num(raw.at, Date.now()),
    awayMs: typeof raw.awayMs === 'number' ? raw.awayMs : undefined,
  };
}

function normalizeResult(raw: unknown): ResultSummary | undefined {
  if (!isRecord(raw)) return undefined;
  const grade = num(raw.grade, 2);
  return {
    percent: Math.max(0, Math.min(100, num(raw.percent))),
    grade: (grade >= 2 && grade <= 5 ? Math.round(grade) : 2) as ResultSummary['grade'],
    correctCount: num(raw.correctCount),
    total: num(raw.total),
    unanswered: num(raw.unanswered),
    reason: (text(raw.reason, 'manual') as ResultSummary['reason']) || 'manual',
    finishedAt: num(raw.finishedAt, Date.now()),
  };
}

function normalizeParticipant(raw: unknown): Participant | null {
  if (!isRecord(raw)) return null;
  const name = normalizeName(text(raw.name));
  const id = text(raw.id);
  if (!name || !id) return null;
  const status = text(raw.status, 'testing');
  const allowed = new Set(['testing', 'finished', 'disqualified', 'left']);
  return {
    id,
    token: text(raw.token),
    name,
    status: (allowed.has(status) ? status : 'testing') as Participant['status'],
    answers: isRecord(raw.answers) ? (raw.answers as Participant['answers']) : {},
    layout: (raw.layout ?? null) as Participant['layout'],
    current: num(raw.current),
    joinedAt: num(raw.joinedAt, Date.now()),
    startedAt: num(raw.startedAt, Date.now()),
    lastSeenAt: num(raw.lastSeenAt, Date.now()),
    finishedAt: typeof raw.finishedAt === 'number' ? raw.finishedAt : undefined,
    result: normalizeResult(raw.result),
    violations: Array.isArray(raw.violations)
      ? raw.violations.map(normalizeViolation).filter((v): v is Violation => Boolean(v))
      : [],
    transport: raw.transport === 'local' ? 'local' : 'p2p',
    awaySince: typeof raw.awaySince === 'number' ? raw.awaySince : undefined,
    leaveCount: typeof raw.leaveCount === 'number' ? Math.max(0, Math.round(raw.leaveCount)) : 0,
    leaveLimitMs:
      typeof raw.leaveLimitMs === 'number' && Number.isFinite(raw.leaveLimitMs) && raw.leaveLimitMs > 0
        ? Math.round(raw.leaveLimitMs)
        : undefined,
    annulReason:
      raw.annulReason === 'left-timeout' ||
      raw.annulReason === 'too-many-exits' ||
      raw.annulReason === 'left'
        ? raw.annulReason
        : undefined,
  };
}

export function normalizeSession(raw: unknown): Session | null {
  if (!isRecord(raw)) return null;
  const code = text(raw.code).toUpperCase();
  if (!isValidRoomCode(code)) return null;
  const test = normalizeTest(raw.test);
  if (!test) return null;
  return {
    code,
    test,
    createdAt: num(raw.createdAt, Date.now()),
    endedAt: typeof raw.endedAt === 'number' ? raw.endedAt : undefined,
    participants: Array.isArray(raw.participants)
      ? raw.participants
          .map(normalizeParticipant)
          .filter((p): p is Participant => Boolean(p))
      : [],
  };
}

export function normalizeSettings(raw: unknown): Settings {
  const fallback: Settings = { teacherName: '', signal: null, leaveTimeoutSec: 5 };
  if (!isRecord(raw)) return fallback;
  let signal: Settings['signal'] = null;
  if (isRecord(raw.signal) && text(raw.signal.host)) {
    signal = {
      host: text(raw.signal.host),
      port: num(raw.signal.port, 443),
      path: text(raw.signal.path, '/'),
      secure: raw.signal.secure !== false,
      key: text(raw.signal.key, 'peerjs'),
      iceServers: Array.isArray(raw.signal.iceServers)
        ? raw.signal.iceServers.filter((item): item is string => typeof item === 'string')
        : undefined,
    };
  }
  return {
    teacherName: normalizeName(text(raw.teacherName)),
    signal,
    leaveTimeoutSec: normalizeLeaveTimeoutSec(raw.leaveTimeoutSec),
  };
}

/* -------------------------------- загрузка ------------------------------- */

export function loadTests(): Test[] {
  const raw = readLocal<unknown>(storageKeys.tests, []);
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizeTest).filter((test): test is Test => Boolean(test));
}

export function loadSessions(): Session[] {
  const raw = readLocal<unknown>(storageKeys.sessions, []);
  if (!Array.isArray(raw)) return [];
  return raw.map(normalizeSession).filter((session): session is Session => Boolean(session));
}

export function loadSettings(): Settings {
  return normalizeSettings(readLocal<unknown>(storageKeys.settings, null));
}
