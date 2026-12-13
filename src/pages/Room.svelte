<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import QRCode from 'qrcode';
  import { app } from '../lib/stores/app.svelte';
  import { RoomHost } from '../lib/stores/room-host.svelte';
  import { router } from '../lib/router.svelte';
  import type { GradeResult, Participant, Session } from '../lib/types';
  import { countAnswered, evaluateAnswers } from '../lib/grading';
  import { buildInviteLink } from '../lib/invite';
  import { formatClock, formatDateTime, generateRoomCode, initials, plural } from '../lib/utils';
  import TopBar from '../lib/components/TopBar.svelte';
  import Icon from '../lib/components/Icon.svelte';
  import Modal from '../lib/components/Modal.svelte';
  import CopyButton from '../lib/components/CopyButton.svelte';
  import StatusBadge from '../lib/components/StatusBadge.svelte';
  import ResultScreen from '../lib/components/ResultScreen.svelte';

  let { code }: { code: string } = $props();

  // svelte-ignore state_referenced_locally
  const host = new RoomHost(code);
  const session = $derived(host.session as Session | null);
  const participants = $derived(session?.participants ?? []);
  const test = $derived(session?.test ?? null);
  const inviteLink = $derived(buildInviteLink(code, app.settings.signal));

  const sortedParticipants = $derived(
    [...participants].sort((a, b) => {
      const order: Record<string, number> = { testing: 0, left: 1, finished: 2, disqualified: 3 };
      const byStatus = (order[a.status] ?? 9) - (order[b.status] ?? 9);
      if (byStatus !== 0) return byStatus;
      return a.joinedAt - b.joinedAt;
    }),
  );
  const activeCount = $derived(participants.filter((participant) => participant.status === 'testing').length);
  const finishedCount = $derived(
    participants.filter((participant) => participant.status === 'finished' || participant.status === 'disqualified')
      .length,
  );

  let qrOpen = $state(false);
  let qrDataUrl = $state('');
  let qrLoading = $state(false);
  let endOpen = $state(false);
  let resultOpen = $state(false);
  let resultView = $state<{
    participant: Participant;
    evaluation: GradeResult;
    rect: DOMRect | null;
  } | null>(null);

  const hasActiveStudents = $derived(
    participants.some(
      (participant) => participant.status === 'testing' || participant.status === 'left',
    ),
  );

  onMount(() => {
    void host.start();
    return () => host.destroy();
  });

  onDestroy(() => router.clearGuard());

  $effect(() => {
    const next = host.nextCode;
    if (!next) return;
    app.showToast('Сервер xfenix.ru недоступен — переключаемся на резервный брокер', 'info');
    router.navigate(`/room/${next}`, { replace: true });
  });

  $effect(() => {
    if (session && !session.endedAt && hasActiveStudents) {
      router.setGuard({
        title: 'Выйти из комнаты?',
        message:
          'Ученики ещё проходят тест. Комната сохранится ещё на час: вы сможете вернуться к ней из панели учителя, а ученики переподключатся.',
        confirmLabel: 'Выйти',
        cancelLabel: 'Остаться',
        exitPath: '/admin',
      });
    } else {
      router.clearGuard();
    }
  });

  function handleBeforeUnload(event: BeforeUnloadEvent): void {
    if (!(session && !session.endedAt && hasActiveStudents)) return;
    event.preventDefault();
    event.returnValue = '';
  }

  async function showQr(): Promise<void> {
    qrOpen = true;
    if (qrDataUrl || qrLoading) return;
    qrLoading = true;
    try {
      qrDataUrl = await QRCode.toDataURL(inviteLink, {
        margin: 1,
        width: 360,
        color: { dark: '#111827', light: '#ffffff' },
      });
    } catch {
      app.showToast('Не удалось построить QR-код', 'error');
    } finally {
      qrLoading = false;
    }
  }

  async function share(): Promise<void> {
    if (!navigator.share) {
      try {
        await navigator.clipboard.writeText(inviteLink);
        app.showToast('Ссылка скопирована', 'success');
      } catch {
        app.showToast('Скопируйте ссылку вручную', 'error');
      }
      return;
    }
    try {
      await navigator.share({
        title: 'Тест-класс',
        text: `Код комнаты: ${code}`,
        url: inviteLink,
      });
    } catch {
      /* пользователь отменил */
    }
  }

  function openResult(participant: Participant, event: MouseEvent): void {
    if (!participant.result || !session) return;
    const target = event.currentTarget as HTMLElement | null;
    const rect = target?.getBoundingClientRect() ?? null;
    resultView = {
      participant,
      evaluation: evaluateAnswers(session.test, participant.answers, participant.layout),
      rect,
    };
    resultOpen = true;
  }

  function endForAll(): void {
    host.endForAll();
    endOpen = false;
    app.showToast('Тест завершён для всех учеников', 'success');
  }

  function recreateRoom(): void {
    if (!session) return;
    const created = app.createSession(session.test, { code: generateRoomCode(host.serverKey) });
    host.destroy();
    router.navigate(`/room/${created.code}`);
  }

  function answeredCount(participant: Participant): number {
    return test ? countAnswered(test, participant.answers) : 0;
  }

  function timerLabel(): string {
    if (!test) return '';
    return test.timeLimitMin ? `${test.timeLimitMin} мин` : 'без таймера';
  }
