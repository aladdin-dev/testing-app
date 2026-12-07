import { describe, expect, it } from 'vitest';
import { toPublicTest } from './test';
import type { Test } from './types';

const full: Test = {
  id: 't1',
  title: 'Электричество',
  description: 'Проверка',
  timeLimitMin: 10,
  createdAt: 1,
  updatedAt: 2,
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

describe('toPublicTest', () => {
  it('убирает флаги correct из всех вариантов', () => {
    const publicTest = toPublicTest(full);
    const serialized = JSON.stringify(publicTest);

    expect(serialized).not.toContain('"correct"');
    expect(publicTest.questions[0].options).toEqual([
      { id: 'o1', text: 'Да' },
      { id: 'o2', text: 'Нет' },
    ]);
  });

  it('сохраняет структуру, id и текст', () => {
    const publicTest = toPublicTest(full);

    expect(publicTest.id).toBe('t1');
    expect(publicTest.title).toBe('Электричество');
    expect(publicTest.timeLimitMin).toBe(10);
    expect(publicTest.questions[0].id).toBe('q1');
    expect(publicTest.questions[0].multiple).toBe(false);
  });

  it('не мутирует исходный тест', () => {
    toPublicTest(full);

    expect(full.questions[0].options[0].correct).toBe(true);
  });
});
