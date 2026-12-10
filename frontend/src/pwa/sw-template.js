/* Life OS service worker (ADR-0015, docs/architecture/05-pwa-and-capacitor.md §2).
 * Generated into dist/sw.js at build time; the version and precache list below are filled in by
 * the build. Rules:
 *  - Everything the app needs to open offline (HTML, JS, CSS, the database worker and its wasm, fonts,
 *    icons, manifest) is precached per build version. Paths are relative to this file, so the same build
 *    works at the site root or under a sub-path such as /life-os-app/.
 *  - Only the app's own files under its base path are handled. Anything else, and version.json (the update
 *    check), goes to the network untouched and is never cached.
 *  - Navigations are cache-first: every page opens from this version's precached index.html under the base
 *    path, online or not. The network is used only if that file is missing from the cache; a deep link such
 *    as ./today, which a static host answers with 404, then gets the host's index.html instead.
 *  - New versions arrive only through the service worker update (the browser or registration.update()
 *    fetches sw.js). Serving a newer index.html from the network instead would run new code, and its
 *    database migrations, before its files are cached, then leave the older cached code on a migrated
 *    database.
 *  - The precache is filled with cache: 'reload', bypassing the HTTP cache: index.html, the manifest and
 *    icons are not hashed, and a host may let browsers keep them (GitHub Pages: 10 minutes), which could
 *    pair an older index.html with this version's files.
 *  - Cache lookups ignore Vary: a host answering "Vary: Origin" would otherwise miss for the page's
 *    crossorigin module scripts, and the app would not open offline.
 *  - A new version waits until the member chooses "Reload" (SKIP_WAITING message).
 */
const VERSION = '__LIFEOS_VERSION__'
const PRECACHE = __LIFEOS_PRECACHE__
const CACHE = `lifeos-shell-${VERSION}`
/** The app's base path, e.g. "/life-os-app/": the folder this worker is served from. */
const BASE = new URL('./', self.location.href).pathname

/** Exported for tests through the build plugin; the worker uses it directly. */
function strategyFor(url, method, mode, origin, base) {
  if (method !== 'GET' || url.origin !== origin || !url.pathname.startsWith(base)) return 'network'
  if (mode === 'navigate') return 'navigate'
  if (PRECACHE.includes(url.pathname.slice(base.length))) return 'cache'
  return 'network'
}

/** The cached page every navigation opens. */
function navigationFallback(base) {
  return `${base}index.html`
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' })))))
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
  const strategy = strategyFor(new URL(request.url), request.method, request.mode, self.location.origin, BASE)
  if (strategy === 'network') return
  if (strategy === 'navigate') {
    const fromHost = () =>
      fetch(request).then((response) => (response.status >= 400 ? fetch(navigationFallback(BASE)).catch(() => response) : response))
    event.respondWith(caches.match(navigationFallback(BASE), { cacheName: CACHE, ignoreVary: true }).then((hit) => hit || fromHost()))
    return
  }
  event.respondWith(caches.match(request, { cacheName: CACHE, ignoreVary: true }).then((hit) => hit || fetch(request)))
})
