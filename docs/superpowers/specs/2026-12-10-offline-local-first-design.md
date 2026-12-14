# Life OS offline, on one device — design

Date: 2026-12-10. Status: approved by the owner on 2026-12-10. As its first task, step 1 records this as a new ADR that
supersedes the baseline rules it reverses (PostgreSQL as source of truth, server-side authorization, Laravel and
Sanctum for member data). Owner decisions in this document are marked **(owner)**;
calls made by Claude are marked **(Claude's call)** and can be corrected.

## 1. Intent and the why

The installed Android test app shows "This app isn't connected to Life OS yet": it has no server to talk to, and
no server runs anywhere (Docker is stopped, Tailscale is not installed, no `LIFEOS_APP_URL`). Rather than host a
server, the owner wants Life OS to work the way the owner's Neja App works
(https://jeanoperario0-sketch.github.io/neja-app/):

- **All features and all screens work with no internet. (owner)**
- **The data lives on the device, in SQLite. (owner)**
- **The internet is used only to receive new versions published by the developer. (owner)**
- **One device only. No sync between devices. (owner)**
- **A web app installed on the phone from the browser, like Neja App (approach C). (owner)**
- **A PIN lock, with the journal encrypted under it. (owner)**

Success: the owner opens the install link once on the phone, installs Life OS, sets a PIN, and from then on uses
every module in airplane mode. When the phone is online, a newer published version is picked up and the data
survives the update.

## 2. Goals, non-goals, anti-goals

Goals

- Every current module works offline on the device: Today, self-care (water, sleep, mood and emotions, gratitude,
  activity, meals, focus, care routines), Plan (habits, tasks, routine blocks, events, day planner, calendar,
  goals), Journal and growth (entries, drafts, tags, search, notes, templates, image attachments, skills, courses,
  library, learning sessions), Money (expenses, income, categories, budgets, savings), Insights (weekly and monthly
  reports), Notifications (in-app), Settings.
- The business rules stay the same as today (`docs/architecture/08-planning-rules.md`, `09-journal-and-growth.md`,
  `10-finance-rules.md`, `11-notifications-and-reports.md`, ADR-0006, ADR-0018, ADR-0021). Only where they run
  changes: in the app, not on the server.
- Install from the browser; automatic update when online; data kept across updates.
- Export a backup file and import it again (the only protection against a lost phone).

Non-goals

- Sync, multiple devices, sharing, accounts, sign-in, registration, invites, two-factor, email of any kind.
- A server of any kind. The Laravel backend is not run, deployed, or extended.
- Store release, the Capacitor APK, iOS app.
- Reminders or notifications while the app is closed (they need push from a server).
- New features. This is a move of existing features, not an expansion.

Anti-goals (failure even if it "works")

- Data lost during an app update or a database schema change.
- Journal text readable from the device storage or a backup file without the PIN, other than by brute-forcing
  the PIN (an accepted limit, see 3 and 5.4).
- Any member data sent over the network. The only network traffic is fetching the app's own files.
- A slow or janky UI because database work blocks the main thread.

## 3. Constraints

- **Hosting:** GitHub Pages from a separate **public** repository holding only built files, for example
  `jeanoperario0-sketch/life-os-app` served at `https://jeanoperario0-sketch.github.io/life-os-app/`. The source
  stays in the private `Life-Cre` repository. This copies Neja App's setup
  (`my-recipe-book/scripts/publish-site.mjs`). The app is served under a sub-path, not `/`.
- **No custom HTTP headers on GitHub Pages:** no COOP/COEP, so no `SharedArrayBuffer`. The SQLite storage must
  work without it.
- **Browser storage can be evicted.** Installed PWAs on Chrome for Android and on iOS home screens are normally
  kept, but the app must request persistent storage (`navigator.storage.persist()`) and keep reminding the member
  to back up.
- **PIN strength is limited.** A 6-digit PIN can be brute-forced offline by someone who copies the device storage.
  The lock protects against someone picking up an unlocked phone and against casual reading of a backup file. It
  is not protection against a forensic attacker. The Settings copy must say this plainly.
- **Wellness copy rules stay:** personal tracking only, no diagnosis (CLAUDE.md).
- **Existing frontend stack stays:** React, TypeScript, Vite, Tailwind, shadcn/ui, TanStack Query, React Hook
  Form, Zod, Vitest, Playwright.

## 4. Approaches considered

- **A. SQLite WebAssembly in a web app and inside the APK.** One storage layer for both. Rejected by the owner in
  favor of C: the APK adds a second install path and a manual APK update step for no gain on one device.
- **B. Native SQLite plugin in the APK plus WebAssembly SQLite on the web.** Two storage backends to keep in step
  and twice the testing. Rejected: little gain at one-device scale.
- **C. Installable web app only, SQLite WebAssembly, hosted on GitHub Pages. (owner: chosen)** Same model as Neja
  App: one install path, updates are automatic through the service worker.
- Dropped early: IndexedDB as the store (the owner asked for SQLite; Neja uses IndexedDB, but SQLite gives real
  queries for reports and money totals); running the PHP backend on the phone (not workable).

## 5. Design

### 5.1 Storage

**(Claude's call)** Official SQLite WebAssembly build (`@sqlite.org/sqlite-wasm`, current stable release, version
confirmed when installing) with the `opfs-sahpool` VFS, which works without COOP/COEP. The database runs in a
dedicated Web Worker; the UI talks to it by message. One database file per device.

- Schema: SQLite tables derived from `docs/database/ERD.md`, minus everything for accounts, sessions, tokens,
  audit, email, jobs, and server-only tables. No `user_id` columns: one device has one member.
- Money stays integer minor units (SQLite `INTEGER` is 64-bit), never floating point (ADR-0021).
- Record IDs stay UUIDs generated in the app. Optimistic `version` fields may stay for consistency with the
  existing response shapes but there is no concurrency to guard.
- Image attachments: stored as files in OPFS, encrypted like journal text, referenced from SQLite.
- Schema migrations are numbered SQL files bundled with the app and run on start inside a transaction. **Before
  any migration runs, the app writes a copy of the database file to OPFS** and keeps the last one, so a failed
  migration can roll back.

### 5.2 Where the rules live: a local API behind the existing hooks

**(Claude's call)** Each module's `api.ts` keeps its TanStack Query hooks and Zod response schemas. The single
change is underneath: `apiRequest` in `frontend/src/services/api-client.ts` no longer calls `fetch('/api/v1/…')`
but dispatches the same method and path to a local handler running in the database worker. The handlers return
the same response shapes and the same error envelope (`validation_failed`, `not_found`, and so on) that
`docs/api/openapi.yaml` defines today. So:

- Screens, forms, and hooks barely change; most existing component tests keep working with the local handlers in
  place of MSW.
- The rules now in `backend/app/Domain/*` (about 7,700 lines of PHP) are ported to TypeScript handlers in the
  frontend, module by module, guided by the backend's Pest tests and the architecture rule documents.
- Server-side validation becomes validation in the handler (Zod), still separate from the form validation.
- Endpoints that only exist for the server go away: auth, sessions, two-factor, email verification, invites,
  security emails, export jobs, account deletion jobs, health checks.

The OpenAPI file stops being a server contract. It may stay as the shape reference for the local handlers.

### 5.3 PIN lock and encryption

- First launch: the member sets a 6-digit PIN **(Claude's call: 6 digits minimum; longer allowed)**. No account,
  no email.
- **(Claude's call)** A random 256-bit data key is created with WebCrypto. The PIN, through PBKDF2-SHA-256 with a
  high iteration count and a random salt, derives a key-wrapping key that wraps the data key. Only the wrapped key
  and salt are stored. Exactly the set ADR-0008 protects today is encrypted with AES-GCM under the data key:
  journal entry title and body, drafts, notes, reflection template text, and attachment bytes. **(Claude's call)**
  Tag names, gratitude text, mood and meal notes stay plain in SQLite, as they are plain in PostgreSQL today, so
  tag filtering and lists run as SQL. All of them sit behind the lock screen.
- The app opens to a lock screen. Every module, not only Journal, sits behind it. The lock comes back after the
  app goes to the background for a set time **(Claude's call: 5 minutes, adjustable in Settings)**.
- Wrong PIN: increasing delays after repeated attempts **(Claude's call)**. No wipe.
- **Forgotten PIN: journal content cannot be recovered by anyone.** The member can erase all data and start
  again. Settings and the PIN setup screen say this plainly.
- Change PIN: re-wraps the data key; journal data is not re-encrypted.
- Search inside journal text works as today: decrypt and match in the worker.

### 5.4 Backup and restore

- Settings → **Export backup** writes one file: the database plus attachments, encrypted with the data key, with
  the wrapped key and salt in the file header. Restoring needs the PIN that was set when the backup was made.
  **(Claude's call)** The whole file is encrypted, not only the journal.
- **PIN only, no separate backup password. (owner, 2026-12-10)** The owner chose this knowing the trade-off: a
  6-digit PIN can be brute-forced offline in minutes, so a leaked backup file can be read. The export screen says
  so plainly and tells the member to keep the file private (not in shared folders or public cloud links).
- Settings → **Import backup** replaces all data on the device after a confirmation, then runs migrations if the
  backup came from an older version.
- A reminder to back up appears in-app when the last backup is older than a set period **(Claude's call: 14
  days)**.
- **Erase all data** in Settings replaces account deletion.
- **(Claude's call)** No plain-file exports in this project. Today the only export is the server's queued ZIP job;
  the frontend has no export screen (Settings → Privacy is not built). The encrypted backup is the export.
  Readable CSV or ZIP exports can come later as their own change.

### 5.5 Install and updates

- The existing PWA parts (`frontend/src/pwa/`: manifest, generated service worker, update banner, install menu)
  are adapted to the GitHub Pages sub-path: relative URLs in the precache list, Vite `base`, router `basename`.
- The service worker caches the whole app, including the SQLite WebAssembly file, so it opens offline. When
  online, it fetches the page and a `version.json`; a new version shows the existing update banner.
- Settings gets **Install Life OS** (like Neja App's Settings → Install Neja App) and **Check for updates**.
- **Publishing (Claude's call):** a local script, modelled on Neja App's `publish-site.mjs`, builds the app and
  pushes the built files to the public repository in one commit, never force-pushing. The owner runs it. CI in
  `Life-Cre` keeps running lint, type check, tests, and build.
- No data is ever stored on or fetched from GitHub. The public repository holds only the built app.

### 5.6 What changes for existing features

| Today | Offline version |
|---|---|
| Sign in, register, invite, two-factor, verify email, password reset | Removed. PIN lock instead |
| Account deletion | Erase all data |
| Account export (queued job, email notice) | Export backup and plain exports, immediate |
| Reminders and weekly summary (scheduler, queue) | Computed when the app opens or is open; shown in-app. Nothing fires while closed |
| Security emails | Removed |
| Server time zone handling | Device time zone, same local-date rules (ADR-0006) |
| "Get the Android app" link, Android workflow, not-connected screen | Removed. Install from browser |
| Attachments streamed through the API | Read from OPFS, decrypted, handed to `<img>` as blob URLs (`journal/entry-page.tsx` renders `a.url`) |

**No data migration. (Claude's call, from the project state)** Nothing was ever deployed: no production or home
server database holds member data. Local development data is not moved.

**Target browsers. (Claude's call)** Chrome on Android (the owner's phone) and desktop Chrome or Edge are built
and tested. iPhone Safari may work but is not tested in this project.

### 5.7 What happens to the server code

The Laravel backend, Docker files, deployment scripts, and Capacitor projects stay in the repository but are
marked retired in a new ADR that supersedes ADR-0024 (production runtime), ADR-0025 (hosted Android build), and
ADR-0026 (home server), and closes OQ-03 (offline) and OQ-01 (single-user). Nothing is deleted in this project.
The Android release workflow stops publishing APKs. The existing `android-latest` release gets a note that the
APK is retired, pointing to the install link.

### 5.8 Order of work

Each step ships on its own and is usable:

1. Foundation: SQLite worker, migrations with pre-migration copy, local API dispatch in `api-client.ts`, PIN lock
   and key handling, backup export and import, erase, PWA on the GitHub Pages sub-path, publish script, ADR.
   Auth screens removed. Today renders from local data.
2. Self-care modules.
3. Plan modules.
4. Journal and growth (encryption on).
5. Money.
6. Notifications in-app and Insights reports.
7. Retire the APK path (workflow, link, release note) and update docs (`CLAUDE.md`, READMEs, operations docs).

The first public publish happens after step 1, so the owner can install and check updates and backups early.

## 6. Testing

- Vitest for handlers and rules, ported from the backend Pest tests per module (streaks, budgets carried forward,
  money arithmetic, local dates, repeats, DST).
- Tests for: migration with the pre-migration copy and rollback, PIN wrap and unwrap, wrong-PIN delays, backup
  round trip, import of an older backup, erase.
- Playwright against the built app under the sub-path: install, set PIN, log a habit, write a journal entry, add
  an expense, go offline and repeat, publish a newer build and confirm the update keeps the data.
- A test that fails if any code path calls `fetch` to anything other than the app's own files.

## 7. Left to the builder

- Exact SQLite WebAssembly package and version, worker messaging design, and migration file format.
- PBKDF2 iteration count (follow current OWASP guidance) and backup file format.
- How to port each module: which backend tests to port first, how to share date and money helpers.
- Whether to keep `version` fields in records.
- Public repository name, as long as the install link is stable and matches the manifest.
- How the in-app reminder list is computed when the app opens.
