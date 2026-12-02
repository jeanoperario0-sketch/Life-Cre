# Progressive web app

R1 ships the web app as an installable PWA (ADR-0015). It is **online-first**: no member data is stored on the
device until offline rules are decided (OQ-03, OFF-001..006).

## Files

| File | Purpose |
|---|---|
| `frontend/public/manifest.webmanifest` | Name "Life OS", `start_url` `/today`, `display` `standalone`, theme and background `#e6ece8`, icons |
| `frontend/public/icons/` | `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (mark inside the 80 % safe zone), `apple-touch-icon.png` (180), `icon-1024.png` (store source) |
| `frontend/public/favicon.svg` | Brand mark with a dark-scheme variant |
| `frontend/src/pwa/sw-template.js` | Service worker source; the build writes `dist/sw.js` with the version and precache list |
| `frontend/src/pwa/vite-plugin.ts` | Build step that generates `sw.js` (production builds only) |
| `frontend/src/pwa/pwa.ts`, `install.tsx` | Registration, update banner state, install prompt and iOS steps |
| `frontend/scripts/render-icons.mjs` | Renders every PNG icon and the native splash screens from `scripts/brand-icon*.svg` (`npm run icons`) |

nginx serves `sw.js` and the manifest with `Cache-Control: no-cache` and hashed assets as immutable.

## Service worker rules

| Request | Strategy |
|---|---|
| `/api/*`, `/sanctum/*`, `/up`, `/health/*` | Never handled: straight to the network, never cached |
| Page navigation | Network first; offline, the cached app shell (`/index.html`) |
| Files in the build (JS, CSS, fonts, icons, manifest) | Cache first, precached at install |
| Anything else, other origins | Not handled |

Each build gets a new version (hash of the precache list), so a deploy installs a new cache and deletes the old
`lifeos-shell-*` caches when it activates. Tests: `frontend/src/pwa/pwa.test.tsx` checks the routing rule from
the shipped template; the smoke suite checks registration, that no `/api/` or `/sanctum/` response is in Cache
Storage, and the offline shell.

## Supported offline behavior (R1)

- Offline, the app shell opens and shows "You're offline. Changes can't be saved until you reconnect."
- Pages that need data show their normal load-error state; nothing is queued for later and nothing is saved.
- Member data never enters Cache Storage, IndexedDB or local storage. Signing out leaves nothing readable.

## Updates

When a new version is installed while the app is open, a bar says "A new version of Life OS is ready. Save what
you're writing, then reload." with a **Reload** button. The app never reloads by itself, so typing is never lost.
Long-lived tabs check for updates hourly.

## Install

- Chromium browsers (Android, desktop Chrome and Edge): **Install app** appears in the account menu only when
  the browser offers its install prompt (PL-05).
- iPhone and iPad Safari: **Add to Home Screen** in the account menu opens the three Share-menu steps (PL-04).
- Other browsers, or the app already installed: no install item.

The Capacitor shells never register the service worker.
