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
 *  - A new version waits until the member chooses "Reload" (SKIP_WAITING message) or every Life OS window is
 *    closed. The message counts only from a Life OS page (a client under this worker's scope): other apps on the
 *    same origin (a github.io site serves all of its owner's apps) may post SKIP_WAITING to every registration.
 *  - Other apps on the same origin may also delete every cache. When a request under the base path misses this
 *    version's cache because the cache is gone, the request is answered from the network as above, and the
 *    precache is filled again (the same files, the same cache: 'reload' requests, all under the base path).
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

/** Fills this version's cache with every precached file, bypassing the HTTP cache. URLs are relative to this worker. */
function precache() {
  return caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))))
}

/** The refill in progress, so the many misses of one page load start one refill only. */
let refilling = null

/**
 * Fills the precache again if this version's cache is gone (another app on the origin deleted it). A refill that
 * fails (offline) leaves no empty cache behind, so a later miss tries again. Never throws.
 */
function refillIfGone() {
  refilling ??= caches
    .has(CACHE)
    .then((present) => (present ? undefined : precache().catch(() => caches.delete(CACHE))))
    .catch(() => undefined)
    .finally(() => {
      refilling = null
    })
  return refilling
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('lifeos-shell-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

/** True for a message from a Life OS page: a client whose URL is under this worker's scope. */
function fromLifeOs(source) {
  return !!source && typeof source.url === 'string' && source.url.startsWith(self.registration.scope)
}

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING' && fromLifeOs(event.source)) self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const strategy = strategyFor(new URL(request.url), request.method, request.mode, self.location.origin, BASE)
  if (strategy === 'network') return
  if (strategy === 'navigate') {
    const fromHost = () =>
      fetch(request).then((response) => (response.status >= 400 ? fetch(navigationFallback(BASE)).catch(() => response) : response))
    event.respondWith(
      caches.match(navigationFallback(BASE), { cacheName: CACHE, ignoreVary: true }).then((hit) => {
        if (hit) return hit
        event.waitUntil(refillIfGone())
        return fromHost()
      }),
    )
    return
  }
  event.respondWith(
    caches.match(request, { cacheName: CACHE, ignoreVary: true }).then((hit) => {
      if (hit) return hit
      event.waitUntil(refillIfGone())
      return fetch(request)
    }),
  )
})
