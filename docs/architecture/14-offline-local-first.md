# 14 — Offline, on one device

| Field | Value |
|---|---|
| Plan | Offline foundation (Plan 1 of 7) |
| Date | 2026-12-10 |
| Decisions | ADR-0027 (supersedes ADR-0024, ADR-0025, ADR-0026 for member data and runtime; amends ADR-0003, ADR-0004, ADR-0008, ADR-0015) |
| Design | `docs/superpowers/specs/2026-12-10-offline-local-first-design.md` |
| Code | `frontend/src/local/` (worker, database, lock, backup), `frontend/src/pwa/` (service worker, updates, install), `frontend/scripts/publish-site.mjs` |

Life OS is an installable web app that keeps all member data on the device and works with no internet. This
document is the reference for how the foundation behaves: where data lives, the lock rules, the backup file format,
updates, and publishing. Module screens are moved onto this foundation in Plans 2–7; until a module is moved, its
screens are not backed by local data.

---

## 1. What runs where

```mermaid
flowchart LR
    ui["Page (React)<br/>TanStack Query hooks<br/>apiRequest()"] -- "method + path + body<br/>(postMessage)" --> worker["Database worker<br/>local handlers<br/>lock service, key ring"]
    worker --> opfs[("OPFS, folder life-os/<br/>database/ (opfs-sahpool pool)<br/>pre-migration.sqlite3<br/>pre-import.sqlite3")]
    sw["Service worker<br/>precache of this version"] -. "app files only" .-> ui
    pages["GitHub Pages<br/>/life-os-app/"] -. "new versions, version.json<br/>(online only)" .-> sw
```

- `apiRequest` (`frontend/src/services/api-client.ts`) no longer calls a server. It sends the method and path to the
  database worker, whose handlers answer with the same response shapes and error envelope as before (ADR-0007).
- The worker opens SQLite (`@sqlite.org/sqlite-wasm`, VFS `opfs-sahpool`, which needs no `SharedArrayBuffer`). The
  pool allows one holder: a second tab or window shows "Life OS is open in another tab or window" with Retry.
- Migrations (`frontend/src/local/db/migrations/NNNN_name.sql`, numbered without gaps, version kept in
  `PRAGMA user_version`) run at start inside a transaction, after the database is copied to
  `pre-migration.sqlite3`. A failed or interrupted migration puts the copy back on the next start, and the app says so.
- A write that runs out of space answers `507 storage_full` and rolls back. That covers `SQLITE_FULL`,
  `SQLITE_IOERR_WRITE`, `SQLITE_IOERR_FSYNC`, `SQLITE_IOERR_TRUNCATE` and a browser `QuotaExceededError`. The
  `opfs-sahpool` VFS reports a full device as a plain `SQLITE_IOERR` and keeps the browser's error to itself, so the
  worker notes a `QuotaExceededError` thrown by a file write and attaches it to the failed statement
  (`frontend/src/local/db/database.ts`). Any other disk error stays `500 local_error`.
- Nothing is sent over the network but requests for the app's own files. The built page's Content Security Policy
  sets `connect-src 'self'`.
- **One folder in OPFS.** Every Life OS file is in the OPFS folder `life-os/`: the pool in `life-os/database/`, and
  `life-os/pre-migration.sqlite3` and `life-os/pre-import.sqlite3`. Erase removes `life-os/` and nothing else. The
  only thing Life OS cannot keep inside it is `opfs-sahpool`'s own start-up check, which creates and at once removes a
  `.opfs-sahpool-sync-check-*` file in the OPFS root. No Life OS data exists on any device under the earlier layout
  (files in the OPFS root, pool in `.lifeos/`): the app has not been published, so no layout migration is needed.

### 1.1 Shared origin

GitHub Pages serves every app published from one account under one origin, `https://jeanoperario0-sketch.github.io`.
The owner's Neja App (`/neja-app/`) is already there, so Life OS at `/life-os-app/` shares its origin:

