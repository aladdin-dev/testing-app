<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fade, scale } from 'svelte/transition';
  import Icon from './Icon.svelte';

  type Size = 'sm' | 'md' | 'lg' | 'xl';

  let {
    open = false,
    title = '',
    subtitle = '',
    size = 'md',
    fromRect = null,
    onclose,
    children,
    footer,
    hideClose = false,
  }: {
    open: boolean;
    title?: string;
    subtitle?: string;
    size?: Size;
    fromRect?: DOMRect | null;
    onclose: () => void;
    children: Snippet;
    footer?: Snippet;
    hideClose?: boolean;
  } = $props();

  let card = $state<HTMLDivElement | null>(null);
  let closing = $state(false);

  $effect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = setTimeout(() => card?.focus({ preventScroll: true }), 50);
    return () => {
      clearTimeout(timer);
      document.body.style.overflow = previous;
    };
  });

  $effect(() => {
    if (!open || !card || !fromRect) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = card.getBoundingClientRect();
    if (!to.width || !to.height || !fromRect.width || !fromRect.height) return;
    const scaleX = fromRect.width / to.width;
    const scaleY = fromRect.height / to.height;
    const dx = fromRect.left + fromRect.width / 2 - (to.left + to.width / 2);
    const dy = fromRect.top + fromRect.height / 2 - (to.top + to.height / 2);
    const animation = card.animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`,
          opacity: 0.3,
          borderRadius: '16px',
        },
        { transform: 'translate(0, 0) scale(1, 1)', opacity: 1, borderRadius: '24px' },
      ],
      { duration: 380, easing: 'cubic-bezier(.22,1,.36,1)' },
    );
    return () => animation.cancel();
  });

  async function requestClose(): Promise<void> {
    if (closing) return;
    closing = true;
    if (fromRect && card && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const to = card.getBoundingClientRect();
      if (to.width && to.height && fromRect.width && fromRect.height) {
        const scaleX = fromRect.width / to.width;
        const scaleY = fromRect.height / to.height;
        const dx = fromRect.left + fromRect.width / 2 - (to.left + to.width / 2);
        const dy = fromRect.top + fromRect.height / 2 - (to.top + to.height / 2);
        const animation = card.animate(
          [
            { transform: 'translate(0, 0) scale(1, 1)', opacity: 1 },
            {
              transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`,
              opacity: 0,
            },
          ],
          { duration: 260, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
        );
        try {
          await animation.finished;
        } catch {
          /* ignore */
        }
      }
    }
    closing = false;
    onclose();
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      void requestClose();
      return;
    }
    if (event.key !== 'Tab' || !card) return;
    const focusables = Array.from(
      card.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => element.getClientRects().length > 0);
    if (focusables.length === 0) {
      event.preventDefault();
      card.focus();
      return;
    }
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (event.shiftKey && (active === first || active === card)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <div class="modal-layer" role="presentation">
    <button
      class="modal-backdrop"
      type="button"
      aria-label="Закрыть диалог"
      transition:fade={{ duration: 180 }}
      onclick={() => void requestClose()}
    ></button>
    <div
      class="modal-card modal-{size}"
      bind:this={card}
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Диалог'}
      tabindex="-1"
      in:scale={fromRect ? { duration: 0 } : { start: 0.96, opacity: 0, duration: 220 }}
      out:fade={fromRect ? { duration: 0 } : { duration: 120 }}
    >
      {#if title || subtitle || !hideClose}
        <header class="modal-head">
          <div class="modal-titles">
            {#if title}<h2>{title}</h2>{/if}
            {#if subtitle}<p class="muted small">{subtitle}</p>{/if}
          </div>
          {#if !hideClose}
            <button class="modal-close" type="button" aria-label="Закрыть" onclick={() => void requestClose()}>
              <Icon name="close" size={17} />
            </button>
          {/if}
        </header>
      {/if}

      <div class="modal-body scroll-slim">
        {@render children()}
      </div>

      {#if footer}
        <footer class="modal-foot">{@render footer()}</footer>
      {/if}
    </div>
  </div>
{/if}

<style>
  .modal-layer {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: grid;
    place-items: center;
    padding: 1rem;
  }

  .modal-backdrop {
    position: absolute;
    inset: 0;
    border: 0;
    padding: 0;
    background: rgb(15 23 42 / 0.48);
    backdrop-filter: blur(5px);
    cursor: default;
  }

  .modal-card {
    position: relative;
    display: flex;
    flex-direction: column;
    width: min(100%, var(--modal-width, 560px));
    max-height: min(90dvh, 900px);
    background: var(--surface);
    border: 1px solid rgb(255 255 255 / 0.6);
    border-radius: var(--radius-xl);
    box-shadow: var(--shadow-3);
    outline: none;
    overflow: hidden;
  }

  .modal-card.modal-sm {
    --modal-width: 420px;
  }

  .modal-card.modal-md {
    --modal-width: 560px;
  }

  .modal-card.modal-lg {
    --modal-width: 780px;
  }

  .modal-card.modal-xl {
    --modal-width: 1000px;
  }

  .modal-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    padding: 1.35rem 1.5rem 0.9rem;
    flex: none;
  }

  .modal-titles {
    min-width: 0;
  }

  .modal-titles h2 {
    font-size: 1.2rem;
    font-weight: 750;
  }

  .modal-titles p {
    margin-top: 0.2rem;
  }

  .modal-close {
    display: grid;
    place-items: center;
    width: 2.2rem;
    height: 2.2rem;
    flex: none;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--surface-2);
    color: var(--muted);
  }

  .modal-close:hover {
    background: var(--surface-3);
    color: var(--ink);
  }

  .modal-body {
    padding: 0.4rem 1.5rem 1.4rem;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .modal-foot {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 0.6rem;
    flex-wrap: wrap;
    padding: 1rem 1.5rem;
    border-top: 1px solid var(--line);
    background: var(--surface-2);
    flex: none;
  }

  @media (max-width: 600px) {
    .modal-layer {
      padding: 0.6rem;
      align-items: end;
    }

    .modal-card {
      max-height: 92dvh;
      border-radius: 22px;
    }

    .modal-head {
      padding: 1.1rem 1.1rem 0.7rem;
    }

    .modal-body {
      padding: 0.3rem 1.1rem 1.1rem;
    }

    .modal-foot {
      padding: 0.85rem 1.1rem;
    }
  }
</style>
