<script lang="ts">
  import TopBar from '../lib/components/TopBar.svelte';
  import Icon from '../lib/components/Icon.svelte';
</script>

<div class="page">
  <TopBar back={{ label: 'На главную', href: '#/' }} />
  <main class="page-main narrow">
    <div class="card card-pad center lost">
      <span class="lost-icon"><Icon name="alert" size={26} /></span>
      <h1>Страница не найдена</h1>
      <p class="muted">Возможно, ссылка устарела или в ней опечатка.</p>
      <div class="lost-actions">
        <a class="btn btn-primary" href="#/">На главную</a>
        <a class="btn btn-secondary" href="#/join">Ввести код комнаты</a>
      </div>
    </div>
  </main>
</div>

<style>
  .lost {
    max-width: 28rem;
    margin: 3rem auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.55rem;
  }

  .lost-icon {
    width: 3.5rem;
    height: 3.5rem;
    border-radius: 16px;
    display: grid;
    place-items: center;
    background: var(--amber-soft);
    color: var(--amber);
    margin-bottom: 0.4rem;
  }

  h1 {
    font-size: 1.7rem;
  }

  .lost-actions {
    display: flex;
    gap: 0.6rem;
    flex-wrap: wrap;
    justify-content: center;
    margin-top: 0.8rem;
  }
</style>
