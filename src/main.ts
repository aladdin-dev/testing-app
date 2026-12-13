import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { initInstallPrompt } from './lib/pwa';

initInstallPrompt();

const app = mount(App, {
  target: document.getElementById('app') as HTMLElement,
});

// Service worker нужен только для показа уведомлений на мобильных браузерах.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).catch(() => {
      /* уведомления — необязательная функция */
    });
  });
}

export default app;
