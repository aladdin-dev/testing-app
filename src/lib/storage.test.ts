import { describe, expect, it } from 'vitest';
import { normalizeSession } from './storage';

const test = {
  id: 't1',
  title: 'Тест',
  description: '',
  timeLimitMin: 10,
  createdAt: 1,
  updatedAt: 1,
  questions: [
    {
      id: 'q1',
      text: 'Вопрос?',
      multiple: false,
      options: [
        { id: 'o1', text: 'Да', correct: true },
        { id: 'o2', text: 'Нет', correct: false },
      ],
    },
  ],
};

function rawSession(code: string) {
  return { code, test, createdAt: 1, participants: [] };
}

describe('normalizeSession', () => {
  it('сохраняет комнаты с префиксом X- и W-', () => {
    expect(normalizeSession(rawSession('X-ABC234'))?.code).toBe('X-ABC234');
    expect(normalizeSession(rawSession('W-ABC234'))?.code).toBe('W-ABC234');
    expect(normalizeSession(rawSession('x-abc234'))?.code).toBe('X-ABC234');
  });

  it('принимает legacy-коды C- и код без префикса', () => {
    expect(normalizeSession(rawSession('C-ABC234'))?.code).toBe('C-ABC234');
    expect(normalizeSession(rawSession('ABC234'))?.code).toBe('ABC234');
  });

  it('отбрасывает неизвестный префикс и мусор', () => {
    expect(normalizeSession(rawSession('Z-ABC234'))).toBeNull();
    expect(normalizeSession(rawSession('X-'))).toBeNull();
    expect(normalizeSession(null)).toBeNull();
  });
});
