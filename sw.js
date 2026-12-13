/* No precaching: always load current calendar and feed. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('push', event => {
  let payload;
  try { payload = event.data.json(); } catch { payload = { title: 'Pulse', body: 'Обновление календаря' }; }
  event.waitUntil(self.registration.showNotification(payload.title || 'Pulse', {
    body: payload.body || '', tag: payload.tag || 'pulse',
    data: { url: new URL('./', self.registration.scope).href },
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL('./', self.registration.scope).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => client.url.startsWith(url));
    if (existing) { await existing.focus(); existing.postMessage({ type: 'refresh-feed' }); }
    else await self.clients.openWindow(url);
  })());
});
