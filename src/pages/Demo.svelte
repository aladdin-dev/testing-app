<script lang="ts">
  import { DEMO_TEST } from '../lib/demo-test';
  import { evaluateAnswers } from '../lib/grading';
  import { createLayout } from '../lib/shuffle';
  import { router } from '../lib/router.svelte';
  import type { AnswerMap, FinishReason, GradeResult, Layout } from '../lib/types';
  import QuizRunner from '../lib/components/QuizRunner.svelte';
  import ResultScreen from '../lib/components/ResultScreen.svelte';
  import TopBar from '../lib/components/TopBar.svelte';
  import Icon from '../lib/components/Icon.svelte';

  type Phase = 'intro' | 'test' | 'result';

  let phase = $state<Phase>('intro');
  let visitorName = $state('');
  let layout = $state<Layout | null>(null);
  let answers = $state<AnswerMap>({});
  let result = $state<GradeResult | null>(null);
  let reason = $state<FinishReason>('manual');
  let deadline = $state<number | null>(null);
  let finishedAt = $state<number | null>(null);
  let startedAt = 0;

  const displayName = $derived(visitorName.trim() || 'Гость');

  function start(): void {
    layout = createLayout(DEMO_TEST);
    answers = {};
    result = null;
    reason = 'manual';
    startedAt = Date.now();
    deadline = DEMO_TEST.timeLimitMin ? startedAt + DEMO_TEST.timeLimitMin * 60_000 : null;
    finishedAt = null;
    phase = 'test';
  }

  function handleFinish(finalAnswers: AnswerMap, finishReason: FinishReason): void {
    if (!layout) return;
    answers = finalAnswers;
    reason = finishReason;
    result = evaluateAnswers(DEMO_TEST, finalAnswers, layout);
    finishedAt = Date.now();
    phase = 'result';
  }

  function restart(): void {
    start();
  }

  function exitToIntro(): void {
    phase = 'intro';
    deadline = null;
  }

  const back = $derived(
    phase === 'test'
      ? { label: 'Выйти', onclick: exitToIntro }
      : phase === 'result'
        ? { label: 'На главную', href: '#/' }
        : { label: 'На главную', href: '#/' },
  );
</script>

