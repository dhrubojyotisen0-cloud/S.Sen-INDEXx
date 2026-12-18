self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification &&
      event.notification.data &&
      typeof event.notification.data.url === 'string' &&
      event.notification.data.url) ||
    '/';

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
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: 'APNA AUTO', body: event.data.text() };
  }
  const title = typeof payload.title === 'string' && payload.title ? payload.title : 'APNA AUTO';
  const body = typeof payload.body === 'string' ? payload.body : '';
  const url = typeof payload.url === 'string' ? payload.url : '/';
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/aa-icon-192.png',
      badge: '/aa-icon-192.png',
      data: { url },
    })
  );
});
