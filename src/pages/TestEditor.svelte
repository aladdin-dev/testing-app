<script lang="ts">
  import { app } from '../lib/stores/app.svelte';
  import { router } from '../lib/router.svelte';
  import type { Option, Question, Test } from '../lib/types';
  import { uid, plural } from '../lib/utils';
  import TopBar from '../lib/components/TopBar.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import Modal from '../lib/components/Modal.svelte';

  let { id = null }: { id: string | null } = $props();

  function emptyOption(): Option {
    return { id: uid('opt'), text: '', correct: false };
  }

  function emptyQuestion(): Question {
    return {
      id: uid('q'),
      text: '',
      multiple: false,
      options: [emptyOption(), emptyOption()],
    };
  }

  function emptyTest(): Test {
    const now = Date.now();
    return {
      id: uid('test'),
      title: '',
      description: '',
      timeLimitMin: null,
      questions: [emptyQuestion()],
      createdAt: now,
      updatedAt: now,
    };
  }

  // svelte-ignore state_referenced_locally
  const existing = id ? app.findTest(id) : undefined;
  // svelte-ignore state_referenced_locally
  const missing = Boolean(id) && !existing;

  function buildInitialDraft(): Test {
    if (!existing) return emptyTest();
    return JSON.parse(JSON.stringify($state.snapshot(existing))) as Test;
  }

  let draft = $state<Test>(buildInitialDraft());
  const initialSnapshot = JSON.stringify($state.snapshot(draft));

  const isDirty = $derived(JSON.stringify(draft) !== initialSnapshot);
  let leaveDialog = $state(false);

  const errors = $derived.by(() => {
    const list: string[] = [];
    if (!draft.title.trim()) list.push('Укажите название теста');
    if (
      draft.timeLimitMin !== null &&
      (!Number.isFinite(draft.timeLimitMin) || draft.timeLimitMin < 1 || draft.timeLimitMin > 240)
    ) {
      list.push('Время теста должно быть от 1 до 240 минут');
    }
    if (draft.questions.length === 0) list.push('Добавьте хотя бы один вопрос');
    draft.questions.forEach((question, index) => {
      if (!question.text.trim()) list.push(`Вопрос ${index + 1}: заполните текст вопроса`);
      if (question.options.length < 2) list.push(`Вопрос ${index + 1}: нужно минимум два варианта`);
      if (question.options.some((option) => !option.text.trim())) {
        list.push(`Вопрос ${index + 1}: заполните все варианты ответа`);
      }
      const correct = question.options.filter((option) => option.correct);
      if (correct.length === 0) list.push(`Вопрос ${index + 1}: отметьте правильный ответ`);
      if (!question.multiple && correct.length > 1) {
        list.push(`Вопрос ${index + 1}: для одного ответа отметьте только один вариант`);
      }
    });
    return list;
  });

  const valid = $derived(errors.length === 0);

  function questionError(question: Question, index: number): string | null {
    if (!question.text.trim()) return 'Заполните текст вопроса';
    if (question.options.length < 2) return 'Нужно минимум два варианта ответа';
    if (question.options.some((option) => !option.text.trim())) return 'Заполните все варианты ответа';
    const correct = question.options.filter((option) => option.correct);
    if (correct.length === 0) return 'Отметьте правильный ответ';
    if (!question.multiple && correct.length > 1) return 'Для одного ответа можно отметить только один вариант';
    return null;
  }

  const timerEnabled = $derived(draft.timeLimitMin !== null);

  function toggleTimer(enabled: boolean): void {
    draft.timeLimitMin = enabled ? (draft.timeLimitMin ?? 30) : null;
  }

  function addQuestion(): void {
    draft.questions.push(emptyQuestion());
  }

  function removeQuestion(index: number): void {
    if (draft.questions.length <= 1) {
      app.showToast('В тесте должен остаться хотя бы один вопрос', 'info');
      return;
    }
    draft.questions.splice(index, 1);
  }

  function moveQuestion(index: number, delta: number): void {
    const target = index + delta;
    if (target < 0 || target >= draft.questions.length) return;
    const [item] = draft.questions.splice(index, 1);
    draft.questions.splice(target, 0, item);
  }

  function addOption(question: Question): void {
    question.options.push(emptyOption());
  }

  function removeOption(question: Question, index: number): void {
    if (question.options.length <= 2) {
      app.showToast('В вопросе должно остаться минимум два варианта', 'info');
      return;
    }
    question.options.splice(index, 1);
  }

  function setSingleCorrect(question: Question, optionId: string): void {
    for (const option of question.options) option.correct = option.id === optionId;
  }

  function toggleMultiple(question: Question): void {
    question.multiple = !question.multiple;
    if (!question.multiple) {
      const first = question.options.find((option) => option.correct);
      for (const option of question.options) {
        option.correct = first ? option.id === first.id : false;
      }
    }
  }

  function save(): void {
    if (!valid) {
      app.showToast(errors[0] ?? 'Проверьте заполнение теста', 'error');
      return;
    }
    const clean = JSON.parse(JSON.stringify($state.snapshot(draft))) as Test;
    clean.title = draft.title.trim();
    clean.description = draft.description?.trim() || '';
    clean.timeLimitMin = draft.timeLimitMin === null ? null : Math.round(draft.timeLimitMin);
    app.saveTest(clean);
    app.showToast(id ? 'Изменения сохранены' : 'Тест создан', 'success');
    router.navigate('/admin');
  }

  function tryLeave(): void {
    if (isDirty) {
      leaveDialog = true;
      return;
    }
    router.navigate('/admin');
  }

  function handleBeforeUnload(event: BeforeUnloadEvent): void {
    if (!isDirty) return;
    event.preventDefault();
    event.returnValue = '';
  }
