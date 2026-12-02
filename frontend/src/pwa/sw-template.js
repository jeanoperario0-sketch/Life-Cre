/* Life OS service worker (ADR-0015, docs/architecture/05-pwa-and-capacitor.md §2).
 * Generated into dist/sw.js at build time; the version and precache list below are filled in by
 * the build. Rules:
 *  - The app shell (HTML, JS, CSS, fonts, icons) is precached per build version.
 *  - /api, /sanctum and health checks are never handled or cached: member data stays off the device.
 *  - Navigations go to the network first and fall back to the cached shell when offline; the shell then
 *    shows its own "You're offline" banner.
 *  - A new version waits until the member chooses "Reload" (SKIP_WAITING message).
 */
const VERSION = '__LIFEOS_VERSION__'
const PRECACHE = __LIFEOS_PRECACHE__
const CACHE = `lifeos-shell-${VERSION}`
const NEVER = ['/api/', '/sanctum/', '/up', '/health/']

/** Exported for tests through the build plugin; the worker uses it directly. */
function strategyFor(url, method, mode, origin) {
  if (method !== 'GET' || url.origin !== origin) return 'network'
  if (NEVER.some((prefix) => url.pathname === prefix || url.pathname.startsWith(prefix))) return 'network'
  if (mode === 'navigate') return 'navigate'
  if (PRECACHE.includes(url.pathname)) return 'cache'
  return 'network'
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('lifeos-shell-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const strategy = strategyFor(new URL(request.url), request.method, request.mode, self.location.origin)
  if (strategy === 'network') return
  if (strategy === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/index.html', { cacheName: CACHE })))
    return
  }
  event.respondWith(caches.match(request, { cacheName: CACHE }).then((hit) => hit || fetch(request)))
})
