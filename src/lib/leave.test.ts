import { describe, expect, it } from 'vitest';
import {
  LEAVE_LIMIT_MS,
  MAX_LEAVE_EXITS,
  annulMessage,
  decideLeave,
  leaveWarningText,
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
    expect(annulMessage('too-many-exits')).toContain('двух');
    expect(MAX_LEAVE_EXITS).toBe(2);
  });
});
