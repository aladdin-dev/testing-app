<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import Modal from './Modal.svelte';
  import {
    INSTALL_AVAILABLE_EVENT,
    getInstallPrompt,
    installFromPrompt,
    isIos,
    isStandalone,
  } from '../pwa';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  let canInstall = $state(false);
  let installed = $state(false);
  let ios = $state(false);
  let installing = $state(false);

  onMount(() => {
    const sync = () => {
      canInstall = Boolean(getInstallPrompt());
      installed = isStandalone();
    };
    sync();
    ios = isIos();
    window.addEventListener(INSTALL_AVAILABLE_EVENT, sync);
    const onInstalled = () => {
      installed = true;
      canInstall = false;
      onclose();
    };
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener(INSTALL_AVAILABLE_EVENT, sync);
      window.removeEventListener('appinstalled', onInstalled);
    };
  });

  async function install(): Promise<void> {
    if (installing) return;
    installing = true;
    try {
      const outcome = await installFromPrompt();
      if (outcome !== 'unavailable') onclose();
    } finally {
      installing = false;
      canInstall = Boolean(getInstallPrompt());
    }
  }
</script>

<Modal
  {open}
  title="Открыть без вкладок браузера?"
  subtitle="Приложение на главном экране"
  size="sm"
  onclose={onclose}
>
  <div class="install-body">
    <div class="install-art"><Icon name="download" size={26} /></div>
    <p>
      На смартфоне приложение открывается без вкладок браузера: останутся системная шторка
      и системные кнопки навигации. На главном экране появится ярлык.
    </p>
    {#if !canInstall}
      <p class="install-help">
        {#if ios}
          В Safari нажмите «Поделиться» → «На экран „Домой“» → «Добавить».
        {:else}
          Откройте меню браузера → «Установить приложение» или «Добавить на главный экран».
        {/if}
      </p>
    {/if}
    {#if installed}
      <p class="install-help">Приложение уже установлено.</p>
    {/if}
  </div>

  {#snippet footer()}
    {#if canInstall}
      <button class="btn btn-secondary" type="button" onclick={onclose}>Отказаться и продолжить</button>
      <button class="btn btn-primary" type="button" disabled={installing} onclick={install}>
        <Icon name="download" size={15} />
        {installing ? 'Установка…' : 'Установить'}
      </button>
    {:else}
      <button class="btn btn-primary" type="button" onclick={onclose}>Продолжить без установки</button>
    {/if}
  {/snippet}
</Modal>

<style>
  .install-body {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.75rem;
    padding: 0.2rem 0 0.4rem;
    text-align: center;
  }

  .install-art {
    display: grid;
    place-items: center;
    width: 3.4rem;
    height: 3.4rem;
    border-radius: 16px;
    background: var(--info-soft);
    color: var(--info-ink);
  }

  .install-body p {
    max-width: 24rem;
    font-size: 0.88rem;
    line-height: 1.5;
    color: var(--ink-2);
  }

  .install-help {
    padding: 0.55rem 0.75rem;
    border-radius: 12px;
    background: var(--surface-2);
    color: var(--ink) !important;
    font-size: 0.8rem !important;
  }
</style>
