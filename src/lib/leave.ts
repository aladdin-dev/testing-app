/** Сколько ученик может отсутствовать за один выход. */
export const LEAVE_LIMIT_MS = 5_000;

/** Сколько выходов допускается за весь тест. Третий аннулирует тест. */
export const MAX_LEAVE_EXITS = 2;

export type LeaveAnnulReason = 'left-timeout' | 'too-many-exits';

export type LeaveDecision =
  | { kind: 'allowed'; exits: number }
  | { kind: 'last'; exits: number }
  | { kind: 'annul'; exits: number; reason: LeaveAnnulReason };

/**
 * Решение по уходу. Считает учитель: exits — уже зафиксированное число
 * выходов, awayMs — сколько ученик отсутствует.
 */
export function decideLeave(exits: number, awayMs = 0): LeaveDecision {
  if (exits >= MAX_LEAVE_EXITS + 1) {
    return { kind: 'annul', exits, reason: 'too-many-exits' };
  }
  if (awayMs >= LEAVE_LIMIT_MS) {
    return { kind: 'annul', exits, reason: 'left-timeout' };
  }
  if (exits >= MAX_LEAVE_EXITS) {
    return { kind: 'last', exits };
  }
  return { kind: 'allowed', exits };
}

export function leaveWarningText(exits: number): string {
  if (exits >= MAX_LEAVE_EXITS) {
    return 'Это последнее предупреждение. Ещё один уход — и тест будет аннулирован.';
  }
  return `Уход ${exits} из ${MAX_LEAVE_EXITS}. Вернитесь в течение ${LEAVE_LIMIT_MS / 1000} секунд.`;
}

export function annulMessage(reason: LeaveAnnulReason): string {
  return reason === 'left-timeout'
    ? 'Вы отсутствовали дольше 5 секунд. Тест аннулирован.'
    : 'Превышен лимит уходов: разрешено не больше двух. Тест аннулирован.';
}
