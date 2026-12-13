<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { StudentSession } from '../lib/stores/student.svelte';
  import { router } from '../lib/router.svelte';
  import { app } from '../lib/stores/app.svelte';
  import { decodeSignal } from '../lib/invite';
  import { serverKeyOf, serverLabel } from '../lib/p2p/signaling';
  import { isValidRoomCode, normalizeRoomCode } from '../lib/utils';
  import {
    INSTALL_AVAILABLE_EVENT,
    clearInstallPrompt,
    getInstallPrompt,
    isStandalone,
  } from '../lib/pwa';
  import TopBar from '../lib/components/TopBar.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import QuizRunner from '../lib/components/QuizRunner.svelte';
  import ResultScreen from '../lib/components/ResultScreen.svelte';

  let { code = '' }: { code: string } = $props();

  const signalFromLink = decodeSignal(router.query.get('s'));

  let holder = $state<{ session: StudentSession | null }>({ session: null });
  const session = $derived(holder.session);

  // svelte-ignore state_referenced_locally
  let codeInput = $state(code);
  let firstName = $state('');
  let lastName = $state('');
  let rulesAccepted = $state(false);
  let localError = $state('');
  let permission = $state<NotificationPermission | 'unsupported'>('default');
  let canInstall = $state(false);
  let standalone = $state(false);

  // svelte-ignore state_referenced_locally
  if (code) {
    holder.session = new StudentSession(code, signalFromLink);
  }

  onMount(() => {
    permission = 'Notification' in window ? Notification.permission : 'unsupported';

    const syncInstall = () => {
      canInstall = Boolean(getInstallPrompt());
      standalone = isStandalone();
    };
    syncInstall();
    window.addEventListener(INSTALL_AVAILABLE_EVENT, syncInstall);
    const onInstalled = () => {
      standalone = true;
      canInstall = false;
    };
    window.addEventListener('appinstalled', onInstalled);

    return () => {
      window.removeEventListener(INSTALL_AVAILABLE_EVENT, syncInstall);
      window.removeEventListener('appinstalled', onInstalled);
      holder.session?.destroy();
    };
  });

  async function installApp(): Promise<void> {
    const prompt = getInstallPrompt();
    if (!prompt) return;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === 'accepted') clearInstallPrompt();
    canInstall = Boolean(getInstallPrompt());
  }

  onDestroy(() => router.clearGuard());

  $effect(() => {
    const current = holder.session;
    const active = Boolean(
      current && (current.phase === 'testing' || current.phase === 'reconnecting'),
    );
    if (!active) {
      router.clearGuard();
      return;
    }
    router.setGuard({
      title: 'Выйти из теста?',
      message:
        'Тест ещё не завершён. Если выйти сейчас, он будет засчитан как непройденный, а учитель увидит статус «Тест прерван».',
      confirmLabel: 'Выйти из теста',
      cancelLabel: 'Остаться',
      exitPath: '/',
      onConfirm: () => {
        const currentSession = holder.session;
        if (!currentSession?.test || currentSession.phase === 'finished') return;
        currentSession.finish(currentSession.answers, 'left', [
          { kind: 'left-page', at: Date.now() },
        ]);
      },
    });
  });

  const normalizedCode = $derived(normalizeRoomCode(codeInput));
  const signalingLabel = $derived(
    signalFromLink?.host ?? serverLabel(serverKeyOf(normalizedCode)),
  );
  const namesValid = $derived(firstName.trim().length >= 2 && lastName.trim().length >= 2);
  const activeTest = $derived(
    Boolean(session?.test && session?.layout && (session.phase === 'testing' || session.phase === 'reconnecting')),
  );
  const resumeAvailable = $derived(Boolean(session && session.resumeAvailable && session.phase === 'idle'));

  async function requestNotifications(): Promise<void> {
    if (!('Notification' in window)) {
      permission = 'unsupported';
      return;
    }
    try {
      permission = await Notification.requestPermission();
      if (permission === 'granted') {
        app.showToast('Уведомления включены', 'success');
      } else if (permission === 'denied') {
        app.showToast('Уведомления заблокированы в настройках браузера', 'info');
      }
    } catch {
      app.showToast('Не удалось запросить разрешение на уведомления', 'error');
    }
  }

  async function submit(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    localError = '';
    const targetCode = normalizedCode;

    if (!isValidRoomCode(targetCode)) {
      localError = 'Введите код комнаты, например X-A7K2Q9.';
      return;
    }
    if (!namesValid) {
      localError = 'Укажите фамилию и имя — минимум по 2 символа.';
      return;
    }
    if (!rulesAccepted) {
      localError = 'Подтвердите, что вы ознакомились с правилами тестирования.';
      return;
    }

    if (permission === 'default') void requestNotifications();

    let current = holder.session;
    if (current && current.code !== targetCode) {
      current.destroy();
      current = null;
      holder.session = null;
    }
    if (!current) {
      current = new StudentSession(targetCode, signalFromLink);
      holder.session = current;
    }

    if (current.resumeAvailable && !current.test) {
      return;
    }

    await current.join(`${lastName.trim()} ${firstName.trim()}`);
    if (holder.session?.phase === 'error') {
      localError = holder.session.error ?? '';
    }
  }

  async function resume(): Promise<void> {
    if (!session) return;
    localError = '';
    await session.resume();
  }

  function startOver(): void {
    if (!session) return;
    session.resetSaved();
    lastName = '';
    firstName = '';
    rulesAccepted = false;
    localError = '';
  }

  function cancelConnection(): void {
    holder.session?.destroy();
    holder.session = null;
    localError = '';
  }

  function retry(): void {
    void holder.session?.retry();
  }

  function restartForm(): void {
    holder.session?.destroy();
    holder.session = null;
    localError = '';
  }

  function finishOffline(): void {
    const current = holder.session;
    if (!current?.test) return;
    current.finish(current.answers, 'manual', []);
  }

  function goHome(): void {
    holder.session?.destroy();
    router.navigate('/');
  }
