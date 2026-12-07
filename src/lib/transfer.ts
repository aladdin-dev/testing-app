import type { Option, Question, Test } from './types';
import { uid } from './utils';

/** Формат файла обмена тестами между учителями. */
export const TEST_FILE_FORMAT = 'testclass.tests';
export const TEST_FILE_VERSION = 1;

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_TESTS = 100;
const MAX_QUESTIONS = 500;
const MAX_OPTIONS = 50;
const MAX_TITLE = 300;
const MAX_DESCRIPTION = 5_000;
const MAX_QUESTION_TEXT = 50_000;
const MAX_OPTION_TEXT = 10_000;
const MAX_TIME_LIMIT_MIN = 1_440;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

type ExportTest = Omit<Test, 'createdAt' | 'updatedAt'> & {
  createdAt: string;
  updatedAt: string;
};

type ExportEnvelope = {
  format: typeof TEST_FILE_FORMAT;
  version: typeof TEST_FILE_VERSION;
  exportedAt: string;
  tests: ExportTest[];
};

export class TestFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TestFileError';
  }
}

function fail(message: string): never {
  throw new TestFileError(message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isoTimestamp(value: number): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function parseTimestamp(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const timestamp = Date.parse(value);
    if (Number.isFinite(timestamp)) return timestamp;
  }
  return Date.now();
}

function textValue(
  value: unknown,
  field: string,
  maxLength: number,
  context: string,
): string {
  if (typeof value !== 'string') {
    fail(`${context}: поле «${field}» должно быть строкой.`);
  }
  const text = value.trim();
  if (!text) fail(`${context}: поле «${field}» не заполнено.`);
  if (text.length > maxLength) {
    fail(`${context}: поле «${field}» слишком длинное (максимум ${maxLength} символов).`);
  }
  return text;
}

function takeId(value: unknown, prefix: string, used: Set<string>): string {
  let id = typeof value === 'string' ? value.trim() : '';
  if (!ID_PATTERN.test(id) || used.has(id)) id = uid(prefix);
  used.add(id);
  return id;
}

function parseTimeLimit(value: unknown, context: string): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    fail(`${context}: лимит времени должен быть положительным числом или null.`);
  }
  if (value > MAX_TIME_LIMIT_MIN) {
    fail(`${context}: лимит времени слишком большой (максимум ${MAX_TIME_LIMIT_MIN} минут).`);
  }
  return Math.round(value);
}

function parseOption(raw: unknown, context: string, usedIds: Set<string>): Option {
  if (!isRecord(raw)) fail(`${context}: некорректный вариант ответа.`);
  const text = textValue(raw.text, 'text', MAX_OPTION_TEXT, context);
  if (typeof raw.correct !== 'boolean') {
    fail(`${context}: у варианта должно быть поле correct: true/false.`);
  }
  return {
    id: takeId(raw.id, 'opt', usedIds),
    text,
    correct: raw.correct,
  };
}

function parseQuestion(
  raw: unknown,
  testContext: string,
  index: number,
  usedIds: Set<string>,
): Question {
  const context = `${testContext}, вопрос ${index + 1}`;
  if (!isRecord(raw)) fail(`${context}: некорректная запись вопроса.`);
  const text = textValue(raw.text, 'text', MAX_QUESTION_TEXT, context);
  if (typeof raw.multiple !== 'boolean') {
    fail(`${context}: поле multiple должно быть true/false.`);
  }
  if (!Array.isArray(raw.options)) fail(`${context}: нет списка вариантов ответа.`);
  if (raw.options.length < 2) fail(`${context}: нужно минимум два варианта ответа.`);
  if (raw.options.length > MAX_OPTIONS) {
    fail(`${context}: слишком много вариантов ответа (максимум ${MAX_OPTIONS}).`);
  }

  const optionIds = new Set<string>();
  const options = raw.options.map((option, optionIndex) =>
    parseOption(option, `${context}, вариант ${optionIndex + 1}`, optionIds),
  );
  const correctCount = options.filter((option) => option.correct).length;
  if (correctCount === 0) fail(`${context}: не отмечен правильный ответ.`);
  if (!raw.multiple && correctCount > 1) {
    fail(`${context}: для вопроса с одним ответом отмечено несколько правильных.`);
  }

  return {
    id: takeId(raw.id, 'q', usedIds),
    text,
    multiple: raw.multiple,
    options,
  };
}