- OPFS, IndexedDB, `localStorage` and the Cache Storage are per origin, not per path. **A script of any other app on
  the same origin can read, change or delete Life OS's storage and caches**, including the unencrypted records the
  lock does not cover (ADR-0027 accepted risk). The service-worker scopes keep the apps' page loads apart, not their
  storage.
- Neja App's update flow deletes every cache (`caches.keys()`) and posts `SKIP_WAITING` to every waiting
  registration. Life OS guards against both:
  - Its service worker refills its precache when a request under `/life-os-app/` misses because this version's cache
    is gone. The request is answered from the network as usual; the refill fetches only the app's own files with
    `cache: 'reload'`. A refill that fails (offline) leaves no empty cache, so the next miss tries again.
  - It takes `SKIP_WAITING` only from a client whose URL is under its own scope.
  - Its OPFS files are all in `life-os/` (above), and erase removes only that folder.
- These lower the risk from other apps' code doing ordinary things. They do not stop a script on the same origin
  that sets out to read Life OS's data. Only a dedicated origin isolates Life OS fully: a Pages site of its own
  account or organisation (`<name>.github.io` as the root site), or a custom domain. Choosing one is an owner
  decision, best made before the first publish (after it, moving the data needs a backup and restore). A custom
  domain is configured with a `CNAME` file in the published repository; `publish-site.mjs` already keeps `CNAME`.

## 2. Lock rules

Code: `frontend/src/local/lock/lock-service.ts`, `frontend/src/local/crypto/keys.ts`,
`frontend/src/local/handlers/foundation.ts`, `frontend/src/modules/lock/`.

| Rule | Behaviour |
|---|---|
| PIN | Digits only, 6 to 12. Set on first launch with the profile, in one transaction |
| Keys | PBKDF2-HMAC-SHA-256, 600,000 iterations, 16-byte random salt, derives a key-wrapping key. It wraps a random AES-GCM 256-bit data key (12-byte random IV per encryption). Stored: salt, iteration count, wrapped key and its IV. Never stored: the PIN or the unwrapped key |
| While locked | Every local route answers `423 locked` except `GET /local/lock`, `POST /local/lock/setup`, `POST /local/lock/unlock` and `POST /local/erase` (erase needs the typed word `ERASE`, so a forgotten PIN never traps the member) |
| Wrong PIN | No delay for the first 5 failures in a row; then 30 s, doubling per further failure, capped at 900 s (15 min). During a delay an attempt is refused without checking the PIN and without counting. A right PIN clears the count. The data is never wiped |
| Change PIN | Needs the current PIN (a wrong one counts as a failed attempt under the same rule). Re-wraps the same data key under the new PIN; encrypted data is not re-encrypted |
| Auto-lock | Locks after the app has been hidden for 1, 5, 15 or 30 minutes (Settings → Security; default 5). Coming back after the time has passed locks before anything shows |
| Locking | The worker drops the unwrapped key ring; an unlock still deriving its key when the lock happens does not install it. The page then removes every cached query and mutation except the lock status (`clearMemberData`), so no member data stays in memory. Any `423` answer does the same |
| Forgotten PIN | Encrypted journal content cannot be recovered by anyone. The member can erase all data and start again |

**Clock changes.** The delay is stored as `locked_until`. If the device clock moves backwards, the remaining wait
could look longer than the rule allows; the lock service then resets `locked_until` to now plus the delay allowed
for the current failure count. A backwards clock change can never extend the delay beyond its rule (at most 900 s),
and the wait still counts down.

**What the lock protects.** The lock gates the app. The ADR-0008 set (journal titles and bodies, drafts, notes,
reflection template text, attachment bytes) is encrypted with the data key once the Journal module moves to the
device (Plan 4). Other records, such as mood, gratitude and money, are stored unencrypted in the browser's storage.
Someone who copies the device storage or a backup file can try PINs offline without any delay (ADR-0027, accepted
risk); a longer PIN is the mitigation.