</script>

{#if activeTest && session?.test && session?.layout}
  <div class="page exam-page">
    {#if session.phase === 'reconnecting'}
      <div class="reconnect-bar" role="status">
        <span class="mini-spinner"></span>
        <span>Связь с учителем прервана. Сохраняем ответы и переподключаемся…</span>
      </div>
    {/if}
    <main class="exam-main">
      <QuizRunner
        test={session.test}
        layout={session.layout}
        initialAnswers={session.answers}
        studentName={session.name}
        enforcement={true}
        deadline={session.deadline}
        leaveWarning={session.leaveWarning}
        leaveCount={session.leaveCount}
        onFinish={(answers, reason, events) => session?.finish(answers, reason, events)}
        onProgress={(answers, current) => session?.updateProgress(answers, current)}
        onLeave={() => session?.leaveTest()}
        onReturn={() => session?.returnToTest()}
        onDismissWarning={() => session?.dismissLeaveWarning()}
      />
    </main>
  </div>
{:else if session?.phase === 'grading'}
  <div class="page">
    <TopBar chip="Проверка" />
    <main class="page-main narrow">
      <div class="card connecting-card grading-card">
        <div class="connecting-art">
          {#if session.annulled}
            <span class="error-icon"><Icon name="alert" size={26} /></span>
          {:else if session.teacherOffline}
            <span class="error-icon"><Icon name="wifi-off" size={26} /></span>
          {:else}
            <span class="big-spinner"></span>
          {/if}
        </div>
        <h1>
          {#if session.annulled}
            Тест аннулирован
          {:else if session.teacherOffline}
            Результат у учителя
          {:else}
            Проверяем ответы
          {/if}
        </h1>
        <p class="muted">
          {#if session.annulled}
            {session.annulled.message}
          {:else if session.teacherOffline}
            Связь с учителем потеряна. Ответы отправлены — итог сохранится в журнале учителя.
          {:else}
            Ответы отправлены. Учитель проверяет их; результат появится через несколько секунд.
          {/if}
        </p>
        <button class="btn btn-secondary btn-lg" type="button" onclick={goHome}>
          <Icon name="logout" size={16} />
          На главную
        </button>
      </div>
    </main>
  </div>
{:else if session?.phase === 'finished' && session.result}
  <div class="page">
    <TopBar chip="Результат">
      <button class="btn btn-ghost btn-sm" type="button" onclick={goHome}>
        <Icon name="logout" size={15} />
        На главную
      </button>
    </TopBar>
    <main class="page-main">
      <ResultScreen
        testTitle={session.resultTitle || session.test?.title || 'Тест'}
        studentName={session.name}
        result={session.result}
        reason={session.finishReason}
        finishedAt={session.finishedAt}
        onClose={goHome}
      />
    </main>
  </div>
{:else}
  <div class="page join-page">
    <TopBar back={{ label: 'Главная', href: '#/' }} chip="Ученик">
      <a class="btn btn-ghost btn-sm" href="#/demo">
        <Icon name="sparkles" size={15} />
        <span class="hide-sm">Демо</span>
      </a>
    </TopBar>

    <main class="page-main narrow join-main">
      {#if session && (session.phase === 'connecting' || session.phase === 'reconnecting')}
        <div class="card connecting-card">
          <div class="connecting-art">
            <span class="big-spinner"></span>
          </div>
          <h1>Подключаемся к комнате</h1>
          <p class="muted">
            Код <b class="mono">{session.code}</b> · ищем учителя и получаем вопросы. Обычно это
            занимает несколько секунд.
          </p>
          <p class="tiny muted">Сервер сигнализации: {signalingLabel}</p>
          <div class="connecting-hint">
            <Icon name="info" size={15} />
            Не закрывайте страницу. Если учитель ещё не открыл комнату, подключение не удастся.
          </div>
          <button class="btn btn-ghost btn-sm" type="button" onclick={cancelConnection}>Отмена</button>
        </div>
      {:else if session?.phase === 'error'}
        <div class="card error-card">
          <span class="error-icon"><Icon name="wifi-off" size={26} /></span>
          <h1>{session.test ? 'Связь потеряна' : 'Не удалось подключиться'}</h1>
          <p class="muted">{session.error ?? localError ?? 'Проверьте код комнаты и интернет.'}</p>

          <ul class="error-hints">
            <li><Icon name="check" size={14} /> Код комнаты совпадает с тем, что дал учитель</li>
            <li><Icon name="check" size={14} /> Учитель открыл комнату и не закрыл вкладку</li>
            <li><Icon name="check" size={14} /> На устройстве есть интернет</li>
          </ul>
          <p class="tiny muted">Сервер сигнализации: {signalingLabel}</p>

          <div class="error-actions">
            <button class="btn btn-primary" type="button" onclick={retry}>
              <Icon name="refresh" size={16} />
              Повторить подключение
            </button>
            {#if session.test}
              <button class="btn btn-secondary" type="button" onclick={finishOffline}>
                Завершить тест
              </button>
            {:else}
              <button class="btn btn-secondary" type="button" onclick={restartForm}>
                Ввести данные заново
              </button>
            {/if}
          </div>
        </div>
      {:else if resumeAvailable && session}
        <div class="card resume-card">
          <span class="resume-icon"><Icon name="refresh" size={24} /></span>
          <h1>Вы уже начинали этот тест</h1>
          <p class="muted">
            {session.savedAttempt?.name ?? session.name} · ответы сохранены на этом устройстве.
            Продолжите с того же места — таймер не остановится.
          </p>
          <button class="btn btn-primary btn-lg btn-block" type="button" onclick={resume}>
            <Icon name="play" size={17} />
            Продолжить тест
          </button>
          <button class="btn btn-ghost btn-sm" type="button" onclick={startOver}>
            Это не я — начать заново
          </button>
          <p class="tiny muted center">
            Новая попытка доступна только после сброса сохранённых ответов.
          </p>
        </div>
      {:else}
        <div class="join-intro">
          <span class="chip chip-primary">
            <Icon name="user" size={14} />
            Тестирование
          </span>
          <h1>Вход в тест</h1>
          <p class="muted">
            Введите код комнаты, который дал учитель, и свои данные. Всё готово — останется только
            пройти тест.
          </p>
        </div>

        <form class="card join-card" onsubmit={submit}>
          <div class="join-section">
            <label class="field">
              <span class="label">Код комнаты</span>
              <input
                class="input input-code"
                bind:value={codeInput}
                maxlength="10"
                inputmode="text"
                autocapitalize="characters"
                autocomplete="off"
                spellcheck="false"
                placeholder="X-A7K2Q9"
              />
              <span class="hint">
                Код с дефисом, например X-A7K2Q9. Можно открыть ссылку — код подставится сам.
              </span>
            </label>
          </div>

          <div class="join-section">
            <span class="section-label">Ваши данные</span>
            <div class="name-grid">
              <label class="field">
                <span class="label">Фамилия</span>
                <input
                  class="input"
                  bind:value={lastName}
                  maxlength="40"
                  autocomplete="family-name"
                  placeholder="Иванов"
                />
              </label>
              <label class="field">
                <span class="label">Имя</span>
                <input
                  class="input"
                  bind:value={firstName}
                  maxlength="40"
                  autocomplete="given-name"
                  placeholder="Иван"
                />
              </label>
            </div>
            <p class="hint">Имя увидят учитель в журнале и вы в заголовке теста.</p>
          </div>

          {#if !standalone}
            <div class="pwa-hint">
              <span class="pwa-hint-icon"><Icon name="download" size={18} /></span>
              <div class="pwa-hint-body">
                <b>Убрать вкладки браузера</b>
                <span>
                  Установите приложение на главный экран: останутся системная шторка и кнопки навигации.
                </span>
              </div>
              {#if canInstall}
                <button class="btn btn-secondary btn-sm" type="button" onclick={installApp}>
                  Установить
                </button>
              {/if}
            </div>
          {/if}

          <div class="rules-block">
            <div class="rules-head">
              <span class="rules-icon"><Icon name="shield" size={18} /></span>
              <div>
                <b>Правила тестирования</b>
                <span class="muted tiny">Прочитайте перед началом</span>
              </div>
            </div>
            <ul class="rules-list">
              <li>
                <Icon name="lock" size={15} />
                <span><b>Не покидайте страницу</b> до конца теста. Уход более 5 секунд — тест аннулируется. Разрешено не больше двух выходов; третий аннулирует тест.</span>
              </li>
              <li>
                <Icon name="lock" size={15} />
                <span>Текст вопросов нельзя выделять и копировать.</span>
              </li>
              <li>
                <Icon name="shuffle" size={15} />
                <span>Вопросы и варианты ответов перемешаны индивидуально для вас.</span>
              </li>
              <li>
                <Icon name="check-circle" size={15} />
                <span>Можно возвращаться к вопросам и менять ответы до нажатия «Закончить тест».</span>
              </li>
            </ul>
          </div>

          <div class="notify-row">
            <div class="notify-info">
              <Icon name="bell" size={17} />
              <div>
                <b>Уведомления при уходе</b>
                <span class="muted tiny">
                  Если свернуть страницу, придёт напоминание.
                </span>
              </div>
            </div>
            {#if permission === 'granted'}
              <span class="chip chip-success"><Icon name="check" size={13} /> Включены</span>
            {:else if permission === 'unsupported'}
              <span class="chip chip-muted">Не поддерживаются</span>
            {:else if permission === 'default'}
              <button class="btn btn-secondary btn-sm" type="button" onclick={requestNotifications}>
                Разрешить уведомления
              </button>
            {/if}
          </div>

          <label class="checkbox rules-check">
            <input type="checkbox" bind:checked={rulesAccepted} />
            <span>
              Я ознакомился(ась) с правилами и понимаю, что при уходе со страницы более чем на
              5 секунд тест будет аннулирован; допускается не больше двух выходов.
            </span>
          </label>

          {#if localError}
            <div class="alert alert-error" role="alert">
              <Icon name="alert" size={17} />
              <span>{localError}</span>
            </div>
          {/if}

          <button class="btn btn-primary btn-lg btn-block join-submit" type="submit">
            <Icon name="arrow-right" size={18} />
            Присоединиться к тесту
          </button>

          <p class="tiny muted center join-note">
            Данные остаются на устройстве учителя. Сервера и базы данных нет.
          </p>
        </form>

        <div class="join-links">
          <a href="#/demo">Демо-режим</a>
          <span>·</span>
          <a href="#/admin">Я учитель</a>
        </div>
      {/if}
    </main>
  </div>
{/if}

<style>
  .hide-sm {
    display: inline;
  }

  .join-main {
    display: flex;
    flex-direction: column;
    gap: 1rem;
    padding-top: 1.6rem;
  }

  .join-intro {
    text-align: center;
    padding: 0.4rem 0 0.2rem;
  }

  .join-intro h1 {
    margin-top: 0.7rem;
    font-size: clamp(1.7rem, 4vw, 2.2rem);
    letter-spacing: -0.035em;
  }

  .join-intro p {
    max-width: 32rem;
    margin: 0.4rem auto 0;
    font-size: 0.92rem;
    line-height: 1.55;
  }

  .join-card {
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
    padding: clamp(1.2rem, 3vw, 1.8rem);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-2);
  }

  .join-section {
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }

  .section-label {
    font-size: 0.72rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: var(--muted);
  }

  .name-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.6rem;
  }

  .pwa-hint {
    display: none;
    align-items: flex-start;
    gap: 0.65rem;
    flex-wrap: wrap;
    padding: 0.8rem 0.9rem;
    border-radius: 14px;
    background: var(--surface);
    border: 1px solid var(--line);
  }

  .pwa-hint-icon {
    display: grid;
    place-items: center;
    width: 2.1rem;
    height: 2.1rem;
    flex: none;
    border-radius: 10px;
    background: var(--info-soft);
    color: var(--info-ink);
  }

  .pwa-hint-body {
    display: flex;
    flex-direction: column;
    gap: 0.12rem;
    flex: 1 1 12rem;
    min-width: 0;
    font-size: 0.78rem;
    line-height: 1.45;
    color: var(--ink-2);
  }

  .pwa-hint-body b {
    color: var(--ink);
    font-size: 0.82rem;
  }

  @media (max-width: 760px) {
    .pwa-hint {
      display: flex;
    }
  }

  .rules-block {
    padding: 0.9rem 1rem;
    border-radius: 14px;
    background: linear-gradient(140deg, #f5f7ff, #f2fbf8);
    border: 1px solid #e0e6f7;
  }

  .rules-head {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    margin-bottom: 0.6rem;
  }

  .rules-icon {
    width: 2.2rem;
    height: 2.2rem;
    border-radius: 10px;
    background: #ffffff;
    color: var(--teal);
    display: grid;
    place-items: center;
    flex: none;
    box-shadow: var(--shadow-1);
  }

  .rules-head div {
    display: flex;
    flex-direction: column;
    line-height: 1.25;
  }

  .rules-head b {
    font-size: 0.88rem;
  }

  .rules-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .rules-list li {
    display: flex;
    align-items: flex-start;
    gap: 0.45rem;
    font-size: 0.8rem;
    line-height: 1.45;
    color: var(--ink-2);
  }

  .rules-list li :global(svg) {
    color: var(--teal);
    flex: none;
    margin-top: 0.1rem;
  }

  .rules-list b {
    color: var(--ink);
  }

  .notify-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.8rem;
    flex-wrap: wrap;
    padding: 0.7rem 0.8rem;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: var(--surface-2);
  }

  .notify-info {
    display: flex;
    align-items: center;
    gap: 0.55rem;
    color: var(--primary);
    min-width: 0;
  }

  .notify-info div {
    display: flex;
    flex-direction: column;
    line-height: 1.3;
    color: var(--ink);
  }

  .notify-info b {
    font-size: 0.82rem;
  }

  .notify-info span {
    display: block;
  }

  .rules-check {
    font-size: 0.82rem;
  }

  .join-submit {
    margin-top: 0.1rem;
  }

  .join-note {
    margin-top: -0.2rem;
  }

  .join-links {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    font-size: 0.8rem;
    color: var(--muted);
  }

  .join-links a {
    color: var(--muted);
    font-weight: 600;
  }

  .join-links a:hover {
    color: var(--primary);
  }

  /* ----------------------------- состояния ------------------------------ */

  .connecting-card,
  .error-card,
  .resume-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 0.6rem;
    margin-top: 1rem;
    padding: clamp(1.5rem, 4vw, 2.4rem);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-2);
  }

  .connecting-card h1,
  .error-card h1,
  .resume-card h1 {
    font-size: clamp(1.4rem, 3vw, 1.8rem);
  }

  .connecting-card p,
  .error-card p,
  .resume-card p {
    max-width: 30rem;
    font-size: 0.9rem;
    line-height: 1.55;
  }

  .connecting-art {
    width: 5rem;
    height: 5rem;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: radial-gradient(circle at 30% 30%, #eef0ff, #dfe5ff);
    margin-bottom: 0.3rem;
  }

  .big-spinner {
    width: 2.4rem;
    height: 2.4rem;
    border-radius: 50%;
    border: 3px solid rgb(79 70 229 / 0.18);
    border-top-color: var(--primary);
    animation: spin 0.9s linear infinite;
  }

  .connecting-hint {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
    text-align: left;
    max-width: 28rem;
    padding: 0.6rem 0.7rem;
    border-radius: 10px;
    background: var(--amber-soft);
    color: var(--amber-ink);
    font-size: 0.76rem;
    line-height: 1.45;
    margin: 0.3rem 0 0.5rem;
  }

  .error-icon,
  .resume-icon {
    width: 3.6rem;
    height: 3.6rem;
    border-radius: 16px;
    display: grid;
    place-items: center;
    margin-bottom: 0.2rem;
  }

  .error-icon {
    background: var(--danger-soft);
    color: var(--danger);
  }

  .resume-icon {
    background: var(--primary-soft);
    color: var(--primary);
  }

  .error-hints {
    list-style: none;
    margin: 0.3rem 0 0.5rem;
    padding: 0.7rem 0.9rem;
    border-radius: 11px;
    background: var(--surface-2);
    border: 1px solid var(--line);
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    width: 100%;
  }

  .error-hints li {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
    font-size: 0.78rem;
    color: var(--ink-2);
  }

  .error-hints li :global(svg) {
    color: var(--teal);
    flex: none;
    margin-top: 0.1rem;
  }

  .error-actions {
    display: flex;
    gap: 0.5rem;
    flex-wrap: wrap;
    justify-content: center;
    width: 100%;
  }

  .resume-card .btn-block {
    margin-top: 0.3rem;
  }

  /* ------------------------------- экзамен ------------------------------ */

  .exam-page {
    background:
      radial-gradient(900px 420px at 8% -8%, #e7ecff, transparent 60%),
      radial-gradient(700px 380px at 100% 0%, #e3faf4, transparent 58%),
      var(--bg);
  }

  .exam-main {
    width: min(1280px, calc(100% - 1.6rem));
    margin: 0 auto;
    padding: 1rem 0 3rem;
    flex: 1;
  }

  .reconnect-bar {
    position: fixed;
    top: 0.8rem;
    left: 50%;
    transform: translateX(-50%);
    z-index: 120;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.6rem 1rem;
    border-radius: 999px;
    background: #111827;
    color: #f9fafb;
    font-size: 0.8rem;
    font-weight: 600;
    box-shadow: var(--shadow-3);
    max-width: calc(100% - 2rem);
    text-align: center;
  }

  .reconnect-bar .mini-spinner {
    width: 0.9rem;
    height: 0.9rem;
  }

  .mini-spinner {
    width: 1rem;
    height: 1rem;
    border-radius: 50%;
    border: 2px solid rgb(255 255 255 / 0.25);
    border-top-color: #ffffff;
    animation: spin 0.8s linear infinite;
    flex: none;
  }

  @media (max-width: 620px) {
    .name-grid {
      grid-template-columns: 1fr;
    }

    .hide-sm {
      display: none;
    }

    .notify-row {
      align-items: flex-start;
    }

    .error-actions .btn {
      flex: 1;
    }
  }
</style>
