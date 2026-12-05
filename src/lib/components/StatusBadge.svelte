<script lang="ts">
  import type { ParticipantStatus } from '../types';

  let { status, compact = false }: { status: ParticipantStatus; compact?: boolean } = $props();

  const meta = $derived(
    status === 'testing'
      ? { label: 'Проходит тест', tone: 'testing' }
      : status === 'finished'
        ? { label: 'Тест закончил', tone: 'finished' }
        : status === 'disqualified'
          ? { label: 'Тест прерван', tone: 'disqualified' }
          : { label: 'Нет связи', tone: 'left' },
  );
</script>

<span class="status status-{meta.tone}" class:compact title={meta.label}>
  <span class="status-dot"></span>
  {#if !compact}<span class="status-label">{meta.label}</span>{/if}
</span>

<style>
  .status {
    display: inline-flex;
    align-items: center;
    gap: 0.42rem;
    padding: 0.26rem 0.62rem;
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 700;
    white-space: nowrap;
    border: 1px solid transparent;
  }

  .status.compact {
    padding: 0.35rem;
    border-radius: 50%;
  }

  .status-dot {
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    background: currentColor;
    flex: none;
  }

  .status-testing {
    background: var(--info-soft);
    color: var(--info-ink);
    border-color: #cfe0ff;
  }

  .status-testing .status-dot {
    animation: blink 1.6s ease-in-out infinite;
  }

  .status-finished {
    background: var(--success-soft);
    color: var(--success-ink);
    border-color: #bbe9c9;
  }

  .status-disqualified {
    background: var(--danger-soft);
    color: var(--danger-ink);
    border-color: #f3c8c8;
  }

  .status-left {
    background: var(--amber-soft);
    color: var(--amber-ink);
    border-color: #f4dfb8;
  }

  @keyframes blink {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.35;
    }
  }
</style>
