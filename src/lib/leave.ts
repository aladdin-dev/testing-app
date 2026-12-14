import type { LeaveAnnulReason } from './types';

export type { LeaveAnnulReason };

export const DEFAULT_LEAVE_TIMEOUT_SEC = 5;
export const MIN_LEAVE_TIMEOUT_SEC = 1;
export const MAX_LEAVE_TIMEOUT_SEC = 60;

/** Порог по умолчанию — 5 секунд. */
export const LEAVE_LIMIT_MS = DEFAULT_LEAVE_TIMEOUT_SEC * 1_000;

/** Сколько выходов допускается за весь тест. Третий аннулирует тест. */
export const MAX_LEAVE_EXITS = 2;

export type LeaveDecision =
  | { kind: 'allowed'; exits: number }
  | { kind: 'last'; exits: number }
  | { kind: 'annul'; exits: number; reason: LeaveAnnulReason };

export function normalizeLeaveTimeoutSec(value: unknown): number {
  const number = typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_LEAVE_TIMEOUT_SEC;
  return Math.min(MAX_LEAVE_TIMEOUT_SEC, Math.max(MIN_LEAVE_TIMEOUT_SEC, Math.round(number)));
}

export function leaveTimeoutMsFromSec(sec: number): number {
  return normalizeLeaveTimeoutSec(sec) * 1_000;
}

function timeoutSeconds(timeoutMs: number): number {
  return Math.max(1, Math.round(timeoutMs / 1_000));
}

/**
 * Решение по уходу. Считает учитель: exits — уже зафиксированное число
 * выходов, awayMs — сколько ученик отсутствует, timeoutMs — порог на один выход.
 */
export function decideLeave(
  exits: number,
  awayMs = 0,
  timeoutMs = LEAVE_LIMIT_MS,
): LeaveDecision {
  if (exits >= MAX_LEAVE_EXITS + 1) {
    return { kind: 'annul', exits, reason: 'too-many-exits' };
  }
  if (awayMs >= timeoutMs) {
    return { kind: 'annul', exits, reason: 'left-timeout' };
  }
  if (exits >= MAX_LEAVE_EXITS) {
    return { kind: 'last', exits };
  }
  return { kind: 'allowed', exits };
}

export function leaveWarningText(exits: number, timeoutMs = LEAVE_LIMIT_MS): string {
  if (exits >= MAX_LEAVE_EXITS) {
    return 'Это последнее предупреждение. Ещё один уход — и тест будет аннулирован.';
  }
  return `Уход ${exits} из ${MAX_LEAVE_EXITS}. Вернитесь в течение ${timeoutSeconds(timeoutMs)} секунд.`;
}

/** Текст для ученика. */
export function annulMessage(reason: LeaveAnnulReason, timeoutMs = LEAVE_LIMIT_MS): string {
  if (reason === 'left-timeout') {
    return `Вы отсутствовали дольше ${timeoutSeconds(timeoutMs)} секунд. Тест аннулирован.`;
  }
  if (reason === 'too-many-exits') {
    return 'Три выхода из теста. Тест аннулирован.';
  }
  return 'Тест прерван из-за выхода со страницы.';
}

/** Текст для учителя: описывает нарушение ученика, а не обращается к нему. */
export function annulTeacherText(reason: LeaveAnnulReason, timeoutMs = LEAVE_LIMIT_MS): string {
  if (reason === 'left-timeout') {
    return `не вернулся за ${timeoutSeconds(timeoutMs)} с`;
  }
  if (reason === 'too-many-exits') {
    return 'три выхода из теста';
  }
  return 'выход со страницы';
}
