# Progressive web app

Life OS is an installable web app that works offline on one device (ADR-0027). Member data lives on the device in
SQLite; the service worker only keeps the app's own files. Published at `https://jeanoperario0-sketch.github.io/life-os-app/`
(base path `/life-os-app/`) once the owner creates the site repository; not published yet. Full design:
`docs/architecture/14-offline-local-first.md`.

## Files

| File | Purpose |
|---|---|
| `frontend/public/manifest.webmanifest` | Name "Life OS", `start_url` `./today`, `scope` `./`, `display` `standalone`, theme and background `#e6ece8`, icons. Paths are relative; the build sets `id` to the base path |
| `frontend/public/icons/` | `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (mark inside the 80 % safe zone), `apple-touch-icon.png` (180), `icon-1024.png` (store source) |
| `frontend/public/favicon.svg` | Brand mark with a dark-scheme variant |
| `frontend/src/pwa/sw-template.js` | Service worker source; the build writes `dist/sw.js` with the version and precache list |
| `frontend/src/pwa/vite-plugin.ts` | Build step that generates `sw.js`, `version.json` and the manifest `id`, and adds the Content Security Policy (production builds only) |
| `frontend/src/pwa/pwa.ts`, `install.tsx` | Registration, update banner state, update check, install prompt and iOS steps |
| `frontend/scripts/check-precache.mjs` | Fails the build if a file the app loads is not precached or a path is absolute |
| `frontend/scripts/publish-site.mjs` | Builds for `/life-os-app/` and publishes to the GitHub Pages repository (`npm run publish:site`) |
| `frontend/scripts/render-icons.mjs` | Renders every PNG icon and the native splash screens from `scripts/brand-icon*.svg` (`npm run icons`) |

GitHub Pages serves every file with a short browser cache (about 10 minutes) and no custom headers. The precache is
filled with `cache: 'reload'`, so it never pairs an older `index.html` with a newer build.

## Service worker rules

| Request | Strategy |
|---|---|
| Page navigation under the base path | Cache-first: this version's precached `index.html`, online or not. Only if it is missing, the network (a deep link the host answers with 404 gets the host's `index.html`) |
| Files in the precache list (JS including the database worker, CSS, `sqlite3.wasm`, fonts, icons, manifest) | Cache-first, precached at install with paths relative to `sw.js` |
| `version.json` | Never handled or cached: always the network |
| Anything else: other paths, other origins, non-`GET` | Not handled |

There is no `/api`: the app talks only to its on-device database worker. Each build gets a new version (hash of the
version, build commit and precache list), so a publish installs a new cache and deletes the old `lifeos-shell-*`
caches when it activates. Tests: `frontend/src/pwa/pwa.test.tsx` (routing rule from the shipped template, update
check, install); `npm run test:offline` (offline open of the built app under `/life-os-app/`).

## Offline

Once the app has opened online one time, it opens and works offline: every file it needs is precached, and member
data is on the device. (Module screens move onto on-device data in Plans 2–7.) The internet is used only to receive
new versions.
Settings → App → Check for updates says "You're offline" when there is no connection.

## Updates

New versions arrive only when online: the browser's own service-worker check, an hourly check in long-lived tabs, or
Settings → App → **Check for updates** (reads `version.json`, sends nothing about the member). A downloaded version
waits; a bar says "A new version of Life OS is ready. Save what you're writing, then reload." with a **Reload**
button. The app never reloads by itself, so typing is never lost. If the data on the device was written by a newer
version, the app opens nothing and says "This copy of Life OS is older than your data. Reload to update."

## Install

- Chromium browsers (Android, desktop Chrome and Edge): Settings → App → **Install Life OS**, and **Install app** in
  the account menu, when the browser offers its install prompt.
- iPhone and iPad Safari: the same Settings button, and **Add to Home Screen** in the account menu, open the three
  Share-menu steps. Not tested in this project.
- Other browsers: Settings → App points to the browser's own menu. Already installed: it says so.

The Capacitor shells never register the service worker; they are retired (ADR-0027) and removed in a later plan.
