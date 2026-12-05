<script lang="ts">
  import Icon from './Icon.svelte';

  let {
    text,
    label = 'Копировать',
    copiedLabel = 'Скопировано',
    variant = 'secondary',
    size = 'md',
    icon = 'copy',
  }: {
    text: string;
    label?: string;
    copiedLabel?: string;
    variant?: 'primary' | 'secondary' | 'ghost' | 'teal';
    size?: 'sm' | 'md';
    icon?: 'copy' | 'link' | 'share';
  } = $props();

  let copied = $state(false);

  async function copy(): Promise<void> {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      copied = true;
      window.setTimeout(() => {
        copied = false;
      }, 1800);
    } catch {
      copied = false;
    }
  }
</script>

<button
  class="btn btn-{variant} {size === 'sm' ? 'btn-sm' : ''}"
  type="button"
  onclick={() => void copy()}
  aria-label={copied ? copiedLabel : label}
>
  <Icon name={copied ? 'check' : icon} size={15} />
  <span>{copied ? copiedLabel : label}</span>
</button>

<style>
  .btn span {
    white-space: nowrap;
  }
</style>