<div class="page demo-page">
  {#if phase !== 'test'}
    <TopBar {back} chip="Демонстрация">
      {#if phase === 'result'}
        <span class="demo-live"><span class="live-dot"></span> результат не передаётся</span>
      {/if}
    </TopBar>
  {/if}

  <main class="page-main" class:demo-wide={phase === 'test'}>
    {#if phase === 'intro'}
      <section class="demo-intro reveal">
        <div class="demo-card card">
          <span class="chip chip-teal demo-chip">
            <Icon name="sparkles" size={14} />
            Демонстрационный режим
          </span>
          <h1>Попробуйте тест глазами ученика</h1>
          <p class="demo-lead">
            Так выглядит прохождение настоящего теста: вопросы, палитра, таймер и итоговая таблица.
            В демо вшит готовый тест по физике — результат никуда не отправляется.
          </p>

          <div class="demo-meta">
            <div>
              <Icon name="file-text" size={17} />
              <b>{DEMO_TEST.questions.length}</b> вопросов
            </div>
            <div>
              <Icon name="timer" size={17} />
              <b>{DEMO_TEST.timeLimitMin}</b> минут
            </div>
            <div>
              <Icon name="layers" size={17} />
              есть вопросы с несколькими ответами
            </div>
          </div>

          <label class="field demo-name">
            <span class="label">Как вас зовут? (необязательно)</span>
            <input
              class="input input-lg"
              type="text"
              bind:value={visitorName}
              maxlength="60"
              placeholder="Например, Иван Петров"
            />
            <span class="hint">Имя появится только в заголовке результата</span>
          </label>

          <button class="btn btn-primary btn-lg btn-block demo-start" type="button" onclick={start}>
            <Icon name="play" size={19} />
            Начать демонстрационный тест
          </button>

          <p class="demo-note">
            <Icon name="info" size={15} />
            Это тренажёр: ответы, оценки и действия здесь не сохраняются и не передаются учителю.
          </p>

          <div class="demo-switch">
            <span class="demo-switch-label">Перейти в приложение:</span>
            <a class="btn btn-secondary btn-sm" href="#/join">
              <Icon name="user" size={15} />
              Я ученик
            </a>
            <a class="btn btn-secondary btn-sm" href="#/admin">
              <Icon name="settings" size={15} />
              Я учитель
            </a>
          </div>
        </div>

        <aside class="demo-side">
          <div class="side-card">
            <h3>Что можно проверить</h3>
            <ul>
              <li><Icon name="check" size={14} /> перемешивание вопросов и ответов</li>
              <li><Icon name="check" size={14} /> навигацию по палитре</li>
              <li><Icon name="check" size={14} /> таймер и автозавершение</li>
              <li><Icon name="check" size={14} /> оценку и разбор ответов</li>
              <li><Icon name="check" size={14} /> предупреждение при уходе со страницы</li>
            </ul>
          </div>
          <div class="side-card side-tip">
            <span class="side-icon"><Icon name="shield" size={18} /></span>
            <p>
              В настоящем тесте учитель видит журнал учеников в реальном времени, а итог уходит на
              его устройство по WebRTC.
            </p>
          </div>
        </aside>
      </section>
    {:else if phase === 'test' && layout}
      <QuizRunner
        test={DEMO_TEST}
        layout={layout}
        initialAnswers={answers}
        studentName={displayName}
        enforcement={false}
        deadline={deadline}
        onFinish={handleFinish}
      />
    {:else if phase === 'result' && layout && result}
      <div class="demo-result">
        <div class="alert alert-info demo-result-note">
          <Icon name="info" size={17} />
          Демонстрационный результат. В настоящем тесте учитель получает оценку автоматически.
        </div>
        <ResultScreen
          test={DEMO_TEST}
          layout={layout}
          answers={answers}
          studentName={displayName}
          result={result}
          reason={reason}
          finishedAt={finishedAt}
          onRepeat={restart}
          onClose={() => router.navigate('/')}
        />
      </div>
    {/if}
  </main>
</div>

<style>
  .demo-page {
    background:
      radial-gradient(900px 400px at 10% -10%, #e6ebff, transparent 60%),
      radial-gradient(700px 360px at 100% 0%, #e2faf4, transparent 55%);
  }

  .demo-wide {
    width: min(1280px, calc(100% - 2rem));
  }

  .demo-live {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--muted);
  }

  .live-dot {
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    background: var(--teal-2);
    box-shadow: 0 0 0 3px rgb(20 184 166 / 0.15);
  }

  /* ------------------------------- интро -------------------------------- */

  .demo-intro {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 19rem;
    gap: 1rem;
    align-items: start;
    padding-top: 1.2rem;
  }

  .demo-card {
    padding: clamp(1.4rem, 3.2vw, 2.4rem);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-2);
  }

  .demo-chip {
    margin-bottom: 1rem;
  }

  .demo-card h1 {
    font-size: clamp(1.7rem, 3.5vw, 2.35rem);
    letter-spacing: -0.035em;
  }

  .demo-lead {
    margin-top: 0.6rem;
    color: var(--ink-2);
    font-size: 0.98rem;
    line-height: 1.6;
    max-width: 38rem;
  }

  .demo-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.2rem;
    margin: 1.3rem 0;
    padding: 0.85rem 0;
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
    font-size: 0.82rem;
    color: var(--muted);
  }

  .demo-meta div {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }

  .demo-meta b {
    color: var(--ink);
    font-weight: 750;
  }

  .demo-name {
    margin-bottom: 1rem;
  }

  .demo-start {
    min-height: 3.4rem;
  }

  .demo-note {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
    margin-top: 0.8rem;
    font-size: 0.78rem;
    color: var(--muted);
  }

  .demo-switch {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-wrap: wrap;
    margin-top: 1.5rem;
    padding-top: 1.2rem;
    border-top: 1px dashed var(--line-strong);
  }

  .demo-switch-label {
    font-size: 0.78rem;
    color: var(--muted);
    font-weight: 600;
    margin-right: 0.2rem;
  }

  /* -------------------------------- сайд -------------------------------- */

  .demo-side {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }

  .side-card {
    padding: 1.1rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-1);
  }

  .side-card h3 {
    font-size: 0.92rem;
    margin-bottom: 0.6rem;
  }

  .side-card ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .side-card li {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
    font-size: 0.8rem;
    color: var(--ink-2);
    line-height: 1.35;
  }

  .side-card li :global(svg) {
    color: var(--teal);
    flex: none;
    margin-top: 0.15rem;
  }

  .side-tip {
    display: flex;
    gap: 0.6rem;
    background: var(--teal-soft);
    border-color: #c8ece5;
  }

  .side-tip p {
    font-size: 0.78rem;
    line-height: 1.45;
    color: var(--teal-ink);
  }

  .side-icon {
    width: 2rem;
    height: 2rem;
    border-radius: 9px;
    background: #ffffff;
    color: var(--teal);
    display: grid;
    place-items: center;
    flex: none;
  }

  /* ------------------------------- результат ---------------------------- */

  .demo-result {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .demo-result-note {
    border-radius: 14px;
  }

  @media (max-width: 920px) {
    .demo-intro {
      grid-template-columns: 1fr;
    }

    .demo-side {
      flex-direction: row;
      flex-wrap: wrap;
    }

    .side-card {
      flex: 1 1 16rem;
    }
  }

  @media (max-width: 560px) {
    .demo-switch .btn {
      flex: 1;
    }

    .demo-switch-label {
      width: 100%;
    }
  }
</style>
