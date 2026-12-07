import { describe, expect, it } from 'vitest';
import {
  TEST_FILE_FORMAT,
  TEST_FILE_VERSION,
  TestFileError,
  parseTestsFile,
  serializeTests,
} from './transfer';
import type { Test } from './types';

const test: Test = {
  id: 'test_old',
  title: 'Электричество',
  description: 'Проверка',
  timeLimitMin: 15,
  createdAt: Date.parse('2026-01-01T10:00:00.000Z'),
  updatedAt: Date.parse('2026-01-02T10:00:00.000Z'),
  questions: [
    {
      id: 'q1',
      text: 'Сила тока измеряется?',
      multiple: false,
      options: [
        { id: 'o1', text: 'Амперметром', correct: true },
        { id: 'o2', text: 'Вольтметром', correct: false },
      ],
    },
    {
      id: 'q2',
      text: 'Какие единицы существуют?',
      multiple: true,
      options: [
        { id: 'o3', text: 'Ампер', correct: true },
        { id: 'o4', text: 'Вольт', correct: true },
        { id: 'o5', text: 'Метр', correct: false },
      ],
    },
  ],
};

function envelope(tests: unknown[]): string {
  return JSON.stringify({
    format: TEST_FILE_FORMAT,
    version: TEST_FILE_VERSION,
    exportedAt: new Date().toISOString(),
    tests,
  });
}

function errorMessage(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return '';
}

describe('transfer', () => {
  it('сериализует тесты в версионированный JSON с ISO-датами и ответами', () => {
    const parsed = JSON.parse(serializeTests([test])) as Record<string, unknown>;
    const tests = parsed.tests as Array<Record<string, unknown>>;

    expect(parsed.format).toBe(TEST_FILE_FORMAT);
    expect(parsed.version).toBe(TEST_FILE_VERSION);
    expect(typeof parsed.exportedAt).toBe('string');
    expect(typeof tests[0].createdAt).toBe('string');
    expect(serializeTests([test])).toContain('"correct": true');
    expect(serializeTests([test])).not.toContain('sessions');
  });

  it('импортирует копию с новым id и сохранёнными ответами', () => {
    const imported = parseTestsFile(serializeTests([test]));

    expect(imported).toHaveLength(1);
    expect(imported[0].id).not.toBe(test.id);
    expect(imported[0].title).toBe(test.title);
    expect(imported[0].description).toBe(test.description);
    expect(imported[0].timeLimitMin).toBe(15);
    expect(imported[0].createdAt).toBe(test.createdAt);
    expect(imported[0].updatedAt).toBeGreaterThan(test.updatedAt);
    expect(imported[0].questions[0].options[0].correct).toBe(true);
    expect(imported[0].questions[1].options[1].correct).toBe(true);
  });

  it('принимает один тест и массив тестов', () => {
    expect(parseTestsFile(envelope([test]))).toHaveLength(1);
    expect(parseTestsFile(envelope([test, test]))).toHaveLength(2);
  });

  it('отклоняет не тот формат и будущую версию', () => {
    expect(errorMessage(() => parseTestsFile('{}'))).toContain('не файл тестов');
    expect(
      errorMessage(() =>
        parseTestsFile(
          JSON.stringify({
            format: TEST_FILE_FORMAT,
            version: TEST_FILE_VERSION + 1,
            tests: [test],
          }),
        ),
      ),
    ).toContain('более новой версией');
  });

  it('отклоняет пустой файл и файл без тестов', () => {
    expect(errorMessage(() => parseTestsFile('  '))).toContain('Файл пуст');
    expect(errorMessage(() => parseTestsFile(envelope([])))).toContain('ни одного теста');
  });

  it('отклоняет вопрос без правильного ответа', () => {
    const broken = structuredClone(test);
    broken.questions[0].options.forEach((option) => (option.correct = false));

    const message = errorMessage(() => parseTestsFile(envelope([broken])));
    expect(message).toContain('не отмечен правильный ответ');
  });

  it('отклоняет несколько правильных ответов у одиночного вопроса', () => {
    const broken = structuredClone(test);
    broken.questions[0].options[1].correct = true;

    const message = errorMessage(() => parseTestsFile(envelope([broken])));
    expect(message).toContain('несколько правильных');
  });

  it('отклоняет вопрос с одним вариантом', () => {
    const broken = structuredClone(test);
    broken.questions[0].options = [broken.questions[0].options[0]];

    const message = errorMessage(() => parseTestsFile(envelope([broken])));
    expect(message).toContain('минимум два варианта');
  });

  it('всегда выбрасывает TestFileError', () => {
    expect(() => parseTestsFile('[]')).toThrow(TestFileError);
  });
});
