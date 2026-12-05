import { describe, expect, it } from 'vitest';
import type { AnswerMap, Test } from './types';
import { evaluateAnswers, gradeFromPercent } from './grading';

const test: Test = {
  id: 't1',
  title: 'Тест',
  timeLimitMin: null,
  createdAt: 0,
  updatedAt: 0,
  questions: [
    {
      id: 'q1',
      text: 'Один ответ',
      multiple: false,
      options: [
        { id: 'q1a', text: 'A', correct: false },
        { id: 'q1b', text: 'B', correct: true },
        { id: 'q1c', text: 'C', correct: false },
      ],
    },
    {
      id: 'q2',
      text: 'Несколько ответов',
      multiple: true,
      options: [
        { id: 'q2a', text: 'A', correct: true },
        { id: 'q2b', text: 'B', correct: false },
        { id: 'q2c', text: 'C', correct: true },
      ],
    },
    {
      id: 'q3',
      text: 'Без ответа',
      multiple: false,
      options: [
        { id: 'q3a', text: 'A', correct: true },
        { id: 'q3b', text: 'B', correct: false },
      ],
    },
  ],
};

describe('gradeFromPercent', () => {
  it('ставит 5 от 85%', () => {
    expect(gradeFromPercent(85)).toBe(5);
    expect(gradeFromPercent(100)).toBe(5);
  });

  it('ставит 4 от 70%', () => {
    expect(gradeFromPercent(84)).toBe(4);
    expect(gradeFromPercent(70)).toBe(4);
  });

  it('ставит 3 от 50%', () => {
    expect(gradeFromPercent(69)).toBe(3);
    expect(gradeFromPercent(50)).toBe(3);
  });

  it('ставит 2 ниже 50%', () => {
    expect(gradeFromPercent(49)).toBe(2);
    expect(gradeFromPercent(0)).toBe(2);
  });
});

describe('evaluateAnswers', () => {
  it('считает один правильный ответ', () => {
    const answers: AnswerMap = { q1: ['q1b'] };
    const result = evaluateAnswers(test, answers);
    expect(result.correctCount).toBe(1);
    expect(result.total).toBe(3);
    expect(result.percent).toBe(33);
    expect(result.unanswered).toBe(2);
    expect(result.reviews[0].status).toBe('correct');
    expect(result.reviews[1].status).toBe('unanswered');
  });

  it('засчитывает мультивыбор только при точном совпадении', () => {
    const answers: AnswerMap = { q2: ['q2a', 'q2c'] };
    const result = evaluateAnswers(test, answers);
    expect(result.reviews[1].status).toBe('correct');
    expect(result.correctCount).toBe(1);
  });

  it('один неверный вариант делает мультивыбор неверным', () => {
    const answers: AnswerMap = { q2: ['q2a', 'q2b', 'q2c'] };
    const result = evaluateAnswers(test, answers);
    expect(result.reviews[1].status).toBe('wrong');
    expect(result.correctCount).toBe(0);
  });

  it('неполный мультивыбор неверен', () => {
    const answers: AnswerMap = { q2: ['q2a'] };
    expect(evaluateAnswers(test, answers).reviews[1].status).toBe('wrong');
  });

  it('размечает варианты для таблицы результата', () => {
    const answers: AnswerMap = { q1: ['q1a'], q2: ['q2a', 'q2b'], q3: ['q3a'] };
    const result = evaluateAnswers(test, answers);
    const q1 = result.reviews[0];
    expect(q1.options.map((option) => option.status)).toEqual(['chosen-wrong', 'correct', 'neutral']);
    const q2 = result.reviews[1];
    expect(q2.options.map((option) => option.status)).toEqual([
      'chosen-correct',
      'chosen-wrong',
      'correct',
    ]);
    expect(result.reviews[2].status).toBe('correct');
  });

  it('игнорирует чужие id и дубликаты', () => {
    const answers: AnswerMap = { q1: ['q1b', 'q1b', 'zzz'], q2: ['nope'] };
    const result = evaluateAnswers(test, answers);
    expect(result.reviews[0].status).toBe('correct');
    expect(result.reviews[1].status).toBe('unanswered');
  });

  it('учитывает персональный порядок вопросов и вариантов', () => {
    const layout = {
      questions: [
        { questionId: 'q3', optionIds: ['q3b', 'q3a'] },
        { questionId: 'q1', optionIds: ['q1c', 'q1b', 'q1a'] },
        { questionId: 'q2', optionIds: ['q2c', 'q2a', 'q2b'] },
      ],
    };
    const answers: AnswerMap = { q1: ['q1b'], q2: ['q2a', 'q2c'], q3: ['q3a'] };
    const result = evaluateAnswers(test, answers, layout);
    expect(result.reviews.map((review) => review.questionId)).toEqual(['q3', 'q1', 'q2']);
    expect(result.reviews[1].options.map((option) => option.id)).toEqual(['q1c', 'q1b', 'q1a']);
    expect(result.correctCount).toBe(3);
    expect(result.percent).toBe(100);
    expect(result.grade).toBe(5);
  });

  it('пустой тест не делит на ноль', () => {
    const empty = { ...test, questions: [] };
    const result = evaluateAnswers(empty, {});
    expect(result.percent).toBe(0);
    expect(result.grade).toBe(2);
    expect(result.total).toBe(0);
  });
});
