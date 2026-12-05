<script lang="ts">
  import type { Snippet } from 'svelte';
  import Logo from './Logo.svelte';
  import Icon from './Icon.svelte';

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
      {@render children?.()}
    </div>
  </div>
</header>

<style>
  .topbar-center {
    display: flex;
    justify-content: center;
    min-width: 0;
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
