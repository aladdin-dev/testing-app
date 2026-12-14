/** Центральные типы приложения. */

export type PublicOption = {
  id: string;
  text: string;
};

export type Option = PublicOption & {
  correct: boolean;
};

export type PublicQuestion = {
  id: string;
  text: string;
  /** true — можно выбрать несколько правильных вариантов */
  multiple: boolean;
  options: PublicOption[];
};

export type Question = {
  id: string;
  text: string;
  /** true — можно выбрать несколько правильных вариантов */
  multiple: boolean;
  options: Option[];
};

/** Тест без правильных ответов — именно это получает ученик. */
export type PublicTest = {
  id: string;
  title: string;
  description?: string;
  /** Лимит времени в минутах, null — без таймера */
  timeLimitMin: number | null;
  questions: PublicQuestion[];
  createdAt: number;
  updatedAt: number;
};

export type Test = {
  id: string;
  title: string;
  description?: string;
  /** Лимит времени в минутах, null — без таймера */
  timeLimitMin: number | null;
  questions: Question[];
  createdAt: number;
  updatedAt: number;
};

/** Ответы ученика: id вопроса → id выбранных вариантов. */
export type AnswerMap = Record<string, string[]>;

/** Порядок вопросов и вариантов, который увидел конкретный ученик. */
export type Layout = {
  questions: { questionId: string; optionIds: string[] }[];
};

export type FinishReason = 'manual' | 'timeout' | 'left' | 'closed';

export type ParticipantStatus = 'testing' | 'finished' | 'disqualified' | 'left';

export type ViolationKind = 'hidden' | 'blur' | 'reload' | 'left-page' | 'closed-by-teacher';

export type Violation = {
  kind: ViolationKind;
  at: number;
  /** Сколько миллисекунд ученик отсутствовал */
  awayMs?: number;
};

export type ResultSummary = {
  percent: number;
  grade: 2 | 3 | 4 | 5;
  correctCount: number;
  total: number;
  unanswered: number;
  reason: FinishReason;
  finishedAt: number;
};

export type Participant = {
  id: string;
  token: string;
  name: string;
  status: ParticipantStatus;
  answers: AnswerMap;
  layout: Layout | null;
  current: number;
  joinedAt: number;
  startedAt: number;
  lastSeenAt: number;
  finishedAt?: number;
  result?: ResultSummary;
  violations: Violation[];
  transport: 'p2p' | 'local';
  awaySince?: number;
  /** Сколько раз ученик выходил со страницы за этот тест. */
  leaveCount?: number;
  /** Порог, действовавший на момент последнего выхода, мс. */
  leaveLimitMs?: number;
  /** Причина аннулирования; нужна для повторного входа. */
  annulReason?: LeaveAnnulReason;
};

export type LeaveAnnulReason = 'left-timeout' | 'too-many-exits' | 'left';

export type Session = {
  code: string;
  test: Test;
  createdAt: number;
  endedAt?: number;
  participants: Participant[];
};

export type SignalServer = {
  host: string;
  port: number;
  path: string;
  secure: boolean;
  key: string;
  iceServers?: string[];
};

export type Settings = {
  teacherName: string;
  /** null — стандартные серверы xfenix.ru / резервный брокер */
  signal: SignalServer | null;
  /** Сколько секунд ученик может отсутствовать за один выход. */
  leaveTimeoutSec: number;
};

export type TrackEvent = {
  type: 'focus' | 'blur' | 'hidden' | 'visible';
  at: number;
};

export type LeaveWarning = {
  violations: number;
  max: number;
  last: boolean;
  message: string;
};

export type AnnulledInfo = {
  reason: LeaveAnnulReason;
  message: string;
  violations: number;
  grade: 2;
};

/** Разбор ответа для экрана результата. */
export type OptionReviewStatus = 'chosen-correct' | 'correct' | 'chosen-wrong' | 'neutral';
export type QuestionReviewStatus = 'correct' | 'wrong' | 'unanswered';

export type ReviewOption = {
  id: string;
  text: string;
  status: OptionReviewStatus;
};

export type ReviewItem = {
  questionId: string;
  text: string;
  multiple: boolean;
  status: QuestionReviewStatus;
  options: ReviewOption[];
};

export type GradeResult = {
  percent: number;
  grade: 2 | 3 | 4 | 5;
  correctCount: number;
  total: number;
  unanswered: number;
  reviews: ReviewItem[];
};
