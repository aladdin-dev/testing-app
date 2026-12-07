import type {
  AnswerMap,
  GradeResult,
  Layout,
  Option,
  OptionReviewStatus,
  PublicTest,
  Question,
  QuestionReviewStatus,
  ReviewItem,
  Test,
} from './types';

/** Границы оценок по проценту правильных ответов. */
export const GRADE_THRESHOLDS = {
  five: 85,
  four: 70,
  three: 50,
} as const;

export function gradeFromPercent(percent: number): 2 | 3 | 4 | 5 {
  if (percent >= GRADE_THRESHOLDS.five) return 5;
  if (percent >= GRADE_THRESHOLDS.four) return 4;
  if (percent >= GRADE_THRESHOLDS.three) return 3;
  return 2;
}

/** Вопросы в том порядке, в котором их видел ученик. */
export function orderedQuestions<T extends PublicTest>(
  test: T,
  layout?: Layout | null,
): { question: T['questions'][number]; optionIds: string[] }[] {
  const byId = new Map<string, T['questions'][number]>(
    test.questions.map((question) => [question.id, question]),
  );
  const seen = new Set<string>();
  const result: { question: T['questions'][number]; optionIds: string[] }[] = [];

  for (const entry of layout?.questions ?? []) {
    const question = byId.get(entry.questionId);
    if (!question || seen.has(question.id)) continue;
    seen.add(question.id);
    const known = new Set(question.options.map((option) => option.id));
    const optionIds = entry.optionIds.filter((id) => known.has(id));
    // Если в раскладке потерялись варианты — добиваем в исходном порядке.
    for (const option of question.options) {
      if (!optionIds.includes(option.id)) optionIds.push(option.id);
    }
    result.push({ question, optionIds });
  }

  for (const question of test.questions) {
    if (!seen.has(question.id)) {
      result.push({ question, optionIds: question.options.map((option) => option.id) });
    }
  }
  return result;
}

function selectedIds(question: Question, answers: AnswerMap): string[] {
  const allowed = new Set(question.options.map((option) => option.id));
  const raw = answers?.[question.id];
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((id) => typeof id === 'string' && allowed.has(id)))];
}

export function isAnswerCorrect(question: Question, selected: string[], correct: string[]): boolean {
  if (selected.length === 0) return false;
  if (selected.length !== correct.length) return false;
  const set = new Set(selected);
  return correct.every((id) => set.has(id));
}

export function questionStatus(question: Question, selected: string[], correct: string[]): QuestionReviewStatus {
  if (selected.length === 0) return 'unanswered';
  return isAnswerCorrect(question, selected, correct) ? 'correct' : 'wrong';
}

function optionStatus(option: Option, selected: Set<string>): OptionReviewStatus {
  const chosen = selected.has(option.id);
  if (option.correct) return chosen ? 'chosen-correct' : 'correct';
  return chosen ? 'chosen-wrong' : 'neutral';
}

export function buildReview(test: Test, answers: AnswerMap, layout?: Layout | null): ReviewItem[] {
  return orderedQuestions(test, layout).map(({ question, optionIds }) => {
    const selected = selectedIds(question, answers);
    const selectedSet = new Set(selected);
    const correct = question.options.filter((option) => option.correct).map((option) => option.id);
    const optionsById = new Map(question.options.map((option) => [option.id, option]));
    const options = optionIds
      .map((id) => optionsById.get(id))
      .filter((option): option is Option => Boolean(option))
      .map((option) => ({
        id: option.id,
        text: option.text,
        status: optionStatus(option, selectedSet),
      }));

    return {
      questionId: question.id,
      text: question.text,
      multiple: question.multiple,
      status: questionStatus(question, selected, correct),
      options,
    } satisfies ReviewItem;
  });
}

/** Подсчёт процента и оценки. Один неверный вариант в мультивыборе делает вопрос неверным. */
export function evaluateAnswers(test: Test, answers: AnswerMap, layout?: Layout | null): GradeResult {
  const reviews = buildReview(test, answers, layout);
  const total = reviews.length;
  const correctCount = reviews.filter((item) => item.status === 'correct').length;
  const unanswered = reviews.filter((item) => item.status === 'unanswered').length;
  const percent = total === 0 ? 0 : Math.round((correctCount / total) * 100);
  return {
    percent,
    grade: gradeFromPercent(percent),
    correctCount,
    total,
    unanswered,
    reviews,
  };
}

/** Количество полностью отвеченных вопросов (для прогресса в журнале). */
export function countAnswered(test: Test, answers: AnswerMap): number {
  return test.questions.filter((question) => selectedIds(question, answers).length > 0).length;
}
