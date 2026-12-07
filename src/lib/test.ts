import type { PublicTest, Test } from './types';

/**
 * Убирает правильные ответы перед отправкой теста ученику.
 * Проверка ответов выполняется только на устройстве учителя.
 */
export function toPublicTest(test: Test): PublicTest {
  return {
    id: test.id,
    title: test.title,
    description: test.description,
    timeLimitMin: test.timeLimitMin,
    createdAt: test.createdAt,
    updatedAt: test.updatedAt,
    questions: test.questions.map((question) => ({
      id: question.id,
      text: question.text,
      multiple: question.multiple,
      options: question.options.map((option) => ({
        id: option.id,
        text: option.text,
      })),
    })),
  };
}
