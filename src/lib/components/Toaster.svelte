<script lang="ts">
  import { app } from '../stores/app.svelte';
  import Icon from './Icon.svelte';
  import { fly, fade } from 'svelte/transition';

  const icons = {
    success: 'check-circle',
    error: 'x-circle',
    info: 'info',
  } as const;
</script>

{#if app.toast}
  <div class="toast-layer" aria-live="polite" aria-atomic="true">
    <div class="toast toast-{app.toast.tone}" in:fly={{ y: 18, duration: 260 }} out:fade={{ duration: 160 }}>
      <span class="toast-icon">
        <Icon name={icons[app.toast.tone]} size={18} />
      </span>
      <span class="toast-text">{app.toast.text}</span>
      <button class="toast-close" type="button" aria-label="Закрыть уведомление" onclick={() => app.clearToast()}>
        <Icon name="close" size={14} />
      </button>
    </div>
  </div>
{/if}

<style>
  .toast-layer {
    position: fixed;
    left: 50%;
    bottom: max(1.2rem, env(safe-area-inset-bottom));
    transform: translateX(-50%);
    z-index: 300;
    width: min(520px, calc(100% - 2rem));
    pointer-events: none;
  }

  .toast {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    padding: 0.75rem 0.85rem 0.75rem 0.7rem;
    border-radius: 14px;
    background: #111827;
    color: #f9fafb;
    box-shadow: var(--shadow-3);
    font-size: 0.88rem;
    font-weight: 550;
    pointer-events: auto;
  }

  .toast-icon {
    display: grid;
    place-items: center;
    width: 1.9rem;
    height: 1.9rem;
    border-radius: 10px;
    flex: none;
    background: rgb(255 255 255 / 0.12);
  }

  .toast-success .toast-icon {
    color: #6ee7b7;
  }

  .toast-error .toast-icon {
    color: #fca5a5;
  }

  .toast-info .toast-icon {
    color: #93c5fd;
  }

  .toast-text {
    flex: 1;
    line-height: 1.35;
  }

  .toast-close {
    display: grid;
    place-items: center;
    width: 1.7rem;
    height: 1.7rem;
    border: 0;
    border-radius: 8px;
    background: transparent;
    color: rgb(255 255 255 / 0.6);
    flex: none;
  }

  .toast-close:hover {
    background: rgb(255 255 255 / 0.12);
    color: #ffffff;
  }
</style>
