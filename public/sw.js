self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'ABSTracker Alert',
    body: 'New message or fleet update.',
    tag: 'abstracker-push',
    data: { view: 'devices', url: '/?notifView=devices' },
  };

  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = {
        ...payload,
        ...parsed,
        data: { ...payload.data, ...(parsed.data || {}) },
      };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  const showTask = self.registration.showNotification(payload.title, {
    body: payload.body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: payload.tag || 'abstracker-push',
    renotify: true,
    vibrate: [120, 60, 120],
    requireInteraction: false,
    data: payload.data,
    actions: [{ action: 'open', title: 'Open Portal' }],
  });

  const badgeTask =
    self.navigator && 'setAppBadge' in self.navigator
      ? self.navigator.setAppBadge(1).catch(() => {})
      : Promise.resolve();

  event.waitUntil(Promise.all([showTask, badgeTask]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl =
    data.url ||
    `/?notifView=${encodeURIComponent(data.view || 'devices')}${
      data.roomId ? `&notifRoom=${encodeURIComponent(data.roomId)}` : ''
    }`;

  const clearBadge =
    self.navigator && 'clearAppBadge' in self.navigator
      ? self.navigator.clearAppBadge().catch(() => {})
      : Promise.resolve();

  const focusOrOpen = self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({ type: 'ABSTRACKER_NOTIF_CLICK', data });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    });

  event.waitUntil(Promise.all([clearBadge, focusOrOpen]));
});
