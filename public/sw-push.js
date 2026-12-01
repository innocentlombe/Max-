/* eslint-disable no-undef */
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {
    title: 'InnoWear Alert',
    body: 'You have a new notification.',
    tag: 'innowear-alert',
    department: 'notifications',
    url: '/',
    orderRef: '',
    audience: 'all',
  };

  try {
    const parsed = event.data.json();
    payload = {
      title: String(parsed?.title || payload.title),
      body: String(parsed?.body || payload.body),
      tag: String(parsed?.tag || payload.tag),
      department: String(parsed?.department || payload.department),
      url: String(parsed?.url || '/'),
      orderRef: String(parsed?.orderRef || ''),
      audience: String(parsed?.audience || 'all'),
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
      vibrate: [120, 60, 120],
      data: {
        url: payload.url,
        department: payload.department,
        orderRef: payload.orderRef,
        audience: payload.audience,
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const department = typeof data.department === 'string' ? data.department : 'notifications';
  const targetUrl = typeof data.url === 'string' ? data.url : '/';
  const orderRef = typeof data.orderRef === 'string' ? data.orderRef : '';
  const audience = typeof data.audience === 'string' ? data.audience : 'all';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            client.postMessage({
              type: 'INNOWEAR_NOTIFICATION_CLICK',
              department,
              url: targetUrl,
              orderRef,
              audience,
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
