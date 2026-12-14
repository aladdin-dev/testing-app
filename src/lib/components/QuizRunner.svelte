<script lang="ts">
  import { onMount } from 'svelte';
  import type {
    AnswerMap,
    FinishReason,
    Layout,
    LeaveWarning,
    PublicQuestion,
    PublicTest,
    Violation,
  } from '../types';
  import { orderedQuestions } from '../grading';
  import { formatDuration, initials } from '../utils';
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';

  let {
    test,
    layout,
    initialAnswers = {},
    studentName,
    enforcement = true,
    deadline = null,
    leaveWarning = null,
    leaveCount = 0,
    leaveTimeoutMs = 5000,
    onFinish,
    onProgress,
    onLeave,
    onReturn,
    onDismissWarning,
  }: {
    test: PublicTest;
    layout: Layout;
    initialAnswers?: AnswerMap;
    studentName: string;
    enforcement?: boolean;
    deadline?: number | null;
    leaveWarning?: LeaveWarning | null;
    leaveCount?: number;
    leaveTimeoutMs?: number;
    onFinish: (answers: AnswerMap, reason: FinishReason, events: Violation[]) => void;
    onProgress?: (answers: AnswerMap, current: number) => void;
    onLeave?: (timestamp: number) => void;
    onReturn?: (timestamp: number) => void;
    onDismissWarning?: () => void;
  } = $props();

  type Entry = { question: PublicQuestion; optionIds: string[] };

  const questions = $derived(orderedQuestions(test, layout)) as Entry[];
  const leaveSeconds = $derived(Math.max(1, Math.round(leaveTimeoutMs / 1_000)));

  // svelte-ignore state_referenced_locally
  let answers = $state<AnswerMap>(JSON.parse(JSON.stringify(initialAnswers)) as AnswerMap);
  let current = $state(0);
  let hint = $state('');
  let acceptLocked = $state(false);
  let finishing = $state(false);
  let showFinishDialog = $state(false);
  let root = $state<HTMLElement | null>(null);
  let questionCard = $state<HTMLElement | null>(null);
  let mounted = $state(false);

  const answeredMap = $derived(questions.map((entry) => (answers[entry.question.id]?.length ?? 0) > 0));
  const answeredCount = $derived(answeredMap.filter(Boolean).length);
  const allAnswered = $derived(questions.length > 0 && answeredCount === questions.length);
  const currentEntry = $derived(questions[current] as Entry | undefined);

  let timeLeft = $state<number | null>(null);

  function optionById(question: PublicQuestion, id: string) {
    return question.options.find((option) => option.id === id);
  }

  function isSelected(question: PublicQuestion, optionId: string): boolean {
    return (answers[question.id] ?? []).includes(optionId);
  }

  function isAnswered(index: number): boolean {
    const entry = questions[index];
    return Boolean(entry && (answers[entry.question.id]?.length ?? 0) > 0);
  }

  function toggle(question: PublicQuestion, optionId: string): void {
    if (finishing) return;
    const selected = answers[question.id] ?? [];
    if (question.multiple) {
      answers[question.id] = selected.includes(optionId)
        ? selected.filter((id) => id !== optionId)
        : [...selected, optionId];
    } else {
      answers[question.id] = [optionId];
    }
    // Любое изменение ответа снова делает «Принять ответ» доступным.
    acceptLocked = false;
    hint = '';
    onProgress?.($state.snapshot(answers), current);
  }

  function goTo(index: number): void {
    if (index < 0 || index >= questions.length) return;
    current = index;
    hint = '';
  }

  function nextUnanswered(from: number): number {
    for (let step = 1; step <= questions.length; step += 1) {
      const index = (from + step) % questions.length;
      if (!isAnswered(index)) return index;
    }
    return -1;
  }

  function firstUnanswered(): number {
    return questions.findIndex((_, index) => !isAnswered(index));
  }

  function acceptAnswer(): void {
    const entry = currentEntry;
    if (!entry) return;
    if (!(answers[entry.question.id]?.length ?? 0)) {
      hint = 'Отметьте хотя бы один вариант ответа.';
      return;
    }
    const next = nextUnanswered(current);
    if (next === -1) {
      hint = 'Все вопросы отвечены. Нажмите «Закончить тест».';
      acceptLocked = true;
      return;
    }
    goTo(next);
  }

  function submit(reason: FinishReason): void {
    if (finishing) return;
    finishing = true;
    showFinishDialog = false;
    onFinish($state.snapshot(answers), reason, []);
  }

  function finishClick(): void {
    if (finishing) return;
    if (!allAnswered) {
      showFinishDialog = true;
      return;
    }
    submit('manual');
  }

  function returnToFirstUnanswered(): void {
    showFinishDialog = false;
    const index = firstUnanswered();
    if (index >= 0) goTo(index);
  }

  /* ------------------------------- таймер ------------------------------- */

  $effect(() => {
    if (!deadline) return;
    const tick = () => {
      const left = Math.max(0, deadline - Date.now());
      timeLeft = left;
      if (left <= 0 && !finishing) {
        setTimeout(() => {
          if (!finishing) submit('timeout');
        }, 0);
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  });

  /* -------------------- защита от списывания и уход --------------------- */

  onMount(() => {
    mounted = true;

    const firstUnanswered = questions.findIndex((_, index) => !isAnswered(index));
    if (firstUnanswered > 0) current = firstUnanswered;

    if (!enforcement) return;

    let away = false;
    let lock: WakeLockSentinel | null = null;

    const releaseLock = () => {
      const currentLock = lock;
      lock = null;
      if (currentLock) {
        try {
          void currentLock.release();
        } catch {
          /* ignore */
        }
      }
    };

    const keepAwake = async () => {
      if (!('wakeLock' in navigator) || document.visibilityState !== 'visible' || lock) return;
      try {
        lock = await navigator.wakeLock.request('screen');
        lock.addEventListener('release', () => {
          lock = null;
        });
      } catch {
        /* некоторые браузеры не разрешают без жеста */
      }
    };

    const notifyLeave = () => {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      const body =
        leaveCount >= 2
          ? 'Вы использовали все выходы. Если не вернётесь, тест будет аннулирован.'
          : leaveCount === 1
            ? 'Это последнее предупреждение. Следующий уход аннулирует тест.'
            : `Вы покинули тест. Вернитесь в течение ${leaveSeconds} секунд, иначе тест будет аннулирован.`;
      const options: NotificationOptions = {
        body,
        tag: 'testclass-leave',
        icon: new URL('icon.svg', document.baseURI).href,
        requireInteraction: true,
      };
      try {
        if (navigator.serviceWorker) {
          navigator.serviceWorker
            .getRegistration()
            .then((reg) => {
              if (reg) {
                void reg.showNotification('Вернитесь к тесту!', options);
              } else {
                new Notification('Вернитесь к тесту!', options);
              }
            })
            .catch(() => {
              try {
                new Notification('Вернитесь к тесту!', options);
              } catch {
                /* ignore */
              }
            });
        } else {
          new Notification('Вернитесь к тесту!', options);
        }
      } catch {
        /* уведомления недоступны */
      }
    };

    const startLeave = () => {
      if (finishing || away) return;
      away = true;
      // Время считает учитель; здесь только мгновенное событие ухода.
      onLeave?.(Date.now());
      notifyLeave();
      releaseLock();
    };

    const endLeave = () => {
      if (!away || finishing) return;
      away = false;
      onReturn?.(Date.now());
      void keepAwake();
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') startLeave();
      else endLeave();
    };

    const onBlur = () => startLeave();
    const onFocus = () => endLeave();
    const onPageHide = () => startLeave();
    const onPageShow = () => {
      if (document.visibilityState === 'visible') endLeave();
    };

    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (finishing) return;
      event.preventDefault();
      event.returnValue = '';
    };

    const block = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (target && target.closest('input, textarea')) return;
      event.preventDefault();
    };

    const element = root;
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('beforeunload', onBeforeUnload);
    element?.addEventListener('copy', block);
    element?.addEventListener('cut', block);
    element?.addEventListener('contextmenu', block);
    element?.addEventListener('selectstart', block);
    void keepAwake();
    const wakeTimer = setInterval(() => {
      if (document.visibilityState === 'visible') void keepAwake();
    }, 20_000);

    return () => {
      mounted = false;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('beforeunload', onBeforeUnload);
      element?.removeEventListener('copy', block);
      element?.removeEventListener('cut', block);
      element?.removeEventListener('contextmenu', block);
      element?.removeEventListener('selectstart', block);
      clearInterval(wakeTimer);
      releaseLock();
    };
  });
