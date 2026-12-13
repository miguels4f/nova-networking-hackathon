// Routes service worker (scope /comunidad/): shows the push notifications the server sends (caminos/src/push.ts) and opens or
// focuses the app when one is tapped. It caches nothing and never touches a request: the app works exactly as before.
// A payload is { title, body, url, tag }. A notification is always shown (iOS and Chrome require it for every push).
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('push', (e) => {
  let d = {}
  try {
    d = e.data ? e.data.json() : {}
  } catch {
    d = {}
  }
  const title = typeof d.title === 'string' && d.title ? d.title : 'Routes'
  const options = {
    body: typeof d.body === 'string' ? d.body : '',
    icon: 'assets/icon-green-192.png',
    badge: 'assets/icon-green-192.png',
    data: { url: typeof d.url === 'string' ? d.url : './' },
  }
  if (typeof d.tag === 'string' && d.tag) options.tag = d.tag
  e.waitUntil(self.registration.showNotification(title, options))
})

// Only a path inside this scope is ever opened, whatever the payload says.
const target = (url) => {
  try {
    const u = new URL(url, self.registration.scope)
    return u.origin === self.location.origin && u.pathname.startsWith(new URL(self.registration.scope).pathname) ? u.href : self.registration.scope
  } catch {
    return self.registration.scope
  }
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = target(e.notification.data?.url)
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
      // The app itself only: /comunidad/ or /comunidad/index.html exactly, never another page in the scope such as the React
      // demo at /comunidad/stage.
      const scopePath = new URL(self.registration.scope).pathname
      const isApp = (c) => {
        try {
          const u = new URL(c.url)
          return u.origin === self.location.origin && (u.pathname === scopePath || u.pathname === scopePath + 'index.html')
        } catch {
          return false
        }
      }
      const open = list.find(isApp)
      if (open) {
        // Focus the window that is already open and keep its place (no reload) unless the notification points somewhere else in the app.
        await open.focus()
        if (url !== self.registration.scope && 'navigate' in open) await open.navigate(url).catch(() => {})
        return
      }
      return self.clients.openWindow(url)
    }),
  )
})
