<script lang="ts">
  import { app, type StudentAggregate, type StudentAttempt } from '../lib/stores/app.svelte';
  import { router } from '../lib/router.svelte';
  import type { Participant, Session, Test } from '../lib/types';
  import { evaluateAnswers } from '../lib/grading';
  import { formatDateTime, initials, plural, statusLabel } from '../lib/utils';
  import { downloadTests, readTestsFile, TestFileError } from '../lib/transfer';
  import {
    MAX_LEAVE_TIMEOUT_SEC,
    MIN_LEAVE_TIMEOUT_SEC,
    normalizeLeaveTimeoutSec,
  } from '../lib/leave';
  import TopBar from '../lib/components/TopBar.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import Modal from '../lib/components/Modal.svelte';
  import ResultScreen from '../lib/components/ResultScreen.svelte';

  let { tab = 'tests' }: { tab: 'tests' | 'students' } = $props();

  type Dialog =
    | { kind: 'delete-test'; test: Test }
    | { kind: 'start-test'; test: Test }
    | { kind: 'clear-history' }
    | null;

  type ResultView = {
    session: Session;
    participant: Participant;
    name: string;
  };

  let search = $state('');
  let dialog = $state<Dialog>(null);
  let studentDetail = $state<StudentAggregate | null>(null);
  let resultView = $state<ResultView | null>(null);
  let settingsOpen = $state(false);
  let fileInput = $state<HTMLInputElement | null>(null);
  let importing = $state(false);
  let importError = $state<string | null>(null);

  let signalEnabled = $state(false);
  let signalHost = $state('');
  let signalPort = $state(443);
  let signalPath = $state('/');
  let signalKey = $state('peerjs');
  let signalSecure = $state(true);
  let leaveTimeoutSec = $state(5);

  const tests = $derived(app.tests);
  const students = $derived(app.students());
  const attemptsTotal = $derived(students.reduce((sum, student) => sum + student.attempts.length, 0));
  const filteredStudents = $derived(
    search.trim()
      ? students.filter((student) => student.name.toLowerCase().includes(search.trim().toLowerCase()))
      : students,
  );
  const resumable = $derived(app.resumableSession() ?? null);
  const resumableStudents = $derived(
    resumable
      ? resumable.participants.filter(
          (participant) => participant.status === 'testing' || participant.status === 'left',
        ).length
      : 0,
  );

  function requestStart(test: Test): void {
    const active = app.resumableSession();
    if (active) {
      const waiting = active.participants.filter(
        (participant) => participant.status === 'testing' || participant.status === 'left',
      ).length;
      app.showToast(
        `Сначала вернитесь в комнату ${active.code}: в ней ещё ${waiting} ${plural(waiting, 'ученик', 'ученика', 'учеников')}`,
        'error',
      );
      router.navigate(`/room/${active.code}`);
      return;
    }
    dialog = { kind: 'start-test', test };
  }

  function triggerImport(): void {
    if (importing) return;
    fileInput?.click();
  }

  async function handleFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file || importing) return;

    importing = true;
    try {
      const imported = await readTestsFile(file);
      app.importTests(imported);
      const questions = imported.reduce((sum, item) => sum + item.questions.length, 0);
      app.showToast(
        `Импортировано: ${imported.length} ${plural(imported.length, 'тест', 'теста', 'тестов')} · ${questions} ${plural(questions, 'вопрос', 'вопроса', 'вопросов')}`,
        'success',
      );
      if (imported.length === 1) {
        router.navigate(`/admin/edit/${imported[0].id}`);
      } else {
        router.navigate('/admin');
      }
    } catch (error) {
      importError =
        error instanceof TestFileError
          ? error.message
          : 'Не удалось импортировать файл. Проверьте его и свободное место в браузере.';
    } finally {
      importing = false;
    }
  }

  function exportOne(test: Test): void {
    try {
      downloadTests([test]);
    } catch (error) {
      app.showToast(error instanceof Error ? error.message : 'Не удалось скачать файл', 'error');
    }
  }

  function exportAll(): void {
    if (tests.length === 0) {
      app.showToast('Нет тестов для экспорта', 'info');
      return;
    }
    try {
      downloadTests(tests);
      app.showToast(
        `Скачано: ${tests.length} ${plural(tests.length, 'тест', 'теста', 'тестов')}`,
        'success',
      );
    } catch (error) {
      app.showToast(error instanceof Error ? error.message : 'Не удалось скачать файл', 'error');
    }
  }

  function openSettings(): void {
    const signal = app.settings.signal;
    signalEnabled = Boolean(signal);
    signalHost = signal?.host ?? '';
    signalPort = signal?.port ?? 443;
    signalPath = signal?.path ?? '/';
    signalKey = signal?.key ?? 'peerjs';
    signalSecure = signal?.secure ?? true;
    leaveTimeoutSec = app.settings.leaveTimeoutSec;
    settingsOpen = true;
  }

  function saveSettings(): void {
    const timeout = Number(leaveTimeoutSec);
    if (
      !Number.isFinite(timeout) ||
      timeout < MIN_LEAVE_TIMEOUT_SEC ||
      timeout > MAX_LEAVE_TIMEOUT_SEC
    ) {
      app.showToast(
        `Порог ухода должен быть от ${MIN_LEAVE_TIMEOUT_SEC} до ${MAX_LEAVE_TIMEOUT_SEC} секунд`,
        'error',
      );
      return;
    }
    if (signalEnabled) {
      if (!signalHost.trim()) {
        app.showToast('Укажите адрес сервера сигнализации', 'error');
        return;
      }
      if (!Number.isFinite(signalPort) || signalPort < 1 || signalPort > 65535) {
        app.showToast('Порт должен быть от 1 до 65535', 'error');
        return;
      }
    }
    app.saveSettings({
      ...app.settings,
      leaveTimeoutSec: normalizeLeaveTimeoutSec(timeout),
      signal: signalEnabled
        ? {
            host: signalHost.trim(),
            port: Math.round(signalPort),
            path: signalPath.trim() || '/',
            key: signalKey.trim() || 'peerjs',
            secure: signalSecure,
          }
        : null,
    });
    settingsOpen = false;
    app.showToast(
      `Настройки сохранены · порог ухода ${normalizeLeaveTimeoutSec(timeout)} с`,
      'success',
    );
  }

  function confirmAction(): void {
    const current = dialog;
    dialog = null;
    if (!current) return;

    if (current.kind === 'delete-test') {
      app.deleteTest(current.test.id);
      app.showToast('Тест удалён', 'success');
      return;
    }

    if (current.kind === 'start-test') {
      if (current.test.questions.length === 0) {
        app.showToast('В тесте нет вопросов', 'error');
        return;
      }
      const active = app.resumableSession();
      if (active) {
        app.showToast(`Сначала завершите комнату ${active.code}`, 'error');
        router.navigate(`/room/${active.code}`);
        return;
      }
      const session = app.createSession(current.test);
      router.navigate(`/room/${session.code}`);
      return;
    }

    if (current.kind === 'clear-history') {
      app.clearHistory();
      app.showToast('История учеников очищена', 'success');
    }
  }

  function findParticipant(session: Session, name: string, at: number): Participant | null {
    const key = name.toLowerCase();
    return (
      session.participants.find(
        (participant) =>
          participant.name.toLowerCase() === key &&
          participant.result &&
          Math.abs((participant.finishedAt ?? 0) - at) < 5000,
      ) ?? null
    );
  }

  function openAttempt(attempt: StudentAttempt, name: string): boolean {
    const session = app.findSession(attempt.sessionCode);
    if (!session) return false;
    const participant = findParticipant(session, name, attempt.at);
    if (!participant) return false;
    studentDetail = null;
    resultView = { session, participant, name: participant.name };
    return true;
  }

  function openLatest(student: StudentAggregate): void {
    const latest = student.attempts.find((attempt) => attempt.grade !== null);
    if (!latest) {
      app.showToast('У этого ученика пока нет завершённых тестов', 'info');
      return;
    }
    if (!openAttempt(latest, student.name)) {
      app.showToast('Не удалось найти сохранённый результат', 'error');
    }
  }

  function attemptHasResult(attempt: StudentAttempt): boolean {
    const session = app.findSession(attempt.sessionCode);
    if (!session) return false;
    return Boolean(findParticipant(session, studentDetail?.name ?? '', attempt.at));
  }

  const dialogTitle = $derived(
    dialog?.kind === 'delete-test'
      ? 'Удалить тест?'
      : dialog?.kind === 'start-test'
        ? 'Начать тест?'
        : dialog?.kind === 'clear-history'
          ? 'Очистить историю?'
          : '',
  );
