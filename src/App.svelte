<script lang="ts">
  import { router } from './lib/router.svelte';
  import Landing from './pages/Landing.svelte';
  import Admin from './pages/Admin.svelte';
  import TestEditor from './pages/TestEditor.svelte';
  import Room from './pages/Room.svelte';
  import Join from './pages/Join.svelte';
  import Demo from './pages/Demo.svelte';
  import NotFound from './pages/NotFound.svelte';
  import Toaster from './lib/components/Toaster.svelte';
  import Modal from './lib/components/Modal.svelte';

  const route = $derived(router.route);

  $effect(() => {
    router.hash;
    window.scrollTo(0, 0);
  });
</script>

<Toaster />

{#if route.name === 'landing'}
  <Landing />
{:else if route.name === 'admin'}
  <Admin tab={route.tab} />
{:else if route.name === 'editor'}
  {#key route.id}
    <TestEditor id={route.id} />
  {/key}
{:else if route.name === 'room'}
  {#key route.code}
    <Room code={route.code} />
  {/key}
{:else if route.name === 'join'}
  {#key route.code}
    <Join code={route.code} />
  {/key}
{:else if route.name === 'demo'}
  <Demo />
{:else}
  <NotFound />
{/if}

<Modal
  open={Boolean(router.guard && router.pendingPath)}
  title={router.guard?.title ?? 'Покинуть страницу?'}
  size="sm"
  onclose={() => router.cancelGuard()}
>
  <p class="guard-text">{router.guard?.message}</p>
  {#snippet footer()}
    <button class="btn btn-secondary" type="button" onclick={() => router.cancelGuard()}>
      {router.guard?.cancelLabel ?? 'Остаться'}
    </button>
    <button class="btn btn-danger" type="button" onclick={() => router.confirmGuard()}>
      {router.guard?.confirmLabel ?? 'Выйти'}
    </button>
  {/snippet}
</Modal>

<style>
  .guard-text {
    padding: 0.2rem 0 0.7rem;
    font-size: 0.92rem;
    line-height: 1.55;
    color: var(--ink-2);
  }
</style>
