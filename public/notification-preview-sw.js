self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      const inbox = new URL('/u/portal/dashboard/notifications', self.location.origin);
      const existing = clients.find((client) => client.url === inbox.href);
      if (existing) return existing.focus();
      return self.clients.openWindow(inbox.href);
    }),
  );
});
