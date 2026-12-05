<script lang="ts">
  import type { AnswerMap, FinishReason, GradeResult, Layout, Test } from '../types';
  import { evaluateAnswers } from '../grading';
  import { formatDateTime, gradeLabel, plural } from '../utils';
  import Icon from './Icon.svelte';

  let {
    test,
    layout = null,
    answers,
    studentName,
    result = null,
    reason = 'manual',
    finishedAt = null,
    onRepeat = null,
    onClose = null,
  }: {
    test: Test;
    layout?: Layout | null;
    answers: AnswerMap;
    studentName: string;
    result?: GradeResult | null;
    reason?: FinishReason | null;
    finishedAt?: number | null;
    onRepeat?: (() => void) | null;
    onClose?: (() => void) | null;
  } = $props();

  const evaluation = $derived(result ?? evaluateAnswers(test, answers, layout));
  const wrongCount = $derived(evaluation.total - evaluation.correctCount - evaluation.unanswered);

  const reasonLabel = $derived(
    reason === 'timeout'
      ? 'Время вышло'
      : reason === 'left'
        ? 'Тест прерван'
        : reason === 'closed'
          ? 'Завершён учителем'
          : 'Тест завершён',
  );
  const reasonTone = $derived(reason === 'left' ? 'danger' : reason === 'timeout' ? 'amber' : 'success');

  function optionTag(status: string): string {
    if (status === 'chosen-correct') return 'ваш ответ';
    if (status === 'chosen-wrong') return 'ваш ответ';
    if (status === 'correct') return 'верный';
    return '';
  }
</script>