</script>

<div class="page">
  <TopBar back={{ label: 'Главная', href: '#/' }} chip="Учитель">
    <a class="btn btn-ghost btn-sm" href="#/demo">
      <Icon name="sparkles" size={15} />
      <span class="hide-sm">Демо</span>
    </a>
    <button class="btn btn-secondary btn-sm btn-icon" type="button" aria-label="Настройки" onclick={openSettings}>
      <Icon name="settings" size={16} />
    </button>
    <a class="btn btn-primary btn-sm" href="#/admin/new">
      <Icon name="plus" size={16} />
      <span class="hide-sm">Создать тест</span>
    </a>
  </TopBar>

  <input
    class="import-input"
    type="file"
    accept=".json,.testclass.json,application/json"
    aria-hidden="true"
    tabindex="-1"
    bind:this={fileInput}
    onchange={handleFile}
  />

  <main class="page-main">
    <header class="admin-header">
      <div class="admin-title">
        <h1>Панель учителя</h1>
        <p class="muted">
          Тесты и результаты хранятся в этом браузере. Ученики подключаются напрямую по коду комнаты.
        </p>
      </div>
      <div class="admin-stats">
        <div class="admin-stat">
          <span class="admin-stat-icon primary"><Icon name="file-text" size={18} /></span>
          <div>
            <b>{tests.length}</b>
            <span>{plural(tests.length, 'тест', 'теста', 'тестов')}</span>
          </div>
        </div>
        <div class="admin-stat">
          <span class="admin-stat-icon teal"><Icon name="users" size={18} /></span>
          <div>
            <b>{students.length}</b>
            <span>{plural(students.length, 'ученик', 'ученика', 'учеников')}</span>
          </div>
        </div>
        <div class="admin-stat">
          <span class="admin-stat-icon amber"><Icon name="chart" size={18} /></span>
          <div>
            <b>{attemptsTotal}</b>
            <span>{plural(attemptsTotal, 'попытка', 'попытки', 'попыток')}</span>
          </div>
        </div>
      </div>
    </header>

    {#if resumable}
      <a class="room-banner" href={`#/room/${resumable.code}`}>
        <span class="room-banner-icon"><Icon name="wifi" size={18} /></span>
        <div class="room-banner-text">
          <b>Вернуться в комнату {resumable.code}</b>
          <span>
            {resumable.test.title} · {resumableStudents}
            {plural(resumableStudents, 'ученик ждёт', 'ученика ждут', 'учеников ждут')}
            · доступна 1 час
          </span>
        </div>
        <span class="btn btn-primary btn-sm">Вернуться в комнату</span>
      </a>
    {/if}

    <nav class="admin-tabs" aria-label="Разделы панели">
      <a class:active={tab === 'tests'} href="#/admin">
        <Icon name="file-text" size={16} />
        Тесты
        <span class="tab-count">{tests.length}</span>
      </a>
      <a class:active={tab === 'students'} href="#/admin/students">
        <Icon name="users" size={16} />
        Ученики
        <span class="tab-count">{students.length}</span>
      </a>
    </nav>

    {#if tab === 'tests'}
      <div class="tests-toolbar">
        <p class="tests-hint">
          Обмен тестами: файл <span class="mono">.testclass.json</span> содержит вопросы и ответы.
        </p>
        <div class="tests-toolbar-actions">
          <button
            class="btn btn-secondary btn-sm"
            type="button"
            onclick={triggerImport}
            disabled={importing}
          >
            <Icon name="upload" size={15} />
            {importing ? 'Импорт…' : 'Импорт'}
          </button>
          <button
            class="btn btn-secondary btn-sm"
            type="button"
            onclick={exportAll}
            disabled={tests.length === 0}
          >
            <Icon name="download" size={15} />
            Экспортировать все
          </button>
        </div>
      </div>
    {/if}

    {#if tab === 'tests'}
      {#if tests.length === 0}
        <div class="empty card">
          <div class="empty-icon"><Icon name="file-text" size={28} /></div>
          <h2>Пока нет тестов</h2>
          <p class="muted">
            Соберите первый тест: добавьте вопросы, варианты ответов и отметьте правильные.
            Можно задать общее время на прохождение.
          </p>
          <a class="btn btn-primary btn-lg" href="#/admin/new">
            <Icon name="plus" size={18} />
            Создать первый тест
          </a>
        </div>
      {:else}
        <div class="tests-grid">
          {#each tests as test, index (test.id)}
            <article class="test-card reveal" style="animation-delay: {Math.min(index, 6) * 35}ms">
              <div class="test-card-head">
                <span class="test-icon"><Icon name="file-text" size={20} /></span>
                <div class="test-title-block">
                  <h3>{test.title}</h3>
                  <p class="test-desc">{test.description || 'Без описания'}</p>
                </div>
              </div>

              <div class="test-chips">
                <span class="chip chip-muted">
                  <Icon name="layers" size={13} />
                  {test.questions.length}
                  {plural(test.questions.length, 'вопрос', 'вопроса', 'вопросов')}
                </span>
                {#if test.timeLimitMin}
                  <span class="chip chip-amber">
                    <Icon name="timer" size={13} />
                    {test.timeLimitMin} мин
                  </span>
                {:else}
                  <span class="chip chip-muted">
                    <Icon name="clock" size={13} />
                    без таймера
                  </span>
                {/if}
              </div>

              <p class="test-updated">Изменён {formatDateTime(test.updatedAt)}</p>

              <div class="test-actions">
                <button
                  class="btn btn-primary btn-sm"
                  type="button"
                  onclick={() => requestStart(test)}
                >
                  <Icon name="play" size={15} />
                  Начать тест
                </button>
                <a class="btn btn-secondary btn-sm" href={`#/admin/edit/${test.id}`}>
                  <Icon name="edit" size={15} />
                  Изменить
                </a>
                <button
                  class="btn btn-ghost btn-icon btn-sm"
                  type="button"
                  aria-label={`Скачать тест «${test.title}»`}
                  title="Скачать тест в файл"
                  onclick={() => exportOne(test)}
                >
                  <Icon name="download" size={16} />
                </button>
                <button
                  class="btn btn-ghost btn-icon btn-sm delete-button"
                  type="button"
                  aria-label={`Удалить тест «${test.title}»`}
                  onclick={() => (dialog = { kind: 'delete-test', test })}
                >
                  <Icon name="trash" size={16} />
                </button>
              </div>
            </article>
          {/each}
        </div>
      {/if}
    {:else}
      {#if students.length === 0}
        <div class="empty card">
          <div class="empty-icon"><Icon name="users" size={28} /></div>
          <h2>Учеников пока нет</h2>
          <p class="muted">
            Запустите тест и поделитесь кодом комнаты. Ученики появятся здесь после первых
            подключений и прохождений.
          </p>
          <a class="btn btn-primary" href="#/admin">К тестам</a>
        </div>
      {:else}
        <div class="students-card card">
          <div class="students-toolbar">
            <label class="search-box">
              <Icon name="search" size={16} />
              <input type="search" placeholder="Найти ученика по имени" bind:value={search} />
            </label>
            <span class="muted small">{filteredStudents.length} из {students.length}</span>
          </div>

          {#if filteredStudents.length === 0}
            <div class="students-empty">
              <Icon name="search" size={22} />
              <p>Никого не нашли. Попробуйте другое имя.</p>
            </div>
          {:else}
            <div class="student-list">
              {#each filteredStudents as student (student.key)}
                <button class="student-row" type="button" onclick={() => (studentDetail = student)}>
                  <span class="student-avatar">{initials(student.name)}</span>
                  <span class="student-main">
                    <b>{student.name}</b>
                    <span class="student-sub">
                      {student.attempts.length}
                      {plural(student.attempts.length, 'попытка', 'попытки', 'попыток')} · {student.lastTestTitle}
                    </span>
                  </span>
                  <span class="student-avg">
                    <span class="tiny muted">средний</span>
                    <b>{student.averagePercent ?? '—'}{student.averagePercent !== null ? '%' : ''}</b>
                  </span>
                  <span class="student-date">{formatDateTime(student.lastAt)}</span>
                  <span
                    class="pill-grade grade-{student.lastGrade ?? 'empty'}"
                    title="Последняя оценка"
                  >
                    {student.lastGrade ?? '—'}
                  </span>
                  <span class="student-chevron"><Icon name="chevron-down" size={16} /></span>
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
    {/if}
  </main>
</div>

<Modal
  open={dialog !== null}
  title={dialogTitle}
  size="sm"
  onclose={() => (dialog = null)}
>
  {#if dialog?.kind === 'delete-test'}
    <div class="dialog-body">
      <span class="dialog-icon danger"><Icon name="trash" size={22} /></span>
      <p>
        Тест <b>«{dialog.test.title}»</b> будет удалён с этого устройства. Уже сохранённые
        результаты проведённых тестов останутся в истории.
      </p>
    </div>
  {:else if dialog?.kind === 'start-test'}
    <div class="dialog-body">
      <span class="dialog-icon primary"><Icon name="play" size={22} /></span>
      <p>
        Откроется комната с кодом доступа. Ученики введут код или откроют ссылку и сразу
        получат тест <b>«{dialog.test.title}»</b>.
      </p>
      <ul class="dialog-list">
        <li>
          <Icon name="layers" size={14} />
          {dialog.test.questions.length}
          {plural(dialog.test.questions.length, 'вопрос', 'вопроса', 'вопросов')}
        </li>
        <li>
          <Icon name="timer" size={14} />
          {dialog.test.timeLimitMin ? `${dialog.test.timeLimitMin} минут` : 'без ограничения времени'}
        </li>
      </ul>
      <p class="hint">
        Держите эту вкладку открытой: ученики подключаются напрямую к вашему устройству.
      </p>
    </div>
  {:else if dialog?.kind === 'clear-history'}
    <div class="dialog-body">
      <span class="dialog-icon danger"><Icon name="trash" size={22} /></span>
      <p>История проведённых тестов и список учеников будут удалены. Тесты останутся на месте.</p>
    </div>
  {/if}

  {#snippet footer()}
    <button class="btn btn-secondary" type="button" onclick={() => (dialog = null)}>Отмена</button>
    <button
      class="btn {dialog?.kind === 'start-test' ? 'btn-primary' : 'btn-danger'}"
      type="button"
      onclick={confirmAction}
    >
      {#if dialog?.kind === 'start-test'}
        <Icon name="play" size={15} />
        Начать тест
      {:else}
        Удалить
      {/if}
    </button>
  {/snippet}
</Modal>

<Modal
  open={Boolean(studentDetail)}
  title={studentDetail?.name ?? 'Ученик'}
  subtitle="История попыток на этом устройстве"
  size="md"
  onclose={() => (studentDetail = null)}
>
  {#if studentDetail}
    {@const student = studentDetail}
    <div class="student-summary">
      <div class="summary-item">
        <span class="summary-value">{studentDetail.attempts.length}</span>
        <span class="summary-label">
          {plural(studentDetail.attempts.length, 'попытка', 'попытки', 'попыток')}
        </span>
      </div>
      <div class="summary-item">
        <span class="summary-value">{studentDetail.averagePercent ?? '—'}%</span>
        <span class="summary-label">средний результат</span>
      </div>
      <div class="summary-item">
        <span class="summary-value">{studentDetail.lastGrade ?? '—'}</span>
        <span class="summary-label">последняя оценка</span>
      </div>
    </div>

    <ul class="attempt-list">
      {#each studentDetail.attempts as attempt (attempt.sessionCode + attempt.at)}
        <li class="attempt">
          <div class="attempt-main">
            <b>{attempt.testTitle}</b>
            <span class="muted tiny">
              {formatDateTime(attempt.at)} · {statusLabel(attempt.status)}
            </span>
          </div>
          <span class="attempt-percent">{attempt.percent !== null ? `${attempt.percent}%` : '—'}</span>
          <span class="pill-grade grade-{attempt.grade ?? 'empty'}">{attempt.grade ?? '—'}</span>
          {#if attemptHasResult(attempt)}
            <button
              class="btn btn-secondary btn-sm"
              type="button"
              onclick={() => openAttempt(attempt, student.name)}
            >
              Результат
            </button>
          {:else}
            <span class="tiny muted">нет разбора</span>
          {/if}
        </li>
      {/each}
    </ul>

    {#if student.lastGrade !== null}
      <button class="btn btn-primary btn-block" type="button" onclick={() => openLatest(student)}>
        <Icon name="eye" size={16} />
        Посмотреть последний результат
      </button>
    {/if}
  {/if}

  {#snippet footer()}
    <button class="btn btn-secondary" type="button" onclick={() => (studentDetail = null)}>Закрыть</button>
  {/snippet}
</Modal>

<Modal
  open={Boolean(resultView)}
  title="Результат ученика"
  subtitle={resultView ? `${resultView.name} · ${resultView.session.test.title}` : ''}
  size="xl"
  onclose={() => (resultView = null)}
>
  {#if resultView}
    {@const evaluation = evaluateAnswers(
      resultView.session.test,
      resultView.participant.answers,
      resultView.participant.layout,
    )}
    <ResultScreen
      testTitle={resultView.session.test.title}
      studentName={resultView.participant.name}
      result={evaluation}
      reason={resultView.participant.result?.reason ?? 'manual'}
      finishedAt={resultView.participant.finishedAt ?? null}
    />
  {/if}

  {#snippet footer()}
    <button class="btn btn-primary" type="button" onclick={() => (resultView = null)}>Закрыть</button>
  {/snippet}
</Modal>

<Modal
  open={settingsOpen}
  title="Настройки"
  subtitle="Сигнализация, контроль уходов и локальные данные"
  size="md"
  onclose={() => (settingsOpen = false)}
>
  <div class="settings">
    <section class="settings-section">
      <h3>Сервер сигнализации</h3>
      <p class="hint">
        По умолчанию используется PeerJS-сервер xfenix.ru (облако PeerJS исключено:
        в российских сетях оно отдаёт 403). Для школы можно поднять свой PeerServer
        (<span class="mono">npx peerjs --port 9000 --path /</span>) и указать его здесь.
        Адрес автоматически попадёт в ссылку для учеников.
      </p>

      <label class="switch settings-switch">
        <input type="checkbox" bind:checked={signalEnabled} />
        <span class="switch-track"></span>
        <span>Использовать свой сервер</span>
      </label>

      {#if signalEnabled}
        <div class="settings-grid">
          <label class="field">
            <span class="label">Хост</span>
            <input class="input" bind:value={signalHost} placeholder="peer.example.ru" />
          </label>
          <label class="field">
            <span class="label">Порт</span>
            <input class="input" type="number" min="1" max="65535" bind:value={signalPort} />
          </label>
          <label class="field">
            <span class="label">Путь</span>
            <input class="input" bind:value={signalPath} placeholder="/" />
          </label>
          <label class="field">
            <span class="label">Ключ</span>
            <input class="input" bind:value={signalKey} placeholder="peerjs" />
          </label>
        </div>
        <label class="checkbox">
          <input type="checkbox" bind:checked={signalSecure} />
          <span>Использовать HTTPS/WSS</span>
        </label>
      {/if}
    </section>

    <hr class="divider" />

    <section class="settings-section">
      <h3>Контроль уходов</h3>
      <p class="hint">
        Сколько секунд ученик может отсутствовать за один выход. Если он не вернётся за это
        время, тест аннулируется. Всего допускается два выхода; третий аннулирует тест.
      </p>
      <label class="field">
        <span class="label">Порог на один выход, секунд</span>
        <input
          class="input"
          type="number"
          min={MIN_LEAVE_TIMEOUT_SEC}
          max={MAX_LEAVE_TIMEOUT_SEC}
          step="1"
          bind:value={leaveTimeoutSec}
        />
      </label>
      <p class="hint">
        По умолчанию 5 секунд. Допустимо от {MIN_LEAVE_TIMEOUT_SEC} до {MAX_LEAVE_TIMEOUT_SEC}.
        Порог фиксируется в момент выхода ученика.
      </p>
    </section>

    <hr class="divider" />

    <section class="settings-section">
      <h3>Локальные данные</h3>
      <p class="hint">
        Тесты, результаты и список учеников хранятся в localStorage этого браузера. Очистка
        истории не затрагивает сами тесты.
      </p>
      <button
        class="btn btn-danger btn-sm"
        type="button"
        onclick={() => {
          settingsOpen = false;
          dialog = { kind: 'clear-history' };
        }}
      >
        <Icon name="trash" size={15} />
        Очистить историю учеников
      </button>
    </section>
  </div>

  {#snippet footer()}
    <button class="btn btn-secondary" type="button" onclick={() => (settingsOpen = false)}>Отмена</button>
    <button class="btn btn-primary" type="button" onclick={saveSettings}>
      <Icon name="check" size={15} />
      Сохранить
    </button>
  {/snippet}
</Modal>

<Modal
  open={Boolean(importError)}
  title="Не удалось импортировать"
  size="sm"
  onclose={() => (importError = null)}
>
  <div class="dialog-body">
    <span class="dialog-icon danger"><Icon name="upload" size={22} /></span>
    <p>{importError}</p>
  </div>
  {#snippet footer()}
    <button class="btn btn-primary" type="button" onclick={() => (importError = null)}>Понятно</button>
  {/snippet}
</Modal>

<style>
  .hide-sm {
    display: inline;
  }

  .import-input {
    display: none;
  }

  /* ------------------------------- заголовок ---------------------------- */

  .admin-header {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1.5rem;
    flex-wrap: wrap;
    margin: 0.4rem 0 1.2rem;
  }

  .admin-title h1 {
    font-size: clamp(1.7rem, 3vw, 2.2rem);
    letter-spacing: -0.035em;
  }

  .admin-title p {
    margin-top: 0.35rem;
    max-width: 38rem;
    font-size: 0.88rem;
  }

  .admin-stats {
    display: flex;
    gap: 0.55rem;
    flex-wrap: wrap;
  }

  .admin-stat {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.55rem 0.8rem;
    background: rgb(255 255 255 / 0.75);
    border: 1px solid var(--line);
    border-radius: 12px;
    backdrop-filter: blur(8px);
  }

  .admin-stat-icon {
    width: 2rem;
    height: 2rem;
    border-radius: 9px;
    display: grid;
    place-items: center;
  }

  .admin-stat-icon.primary {
    background: var(--primary-soft);
    color: var(--primary);
  }

  .admin-stat-icon.teal {
    background: var(--teal-soft);
    color: var(--teal);
  }

  .admin-stat-icon.amber {
    background: var(--amber-soft);
    color: var(--amber);
  }

  .admin-stat div {
    display: flex;
    flex-direction: column;
    line-height: 1.1;
  }

  .admin-stat b {
    font-size: 1rem;
    font-weight: 800;
  }

  .admin-stat span {
    font-size: 0.66rem;
    color: var(--muted);
    font-weight: 600;
  }

  /* ------------------------------- баннер ------------------------------- */

  .room-banner {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    padding: 0.8rem 1rem;
    margin-bottom: 1rem;
    border-radius: var(--radius-md);
    background: linear-gradient(100deg, #eef0ff, #ecfdf5);
    border: 1px solid #d5d9ff;
    color: var(--ink);
    text-decoration: none;
  }

  .room-banner:hover {
    text-decoration: none;
    border-color: #b9c0ff;
  }

  .room-banner-icon {
    width: 2.2rem;
    height: 2.2rem;
    border-radius: 10px;
    background: #ffffff;
    color: var(--primary);
    display: grid;
    place-items: center;
    flex: none;
  }

  .room-banner-text {
    display: flex;
    flex-direction: column;
    line-height: 1.3;
    flex: 1;
    min-width: 0;
  }

  .room-banner-text b {
    font-size: 0.88rem;
  }

  .room-banner-text span {
    font-size: 0.76rem;
    color: var(--muted);
  }

  /* -------------------------------- табы -------------------------------- */

  .admin-tabs {
    display: inline-flex;
    gap: 0.25rem;
    padding: 0.25rem;
    margin-bottom: 1.2rem;
    background: rgb(255 255 255 / 0.7);
    border: 1px solid var(--line);
    border-radius: 13px;
    backdrop-filter: blur(8px);
  }

  .admin-tabs a {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.5rem 0.85rem;
    border-radius: 10px;
    color: var(--muted);
    font-size: 0.86rem;
    font-weight: 650;
    text-decoration: none;
  }

  .admin-tabs a:hover {
    color: var(--ink);
    background: var(--surface-2);
  }

  .admin-tabs a.active {
    background: var(--surface);
    color: var(--primary-ink);
    box-shadow: var(--shadow-1);
  }

  .tab-count {
    min-width: 1.25rem;
    height: 1.25rem;
    padding: 0 0.3rem;
    display: inline-grid;
    place-items: center;
    border-radius: 999px;
    background: var(--surface-3);
    font-size: 0.68rem;
    font-weight: 750;
    color: var(--muted);
  }

  .admin-tabs a.active .tab-count {
    background: var(--primary-soft);
    color: var(--primary);
  }

  /* -------------------------------- тесты ------------------------------- */

  .tests-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    flex-wrap: wrap;
    margin: 0.2rem 0 1rem;
  }

  .tests-hint {
    max-width: 38rem;
    font-size: 0.76rem;
    line-height: 1.45;
    color: var(--muted);
  }

  .tests-toolbar-actions {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    flex-wrap: wrap;
  }

  .tests-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.9rem;
  }

  .test-card {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
    padding: 1.15rem;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-1);
    transition:
      box-shadow 0.2s var(--ease-soft),
      transform 0.2s var(--ease-soft),
      border-color 0.2s var(--ease-soft);
  }

  .test-card:hover {
    transform: translateY(-2px);
    border-color: #d8def0;
    box-shadow: var(--shadow-2);
  }

  .test-card-head {
    display: flex;
    align-items: flex-start;
    gap: 0.7rem;
    min-width: 0;
  }

  .test-icon {
    width: 2.6rem;
    height: 2.6rem;
    border-radius: 12px;
    background: linear-gradient(145deg, #eef0ff, #e2e7ff);
    color: var(--primary);
    display: grid;
    place-items: center;
    flex: none;
  }

  .test-title-block {
    min-width: 0;
  }

  .test-title-block h3 {
    font-size: 1.02rem;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .test-desc {
    margin-top: 0.15rem;
    font-size: 0.78rem;
    color: var(--muted);
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .test-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
  }

  .test-updated {
    font-size: 0.72rem;
    color: var(--muted-2);
  }

  .test-actions {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    flex-wrap: wrap;
    margin-top: auto;
    padding-top: 0.35rem;
  }

  .test-actions .btn-primary {
    flex: 1;
  }

  .delete-button {
    margin-left: auto;
    color: var(--muted);
  }

  .delete-button:hover {
    color: var(--danger);
    background: var(--danger-soft);
  }

  /* -------------------------------- пусто ------------------------------- */

  .empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 0.5rem;
    padding: 2.6rem 1.5rem;
    border-style: dashed;
    background: rgb(255 255 255 / 0.6);
  }

  .empty-icon {
    width: 3.6rem;
    height: 3.6rem;
    border-radius: 16px;
    background: var(--primary-soft);
    color: var(--primary);
    display: grid;
    place-items: center;
    margin-bottom: 0.3rem;
  }

  .empty h2 {
    font-size: 1.25rem;
  }

  .empty p {
    max-width: 30rem;
    font-size: 0.87rem;
    line-height: 1.55;
  }

  .empty .btn {
    margin-top: 0.6rem;
  }

  /* ------------------------------- ученики ------------------------------ */

  .students-card {
    overflow: hidden;
  }

  .students-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.9rem 1rem;
    border-bottom: 1px solid var(--line);
    background: var(--surface-2);
  }

  .search-box {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.45rem 0.7rem;
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    background: var(--surface);
    color: var(--muted);
    width: min(20rem, 100%);
  }

  .search-box input {
    border: 0;
    outline: none;
    background: transparent;
    width: 100%;
    font-size: 0.86rem;
    color: var(--ink);
  }

  .student-list {
    display: flex;
    flex-direction: column;
  }

  .student-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    border: 0;
    border-bottom: 1px solid var(--line);
    background: var(--surface);
    text-align: left;
    transition: background 0.15s var(--ease-soft);
  }

  .student-row:last-child {
    border-bottom: 0;
  }

  .student-row:hover {
    background: var(--surface-2);
  }

  .student-avatar {
    width: 2.4rem;
    height: 2.4rem;
    border-radius: 11px;
    background: var(--primary-soft);
    color: var(--primary-ink);
    display: grid;
    place-items: center;
    font-size: 0.78rem;
    font-weight: 800;
    flex: none;
  }

  .student-main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1;
    line-height: 1.3;
  }

  .student-main b {
    font-size: 0.9rem;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .student-sub {
    font-size: 0.72rem;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .student-avg {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    line-height: 1.2;
    min-width: 4.5rem;
  }

  .student-avg b {
    font-size: 0.9rem;
    font-weight: 750;
  }

  .student-date {
    font-size: 0.72rem;
    color: var(--muted);
    min-width: 6.5rem;
    text-align: right;
  }

  .student-chevron {
    color: var(--muted-2);
    display: grid;
    place-items: center;
  }

  .students-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.4rem;
    padding: 2.5rem;
    color: var(--muted);
    font-size: 0.88rem;
  }

  /* ----------------------------- модалки ------------------------------- */

  .dialog-body {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    padding: 0.3rem 0 0.5rem;
  }

  .dialog-body p {
    font-size: 0.9rem;
    line-height: 1.55;
    color: var(--ink-2);
  }

  .dialog-icon {
    width: 3rem;
    height: 3rem;
    border-radius: 14px;
    display: grid;
    place-items: center;
  }

  .dialog-icon.primary {
    background: var(--primary-soft);
    color: var(--primary);
  }

  .dialog-icon.danger {
    background: var(--danger-soft);
    color: var(--danger);
  }

  .dialog-list {
    list-style: none;
    margin: 0;
    padding: 0.7rem 0.8rem;
    border-radius: 10px;
    background: var(--surface-2);
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .dialog-list li {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    font-size: 0.82rem;
    color: var(--ink-2);
  }

  .student-summary {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 0.5rem;
    padding: 0.2rem 0 0.9rem;
  }

  .summary-item {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.1rem;
    padding: 0.7rem 0.4rem;
    background: var(--surface-2);
    border: 1px solid var(--line);
    border-radius: 11px;
    text-align: center;
  }

  .summary-value {
    font-size: 1.2rem;
    font-weight: 800;
    letter-spacing: -0.02em;
  }

  .summary-label {
    font-size: 0.68rem;
    color: var(--muted);
    font-weight: 600;
  }

  .attempt-list {
    list-style: none;
    margin: 0 0 0.9rem;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
  }

  .attempt {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.65rem 0.75rem;
    border: 1px solid var(--line);
    border-radius: 11px;
    background: var(--surface-2);
  }

  .attempt-main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1;
    line-height: 1.3;
  }

  .attempt-main b {
    font-size: 0.84rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .attempt-percent {
    font-size: 0.82rem;
    font-weight: 750;
    color: var(--ink-2);
    min-width: 2.6rem;
    text-align: right;
  }

  /* ------------------------------ настройки ----------------------------- */

  .settings {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding: 0.2rem 0 0.5rem;
  }

  .settings-section h3 {
    font-size: 0.98rem;
    margin-bottom: 0.3rem;
  }

  .settings-section .hint {
    margin-bottom: 0.7rem;
  }

  .settings-switch {
    margin-bottom: 0.7rem;
    font-size: 0.88rem;
    font-weight: 600;
    color: var(--ink-2);
  }

  .settings-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.6rem;
    margin-bottom: 0.6rem;
  }

  /* ------------------------------ адаптив ------------------------------ */

  @media (max-width: 900px) {
    .tests-grid {
      grid-template-columns: 1fr;
    }

    .admin-header {
      align-items: flex-start;
    }
  }

  @media (max-width: 640px) {
    .student-date,
    .student-chevron {
      display: none;
    }

    .student-avg {
      min-width: auto;
    }

    .room-banner .btn {
      display: none;
    }

    .settings-grid {
      grid-template-columns: 1fr;
    }

    .hide-sm {
      display: none;
    }
  }
</style>
