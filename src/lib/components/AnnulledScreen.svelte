<script lang="ts">
  import type { LeaveAnnulReason } from '../types';
  import Icon from './Icon.svelte';

  let {
    reason,
    message,
    onClose,
  }: {
    reason: LeaveAnnulReason;
    message: string;
    onClose: () => void;
  } = $props();

  const reasonLabel = $derived(
    reason === 'left-timeout'
      ? 'Выход из теста на время, превышающее установленный порог'
      : reason === 'too-many-exits'
        ? 'Три выхода из теста'
        : 'Выход из теста',
  );
</script>

<div class="card annulled-card">
  <div class="annulled-icon"><Icon name="alert" size={28} /></div>
  <span class="chip chip-danger">Тест аннулирован</span>
  <div class="annulled-grade" aria-label="Оценка 2">2</div>
  <p class="annulled-grade-label">Оценка</p>
  <h1>Причина прерывания</h1>
  <p class="annulled-reason">{reasonLabel}</p>
  <p class="annulled-message">{message}</p>
  <button class="btn btn-primary btn-lg" type="button" onclick={onClose}>
    <Icon name="logout" size={16} />
    На главную
  </button>
</div>

<style>
  .annulled-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.55rem;
    max-width: 34rem;
    margin: 2rem auto;
    padding: 2.2rem 1.5rem;
    text-align: center;
  }

  .annulled-icon {
    display: grid;
    place-items: center;
    width: 3.5rem;
    height: 3.5rem;
    border-radius: 16px;
    background: var(--danger-soft);
    color: var(--danger-ink);
  }

  .annulled-grade {
    margin-top: 0.4rem;
    font-size: clamp(4rem, 14vw, 6rem);
    font-weight: 800;
    line-height: 1;
    color: var(--danger-ink);
  }

  .annulled-grade-label {
    font-size: 0.78rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--muted);
  }

  .annulled-card h1 {
    margin-top: 0.5rem;
    font-size: 1.05rem;
  }

  .annulled-reason {
    font-size: 0.95rem;
    font-weight: 650;
    color: var(--ink);
  }

  .annulled-message {
    max-width: 26rem;
    color: var(--ink-2);
    font-size: 0.84rem;
    line-height: 1.5;
  }

  .annulled-card .btn {
    margin-top: 0.8rem;
  }
</style>