</script>

<svelte:window onbeforeunload={handleBeforeUnload} />

<div class="page room-page">
  <TopBar
    back={{ label: 'К тестам', onclick: () => router.navigate('/admin') }}
    chip={session?.endedAt ? 'Тест завершён' : 'Комната'}
  >
    <span class="status-pill status-{host.state}">
      <span class="status-dot"></span>
      {host.state === 'online'
        ? 'В сети'
        : host.state === 'starting'
          ? 'Подключение'
          : host.state === 'switching'
            ? 'Переключение'
            : host.state === 'closed'
              ? 'Завершено'
              : 'Нет сигнализации'}
    </span>
    <CopyButton text={inviteLink} label="Ссылка" size="sm" icon="link" />
  </TopBar>

  <main class="page-main room-main">
    {#if !session}
      <div class="card card-pad room-missing">
        <span class="missing-icon"><Icon name="alert" size={24} /></span>
        <h1>Комната не найдена</h1>
        <p class="muted">
          Эта комната не сохранена в браузере. Скорее всего, она была создана на другом
          устройстве или данные браузера очищены.
        </p>
        <a class="btn btn-primary" href="#/admin">Вернуться к тестам</a>
      </div>
    {:else}
      <section class="room-hero">
        <div class="room-hero-main">
          <div class="hero-topline">
            {#if session.endedAt}
              <span class="chip chip-danger"><span class="chip-dot"></span> Комната закрыта</span>
            {:else}
              <span class="chip chip-success"><span class="chip-dot"></span> Комната открыта</span>
            {/if}
            <span class="muted tiny">{formatDateTime(session.createdAt)}</span>
          </div>

          <h1 class="room-title">{test?.title}</h1>
          <p class="room-subtitle">
            {test?.questions.length}
            {plural(test?.questions.length ?? 0, 'вопрос', 'вопроса', 'вопросов')} ·
            {timerLabel()} · {test?.description || 'Без описания'}
          </p>
          <p class="room-signaling">
            <Icon name="wifi" size={13} />
            <span>Сигнализация: {host.serverName}</span>
            {#if app.settings.signal}
              <span class="muted">· ученикам нужна ссылка или QR-код</span>
            {/if}
          </p>

          <div class="room-code-block">
            <span class="code-label">Код комнаты</span>
            <div class="code-row">
              <span class="room-code mono">{code}</span>
              <CopyButton text={code} label="Копировать код" size="sm" />
            </div>
            <p class="code-hint">Продиктуйте код ученикам или отправьте ссылку:</p>
            <div class="link-row">
              <span class="link-value mono">{inviteLink}</span>
              <CopyButton text={inviteLink} label="Ссылка" size="sm" icon="link" variant="primary" />
            </div>
          </div>

          <div class="room-hero-actions">
            <button class="btn btn-secondary btn-sm" type="button" onclick={showQr}>
              <Icon name="qr" size={15} />
              QR-код
            </button>
            <button class="btn btn-secondary btn-sm" type="button" onclick={share}>
              <Icon name="share" size={15} />
              Поделиться
            </button>
            <a
              class="btn btn-secondary btn-sm"
              href={inviteLink}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Icon name="external" size={15} />
              Открыть как ученик
            </a>
          </div>
        </div>

        <div class="room-stats">
          <div class="room-stat">
            <span class="room-stat-icon primary"><Icon name="users" size={19} /></span>
            <div><b>{participants.length}</b><span>подключились</span></div>
          </div>
          <div class="room-stat">
            <span class="room-stat-icon teal"><Icon name="play" size={19} /></span>
            <div><b>{activeCount}</b><span>проходят тест</span></div>
          </div>
          <div class="room-stat">
            <span class="room-stat-icon success"><Icon name="check-circle" size={19} /></span>
            <div><b>{finishedCount}</b><span>закончили</span></div>
          </div>
        </div>
      </section>

      {#if host.state === 'offline'}
        <div class="alert alert-warning room-alert">
          <Icon name="wifi-off" size={18} />
          <div class="alert-body">
            <b>Сервер сигнализации недоступен</b>
            <p>{host.error ?? 'Проверьте интернет. Ученики на этом устройстве всё равно могут подключиться.'}</p>
            <div class="alert-actions">
              <button class="btn btn-secondary btn-sm" type="button" onclick={() => host.retrySignaling()}>
                <Icon name="refresh" size={14} />
                Повторить
              </button>
              {#if !hasActiveStudents}
                <button class="btn btn-ghost btn-sm" type="button" onclick={recreateRoom}>
                  Новая комната
                </button>
              {/if}
            </div>
            {#if host.localReady}
              <p class="tiny muted">
                Локальный режим активен: вкладка ученика в этом же браузере подключится без интернета.
              </p>
            {/if}
            <p class="tiny muted">
              Если сервер недоступен, укажите свой PeerServer в настройках панели учителя — его адрес
              автоматически попадёт в ссылку для учеников.
            </p>
          </div>
        </div>
      {:else if host.state === 'starting'}
        <div class="alert alert-info room-alert">
          <span class="mini-spinner"></span>
          <div class="alert-body">
            <b>Открываем комнату…</b>
            <p>Соединяемся с сервером сигнализации PeerJS. Обычно это занимает пару секунд.</p>
          </div>
        </div>
      {/if}

      {#if session.endedAt}
        <div class="ended-banner">
          <span class="ended-icon"><Icon name="check-circle" size={20} /></span>
          <div>
            <b>Тест завершён</b>
            <p>Оценки выставлены по ответам на момент завершения. Результаты доступны ниже.</p>
          </div>
        </div>
      {/if}

      <section class="journal">
        <header class="journal-head">
          <div>
            <h2>Журнал тестируемых</h2>
            <p class="muted small">
              {#if participants.length}
                Нажмите на ученика с оценкой, чтобы открыть его итоговую таблицу
              {:else}
                Здесь появятся ученики, которые подключатся к комнате
              {/if}
            </p>
          </div>
          {#if !session.endedAt}
            <button class="btn btn-danger btn-sm" type="button" onclick={() => (endOpen = true)}>
              <Icon name="x-circle" size={15} />
              Завершить тест для всех
            </button>
          {/if}
        </header>

        {#if participants.length === 0}
          <div class="journal-empty">
            <div class="journal-empty-art">
              <span class="pulse-ring"></span>
              <span class="pulse-ring delay"></span>
              <span class="empty-phone"><Icon name="users" size={28} /></span>
            </div>
            <h3>Ждём первого ученика</h3>
            <p class="muted">
              Отправьте код <b class="mono">{code}</b> или ссылку. Ученик заполнит имя, примет
              правила — и появится в этом журнале.
            </p>
            <div class="empty-actions">
              <CopyButton text={inviteLink} label="Скопировать ссылку" icon="link" variant="primary" size="sm" />
              <button class="btn btn-secondary btn-sm" type="button" onclick={showQr}>
                <Icon name="qr" size={15} />
                QR-код
              </button>
            </div>
          </div>
        {:else}
          <div class="journal-list">
            {#each sortedParticipants as participant (participant.id)}
              {@const done = Boolean(participant.result)}
              <button
                type="button"
                class="journal-row"
                class:done
                disabled={!done}
                aria-label={done
                  ? `Открыть результат: ${participant.name}`
                  : `${participant.name}: тест ещё не завершён`}
                onclick={(event) => openResult(participant, event)}
              >
                <span class="j-avatar">{initials(participant.name)}</span>

                <span class="j-main">
                  <b>{participant.name}</b>
                  <span class="j-sub">
                    {participant.transport === 'local' ? 'локально' : 'P2P'}
                    {#if (participant.leaveCount ?? 0) > 0}
                      · <span
                        class="j-violations"
                        class:last={(participant.leaveCount ?? 0) >= 2}
                        title="Выходы со страницы. Допустимо не больше двух; третий аннулирует тест"
                      >
                        <Icon name="eye" size={11} />
                        {participant.leaveCount ?? 0}/2
                      </span>
                    {/if}
                    · {formatClock(participant.joinedAt)}
                  </span>
                </span>

                <span class="j-progress" aria-label="Прогресс">
                  <span class="j-bar">
                    <i
                      style="width: {((answeredCount(participant) / Math.max(1, test?.questions.length ?? 1)) * 100).toFixed(1)}%"
                    ></i>
                  </span>
                  <span class="j-progress-text mono">
                    {answeredCount(participant)}/{test?.questions.length ?? 0}
                  </span>
                </span>

                <StatusBadge status={participant.status} />

                <span class="pill-grade grade-{participant.result?.grade ?? 'empty'}" title="Оценка">
                  {participant.result?.grade ?? '—'}
                </span>

                <span class="j-time">
                  {#if participant.result}
                    {formatClock(participant.result.finishedAt)}
                  {:else}
                    —
                  {/if}
                </span>

                <span class="j-chevron" class:visible={done}>
                  {#if done}
                    <Icon name="chevron-down" size={15} />
                  {/if}
                </span>
              </button>
            {/each}
          </div>
        {/if}
      </section>

      <p class="room-footnote">
        <Icon name="lock" size={13} />
        Тест и оценки не уходят на сервер: ученики получают вопросы напрямую с этого устройства.
        Держите вкладку открытой до конца теста.
      </p>
    {/if}
  </main>
</div>

<Modal open={qrOpen} title="QR-код комнаты" subtitle={code} size="sm" onclose={() => (qrOpen = false)}>
  <div class="qr-wrap">
    {#if qrDataUrl}
      <img class="qr-image" src={qrDataUrl} alt="QR-код для подключения к комнате" />
    {:else}
      <div class="qr-loading">
        {#if qrLoading}
          <span class="mini-spinner"></span>
          <span>Строим QR-код…</span>
        {:else}
          <span>QR-код недоступен</span>
        {/if}
      </div>
    {/if}
    <p class="hint center">Наведите камеру телефона — откроется форма ученика с уже введённым кодом.</p>
  </div>
  {#snippet footer()}
    <CopyButton text={inviteLink} label="Скопировать ссылку" icon="link" variant="primary" size="sm" />
    <button class="btn btn-secondary" type="button" onclick={() => (qrOpen = false)}>Закрыть</button>
  {/snippet}
</Modal>

<Modal open={endOpen} title="Завершить тест для всех?" size="sm" onclose={() => (endOpen = false)}>
  <div class="dialog-body">
    <span class="dialog-icon danger"><Icon name="x-circle" size={22} /></span>
    <p>
      Ученикам, которые ещё проходят тест, будет выставлена оценка по текущим ответам.
      Комната закроется, новые ученики не смогут подключиться.
    </p>
  </div>
  {#snippet footer()}
    <button class="btn btn-secondary" type="button" onclick={() => (endOpen = false)}>Отмена</button>
    <button class="btn btn-danger" type="button" onclick={endForAll}>
      <Icon name="check" size={15} />
      Завершить для всех
    </button>
  {/snippet}
</Modal>

<Modal
  open={resultOpen}
  title={resultView?.participant.name ?? 'Результат'}
  subtitle={test?.title ?? ''}
  size="xl"
  fromRect={resultView?.rect ?? null}
  onclose={() => {
    resultOpen = false;
    resultView = null;
  }}
>
  {#if resultView && test}
    <ResultScreen
      testTitle={test.title}
      studentName={resultView.participant.name}
      result={resultView.evaluation}
      reason={resultView.participant.result?.reason ?? 'manual'}
      finishedAt={resultView.participant.finishedAt ?? null}
    />
  {/if}
  {#snippet footer()}
    <button
      class="btn btn-primary"
      type="button"
      onclick={() => {
        resultOpen = false;
        resultView = null;
      }}
    >
      Закрыть
    </button>
  {/snippet}
</Modal>

<style>
  .room-page {
    min-height: 100dvh;
  }

  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.72rem;
    font-weight: 700;
    color: var(--muted);
    padding: 0.3rem 0.55rem;
    border-radius: 999px;
    background: var(--surface-2);
    border: 1px solid var(--line);
  }

  .status-pill .status-dot {
    width: 0.42rem;
    height: 0.42rem;
    border-radius: 50%;
    background: currentColor;
  }

  .status-pill.status-online {
    color: var(--success-ink);
    background: var(--success-soft);
    border-color: #bbe9c9;
  }

  .status-pill.status-offline {
    color: var(--danger-ink);
    background: var(--danger-soft);
    border-color: #f3c8c8;
  }

  .status-pill.status-starting {
    color: var(--amber-ink);
    background: var(--amber-soft);
    border-color: #f4dfb8;
  }

  .status-pill.status-switching {
    color: var(--amber-ink);
    background: var(--amber-soft);
    border-color: #f4dfb8;
    animation: switching-pulse 1.2s ease-in-out infinite;
  }

  @keyframes switching-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.55;
    }
  }

  .status-pill.status-closed {
    color: var(--muted);
  }

  .room-main {
    display: flex;
    flex-direction: column;
    gap: 0.9rem;
  }

  .room-missing {
    max-width: 32rem;
    margin: 3rem auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 0.5rem;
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

  /* -------------------------------- герой ------------------------------- */

  .room-hero {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 16rem;
    gap: 1.5rem;
    padding: clamp(1.3rem, 3vw, 2rem);
    border-radius: var(--radius-xl);
    background:
      radial-gradient(700px 260px at 95% -10%, rgb(99 102 241 / 0.16), transparent 60%),
      radial-gradient(500px 220px at 5% 110%, rgb(20 184 166 / 0.12), transparent 60%),
      linear-gradient(140deg, #ffffff, #f7f9ff);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-2);
  }

  .room-hero-main {
    min-width: 0;
  }

  .hero-topline {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    flex-wrap: wrap;
  }

  .room-title {
    margin-top: 0.6rem;
    font-size: clamp(1.5rem, 2.8vw, 2.05rem);
    letter-spacing: -0.035em;
  }

  .room-subtitle {
    margin-top: 0.3rem;
    color: var(--ink-2);
    font-size: 0.9rem;
  }

  .room-signaling {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    flex-wrap: wrap;
    margin-top: 0.35rem;
    font-size: 0.72rem;
    color: var(--muted);
  }

  .room-signaling :global(svg) {
    color: var(--teal);
    flex: none;
  }

  .room-code-block {
    margin-top: 1.2rem;
    padding: 0.9rem 1rem;
    border-radius: 14px;
    background: rgb(255 255 255 / 0.8);
    border: 1px solid var(--line);
  }

  .code-label {
    font-size: 0.68rem;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: var(--muted);
  }

  .code-row {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    flex-wrap: wrap;
    margin-top: 0.25rem;
  }

  .room-code {
    font-size: clamp(1.9rem, 4.5vw, 2.6rem);
    font-weight: 800;
    letter-spacing: 0.16em;
    color: var(--primary-ink);
    line-height: 1.1;
  }

  .code-hint {
    margin-top: 0.6rem;
    font-size: 0.76rem;
    color: var(--muted);
  }

  .link-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.3rem;
    flex-wrap: wrap;
  }

  .link-value {
    flex: 1;
    min-width: 12rem;
    padding: 0.4rem 0.55rem;
    border-radius: 8px;
    background: var(--surface-2);
    border: 1px dashed var(--line-strong);
    font-size: 0.7rem;
    color: var(--ink-2);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .room-hero-actions {
    display: flex;
    gap: 0.4rem;
    flex-wrap: wrap;
    margin-top: 0.9rem;
  }

  .room-stats {
    display: flex;
    flex-direction: column;
    gap: 0.55rem;
  }

  .room-stat {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.65rem 0.8rem;
    background: rgb(255 255 255 / 0.8);
    border: 1px solid var(--line);
    border-radius: 12px;
  }

  .room-stat-icon {
    width: 2.2rem;
    height: 2.2rem;
    border-radius: 10px;
    display: grid;
    place-items: center;
    flex: none;
  }

  .room-stat-icon.primary {
    background: var(--primary-soft);
    color: var(--primary);
  }

  .room-stat-icon.teal {
    background: var(--teal-soft);
    color: var(--teal);
  }

  .room-stat-icon.success {
    background: var(--success-soft);
    color: var(--success);
  }

  .room-stat div {
    display: flex;
    flex-direction: column;
    line-height: 1.15;
  }

  .room-stat b {
    font-size: 1.25rem;
    font-weight: 800;
    letter-spacing: -0.02em;
  }

  .room-stat span {
    font-size: 0.7rem;
    color: var(--muted);
    font-weight: 600;
  }

  /* ------------------------------- алерты ------------------------------- */

  .room-alert {
    align-items: flex-start;
  }

  .alert-body {
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
    min-width: 0;
  }

  .alert-body b {
    font-size: 0.88rem;
  }

  .alert-body p {
    font-size: 0.8rem;
    line-height: 1.45;
  }

  .alert-actions {
    display: flex;
    gap: 0.4rem;
    flex-wrap: wrap;
    margin-top: 0.2rem;
  }

  .mini-spinner {
    width: 1.1rem;
    height: 1.1rem;
    border-radius: 50%;
    border: 2px solid rgb(37 99 235 / 0.2);
    border-top-color: var(--info);
    animation: spin 0.8s linear infinite;
    flex: none;
    margin-top: 0.15rem;
  }

  .ended-banner {
    display: flex;
    align-items: center;
    gap: 0.7rem;
    padding: 0.85rem 1rem;
    border-radius: var(--radius-md);
    background: var(--success-soft);
    border: 1px solid #bbe9c9;
    color: var(--success-ink);
  }

  .ended-icon {
    width: 2.3rem;
    height: 2.3rem;
    border-radius: 11px;
    background: #ffffff;
    color: var(--success);
    display: grid;
    place-items: center;
    flex: none;
  }

  .ended-banner b {
    font-size: 0.9rem;
  }

  .ended-banner p {
    font-size: 0.78rem;
    opacity: 0.85;
  }

  /* -------------------------------- журнал ------------------------------ */

  .journal {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-1);
    overflow: hidden;
  }

  .journal-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    flex-wrap: wrap;
    padding: 1.15rem 1.25rem;
    border-bottom: 1px solid var(--line);
  }

  .journal-head h2 {
    font-size: 1.12rem;
  }

  .journal-head p {
    margin-top: 0.2rem;
  }

  .journal-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 0.45rem;
    padding: 2.6rem 1.5rem;
  }

  .journal-empty-art {
    position: relative;
    width: 7rem;
    height: 7rem;
    display: grid;
    place-items: center;
    margin-bottom: 0.5rem;
  }

  .pulse-ring {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    border: 1px solid rgb(99 102 241 / 0.25);
    animation: pulse-out 3s ease-out infinite;
  }

  .pulse-ring.delay {
    animation-delay: 1.5s;
  }

  @keyframes pulse-out {
    0% {
      transform: scale(0.55);
      opacity: 1;
    }
    100% {
      transform: scale(1.15);
      opacity: 0;
    }
  }

  .empty-phone {
    width: 3.6rem;
    height: 3.6rem;
    border-radius: 18px;
    background: linear-gradient(145deg, #eef0ff, #dfe5ff);
    color: var(--primary);
    display: grid;
    place-items: center;
  }

  .journal-empty h3 {
    font-size: 1.05rem;
  }

  .journal-empty p {
    max-width: 26rem;
    font-size: 0.85rem;
    line-height: 1.55;
  }

  .empty-actions {
    display: flex;
    gap: 0.45rem;
    flex-wrap: wrap;
    justify-content: center;
    margin-top: 0.5rem;
  }

  .journal-list {
    display: flex;
    flex-direction: column;
  }

  .journal-row {
    display: grid;
    grid-template-columns: 2.5rem minmax(8rem, 1.6fr) minmax(6.5rem, 1fr) auto 2.5rem 3.2rem 1.2rem;
    align-items: center;
    gap: 0.7rem;
    width: 100%;
    padding: 0.65rem 1.25rem;
    border: 0;
    border-bottom: 1px solid var(--line);
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: default;
    transition:
      background 0.15s var(--ease-soft),
      box-shadow 0.15s var(--ease-soft);
  }

  .journal-row:last-child {
    border-bottom: 0;
  }

  .journal-row.done {
    cursor: pointer;
  }

  .journal-row.done:hover {
    background: var(--surface-2);
  }

  .journal-row:focus-visible {
    outline: 3px solid rgb(99 102 241 / 0.35);
    outline-offset: -3px;
  }

  .j-avatar {
    width: 2.4rem;
    height: 2.4rem;
    border-radius: 11px;
    background: var(--primary-soft);
    color: var(--primary-ink);
    display: grid;
    place-items: center;
    font-size: 0.76rem;
    font-weight: 800;
  }

  .j-main {
    display: flex;
    flex-direction: column;
    min-width: 0;
    line-height: 1.3;
  }

  .j-main b {
    font-size: 0.88rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .j-sub {
    font-size: 0.7rem;
    color: var(--muted);
    display: flex;
    align-items: center;
    gap: 0.2rem;
    flex-wrap: wrap;
  }

  .j-violations {
    display: inline-flex;
    align-items: center;
    gap: 0.1rem;
    color: var(--amber-ink);
  }

  .j-violations.last {
    color: var(--danger-ink);
    font-weight: 700;
  }

  .j-progress {
    display: flex;
    align-items: center;
    gap: 0.4rem;
  }

  .j-bar {
    flex: 1;
    min-width: 2.5rem;
    height: 0.3rem;
    border-radius: 999px;
    background: var(--surface-3);
    overflow: hidden;
  }

  .j-bar i {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: linear-gradient(90deg, #38bdf8, #4f46e5);
  }

  .j-progress-text {
    font-size: 0.68rem;
    color: var(--muted);
    font-weight: 600;
    min-width: 2.4rem;
    text-align: right;
  }

  .j-time {
    font-size: 0.72rem;
    color: var(--muted);
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .j-chevron {
    color: var(--muted-2);
    display: grid;
    place-items: center;
    opacity: 0;
  }

  .j-chevron.visible {
    opacity: 1;
  }

  .room-footnote {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
    padding: 0.2rem 0.3rem;
    font-size: 0.72rem;
    color: var(--muted);
  }

  /* --------------------------------- QR --------------------------------- */

  .qr-wrap {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.7rem;
    padding: 0.4rem 0 0.6rem;
  }

  .qr-image {
    width: min(100%, 17rem);
    height: auto;
    border-radius: 16px;
    border: 1px solid var(--line);
    padding: 0.5rem;
    background: #ffffff;
  }

  .qr-loading {
    width: min(100%, 17rem);
    aspect-ratio: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    border-radius: 16px;
    border: 1px dashed var(--line-strong);
    color: var(--muted);
    font-size: 0.82rem;
  }

  /* ------------------------------ диалоги ------------------------------- */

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

  .dialog-icon.danger {
    background: var(--danger-soft);
    color: var(--danger);
  }

  /* ------------------------------ адаптив ------------------------------- */

  @media (max-width: 900px) {
    .room-hero {
      grid-template-columns: 1fr;
    }

    .room-stats {
      flex-direction: row;
      flex-wrap: wrap;
    }

    .room-stat {
      flex: 1;
      min-width: 8rem;
    }

    .journal-row {
      grid-template-columns: 2.4rem minmax(6rem, 1fr) auto 2.2rem 1rem;
    }

    .j-progress,
    .j-time {
      display: none;
    }
  }

  @media (max-width: 560px) {
    .room-code {
      letter-spacing: 0.12em;
    }

    .journal-row {
      padding: 0.6rem 0.85rem;
      gap: 0.5rem;
    }

    .j-avatar {
      width: 2.1rem;
      height: 2.1rem;
      font-size: 0.7rem;
    }

    .room-hero-actions .btn {
      flex: 1;
    }
  }
</style>
