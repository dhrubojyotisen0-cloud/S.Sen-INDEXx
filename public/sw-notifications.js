function resolveSwUrl(path) {
  try {
    const scope = (self.registration && self.registration.scope) || self.location.origin + '/';
    return new URL(path || './', scope).href;
  } catch {
    return path || '/';
  }
}

self.addEventListener('install', () => {
  if (typeof self.skipWaiting === 'function') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  if (self.clients && typeof self.clients.claim === 'function') {
    event.waitUntil(self.clients.claim());
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawTarget =
    (event.notification &&
      event.notification.data &&
      typeof event.notification.data.url === 'string' &&
      event.notification.data.url) ||
    './';
  const targetUrl = resolveSwUrl(rawTarget);

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            if ('navigate' in client && targetUrl.includes('#')) {
              try {
                client.navigate(targetUrl);
              } catch {
                // Ignore cross-origin or unsupported navigate errors
              }
            }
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

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { title: 'APNA AUTO', body: event.data.text() };
    }
  }
  const privacyMode = Boolean(payload && payload.privacyMode);
  const title = privacyMode
    ? 'APNA AUTO'
    : typeof payload.title === 'string' && payload.title
      ? payload.title
      : 'APNA AUTO';
  const body = privacyMode ? '' : typeof payload.body === 'string' ? payload.body : '';
  const url = typeof payload.url === 'string' ? payload.url : './';
  const logoUrl = resolveSwUrl('aa-icon-192.png');

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: logoUrl,
      badge: logoUrl,
      renotify: true,
      vibrate: [120, 60, 120],
      tag: typeof payload.tag === 'string' && payload.tag ? payload.tag : `apna-auto-${Date.now()}`,
      data: { url: resolveSwUrl(url) },
    })
  );
});
