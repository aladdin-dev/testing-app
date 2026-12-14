<script lang="ts">
  import type { Snippet } from 'svelte';
  import { onMount } from 'svelte';
  import Logo from './Logo.svelte';
  import Icon from './Icon.svelte';
  import InstallApp from './InstallApp.svelte';
  import { theme } from '../theme.svelte';
  import { isStandalone } from '../pwa';

  let {
    back = null,
    chip = '',
    nav,
    children,
  }: {
    back?: { label: string; href?: string; onclick?: () => void } | null;
    chip?: string;
    nav?: Snippet;
    children?: Snippet;
  } = $props();

  let standalone = $state(false);
  let installOpen = $state(false);

  onMount(() => {
    const sync = () => {
      standalone = isStandalone();
    };
    sync();
    const onInstalled = () => {
      standalone = true;
      installOpen = false;
    };
    window.addEventListener('appinstalled', onInstalled);
    return () => window.removeEventListener('appinstalled', onInstalled);
  });
</script>

<header class="topbar">
  <div class="topbar-inner">
    <div class="topbar-left">
      {#if back}
        {#if back.href}
          <a class="btn btn-ghost btn-sm" href={back.href}>
            <Icon name="arrow-left" size={15} />
            <span class="back-label">{back.label}</span>
          </a>
        {:else}
          <button class="btn btn-ghost btn-sm" onclick={back.onclick} type="button">
            <Icon name="arrow-left" size={15} />
            <span class="back-label">{back.label}</span>
          </button>
        {/if}
      {/if}
      <Logo />
      {#if chip}
        <span class="chip chip-primary">{chip}</span>
      {/if}
    </div>

    {#if nav}
      <div class="topbar-center">{@render nav()}</div>
    {/if}

    <div class="topbar-right">
      {#if !standalone}
        <button
          class="btn btn-ghost btn-sm btn-icon install-button"
          type="button"
          aria-label="Установить приложение"
          title="Установить приложение"
          onclick={() => (installOpen = true)}
        >
          <Icon name="download" size={16} />
        </button>
      {/if}
      <button
        class="btn btn-ghost btn-sm btn-icon theme-button"
        type="button"
        aria-label={theme.theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
        title={theme.theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
        onclick={() => theme.toggle()}
      >
        <Icon name={theme.theme === 'dark' ? 'sun' : 'moon'} size={16} />
      </button>
      {@render children?.()}
    </div>
  </div>
</header>

<InstallApp open={installOpen} onclose={() => (installOpen = false)} />

<style>
  .topbar-center {
    display: flex;
    justify-content: center;
    min-width: 0;
  }

  .theme-button {
    color: var(--muted);
  }

  .theme-button:hover {
    color: var(--primary);
  }

  .install-button {
    color: var(--muted);
  }

  .install-button:hover {
    color: var(--primary);
  }

  @media (max-width: 980px) {
    .topbar-center {
      display: none;
    }
  }

  @media (max-width: 560px) {
    .back-label {
      display: none;
    }
  }
</style>