</script>

<svelte:window onbeforeunload={handleBeforeUnload} />

{#if missing}
  <div class="page">
    <TopBar back={{ label: 'К тестам', href: '#/admin' }} chip="Конструктор" />
    <main class="page-main narrow">
      <div class="card card-pad center missing">
        <span class="missing-icon"><Icon name="alert" size={24} /></span>
        <h1>Тест не найден</h1>
        <p class="muted">Возможно, он был удалён или сохранён в другом браузере.</p>
        <a class="btn btn-primary" href="#/admin">Вернуться к тестам</a>
      </div>
    </main>
  </div>
{:else}
  <div class="page">
    <TopBar back={{ label: 'К тестам', onclick: tryLeave }} chip={id ? 'Редактирование' : 'Новый тест'}>
      <button class="btn btn-ghost btn-sm" type="button" onclick={tryLeave}>Отмена</button>
      <button class="btn btn-primary btn-sm" type="button" onclick={save} disabled={!valid}>
        <Icon name="check" size={16} />
        Сохранить
      </button>
    </TopBar>

    <main class="page-main editor">
      <header class="editor-header">
        <div>
          <h1>{id ? 'Редактирование теста' : 'Новый тест'}</h1>
          <p class="muted">
            Вопросы и варианты ответов появятся у каждого ученика в случайном порядке.
          </p>
        </div>
        <span class="chip chip-primary">
          <Icon name="layers" size={13} />
          {draft.questions.length}
          {plural(draft.questions.length, 'вопрос', 'вопроса', 'вопросов')}
        </span>
      </header>

      <section class="card card-pad basics">
        <h2 class="section-title">
          <Icon name="file-text" size={18} />
          Основное
        </h2>

        <label class="field">
          <span class="label">Название теста</span>
          <input
            class="input input-lg"
            bind:value={draft.title}
            maxlength="120"
            placeholder="Например, Электричество и магнетизм — 8 класс"
          />
        </label>
        {#if !draft.title.trim()}
          <span class="field-error">Название обязательно</span>
        {/if}

        <label class="field">
          <span class="label">Описание <span class="muted tiny">(необязательно)</span></span>
          <input
            class="input"
            bind:value={draft.description}
            maxlength="160"
            placeholder="Короткая подпись для учеников и списка тестов"
          />
        </label>

        <div class="timer-row">
          <label class="switch">
            <input
              type="checkbox"
              checked={timerEnabled}
              onchange={(event) => toggleTimer(event.currentTarget.checked)}
            />
            <span class="switch-track"></span>
            <span class="timer-label">
              <b>Тест с таймером</b>
              <span class="muted tiny">общее время на прохождение</span>
            </span>
          </label>

          {#if timerEnabled}
            <div class="timer-input">
              <input
                class="input"
                type="number"
                min="1"
                max="240"
                aria-label="Время на тест, минут"
                bind:value={draft.timeLimitMin}
              />
              <span class="muted">минут</span>
            </div>
          {:else}
            <span class="chip chip-muted">Без ограничения времени</span>
          {/if}
        </div>
        {#if timerEnabled && (draft.timeLimitMin === null || draft.timeLimitMin < 1 || draft.timeLimitMin > 240)}
          <p class="field-error">Укажите время от 1 до 240 минут</p>
        {/if}
      </section>

      <section class="questions">
        <div class="questions-head">
          <h2 class="section-title">
            <Icon name="layers" size={18} />
            Вопросы
          </h2>
          <span class="muted small">Правильные ответы отмечайте слева от варианта</span>
        </div>

        {#each draft.questions as question, qIndex (question.id)}
          {@const error = questionError(question, qIndex)}
          <article class="question-editor" class:has-error={Boolean(error)}>
            <header class="question-head">
              <span class="question-badge">{qIndex + 1}</span>
              <div class="question-head-text">
                <span class="question-label">Вопрос {qIndex + 1}</span>
                <span class="question-type">{question.multiple ? 'несколько ответов' : 'один ответ'}</span>
              </div>
              <div class="question-controls">
                <button
                  class="btn btn-ghost btn-icon btn-sm"
                  type="button"
                  aria-label="Переместить вопрос выше"
                  disabled={qIndex === 0}
                  onclick={() => moveQuestion(qIndex, -1)}
                >
                  <Icon name="arrow-up" size={15} />
                </button>
                <button
                  class="btn btn-ghost btn-icon btn-sm"
                  type="button"
                  aria-label="Переместить вопрос ниже"
                  disabled={qIndex === draft.questions.length - 1}
                  onclick={() => moveQuestion(qIndex, 1)}
                >
                  <Icon name="arrow-down" size={15} />
                </button>
                <button
                  class="btn btn-ghost btn-icon btn-sm delete-question"
                  type="button"
                  aria-label="Удалить вопрос"
                  onclick={() => removeQuestion(qIndex)}
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </header>

            <textarea
              class="textarea question-textarea"
              bind:value={question.text}
              rows="2"
              maxlength="600"
              placeholder="Текст вопроса"
            ></textarea>

            <div class="question-options">
              <div class="options-head">
                <span class="options-label">
                  <Icon name="check-circle" size={14} />
                  Варианты ответа
                </span>
                <label class="switch small-switch">
                  <input
                    type="checkbox"
                    checked={question.multiple}
                    onchange={() => toggleMultiple(question)}
                  />
                  <span class="switch-track"></span>
                  <span>Несколько правильных</span>
                </label>
              </div>

              {#each question.options as option, oIndex (option.id)}
                <div class="option-editor" class:correct={option.correct}>
                  <label class="correct-pick" title="Отметить как правильный">
                    <input
                      type={question.multiple ? 'checkbox' : 'radio'}
                      name={`correct-${question.id}`}
                      aria-label={`Правильный ответ: ${option.text.trim() || `вариант ${oIndex + 1}`}`}
                      checked={option.correct}
                      onchange={() => (question.multiple ? (option.correct = !option.correct) : setSingleCorrect(question, option.id))}
                    />
                    <span class="correct-pick-box">
                      <Icon name="check" size={12} strokeWidth={2.8} />
                    </span>
                  </label>
                  <input
                    class="option-input"
                    aria-label={`Вариант ${oIndex + 1}`}
                    bind:value={option.text}
                    maxlength="400"
                    placeholder={`Вариант ${oIndex + 1}`}
                  />
                  <button
                    class="btn btn-ghost btn-icon btn-sm remove-option"
                    type="button"
                    aria-label="Удалить вариант"
                    onclick={() => removeOption(question, oIndex)}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              {/each}

              <button class="btn btn-ghost btn-sm add-option" type="button" onclick={() => addOption(question)}>
                <Icon name="plus" size={15} />
                Добавить вариант
              </button>
            </div>

            {#if error}
              <p class="question-error">
                <Icon name="alert" size={14} />
                {error}
              </p>
            {/if}
          </article>
        {/each}

        <button class="add-question" type="button" onclick={addQuestion}>
          <span class="add-question-icon"><Icon name="plus" size={20} /></span>
          <span>
            <b>Добавить вопрос</b>
            <span class="muted tiny">Текст, варианты и правильные ответы</span>
          </span>
        </button>
      </section>

      <div class="editor-bar">
        <div class="editor-bar-info">
          {#if valid}
            <span class="chip chip-success"><Icon name="check" size={13} /> Готов к сохранению</span>
          {:else}
            <span class="chip chip-amber">
              <Icon name="alert" size={13} />
              {errors.length}
              {plural(errors.length, 'замечание', 'замечания', 'замечаний')}
            </span>
          {/if}
          <span class="muted tiny">
            {draft.questions.length}
            {plural(draft.questions.length, 'вопрос', 'вопроса', 'вопросов')} · таймер:
            {timerEnabled ? `${draft.timeLimitMin} мин` : 'нет'}
          </span>
        </div>
        <div class="editor-bar-actions">
          <button class="btn btn-ghost" type="button" onclick={tryLeave}>Отмена</button>
          <button class="btn btn-primary" type="button" onclick={save} disabled={!valid}>
            <Icon name="check" size={17} />
            {id ? 'Сохранить изменения' : 'Сохранить тест'}
          </button>
        </div>
      </div>
    </main>
  </div>
{/if}

<Modal
  open={leaveDialog}
  title="Выйти без сохранения?"
  size="sm"
  onclose={() => (leaveDialog = false)}
>
  <p class="leave-text">Изменения в тесте не сохранены. Если выйти сейчас, они пропадут.</p>
  {#snippet footer()}
    <button class="btn btn-secondary" type="button" onclick={() => (leaveDialog = false)}>Остаться</button>
    <button class="btn btn-danger" type="button" onclick={() => router.navigate('/admin')}>Выйти</button>
  {/snippet}
</Modal>

<style>
  .editor {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .editor-header {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    margin-bottom: 0.2rem;
  }

  .editor-header h1 {
    font-size: clamp(1.7rem, 3vw, 2.1rem);
    letter-spacing: -0.035em;
  }

  .editor-header p {
    margin-top: 0.3rem;
    font-size: 0.87rem;
  }

  .basics {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .timer-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    padding: 0.85rem 0.95rem;
    border-radius: 12px;
    background: var(--surface-2);
    border: 1px solid var(--line);
  }

  .timer-label {
    display: flex;
    flex-direction: column;
    line-height: 1.25;
  }

  .timer-label b {
    font-size: 0.88rem;
  }

  .timer-input {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .timer-input .input {
    width: 5.5rem;
    text-align: center;
    font-weight: 700;
  }

  .questions {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
  }

  .questions-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.5rem;
    flex-wrap: wrap;
    padding: 0 0.15rem;
  }

  .question-editor {
    padding: 1rem 1.1rem 1.1rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-1);
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    transition: border-color 0.2s var(--ease-soft);
  }

  .question-editor.has-error {
    border-color: #f0c2c2;
  }

  .question-head {
    display: flex;
    align-items: center;
    gap: 0.6rem;
  }

  .question-badge {
    width: 2rem;
    height: 2rem;
    border-radius: 9px;
    background: var(--primary-soft);
    color: var(--primary-ink);
    display: grid;
    place-items: center;
    font-weight: 800;
    font-size: 0.85rem;
    flex: none;
  }

  .question-head-text {
    display: flex;
    flex-direction: column;
    line-height: 1.2;
    flex: 1;
    min-width: 0;
  }

  .question-label {
    font-size: 0.78rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--muted);
  }

  .question-type {
    font-size: 0.72rem;
    color: var(--muted-2);
  }

  .question-controls {
    display: flex;
    gap: 0.15rem;
  }

  .question-controls .btn {
    color: var(--muted);
  }

  .question-controls .btn:hover:not(:disabled) {
    color: var(--ink);
    background: var(--surface-3);
  }

  .delete-question:hover:not(:disabled) {
    color: var(--danger) !important;
    background: var(--danger-soft) !important;
  }

  .question-textarea {
    min-height: 4rem;
    font-weight: 550;
  }

  .question-options {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding: 0.75rem;
    background: var(--surface-2);
    border: 1px solid var(--line);
    border-radius: 12px;
  }

  .options-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.6rem;
    flex-wrap: wrap;
    padding-bottom: 0.15rem;
  }

  .options-label {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.72rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: var(--muted);
  }

  .small-switch {
    font-size: 0.74rem;
    color: var(--ink-2);
    gap: 0.45rem;
  }

  .small-switch .switch-track {
    width: 2.15rem;
    height: 1.25rem;
  }

  .small-switch .switch-track::after {
    width: 0.95rem;
    height: 0.95rem;
    top: 0.14rem;
    left: 0.14rem;
  }

  .small-switch input:checked + .switch-track::after {
    transform: translateX(0.9rem);
  }

  .option-editor {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.3rem 0.35rem 0.3rem 0.45rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 10px;
    transition:
      border-color 0.15s var(--ease-soft),
      background 0.15s var(--ease-soft);
  }

  .option-editor.correct {
    border-color: #a9e3bd;
    background: #f7fdf9;
  }

  .correct-pick {
    display: grid;
    place-items: center;
    cursor: pointer;
    flex: none;
  }

  .correct-pick input {
    position: absolute;
    opacity: 0;
    width: 1px;
    height: 1px;
  }

  .correct-pick-box {
    width: 1.35rem;
    height: 1.35rem;
    border-radius: 6px;
    border: 1.5px solid #c2cbd9;
    background: #ffffff;
    display: grid;
    place-items: center;
    color: transparent;
    transition:
      background 0.15s var(--ease-soft),
      border-color 0.15s var(--ease-soft),
      color 0.15s var(--ease-soft);
  }

  .correct-pick input[type='radio'] + .correct-pick-box {
    border-radius: 50%;
  }

  .correct-pick input:checked + .correct-pick-box {
    background: #16a34a;
    border-color: #16a34a;
    color: #ffffff;
  }

  .correct-pick input:focus-visible + .correct-pick-box {
    outline: 3px solid rgb(22 163 74 / 0.3);
    outline-offset: 2px;
  }

  .option-input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    outline: none;
    font-size: 0.9rem;
    padding: 0.35rem 0.2rem;
  }

  .remove-option {
    color: var(--muted-2);
  }

  .remove-option:hover {
    color: var(--danger);
    background: var(--danger-soft);
  }

  .add-option {
    align-self: flex-start;
    color: var(--primary);
    margin-top: 0.1rem;
  }

  .question-error {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--danger);
  }

  .add-question {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    width: 100%;
    padding: 0.9rem 1rem;
    border: 1.5px dashed var(--line-strong);
    border-radius: var(--radius-lg);
    background: rgb(255 255 255 / 0.5);
    text-align: left;
    color: var(--ink-2);
    transition:
      border-color 0.2s var(--ease-soft),
      background 0.2s var(--ease-soft);
  }

  .add-question:hover {
    border-color: var(--primary-2);
    background: var(--surface);
  }

  .add-question-icon {
    width: 2.4rem;
    height: 2.4rem;
    border-radius: 11px;
    background: var(--primary-soft);
    color: var(--primary);
    display: grid;
    place-items: center;
    flex: none;
  }

  .add-question b {
    display: block;
    font-size: 0.9rem;
  }

  .add-question span span {
    display: block;
  }

  .editor-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    padding: 0.75rem 0.85rem 0.75rem 1rem;
    margin-top: 0.4rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 16px;
    box-shadow: var(--shadow-1);
  }

  .editor-bar-info {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
  }

  .editor-bar-actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .leave-text {
    font-size: 0.9rem;
    color: var(--ink-2);
    line-height: 1.5;
    padding: 0.2rem 0 0.6rem;
  }

  .missing {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    max-width: 30rem;
    margin: 3rem auto;
  }

  .missing-icon {
    width: 3.4rem;
    height: 3.4rem;
    border-radius: 15px;
    background: var(--amber-soft);
    color: var(--amber);
    display: grid;
    place-items: center;
  }

  .missing h1 {
    font-size: 1.5rem;
  }

  .missing .btn {
    margin-top: 0.7rem;
  }

  @media (max-width: 640px) {
    .option-editor {
      padding-right: 0.2rem;
    }

    .editor-bar {
      bottom: 0.4rem;
    }

    .editor-bar-actions {
      width: 100%;
    }

    .editor-bar-actions .btn-primary {
      flex: 1;
    }
  }
</style>
