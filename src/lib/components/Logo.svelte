<script lang="ts">
  let { compact = false }: { compact?: boolean } = $props();
</script>

<a class="brand" href="#/" aria-label="Тест-класс — на главную">
  <span class="brand-mark" aria-hidden="true">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  </span>
  {#if !compact}
    <span class="brand-name">Тест-класс <span>· без сервера</span></span>
  {/if}
</a>
