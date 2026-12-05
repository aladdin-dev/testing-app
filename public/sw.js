// Минимальный service worker: нужен только для показа системных уведомлений
// из браузеров, которые не разрешают `new Notification()` без SW (Android Chrome).
// Ничего не кэширует, чтобы обновления приложения подхватывались сразу.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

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