function parseTest(raw: unknown, index: number): Test {
  if (!isRecord(raw)) fail(`Тест ${index + 1}: некорректная запись.`);
  const title = textValue(raw.title, 'title', MAX_TITLE, `Тест ${index + 1}`);
  const context = `Тест ${index + 1} («${title}»)`;

  const description = typeof raw.description === 'string' ? raw.description.trim() : '';
  if (description.length > MAX_DESCRIPTION) {
    fail(`${context}: описание слишком длинное (максимум ${MAX_DESCRIPTION} символов).`);
  }
  if (!Array.isArray(raw.questions)) fail(`${context}: нет списка вопросов.`);
  if (raw.questions.length === 0) fail(`${context}: нет ни одного вопроса.`);
  if (raw.questions.length > MAX_QUESTIONS) {
    fail(`${context}: слишком много вопросов (максимум ${MAX_QUESTIONS}).`);
  }

  const questionIds = new Set<string>();
  const questions = raw.questions.map((question, questionIndex) =>
    parseQuestion(question, context, questionIndex, questionIds),
  );

  return {
    // Импорт всегда создаёт копию: чужой id не может перезаписать существующий тест.
    id: uid('test'),
    title,
    description: description || undefined,
    timeLimitMin: parseTimeLimit(raw.timeLimitMin, context),
    questions,
    createdAt: parseTimestamp(raw.createdAt),
    updatedAt: Date.now(),
  };
}

function toExportTest(test: Test): ExportTest {
  return {
    id: test.id,
    title: test.title,
    description: test.description,
    timeLimitMin: test.timeLimitMin,
    createdAt: isoTimestamp(test.createdAt),
    updatedAt: isoTimestamp(test.updatedAt),
    questions: test.questions.map((question) => ({
      id: question.id,
      text: question.text,
      multiple: question.multiple,
      options: question.options.map((option) => ({
        id: option.id,
        text: option.text,
        correct: option.correct,
      })),
    })),
  };
}

export function serializeTests(tests: Test[]): string {
  const envelope: ExportEnvelope = {
    format: TEST_FILE_FORMAT,
    version: TEST_FILE_VERSION,
    exportedAt: new Date().toISOString(),
    tests: tests.map(toExportTest),
  };
  return JSON.stringify(envelope, null, 2);
}

function fileSlug(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '')
    .replace(/\s+/g, '-')
    .replace(/^[.\s-]+|[.\s-]+$/g, '')
    .slice(0, 60);
  return slug || 'test';
}

function fileName(tests: Test[]): string {
  const date = new Date().toISOString().slice(0, 10);
  if (tests.length === 1) {
    return `testclass-${fileSlug(tests[0].title)}-${date}.testclass.json`;
  }
  return `testclass-tests-${date}.testclass.json`;
}

/** Скачивает один или несколько тестов в формате обмена. */
export function downloadTests(tests: Test[]): void {
  if (tests.length === 0) fail('Нет тестов для экспорта.');
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    fail('Браузер не поддерживает скачивание файлов.');
  }

  const blob = new Blob([serializeTests(tests)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName(tests);
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

/** Читает и строго проверяет файл. При любой ошибке не импортирует ничего. */
export function parseTestsFile(rawText: string): Test[] {
  if (!rawText.trim()) fail('Файл пуст.');
  let raw: unknown;
  try {
    raw = JSON.parse(rawText.replace(/^\uFEFF/, ''));
  } catch {
    fail('Файл не является корректным JSON.');
  }
  if (!isRecord(raw)) fail('Файл не похож на файл тестов.');
  if (raw.format !== TEST_FILE_FORMAT) fail('Это не файл тестов Test-класса.');
  if (typeof raw.version !== 'number') fail('В файле не указана версия формата.');
  if (raw.version > TEST_FILE_VERSION) {
    fail('Файл создан более новой версией приложения. Обновите страницу и попробуйте снова.');
  }
  if (raw.version !== TEST_FILE_VERSION) {
    fail(`Неподдерживаемая версия файла: ${raw.version}.`);
  }
  if (!Array.isArray(raw.tests)) fail('В файле нет списка тестов.');
  if (raw.tests.length === 0) fail('В файле нет ни одного теста.');
  if (raw.tests.length > MAX_TESTS) {
    fail(`Слишком много тестов в одном файле (максимум ${MAX_TESTS}).`);
  }

  return raw.tests.map((test, index) => parseTest(test, index));
}

export async function readTestsFile(file: File): Promise<Test[]> {
  if (file.size > MAX_FILE_BYTES) {
    fail(`Файл слишком большой (максимум ${MAX_FILE_BYTES / 1024 / 1024} МБ).`);
  }
  return parseTestsFile(await file.text());
}
