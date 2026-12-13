// Минимальный service worker: системные уведомления и установка PWA.
// Ничего не кэширует, чтобы обновления приложения подхватывались сразу.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Пустой fetch-обработчик делает приложение устанавливаемым как PWA:
// в standalone-режиме браузерные вкладки не показываются, системные панели остаются.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of all) {
        if ('focus' in client) {
          try {
            await client.focus();
            return;
          } catch {
            /* ignore */
          }
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow('./');
    })(),
  );
});
