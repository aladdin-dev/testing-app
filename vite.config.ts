import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// `base: './'` позволяет класть собранное приложение в любой подкаталог
// (GitHub Pages, школьный сервер, локальная папка) без пересборки.
export default defineConfig({
  base: './',
  plugins: [svelte()],
  server: {
    host: true,
    port: 5173,
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
