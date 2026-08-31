/* PhoneScout service worker: offline shell + push notifications. */
const CACHE = 'phonescout-v1'
const SHELL = ['/', '/alerts', '/settings', '/manifest.webmanifest', '/icons/icon-192.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // A missing shell entry must not block installation.
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  // API responses must always be live; only the shell is served from cache.
  if (url.pathname.startsWith('/api/')) return

  event.respondWith(
    fetch(request)
      .then((response) => {
        const copy = response.clone()
        caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {})
        return response
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match('/'))),
  )
})

self.addEventListener('push', (event) => {
  let payload = { title: 'PhoneScout', body: 'A new match is waiting.', url: '/' }
  try {
    if (event.data) payload = { ...payload, ...event.data.json() }
  } catch {
    if (event.data) payload.body = event.data.text()
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      image: payload.image || undefined,
      tag: payload.tag || 'phonescout',
      renotify: true,
      data: { url: payload.url || '/' },
      actions: [{ action: 'open', title: 'View listing' }],
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = event.notification.data?.url || '/'
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      // Reuse an open tab when the target is inside the app.
      const isInternal = target.startsWith('/')
      if (isInternal) {
        for (const client of clients) {
          if (new URL(client.url).origin === self.location.origin && 'navigate' in client) {
            return client.navigate(target).then((c) => c && c.focus())
          }
        }
      }
      return self.clients.openWindow(target)
    }),
  )
})
