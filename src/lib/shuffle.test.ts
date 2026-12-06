import { describe, expect, it } from 'vitest';
import type { Test } from './types';
import { createLayout, shuffle } from './shuffle';
import { parseHash } from './route';

const test: Test = {
  id: 't1',
  title: 'Тест',
  timeLimitMin: 10,
  createdAt: 0,
  updatedAt: 0,
  questions: [
    {
      id: 'q1',
      text: 'Первый',
      multiple: false,
      options: [
        { id: 'q1a', text: 'A', correct: true },
        { id: 'q1b', text: 'B', correct: false },
        { id: 'q1c', text: 'C', correct: false },
      ],
    },
    {
      id: 'q2',
      text: 'Второй',
      multiple: true,
      options: [
        { id: 'q2a', text: 'A', correct: false },
        { id: 'q2b', text: 'B', correct: true },
      ],
    },
  ],
};

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

describe('shuffle', () => {
  it('не теряет элементы', () => {
    const result = shuffle([1, 2, 3, 4, 5], seeded(1));
    expect([...result].sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('детерминирован при одинаковом seed', () => {
    expect(shuffle(['a', 'b', 'c', 'd'], seeded(42))).toEqual(
      shuffle(['a', 'b', 'c', 'd'], seeded(42)),
    );
  });
});

describe('createLayout', () => {
  it('сохраняет все вопросы и варианты', () => {
    const layout = createLayout(test, seeded(7));
    expect(layout.questions).toHaveLength(2);
    expect(layout.questions.map((entry) => entry.questionId).sort()).toEqual(['q1', 'q2']);
    for (const entry of layout.questions) {
      const question = test.questions.find((item) => item.id === entry.questionId);
      expect(entry.optionIds.sort()).toEqual(question?.options.map((option) => option.id).sort());
    }
  });

  it('реально перемешивает варианты хотя бы для части seed', () => {
    const orders = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => {
      const layout = createLayout(test, seeded(seed));
      return layout.questions.find((entry) => entry.questionId === 'q1')?.optionIds.join(',');
    });
    expect(new Set(orders).size).toBeGreaterThan(1);
  });
});

describe('parseHash', () => {
  it('распознаёт главную', () => {
    expect(parseHash('').route.name).toBe('landing');
    expect(parseHash('#/').route.name).toBe('landing');
  });

  it('распознаёт админ-панель и вкладку учеников', () => {
    expect(parseHash('#/admin').route).toEqual({ name: 'admin', tab: 'tests' });
    expect(parseHash('#/admin/students').route).toEqual({ name: 'admin', tab: 'students' });
  });

  it('распознаёт конструктор', () => {
    expect(parseHash('#/admin/new').route).toEqual({ name: 'editor', id: null });
    expect(parseHash('#/admin/edit/test_1').route).toEqual({ name: 'editor', id: 'test_1' });
  });

  it('нормализует код комнаты', () => {
    expect(parseHash('#/join/a7k2q9').route).toEqual({ name: 'join', code: 'A7K2Q9' });
    expect(parseHash('#/room/a7k2q9').route).toEqual({ name: 'room', code: 'A7K2Q9' });
    const withQuery = parseHash('#/join?code=a7k2q9');
    expect(withQuery.route).toEqual({ name: 'join', code: 'A7K2Q9' });
  });

  it('распознаёт код с префиксом резервного сервера', () => {
    expect(parseHash('#/join/x-a7k2q9').route).toEqual({ name: 'join', code: 'X-A7K2Q9' });
    expect(parseHash('#/room/w-a7k2q9').route).toEqual({ name: 'room', code: 'W-A7K2Q9' });
  });

  it('читает параметр сигнального сервера', () => {
    const parsed = parseHash('#/join/ABC123?s=abc');
    expect(parsed.query.get('s')).toBe('abc');
  });

  it('возвращает 404 для неизвестного адреса', () => {
    expect(parseHash('#/unknown/path').route.name).toBe('notfound');
  });
});