<div class="result">
  <section class="result-hero">
    <div class="hero-glow hero-glow-1"></div>
    <div class="hero-glow hero-glow-2"></div>

    <div class="hero-main">
      <div class="hero-kicker">
        <Icon name="chart" size={15} />
        Результат тестирования
      </div>
      <h1 class="hero-name">{studentName}</h1>
      <p class="hero-test">{test.title}</p>
      <div class="hero-chips">
        <span class="chip chip-{reasonTone}">
          <span class="chip-dot"></span>
          {reasonLabel}
        </span>
        <span class="chip chip-muted">
          {evaluation.total}
          {plural(evaluation.total, 'вопрос', 'вопроса', 'вопросов')}
        </span>
        {#if finishedAt}
          <span class="chip chip-muted">{formatDateTime(finishedAt)}</span>
        {/if}
        {#if reason === 'left'}
          <span class="chip chip-danger">
            <Icon name="shield" size={13} />
            Покидал страницу теста
          </span>
        {/if}
      </div>
    </div>

    <div class="hero-score">
      <div class="score-ring grade-ring-{evaluation.grade}" style="--percent: {evaluation.percent}">
        <div class="ring-inner">
          <span class="ring-grade">{evaluation.grade}</span>
          <span class="ring-label">{gradeLabel(evaluation.grade)}</span>
          <span class="ring-percent">{evaluation.percent}% верно</span>
        </div>
      </div>
    </div>
  </section>

  <section class="stats">
    <div class="stat">
      <span class="stat-icon success"><Icon name="check-circle" size={18} /></span>
      <div>
        <span class="stat-value">{evaluation.correctCount}</span>
        <span class="stat-label">верно</span>
      </div>
    </div>
    <div class="stat">
      <span class="stat-icon danger"><Icon name="x-circle" size={18} /></span>
      <div>
        <span class="stat-value">{wrongCount}</span>
        <span class="stat-label">ошибки</span>
      </div>
    </div>
    <div class="stat">
      <span class="stat-icon muted"><Icon name="minus" size={18} /></span>
      <div>
        <span class="stat-value">{evaluation.unanswered}</span>
        <span class="stat-label">без ответа</span>
      </div>
    </div>
    <div class="stat">
      <span class="stat-icon primary"><Icon name="star" size={18} /></span>
      <div>
        <span class="stat-value">{evaluation.percent}%</span>
        <span class="stat-label">результат</span>
      </div>
    </div>
  </section>

  <section class="legend-card">
    <div class="legend">
      <span><i class="swatch chosen-correct"></i> выбран и верен</span>
      <span><i class="swatch correct"></i> верный, не выбран</span>
      <span><i class="swatch chosen-wrong"></i> выбран неверно</span>
      <span><i class="swatch neutral"></i> без ответа</span>
    </div>
  </section>

  <section class="review-section">
    <div class="review-heading">
      <h2>Разбор ответов</h2>
      <span class="muted small">В том порядке, в котором вопросы видел ученик</span>
    </div>

    <div class="review-list">
      {#each evaluation.reviews as item, index (item.questionId)}
        <article class="review-card review-{item.status}">
          <header class="review-top">
            <span class="review-number">{index + 1}</span>
            <div class="review-title">
              <span class="review-status status-{item.status}">
                {#if item.status === 'correct'}
                  <Icon name="check" size={13} /> Верно
                {:else if item.status === 'wrong'}
                  <Icon name="close" size={13} /> Неверно
                {:else}
                  <Icon name="minus" size={13} /> Без ответа
                {/if}
              </span>
              {#if item.multiple}
                <span class="chip chip-muted tiny">несколько ответов</span>
              {/if}
            </div>
          </header>

          <h3 class="review-question no-select">{item.text}</h3>

          <ul class="review-options">
            {#each item.options as option (option.id)}
              <li class="review-option ro-{option.status}">
                <span class="ro-mark">
                  {#if option.status === 'chosen-correct' || option.status === 'correct'}
                    <Icon name="check" size={12} strokeWidth={2.8} />
                  {:else if option.status === 'chosen-wrong'}
                    <Icon name="close" size={12} strokeWidth={2.8} />
                  {:else}
                    <span class="ro-dot"></span>
                  {/if}
                </span>
                <span class="ro-text">{option.text}</span>
                {#if optionTag(option.status)}
                  <span class="ro-tag">{optionTag(option.status)}</span>
                {/if}
              </li>
            {/each}
          </ul>
        </article>
      {/each}
    </div>
  </section>

  {#if onRepeat || onClose}
    <div class="result-actions">
      {#if onRepeat}
        <button class="btn btn-secondary btn-lg" type="button" onclick={onRepeat}>
          <Icon name="refresh" size={17} />
          Пройти ещё раз
        </button>
      {/if}
      {#if onClose}
        <button class="btn btn-primary btn-lg" type="button" onclick={onClose}>
          <Icon name="check" size={17} />
          Закрыть
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .result {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  /* ------------------------------- герой -------------------------------- */

  .result-hero {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1.5rem;
    flex-wrap: wrap;
    padding: clamp(1.35rem, 3vw, 2.2rem);
    border-radius: var(--radius-xl);
    background:
      linear-gradient(135deg, rgb(255 255 255 / 0.96), rgb(248 250 255 / 0.94)),
      var(--surface);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-2);
    overflow: hidden;
  }

  .hero-glow {
    position: absolute;
    border-radius: 50%;
    filter: blur(50px);
    pointer-events: none;
  }

  .hero-glow-1 {
    width: 16rem;
    height: 16rem;
    top: -8rem;
    right: 6rem;
    background: rgb(99 102 241 / 0.18);
  }

  .hero-glow-2 {
    width: 14rem;
    height: 14rem;
    bottom: -9rem;
    left: 30%;
    background: rgb(20 184 166 / 0.16);
  }

  .hero-main {
    position: relative;
    min-width: 0;
    flex: 1 1 20rem;
  }

  .hero-kicker {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.72rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.12em;
    color: var(--primary);
  }

  .hero-name {
    margin-top: 0.5rem;
    font-size: clamp(1.6rem, 3.2vw, 2.3rem);
    letter-spacing: -0.03em;
  }

  .hero-test {
    margin-top: 0.25rem;
    color: var(--ink-2);
    font-size: 1rem;
    font-weight: 550;
  }

  .hero-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 0.9rem;
  }

  .hero-score {
    position: relative;
    flex: none;
  }

  .score-ring {
    --ring-color: #6366f1;
    width: 10.5rem;
    height: 10.5rem;
    border-radius: 50%;
    background: conic-gradient(var(--ring-color) calc(var(--percent) * 1%), #e8edf5 0);
    display: grid;
    place-items: center;
    position: relative;
    box-shadow: 0 18px 36px -24px rgb(30 41 82 / 0.5);
  }

  .score-ring::after {
    content: '';
    position: absolute;
    inset: 0.65rem;
    border-radius: 50%;
    background: var(--surface);
    box-shadow: inset 0 1px 4px rgb(16 24 40 / 0.05);
  }

  .ring-inner {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    line-height: 1.1;
  }

  .ring-grade {
    font-size: 2.6rem;
    font-weight: 850;
    letter-spacing: -0.05em;
    color: var(--ink);
  }

  .ring-label {
    font-size: 0.7rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--muted);
    margin-top: 0.15rem;
  }

  .ring-percent {
    margin-top: 0.3rem;
    font-size: 0.76rem;
    font-weight: 650;
    color: var(--ink-2);
  }

  .grade-ring-5 {
    --ring-color: #22c55e;
  }

  .grade-ring-4 {
    --ring-color: #3b82f6;
  }

  .grade-ring-3 {
    --ring-color: #f59e0b;
  }

  .grade-ring-2 {
    --ring-color: #ef4444;
  }

  /* ------------------------------- статистика --------------------------- */

  .stats {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 0.7rem;
  }

  .stat {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.85rem 0.95rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-md);
  }

  .stat-icon {
    width: 2.2rem;
    height: 2.2rem;
    border-radius: 11px;
    display: grid;
    place-items: center;
    flex: none;
  }

  .stat-icon.success {
    background: var(--success-soft);
    color: var(--success);
  }

  .stat-icon.danger {
    background: var(--danger-soft);
    color: var(--danger);
  }

  .stat-icon.muted {
    background: var(--surface-3);
    color: var(--muted);
  }

  .stat-icon.primary {
    background: var(--primary-soft);
    color: var(--primary);
  }

  .stat > div {
    display: flex;
    flex-direction: column;
    line-height: 1.15;
  }

  .stat-value {
    font-size: 1.18rem;
    font-weight: 800;
    letter-spacing: -0.02em;
  }

  .stat-label {
    font-size: 0.72rem;
    color: var(--muted);
    font-weight: 600;
  }

  /* -------------------------------- легенда ----------------------------- */

  .legend-card {
    padding: 0.75rem 1rem;
    border-radius: var(--radius-md);
    border: 1px dashed var(--line-strong);
    background: var(--surface-2);
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.1rem;
    font-size: 0.75rem;
    color: var(--muted);
  }

  .legend span {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }

  .swatch {
    width: 1.05rem;
    height: 1.05rem;
    border-radius: 5px;
    border: 1px solid var(--line);
    flex: none;
  }

  .swatch.chosen-correct {
    background: linear-gradient(140deg, #4ade80, #22c55e);
    border-color: #16a34a;
  }

  .swatch.correct {
    background: #e7f9ee;
    border-color: #bfe9ce;
  }

  .swatch.chosen-wrong {
    background: #fde2e2;
    border-color: #f2b9b9;
  }

  .swatch.neutral {
    background: #ffffff;
  }

  /* ------------------------------- разбор ------------------------------- */

  .review-section {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }

  .review-heading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
    padding: 0.25rem 0.15rem;
  }

  .review-heading h2 {
    font-size: 1.12rem;
  }

  .review-list {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
  }

  .review-card {
    padding: 1rem 1.1rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-left: 4px solid var(--line-strong);
    border-radius: var(--radius-md);
  }

  .review-card.review-correct {
    border-left-color: #22c55e;
  }

  .review-card.review-wrong {
    border-left-color: #ef4444;
  }

  .review-card.review-unanswered {
    border-left-color: #cbd5e1;
  }

  .review-top {
    display: flex;
    align-items: center;
    gap: 0.55rem;
  }

  .review-number {
    width: 1.75rem;
    height: 1.75rem;
    border-radius: 8px;
    background: var(--surface-3);
    display: grid;
    place-items: center;
    font-size: 0.78rem;
    font-weight: 800;
    color: var(--ink-2);
    flex: none;
  }

  .review-title {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .review-status {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.74rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .review-status.status-correct {
    color: var(--success);
  }

  .review-status.status-wrong {
    color: var(--danger);
  }

  .review-status.status-unanswered {
    color: var(--muted);
  }

  .review-question {
    margin: 0.6rem 0 0.7rem;
    font-size: 0.98rem;
    font-weight: 650;
    line-height: 1.4;
    color: var(--ink);
  }

  .review-options {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .review-option {
    display: flex;
    align-items: flex-start;
    gap: 0.55rem;
    padding: 0.55rem 0.65rem;
    border: 1px solid var(--line);
    border-radius: 10px;
    font-size: 0.88rem;
    line-height: 1.4;
  }

  .ro-mark {
    width: 1.25rem;
    height: 1.25rem;
    border-radius: 50%;
    display: grid;
    place-items: center;
    flex: none;
    background: rgb(255 255 255 / 0.55);
    border: 1px solid rgb(16 24 40 / 0.08);
  }

  .ro-dot {
    width: 0.32rem;
    height: 0.32rem;
    border-radius: 50%;
    background: #cbd5e1;
  }

  .ro-text {
    flex: 1;
    min-width: 0;
  }

  .ro-tag {
    flex: none;
    font-size: 0.62rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    padding: 0.1rem 0.4rem;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.6);
    opacity: 0.85;
  }

  .ro-chosen-correct {
    background: linear-gradient(135deg, #4ade80, #22c55e);
    border-color: #16a34a;
    color: #052e16;
    font-weight: 600;
  }

  .ro-chosen-correct .ro-tag {
    background: rgb(255 255 255 / 0.7);
    color: #14532d;
  }

  .ro-correct {
    background: #e7f9ee;
    border-color: #bfe9ce;
    color: #166534;
  }

  .ro-correct .ro-tag {
    background: #ffffff;
    color: #15803d;
  }

  .ro-chosen-wrong {
    background: #fde2e2;
    border-color: #f2b9b9;
    color: #991b1b;
  }

  .ro-chosen-wrong .ro-tag {
    background: rgb(255 255 255 / 0.7);
    color: #b91c1c;
  }

  .ro-neutral {
    background: var(--surface-2);
    color: var(--muted);
  }

  /* -------------------------------- кнопки ------------------------------ */

  .result-actions {
    display: flex;
    justify-content: center;
    gap: 0.6rem;
    flex-wrap: wrap;
    padding-top: 0.4rem;
  }

  @media (max-width: 720px) {
    .stats {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .result-hero {
      align-items: flex-start;
    }

    .hero-score {
      margin: 0 auto;
    }

    .score-ring {
      width: 9rem;
      height: 9rem;
    }

    .ring-grade {
      font-size: 2.1rem;
    }

    .review-card {
      padding: 0.85rem;
    }
  }
</style>
