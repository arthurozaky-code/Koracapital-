/* KoraCapital Web Push Service Worker extension */
self.addEventListener('push', (event) => {
  let payload = {
    title: 'KoraCapital',
    body: 'Nouvelle activité détectée sur votre tableau de bord.',
    url: '/',
    tag: 'kora-notification',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.title === 'string' && parsed.title.trim()) {
          payload.title = parsed.title.trim().slice(0, 120);
        }
        if (typeof parsed.body === 'string' && parsed.body.trim()) {
          payload.body = parsed.body.trim().slice(0, 240);
        }
        if (typeof parsed.url === 'string' && parsed.url.startsWith('/')) {
          payload.url = parsed.url;
        }
        if (typeof parsed.tag === 'string' && parsed.tag.trim()) {
          payload.tag = parsed.tag.trim().slice(0, 80);
        }
      }
    } catch {
      const fallbackText = event.data.text();
      if (fallbackText) {
        payload.body = fallbackText.slice(0, 240);
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    event.notification.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client && client.url.startsWith(self.location.origin)) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
