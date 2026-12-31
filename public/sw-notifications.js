function resolveSwUrl(path) {
  const scope = (self.registration && self.registration.scope) || self.location.origin + '/';
  try {
    const baseOrigin = new URL(scope).origin;
    const raw = typeof path === 'string' ? path.trim() : './';
    if (!raw || raw.startsWith('//') || /^(javascript|data|vbscript|file|blob):/i.test(raw)) {
      return new URL('./', scope).href;
    }
    const resolved = new URL(raw, scope);
    if (resolved.origin !== baseOrigin) {
      return new URL('./', scope).href;
    }
    return resolved.href;
  } catch {
    return scope;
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
      payload = { title: 'Apna360', body: event.data.text() };
    }
  }
  const privacyMode = Boolean(payload && payload.privacyMode);
  const title = privacyMode
    ? 'Apna360'
    : typeof payload.title === 'string' && payload.title
      ? payload.title.slice(0, 120)
      : 'Apna360';
  const body = privacyMode
    ? ''
    : typeof payload.body === 'string'
      ? payload.body.slice(0, 240)
      : '';
  const url = typeof payload.url === 'string' ? payload.url.slice(0, 160) : './';
  const safeTag =
    typeof payload.tag === 'string' && payload.tag
      ? payload.tag.slice(0, 80)
      : `apna360-${Date.now()}`;
  const logoUrl = resolveSwUrl('aa-icon-192.png?v=4');

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: logoUrl,
      badge: logoUrl,
      renotify: true,
      vibrate: [120, 60, 120],
      tag: safeTag,
      data: { url: resolveSwUrl(url) },
    })
  );
});
