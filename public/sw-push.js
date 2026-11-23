/* eslint-disable no-undef */
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {
    title: 'InnoWear IEMS Alert',
    body: 'You have a new operational notification.',
    tag: 'innowear-alert',
    department: 'notifications',
    url: '/',
  };

  try {
    const parsed = event.data.json();
    payload = {
      title: String(parsed?.title || payload.title),
      body: String(parsed?.body || payload.body),
      tag: String(parsed?.tag || payload.tag),
      department: String(parsed?.department || payload.department),
      url: String(parsed?.url || '/'),
    };
  } catch {
    const text = event.data.text();
    if (text) {
      payload.body = text;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: payload.tag,
      renotify: true,
      data: {
        url: payload.url,
        department: payload.department,
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const department = typeof data.department === 'string' ? data.department : 'notifications';
  const targetUrl = typeof data.url === 'string' ? data.url : '/';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            client.postMessage({
              type: 'INNOWEAR_NOTIFICATION_CLICK',
              department,
            });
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
