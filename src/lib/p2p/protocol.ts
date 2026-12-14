import type {
  AnswerMap,
  FinishReason,
  GradeResult,
  Layout,
  LeaveAnnulReason,
  ParticipantStatus,
  PublicTest,
  ResultSummary,
  Violation,
} from '../types';

export const PROTOCOL_VERSION = 4 as const;

export type HelloMessage = {
  v: typeof PROTOCOL_VERSION;
  type: 'hello';
  studentId: string;
  token: string;
  name: string;
};

export type WelcomeMessage = {
  v: typeof PROTOCOL_VERSION;
  type: 'welcome';
  code: string;
  /** Тест без правильных ответов. Проверка — только на учителе. */
  test: PublicTest;
  studentId: string;
  startedAt: number;
  resumed: boolean;
  answers: AnswerMap;
  layout: Layout | null;
  /** Текущий порог на один выход из теста, установленный учителем. */
  leaveTimeoutMs: number;
};

export type ProgressMessage = {
  v: typeof PROTOCOL_VERSION;
  type: 'progress';
  answers: AnswerMap;
  layout: Layout | null;
  current: number;
};

export type ViolationMessage = {
  v: typeof PROTOCOL_VERSION;
  type: 'violation';
  kind: Violation['kind'];
  at: number;
  awayMs?: number;
};

/** Ученик ушёл со страницы; время считает учитель. */
export type StudentLeftMessage = {
  v: typeof PROTOCOL_VERSION;
  type: 'STUDENT_LEFT';
  timestamp: number;
};

export type StudentReturnedMessage = {
  v: typeof PROTOCOL_VERSION;
  type: 'STUDENT_RETURNED';
  timestamp: number;
};

export type StudentWarningMessage = {
  v: typeof PROTOCOL_VERSION;
  type: 'STUDENT_WARNING';
  violations: number;
  max: number;
  last: boolean;
  message: string;
  leaveTimeoutMs: number;
};

export type StudentAnnulledMessage = {
  v: typeof PROTOCOL_VERSION;
  type: 'STUDENT_ANNULLED';
  reason: LeaveAnnulReason;
  message: string;
  violations: number;
  /** Итоговая оценка; разбор с правильными ответами ученику не отправляется. */
  grade: 2;
};

export type FinishMessage = {
  v: typeof PROTOCOL_VERSION;
  type: 'finish';
  answers: AnswerMap;
  layout: Layout | null;
  events: Violation[];
  reason: FinishReason;
};

export type HeartbeatMessage = {
  v: typeof PROTOCOL_VERSION;
  type: 'heartbeat';
  at: number;
};

export type LeaveMessage = {
  v: typeof PROTOCOL_VERSION;
  type: 'leave';
  studentId?: string;
};

export type ResultMessage = {
  v: typeof PROTOCOL_VERSION;
  type: 'result';
  studentId: string;
  status: ParticipantStatus;
  testTitle: string;
  /** Официальный итог учителя. */
  summary: ResultSummary;
  /** Итог вместе с разбором; правильные ответы приходят только после финиша. */
  result: GradeResult;
};

export type ErrorMessage = {
  v: typeof PROTOCOL_VERSION;
  type: 'error';
  code: string;
  message: string;
};

export type ClosedMessage = {
  v: typeof PROTOCOL_VERSION;
  type: 'closed';
  message: string;
};

export type Message =
  | HelloMessage
  | WelcomeMessage
  | ProgressMessage
  | ViolationMessage
  | StudentLeftMessage
  | StudentReturnedMessage
  | StudentWarningMessage
  | StudentAnnulledMessage
  | FinishMessage
  | HeartbeatMessage
  | LeaveMessage
  | ResultMessage
  | ErrorMessage
  | ClosedMessage;

export const MESSAGE_TYPES = new Set<Message['type']>([
  'hello',
  'welcome',
  'progress',
  'violation',
  'STUDENT_LEFT',
  'STUDENT_RETURNED',
  'STUDENT_WARNING',
  'STUDENT_ANNULLED',
  'finish',
  'heartbeat',
  'leave',
  'result',
  'error',
  'closed',
]);

export function isProtocolMessage(value: unknown): value is Message {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return record.v === PROTOCOL_VERSION && typeof record.type === 'string' && MESSAGE_TYPES.has(record.type as Message['type']);
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function isSafeId(value: unknown): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value);
}

export function sanitizeAnswers(raw: unknown): AnswerMap {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const result: AnswerMap = {};
  let count = 0;
  for (const [questionId, ids] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 500) break;
    if (!isSafeId(questionId) || !Array.isArray(ids)) continue;
    const clean = ids
      .filter((id): id is string => isSafeId(id))
      .slice(0, 50);
    result[questionId] = [...new Set(clean)];
    count += 1;
  }
  return result;
}

export function sanitizeLayout(raw: unknown): Layout | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const questions = (raw as Record<string, unknown>).questions;
  if (!Array.isArray(questions)) return null;
  const result: Layout = { questions: [] };
  for (const entry of questions.slice(0, 500)) {
    if (typeof entry !== 'object' || entry === null) continue;
    const record = entry as Record<string, unknown>;
    if (!isSafeId(record.questionId) || !Array.isArray(record.optionIds)) continue;
    result.questions.push({
      questionId: record.questionId,
      optionIds: record.optionIds.filter((id): id is string => isSafeId(id)),
    });
  }
  return result.questions.length ? result : null;
}

const VIOLATION_KINDS = new Set<Violation['kind']>(['hidden', 'blur', 'reload', 'left-page', 'closed-by-teacher']);

export function sanitizeViolations(raw: unknown): Violation[] {
  if (!Array.isArray(raw)) return [];
  const result: Violation[] = [];
  for (const entry of raw.slice(0, 100)) {
    if (typeof entry !== 'object' || entry === null) continue;
    const record = entry as Record<string, unknown>;
    if (typeof record.kind !== 'string' || !VIOLATION_KINDS.has(record.kind as Violation['kind'])) continue;
    result.push({
      kind: record.kind as Violation['kind'],
      at: typeof record.at === 'number' ? record.at : Date.now(),
      awayMs: typeof record.awayMs === 'number' ? record.awayMs : undefined,
    });
  }
  return result;
}

const FINISH_REASONS = new Set<FinishReason>(['manual', 'timeout', 'left', 'closed']);

export function isFinishReason(value: unknown): value is FinishReason {
  return typeof value === 'string' && FINISH_REASONS.has(value as FinishReason);
}
