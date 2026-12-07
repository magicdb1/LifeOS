// Loaded into the generated service worker (vite.config.ts → workbox.importScripts).
// Shows push messages from the LifeOS reminders function and opens the app on tap.
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'LifeOS', body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'LifeOS', {
      body: data.body || '',
      tag: data.tag,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      data: { url: data.url || './' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || './', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const hash = new URL(target).hash || '#/';
      for (const w of wins) {
        if ('focus' in w) {
          w.postMessage({ type: 'open', hash });
          return w.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
