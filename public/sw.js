// Groomers Bay service worker: only here so Android Chrome can show alerts as system notifications.
// No caching (the app always loads fresh) and no push. Web Push for a closed app is a later phase.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

// Tapping a notification brings the app back to the front, or opens it.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => (windows[0] ? windows[0].focus() : self.clients.openWindow('/'))),
  )
})
