// Ottobay service worker: system notifications (Android Chrome needs a service worker for them) and Web Push,
// so alerts still arrive when the app is closed or the phone is locked. The pushes come from the send-alerts
// Edge Function. No caching: the app always loads fresh.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

// The only pages a push may open, so a notification can never send someone off the site.
const PAGES = ['/', '/groomer', '/office']

const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true })

// A push is { title, body, tag, url }. The tag is the same as the in-app alert's, so the phone replaces rather than
// doubles. When the app is open and in front, the in-app banner already shows it, so no notification.
self.addEventListener('push', (event) => {
  let alert
  try {
    alert = event.data.json()
  } catch {
    return
  }
  const url = PAGES.includes(alert.url) ? alert.url : '/'
  event.waitUntil(
    windows().then((open) => {
      if (open.some((w) => w.visibilityState === 'visible' && w.focused)) return
      return self.registration.showNotification(alert.title || 'Ottobay', {
        body: alert.body,
        tag: alert.tag,
        icon: '/brand/ottobay-icon-192.png',
        badge: '/brand/ottobay-icon-192.png',
        data: { url },
      })
    }),
  )
})

// Tapping a notification brings the app to the front on the right page (Eyad's dashboard or the office board),
// or opens it there. In-app notifications carry no page: they just bring the app back.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = event.notification.data?.url
  event.waitUntil(
    windows().then(async (open) => {
      const win = open[0]
      if (!win) return self.clients.openWindow(url || '/')
      await win.focus()
      if (url && new URL(win.url).pathname !== url) await win.navigate(url).catch(() => undefined)
    }),
  )
})