## 3. Backup file format

Code: `frontend/src/local/backup/backup-format.ts`, `backup-service.ts`. File name
`life-os-backup-YYYY-MM-DD.lifeos` (device local date).

```text
LIFEOS-BACKUP\n
<header JSON, UTF-8, one line>\n
<sealed container: 12-byte IV, AES-GCM ciphertext and 16-byte tag, under the data key>
```

Header fields (plain text; they hold what is needed to unwrap the data key with the PIN, never a key or member data):

| Field | Meaning |
|---|---|
| `format` | `1` |
| `schema_version` | The database's migration version (`PRAGMA user_version`) when exported |
| `created_at` | ISO 8601 time of the export |
| `app_version` | The Life OS version that made it |
| `kdf.salt` | Base64 PBKDF2 salt |
| `kdf.iterations` | PBKDF2 iteration count. Refused above 10,000,000, so a crafted header cannot keep the worker busy, and below 600,000 (`not_backup`), so a restore can never install a PIN key that is cheaper to guess than the ones Life OS makes |
| `wrapped_key` | Base64 data key wrapped under the PIN-derived key |
| `wrap_iv` | Base64 IV of that wrapping |

The container, once decrypted, is a list of entries, one after another, little-endian:
`[u32 name length][name, UTF-8][u64 size][bytes]`. `database.sqlite3` comes first; `files/...` entries are allowed
(attachments, from Plan 4). Names are unique and never empty.

Import checks everything before the current data is touched: magic and header (`not_backup`), a cut file
(`truncated`), the PIN (`wrong_pin`, "Use the PIN you had when you made it"), authentication of the sealed part
(`damaged`), and a schema newer than this copy of Life OS (`backup_too_new`). Then it locks, saves the current data
to `pre-import.sqlite3`, replaces the database and runs any newer migrations. If anything fails after that, the copy
is put back, also on the next start if the tab died. The restored database carries its own lock, so afterwards Life
OS opens with the PIN the backup was made with.

