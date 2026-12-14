import { describe, expect, it } from 'vitest';
import {
  LEAVE_LIMIT_MS,
  MAX_LEAVE_EXITS,
  annulMessage,
  annulTeacherText,
  decideLeave,
  leaveWarningText,
  normalizeLeaveTimeoutSec,
} from './leave';

describe('leave policy', () => {
  it('разрешает первый выход и предупреждает о последнем на втором', () => {
    expect(decideLeave(1)).toEqual({ kind: 'allowed', exits: 1 });
    expect(decideLeave(2)).toEqual({ kind: 'last', exits: 2 });
  });

  it('аннулирует третий выход', () => {
    expect(decideLeave(3)).toEqual({
      kind: 'annul',
      exits: 3,
      reason: 'too-many-exits',
    });
  });

  it('аннулирует отсутствие ровно 5 секунд и дольше', () => {
    expect(decideLeave(1, LEAVE_LIMIT_MS)).toEqual({
      kind: 'annul',
      exits: 1,
      reason: 'left-timeout',
    });
    expect(decideLeave(2, 7_500)).toEqual({
      kind: 'annul',
      exits: 2,
      reason: 'left-timeout',
    });
  });

  it('разрешает возврат до 5 секунд', () => {
    expect(decideLeave(1, 4_999).kind).toBe('allowed');
    expect(decideLeave(2, 4_999).kind).toBe('last');
  });

  it('даёт понятные сообщения', () => {
    expect(leaveWarningText(2)).toContain('последнее');
    expect(annulMessage('left-timeout')).toContain('5 секунд');
    expect(annulMessage('too-many-exits')).toContain('Три выхода');
    expect(annulTeacherText('left-timeout')).toContain('не вернулся');
    expect(MAX_LEAVE_EXITS).toBe(2);
  });

  it('использует настраиваемый порог', () => {
    expect(decideLeave(1, 4_999, 3_000)).toEqual({
      kind: 'annul',
      exits: 1,
      reason: 'left-timeout',
    });
    expect(decideLeave(1, 2_999, 3_000).kind).toBe('allowed');
    expect(leaveWarningText(1, 12_000)).toContain('12 секунд');
    expect(annulMessage('left-timeout', 12_000)).toContain('12 секунд');
    expect(normalizeLeaveTimeoutSec(0)).toBe(1);
    expect(normalizeLeaveTimeoutSec(999)).toBe(60);
    expect(normalizeLeaveTimeoutSec('bad')).toBe(5);
  });
});
