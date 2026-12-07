import type { Layout, PublicTest } from './types';

/** Перемешивание Фишера—Йетса. `random` можно подменить в тестах. */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/** Криптостойкий быстрый рандом: порядок вопросов не должен угадываться. */
export function cryptoRandom(): number {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return buffer[0] / 4294967296;
}

/**
 * Создаёт персональную раскладку теста: перемешанные вопросы и варианты.
 * Раскладка хранится у ученика, поэтому при возврате к вопросу порядок не меняется.
 */
export function createLayout(test: PublicTest, random: () => number = cryptoRandom): Layout {
  return {
    questions: shuffle(test.questions, random).map((question) => ({
      questionId: question.id,
      optionIds: shuffle(
        question.options.map((option) => option.id),
        random,
      ),
    })),
  };
}

/** Восстанавливает раскладку по названию теста (на случай битых данных). */
export function layoutFromTest(test: PublicTest): Layout {
  return {
    questions: test.questions.map((question) => ({
      questionId: question.id,
      optionIds: question.options.map((option) => option.id),
    })),
  };
}