A restore runs alone (`frontend/src/local/host.ts`). It starts only once every request already running has finished,
and while it runs every other request, a second import included, answers `409 restore_running` ("A restore is
running. Wait for it to finish."); only `GET /local/lock` still answers. Paths are matched the way the router matches
them. A PIN change that was deriving its keys when the app locked (auto-lock, Lock now, or the restore's own lock)
writes nothing and answers `423 locked`.

There is no separate backup password (owner, ADR-0027). The export screen says the file is protected only by the PIN
and must be kept private. The backup reminder shows when the last backup is older than 14 days, or when there is no
backup and member data exists.

## 4. Updates

Code: `frontend/src/pwa/sw-template.js`, `vite-plugin.ts`, `pwa.ts`; Settings → App.

- The build writes `sw.js` with a precache list of every file the app needs (pages, JS including lazy routes and the
  database worker, CSS, `sqlite3.wasm`, fonts, icons, manifest), as paths relative to `sw.js`, so one build works at
  `/` or under `/life-os-app/`. `npm run check:precache` fails the build if any file is missing from the list or a
  path is absolute. The precache is filled with `cache: 'reload'`.
- The worker handles only `GET` requests for the app's own files under its base path. There is no `/api`: nothing
  else is handled or cached. `version.json` is never cached.
- **Cache-first.** Every page opens from this version's cached `index.html`, online or not. New code arrives only
  through a service-worker update: the browser's own check, an hourly check in long-lived tabs, or Settings → App →
  Check for updates, which fetches `version.json` (`{ version, build }`) with `cache: 'no-store'` and sends nothing
  about the member. All of these need the device to be online.
- A downloaded version waits. The banner says "A new version of Life OS is ready. Save what you're writing, then
  reload." The new version is applied when the member chooses **Reload**, or once every Life OS window is closed
  (the browser activates it at the next start). `SKIP_WAITING` is taken only from a Life OS page (§1.1).
- If another app on the origin deleted this version's cache, the worker refills it on the next miss (§1.1).
- **Newer data.** If the database was written by a newer version than the running copy, the worker opens nothing and
  the app shows "This copy of Life OS is older than your data. Reload to update." Reload there activates the newer
  version (already downloaded, or fetched then); a plain reload would open the cached older copy again.

## 5. Publishing

`npm run publish:site` (`frontend/scripts/publish-site.mjs`), run by the owner:

1. Refuses a working tree with uncommitted changes.
2. Builds with `LIFEOS_BASE=/life-os-app/`, set from Node so Git Bash cannot rewrite it. The build runs the type
   check and the precache check.
3. Checks `index.html`, `sw.js` and `version.json` exist and that `index.html` was built for `/life-os-app/`.
4. Writes `dist/404.html` as a copy of `index.html`: GitHub Pages answers a first visit to a deep link (for example
   `/life-os-app/today`, before the service worker is installed) with `404.html`, which then opens the app. It is
   written after the precache check; the service worker never needs it. Writes `dist/.nojekyll`.
5. Clones `jeanoperario0-sketch/life-os-app` (depth 1) into a temporary folder, replaces every file except `.git`,
   `README.md`, `.nojekyll` and `CNAME` (kept should a custom domain ever be set, §1.1), commits `Publish Life OS <version> (build <commit>)` with the values from
   `dist/version.json`, and pushes to `main` without force. Nothing is pushed when the build is unchanged.

`npm run publish:site -- --dry-run` does steps 2 to 4 (warning instead of refusing on a dirty tree), lists the files
and the commit message, and stops before any network access.

Not yet done: the public repository does not exist and Pages is not turned on. Both, and the first publish, wait for
the owner.

## 6. Retired, still in the repository

These belong to the server and APK setup that ADR-0027 retires. They are kept until a later plan removes them; do not
extend them.

| Item | State |
|---|---|
| `backend/` (Laravel), `infrastructure/`, `docker-compose.yml`, `scripts/home-server.sh`, `scripts/release-rehearsal.sh` | Not run or deployed. The rules in `backend/app/Domain/*` and their Pest tests are the source for porting each module (Plans 2–6) |
| `.github/actions/smoke`, `.github/workflows/release.yml` | Refer to the retired server deployment; removed in Plan 7 |
| `.github/workflows/android-apk.yml`, `frontend/android`, `frontend/ios`, the "Get the Android app" link component | Refer to the retired APK; removed or retired in Plan 7. The link has no address in this build (`ANDROID_APK_URL` is empty), so it never shows and the built files name no private repository |
| `docs/operations/` (deployment, home server, mobile, runbooks, go/no-go) | Describe the retired server runtime (ADR-0024..0026); `docs/operations/pwa.md` is updated for this design |
| `docs/api/openapi.yaml` | No longer a server contract; the shape reference for the local handlers |

## 7. Tests

| What | Where |
|---|---|
| Handlers, lock, keys, delay rule and clock reset, migrations and rollback, backup format and round trip, import refusals, erase | Vitest, `frontend/src/local/**/*.test.ts` (`npm test`) |
| The real `opfs-sahpool` pool on an in-memory OPFS: the `life-os/` layout, erase leaving other apps' files, a full device on a real `INSERT` | Vitest, `frontend/src/local/db/opfs-pool.test.ts` (`src/test/fake-opfs.ts`) |
| Service worker routing, precache refill, `SKIP_WAITING` scope, update check, install | Vitest, `frontend/src/pwa/pwa.test.tsx` |
| The built app under `/life-os-app/`: setup, unlock, offline open, backup download, erase and restore, a second tab, no outside requests, no console errors or CSP violations, axe (WCAG A and AA, serious and critical) and no sideways scrolling at 320 px on setup, unlock, Today, Backup and data, App, Erase and the busy screen | Playwright, `frontend/e2e-offline/` (`npm run test:offline`) |