</script>

<div class="quiz" bind:this={root}>
  <header class="quiz-top">
    <div class="quiz-person">
      <div class="avatar" aria-hidden="true">{initials(studentName)}</div>
      <div class="person-info">
        <div class="person-name no-select">{studentName}</div>
        <div class="person-sub">
          <Icon name="shield" size={13} />
          <span>Защищённый режим тестирования</span>
        </div>
      </div>
    </div>

    <div class="quiz-meters">
      <div class="answered-meter">
        <span class="meter-label">Отвечено</span>
        <span class="meter-value mono">{answeredCount} / {questions.length}</span>
        <span class="meter-track"><i style="width: {(answeredCount / Math.max(1, questions.length)) * 100}%"></i></span>
      </div>
      {#if timeLeft !== null}
        <div class="timer" class:urgent={timeLeft <= 60_000} aria-label="Оставшееся время">
          <Icon name="timer" size={17} />
          <span class="mono">{formatDuration(timeLeft)}</span>
        </div>
      {/if}
    </div>
  </header>

  {#if enforcement && leaveWarning}
    <div class="leave-warning" class:last={leaveWarning.last} role="alert">
      <span class="leave-warning-icon"><Icon name="shield" size={18} /></span>
      <div class="leave-warning-body">
        <b>{leaveWarning.last ? 'Последнее предупреждение' : 'Уход зафиксирован'}</b>
        <p>{leaveWarning.message}</p>
      </div>
      {#if onDismissWarning}
        <button
          class="btn btn-ghost btn-icon btn-sm leave-warning-close"
          type="button"
          aria-label="Закрыть предупреждение"
          onclick={onDismissWarning}
        >
          <Icon name="close" size={15} />
        </button>
      {/if}
    </div>
  {/if}

  <div class="quiz-layout">
    <main class="quiz-main">
      {#if currentEntry}
        {@const entry = currentEntry}
        {@const question = entry.question}
        {#key current}
          <article class="question-card no-select" bind:this={questionCard}>
            <div class="question-meta">
              <span class="question-index">Вопрос {current + 1} из {questions.length}</span>
              {#if question.multiple}
                <span class="chip chip-teal">Несколько ответов</span>
              {:else}
                <span class="chip chip-muted">Один ответ</span>
              {/if}
            </div>

            <h2 class="question-text">{question.text}</h2>

            <div class="options" role={question.multiple ? 'group' : 'radiogroup'} aria-label="Варианты ответа">
              {#each entry.optionIds as optionId (optionId)}
                {@const option = optionById(question, optionId)}
                {#if option}
                  <label
                    class="option"
                    class:selected={isSelected(question, optionId)}
                    class:multiple={question.multiple}
                  >
                    <input
                      class="option-input"
                      type={question.multiple ? 'checkbox' : 'radio'}
                      name={`q-${question.id}`}
                      value={optionId}
                      checked={isSelected(question, optionId)}
                      onchange={() => toggle(question, optionId)}
                    />
                    <span class="option-control" aria-hidden="true">
                      {#if question.multiple}
                        <Icon name="check" size={13} strokeWidth={2.6} />
                      {:else}
                        <span class="radio-dot"></span>
                      {/if}
                    </span>
                    <span class="option-text">{option.text}</span>
                  </label>
                {/if}
              {/each}
            </div>

            {#if hint}
              <p class="option-hint" role="status">
                <Icon name="info" size={15} />
                {hint}
              </p>
            {/if}

            <div class="question-footer">
              <span class="tiny muted">
                {question.multiple
                  ? 'Можно выбрать несколько вариантов'
                  : 'Выберите один вариант ответа'}
              </span>
              <div class="footer-actions">
                <button
                  class="btn finish-button"
                  class:ready={allAnswered}
                  type="button"
                  onclick={finishClick}
                  disabled={finishing}
                >
                  {#if allAnswered}
                    <Icon name="sparkles" size={15} />
                  {/if}
                  Закончить тест
                </button>
                <button class="btn btn-primary" type="button" onclick={acceptAnswer} disabled={finishing || acceptLocked}>
                  Принять ответ
                  <Icon name="arrow-right" size={16} />
                </button>
              </div>
            </div>
          </article>
        {/key}
      {/if}
    </main>

    <aside class="palette-panel" aria-label="Навигация по вопросам">
      <div class="palette-head">
        <span class="palette-title">Вопросы</span>
        <span class="tiny muted">{answeredCount} из {questions.length}</span>
      </div>

      <div class="palette">
        {#each questions as entry, index (entry.question.id)}
          <button
            type="button"
            class="tile"
            class:answered={answeredMap[index]}
            class:active={current === index}
            aria-label={`Вопрос ${index + 1}${answeredMap[index] ? ', отвечен' : ', без ответа'}`}
            aria-current={current === index ? 'true' : undefined}
            onclick={() => goTo(index)}
          >
            {index + 1}
          </button>
        {/each}
      </div>

      <div class="palette-legend">
        <span><i class="swatch grey"></i> без ответа</span>
        <span><i class="swatch blue"></i> отвечен</span>
        <span><i class="swatch current"></i> текущий</span>
      </div>

      {#if enforcement}
        <p class="anti-cheat">
          <Icon name="shield" size={14} />
          <span>Не покидайте страницу. Уход более {leaveSeconds} секунд — тест аннулируется. Разрешено не больше двух выходов.</span>
        </p>
      {/if}
    </aside>
  </div>
</div>

<Modal
  open={showFinishDialog}
  title="Остались нерешённые вопросы"
  subtitle={`Без ответа: ${questions.length - answeredCount}. Если завершить сейчас, эти вопросы будут засчитаны как неверные.`}
  size="sm"
  onclose={() => (showFinishDialog = false)}
>
  <div class="finish-dialog-info">
    <div class="finish-icon"><Icon name="alert" size={26} /></div>
    <p>
      Вы можете вернуться к тесту — мы откроем первый нерешённый вопрос. Или завершить тест и получить оценку.
    </p>
  </div>
  {#snippet footer()}
    <button class="btn btn-secondary" type="button" onclick={returnToFirstUnanswered}>Вернуться к тесту</button>
    <button class="btn btn-danger" type="button" onclick={() => submit('manual')}>Всё равно закончить</button>
  {/snippet}
</Modal>

<style>
  .quiz {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    min-height: 100%;
  }

  .leave-warning {
    display: flex;
    align-items: flex-start;
    gap: 0.7rem;
    padding: 0.75rem 0.9rem;
    border-radius: var(--radius-md);
    background: var(--amber-soft);
    border: 1px solid #f4dfb8;
    color: var(--amber-ink);
  }

  .leave-warning.last {
    background: var(--danger-soft);
    border-color: #f3c8c8;
    color: var(--danger-ink);
  }

  .leave-warning-icon {
    display: grid;
    place-items: center;
    flex: none;
    margin-top: 0.05rem;
  }

  .leave-warning-body {
    min-width: 0;
    flex: 1;
  }

  .leave-warning-body b {
    display: block;
    font-size: 0.86rem;
  }

  .leave-warning-body p {
    margin-top: 0.15rem;
    font-size: 0.78rem;
    line-height: 1.45;
  }

  .leave-warning-close {
    flex: none;
    color: currentColor;
  }

  /* ------------------------------- верх ------------------------------- */

  .quiz-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    padding: 0.85rem 1.05rem;
    background: rgb(255 255 255 / 0.86);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-1);
    backdrop-filter: blur(10px);
  }

  .quiz-person {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
  }

  .avatar {
    width: 2.7rem;
    height: 2.7rem;
    border-radius: 13px;
    display: grid;
    place-items: center;
    background: linear-gradient(145deg, #eef0ff, #dfe3ff);
    color: var(--primary-ink);
    font-weight: 800;
    font-size: 0.95rem;
    flex: none;
  }

  .person-info {
    min-width: 0;
  }

  .person-name {
    font-weight: 750;
    font-size: 1.02rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 32vw;
  }

  .person-sub {
    display: flex;
    align-items: center;
    gap: 0.3rem;
    color: var(--teal-ink);
    font-size: 0.73rem;
    font-weight: 600;
  }

  .quiz-meters {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    flex-wrap: wrap;
  }

  .answered-meter {
    display: grid;
    grid-template-columns: auto auto;
    align-items: center;
    column-gap: 0.45rem;
    row-gap: 0.2rem;
  }

  .meter-label {
    font-size: 0.7rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    font-weight: 700;
    color: var(--muted);
  }

  .meter-value {
    font-size: 0.82rem;
    font-weight: 700;
    color: var(--ink-2);
  }

  .meter-track {
    grid-column: 1 / -1;
    height: 0.3rem;
    width: 8rem;
    border-radius: 999px;
    background: var(--surface-3);
    overflow: hidden;
  }

  .meter-track i {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, #38bdf8, #4f46e5);
    transition: width 0.35s var(--ease-out);
  }

  .timer {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.45rem 0.7rem;
    border-radius: 11px;
    background: var(--surface-2);
    border: 1px solid var(--line);
    color: var(--ink-2);
    font-size: 1.02rem;
    font-weight: 750;
    font-variant-numeric: tabular-nums;
  }

  .timer.urgent {
    background: var(--danger-soft);
    border-color: #f3c8c8;
    color: var(--danger-ink);
    animation: urgent-pulse 1.4s ease-in-out infinite;
  }

  @keyframes urgent-pulse {
    0%,
    100% {
      box-shadow: 0 0 0 0 rgb(220 38 38 / 0.25);
    }
    50% {
      box-shadow: 0 0 0 6px rgb(220 38 38 / 0.06);
    }
  }

  /* ------------------------------ сетка ------------------------------- */

  .quiz-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 19rem;
    gap: 1rem;
    align-items: start;
  }

  .quiz-main {
    min-width: 0;
  }

  .question-card {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-2);
    padding: clamp(1.15rem, 2.4vw, 2rem);
    scroll-margin-top: 5.5rem;
    animation: fade-up 0.38s var(--ease-out) both;
  }

  .question-meta {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    flex-wrap: wrap;
  }

  .question-index {
    font-size: 0.75rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: var(--primary);
  }

  .question-text {
    margin: 0.85rem 0 1.35rem;
    font-size: clamp(1.25rem, 2.4vw, 1.7rem);
    font-weight: 750;
    line-height: 1.32;
    letter-spacing: -0.02em;
  }

  .options {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .option {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 0.8rem;
    padding: 0.9rem 1rem;
    border: 1.5px solid var(--line);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    cursor: pointer;
    transition:
      border-color 0.16s var(--ease-soft),
      background 0.16s var(--ease-soft),
      box-shadow 0.16s var(--ease-soft),
      transform 0.16s var(--ease-soft);
  }

  .option:hover {
    border-color: #c3c9e9;
    background: #fbfbff;
    transform: translateY(-1px);
  }

  .option.selected {
    border-color: var(--primary-2);
    background: var(--primary-soft);
    box-shadow: 0 6px 18px -12px rgb(79 70 229 / 0.6);
  }

  .option-input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
    z-index: 1;
  }

  .option-control {
    width: 1.45rem;
    height: 1.45rem;
    margin-top: 0.1rem;
    display: grid;
    place-items: center;
    flex: none;
    border: 1.5px solid #b9c2d8;
    border-radius: 50%;
    background: #ffffff;
    color: #ffffff;
    transition:
      background 0.16s var(--ease-soft),
      border-color 0.16s var(--ease-soft);
  }

  .option.multiple .option-control {
    border-radius: 6px;
  }

  .option.selected .option-control {
    background: var(--primary);
    border-color: var(--primary);
  }

  .radio-dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: #ffffff;
    opacity: 0;
    transform: scale(0.4);
    transition:
      opacity 0.16s var(--ease-soft),
      transform 0.16s var(--ease-out);
  }

  .option.selected .radio-dot {
    opacity: 1;
    transform: scale(1);
  }

  .option.multiple .option-control :global(svg) {
    opacity: 0;
    transform: scale(0.5);
    transition:
      opacity 0.16s var(--ease-soft),
      transform 0.16s var(--ease-out);
  }

  .option.multiple.selected .option-control :global(svg) {
    opacity: 1;
    transform: scale(1);
  }

  .option:has(.option-input:focus-visible) {
    outline: 3px solid rgb(99 102 241 / 0.35);
    outline-offset: 2px;
  }

  .option-text {
    font-size: 1rem;
    line-height: 1.45;
    color: var(--ink-2);
    padding-top: 0.08rem;
  }

  .option.selected .option-text {
    color: var(--ink);
    font-weight: 600;
  }

  .option-hint {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin-top: 0.9rem;
    color: var(--amber-ink);
    font-size: 0.84rem;
    font-weight: 600;
    animation: fade-in 0.2s both;
  }

  .question-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    margin-top: 1.5rem;
    padding-top: 1rem;
    border-top: 1px dashed var(--line);
    flex-wrap: wrap;
  }

  /* ------------------------------ палитра ------------------------------ */

  .palette-panel {
    position: sticky;
    top: 5.2rem;
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
    padding: 1rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-1);
    overflow: visible;
  }

  .palette-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
  }

  .palette-title {
    font-size: 0.78rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: var(--muted);
  }

  .palette {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    /* Запас под сияние: box-shadow не должен упираться в границы контейнера. */
    padding: 0.6rem;
    margin: -0.6rem;
    overflow: visible;
  }

  .tile {
    width: 2.55rem;
    height: 2.9rem;
    border-radius: 10px;
    border: 1.5px solid #c4cddd;
    background: #d7dee9;
    color: #3f4a5f;
    font-weight: 750;
    font-size: 0.95rem;
    font-variant-numeric: tabular-nums;
    transition:
      transform 0.15s var(--ease-soft),
      background 0.2s var(--ease-soft),
      border-color 0.2s var(--ease-soft),
      color 0.2s var(--ease-soft);
  }

  .tile:hover {
    transform: translateY(-2px);
    border-color: #8f9bb5;
  }

  .tile.answered {
    background: linear-gradient(160deg, #7dd3fc, #38bdf8);
    border-color: #0ea5e9;
    color: #082f49;
  }

  .tile.active {
    border-color: #6366f1;
    color: #1e1b4b;
    background: #eef0ff;
    text-shadow:
      0 0 10px rgb(255 255 255 / 0.95),
      0 0 16px rgb(99 102 241 / 0.65);
    animation: tile-glow 2.4s ease-in-out infinite;
  }

  .tile.active.answered {
    background: linear-gradient(160deg, #7dd3fc, #38bdf8);
    color: #082f49;
    text-shadow:
      0 0 8px rgb(255 255 255 / 0.9),
      0 0 16px rgb(14 165 233 / 0.9);
  }

  @keyframes tile-glow {
    0%,
    100% {
      box-shadow:
        0 0 0 0 rgb(99 102 241 / 0.45),
        0 0 16px 0 rgb(99 102 241 / 0.35);
    }
    50% {
      box-shadow:
        0 0 0 5px rgb(99 102 241 / 0.12),
        0 0 26px 4px rgb(99 102 241 / 0.55);
    }
  }

  .palette-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 0.6rem;
    padding-top: 0.35rem;
    border-top: 1px dashed var(--line);
    font-size: 0.7rem;
    color: var(--muted);
  }

  .palette-legend span {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
  }

  .swatch {
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 3px;
    border: 1px solid #c4cddd;
    background: #d7dee9;
  }

  .swatch.blue {
    background: #38bdf8;
    border-color: #0ea5e9;
  }

  .swatch.current {
    background: #eef0ff;
    border-color: #6366f1;
    box-shadow: 0 0 6px 1px rgb(99 102 241 / 0.6);
  }

  .anti-cheat {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
    font-size: 0.7rem;
    line-height: 1.4;
    color: var(--teal-ink);
    background: var(--teal-soft);
    border-radius: 9px;
    padding: 0.55rem 0.6rem;
  }

  /* --------------------------- кнопки внизу вопроса --------------------- */

  .footer-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
  }

  .finish-button {
    background: var(--surface);
    border-color: var(--line-strong);
    color: var(--ink-2);
  }

  .finish-button.ready {
    background: linear-gradient(100deg, #4f46e5, #0f9d8f, #4f46e5);
    background-size: 200% 100%;
    border-color: transparent;
    color: #ffffff;
    animation: finish-shimmer 2.6s linear infinite;
    box-shadow: 0 12px 26px -14px rgb(79 70 229 / 0.9);
  }

  @keyframes finish-shimmer {
    0% {
      background-position: 0% 50%;
    }
    100% {
      background-position: 200% 50%;
    }
  }

  .finish-dialog-info {
    display: flex;
    gap: 0.9rem;
    align-items: flex-start;
    padding: 0.4rem 0;
  }

  .finish-dialog-info p {
    font-size: 0.92rem;
    line-height: 1.5;
    color: var(--ink-2);
  }

  .finish-icon {
    width: 3rem;
    height: 3rem;
    flex: none;
    display: grid;
    place-items: center;
    border-radius: 14px;
    background: var(--amber-soft);
    color: var(--amber);
  }

  /* ---------------------------- адаптивность --------------------------- */

  @media (max-width: 940px) {
    .quiz-layout {
      grid-template-columns: 1fr;
    }

    .palette-panel {
      position: static;
      order: -1;
    }

    .palette {
      flex-wrap: wrap;
      overflow: visible;
    }

    .person-name {
      max-width: 44vw;
    }

    .footer-actions {
      width: 100%;
    }

    .footer-actions .btn {
      flex: 1;
    }
  }

  @media (max-width: 520px) {
    .quiz-top {
      padding: 0.7rem 0.8rem;
    }

    .answered-meter {
      display: none;
    }

    .question-card {
      border-radius: 20px;
    }

    .question-text {
      font-size: 1.2rem;
    }

    .option {
      padding: 0.8rem 0.85rem;
    }

    .footer-actions {
      width: 100%;
    }

    .footer-actions .btn {
      flex: 1;
    }
  }
</style>
