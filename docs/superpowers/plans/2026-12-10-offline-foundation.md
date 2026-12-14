# Offline Life OS — Plan 1: Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Life OS opens and runs fully on one device with no server: SQLite in the browser, a PIN lock with a
key that later plans use to encrypt the journal, encrypted backup and restore, erase, and an installable web app
published to GitHub Pages that updates itself when online.

**Architecture:** `apiRequest` in `frontend/src/services/api-client.ts` gets a pluggable transport. The app uses a
local transport that sends `{ method, path, body }` to a Web Worker. The worker hosts SQLite (official WebAssembly
build, `opfs-sahpool` VFS) and a router of TypeScript handlers that return the same JSON envelopes the Laravel API
returns today. Hooks, Zod schemas and screens keep working. Routes not yet ported answer `501
not_available_offline`; Plans 2 to 6 port the modules one group at a time.

**Tech Stack:** React 19, TypeScript, Vite 8, TanStack Query 5, Zod 4, Vitest 5, Playwright, `@sqlite.org/sqlite-wasm`
(npm `latest` was `3.55.0-build1` on 2026-12-10; pin the exact version you install), WebCrypto.

**Spec:** `docs/superpowers/specs/2026-12-10-offline-local-first-design.md` (approved 2026-12-10). Read it first.

**Plan series:** this is Plan 1 of 7, matching spec §5.8: 1 foundation, 2 self-care, 3 plan, 4 journal and
growth, 5 money, 6 notifications and insights, 7 retire the APK and docs. Each later plan is written when the one
before it is merged.

## Global Constraints

- All work in `frontend/`. Do not change `backend/`, `infrastructure/`, or the Capacitor projects in this plan.
- No member data leaves the device. The only network traffic is the app's own files under the app's base path.
- PIN: digits only, at least 6 digits, at most 12. Key derivation: PBKDF2-HMAC-SHA-256, 600,000 iterations,
  16-byte random salt. Data key: random AES-GCM 256-bit, 12-byte random IV per encryption.
- Auto-lock after the app is hidden for 5 minutes (setting, default 5, choices 1, 5, 15, 30).
- Wrong PIN: no delay for the first 5 failures, then 30 s, doubling per further failure, capped at 15 min. Never wipe.
- Backup reminder when the last backup is older than 14 days, or no backup exists and data exists.
- Base path for the published build: `/life-os-app/` (from env `LIFEOS_BASE`, default `/` for dev and tests).
- Copy rules: plain, short, non-clinical. Forgotten-PIN copy must say journal entries cannot be recovered by anyone.
  Backup copy must say the file is protected only by the PIN and must be kept private.
- UI work: invoke the `frontend-design` skill before writing UI. `docs/ux/03-design-system.md` and the existing
  components win for look and tokens. Accessible: labels, keyboard focus, contrast, reduced motion.
- Every task: run `npm run lint`, `npm run typecheck`, `npm test` in `frontend/` and report exact results.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Work on branch `feat/offline-local-first`.

## Review Focus

1. **A second tab or window opens while the app is open.** `opfs-sahpool` allows one holder. The second copy must
   show "Life OS is open in another tab or window" with a Retry button, never crash or corrupt. (Task 1, Task 5)
2. **A migration fails or the app is closed during one.** The pre-migration copy must be restored on next start and
   the app must say so; data must equal the pre-update state. (Task 2)
3. **Import of a bad file:** not a Life OS backup, truncated, wrong PIN, or from a newer schema version. Each is
   refused with its own message, and the current data is untouched. (Task 7)
4. **Storage full on write.** A `SQLITE_FULL` or quota error becomes `507 storage_full` with copy telling the member
   to free space; the transaction rolls back. (Task 3)
5. **Persistent storage denied.** The Backup screen shows that the browser may clear data and pushes for a backup.
   (Task 7)

---

## File Structure

```
frontend/src/local/
  db/database.ts            Database interface + SQLite implementation (worker or in-memory)
  db/migrations.ts          Migration runner with pre-migration copy and rollback
  db/migrations/0001_foundation.sql   profile, lock, settings tables
  router.ts                 LocalRouter: register(method, pattern, handler), dispatch(request)
  errors.ts                 LocalError and envelope helpers (validation_failed, not_found, ...)
  crypto/keys.ts            PIN -> KEK, wrap/unwrap data key, encrypt/decrypt bytes and strings
  lock/lock-service.ts      setup, unlock, attempt delays, change PIN, lock state
  backup/backup-format.ts   encode/decode the backup container
  backup/backup-service.ts  export, import, erase
  handlers/foundation.ts    /me, /dashboard/today, notifications stubs, /local/* routes
  worker.ts                 Worker host: opens DB, owns router, answers messages
  client.ts                 Main-thread LocalClient: postMessage RPC to worker
  transport.ts              localTransport for apiRequest
frontend/src/modules/lock/  setup, unlock, change-PIN pages and hooks
frontend/src/modules/settings/  backup-and-data page, app page (install, updates, version)
frontend/scripts/publish-site.mjs   publish dist to the public GitHub Pages repository
docs/decisions/ADR-0027-offline-single-device.md
```

---

### Task 1: SQLite database layer

**Files:**
- Create: `frontend/src/local/db/database.ts`, `frontend/src/local/db/database.test.ts`
- Modify: `frontend/package.json` (add `@sqlite.org/sqlite-wasm`, exact version)

**Interfaces:**
- Produces:
  ```ts
  export type SqlValue = string | number | bigint | Uint8Array | null
  export interface Database {
    exec(sql: string, params?: SqlValue[]): void
    all<T = Record<string, SqlValue>>(sql: string, params?: SqlValue[]): T[]
    get<T = Record<string, SqlValue>>(sql: string, params?: SqlValue[]): T | undefined
    transaction<T>(fn: () => T): T          // BEGIN IMMEDIATE / COMMIT, ROLLBACK on throw
    exportBytes(): Uint8Array               // whole database file
    importBytes(bytes: Uint8Array): void    // replace whole database file
    close(): void
  }
  export class DatabaseBusyError extends Error {}   // another tab holds the database
  export function openMemoryDatabase(): Promise<Database>   // tests, Node
  export function openOpfsDatabase(): Promise<Database>     // worker only, opfs-sahpool, file "lifeos.sqlite3"
  ```
  64-bit integers: configure the binding to return `bigint` only when outside the safe integer range; return
  `number` otherwise.

- [ ] **Step 1: Install the package.** `npm install --save-exact @sqlite.org/sqlite-wasm@latest`. Record the version.
- [ ] **Step 2: Write failing tests** in `database.test.ts` against `openMemoryDatabase()`:
  - `stores and reads rows`: create table, insert, `all` returns the rows.
  - `transaction rolls back on throw`: insert inside a throwing `transaction`; row count stays 0.
  - `exports and imports the whole file`: export bytes, open a second memory DB, `importBytes`, rows equal.
  - `keeps money exact`: insert `9007199254740993n` into an INTEGER column, read back `9007199254740993n`.
- [ ] **Step 3: Run** `npx vitest run src/local/db/database.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 4: Implement `database.ts`.** Use `sqlite3InitModule()`. If the package cannot initialise under Vitest
  (Node 24), stop and report: do not switch engines without approval. `openOpfsDatabase` uses
  `sqlite3.installOpfsSAHPoolVfs({ name: 'lifeos' })` and `poolUtil.OpfsSAHPoolDb`; export and import use
  `poolUtil.exportFile` and `poolUtil.importDb`. A failure to acquire the pool's access handles throws
  `DatabaseBusyError`.
- [ ] **Step 5: Run** the test file. Expected: 4 passed. Then lint, typecheck, full `npm test`.
- [ ] **Step 6: Commit** `feat(local): SQLite database layer`.

### Task 2: Migrations with a pre-migration copy

**Files:**
- Create: `frontend/src/local/db/migrations.ts`, `frontend/src/local/db/migrations.test.ts`,
  `frontend/src/local/db/migrations/0001_foundation.sql`

**Interfaces:**
- Consumes: `Database` (Task 1).
- Produces:
  ```ts
  export interface Migration { version: number; name: string; sql: string }
  export const MIGRATIONS: Migration[]           // loaded with import.meta.glob('./migrations/*.sql', { query: '?raw', eager: true })
  export interface Snapshots { save(bytes: Uint8Array): Promise<void>; load(): Promise<Uint8Array | null>; clear(): Promise<void> }
  export type MigrationOutcome = { status: 'current' | 'migrated'; from: number; to: number } | { status: 'restored'; from: number; error: string }
  export async function migrate(db: Database, snapshots: Snapshots, migrations?: Migration[]): Promise<MigrationOutcome>
  export function schemaVersion(db: Database): number   // PRAGMA user_version
  ```
  Order: if `snapshots.load()` returns bytes at start, a previous run died mid-migration: `importBytes` them,
  clear, return `restored`. Otherwise, if pending migrations exist: `save(exportBytes())`, run all pending in
  one transaction, set `user_version`, then `clear()`. On error: `importBytes(saved)`, clear, return `restored`
  with the error message. In the worker, `Snapshots` writes the file `pre-migration.sqlite3` in OPFS.
- `0001_foundation.sql` tables (STRICT, UUID text ids, ISO-8601 UTC text timestamps):
  - `profile(id TEXT PK CHECK (id='me'), display_name TEXT NOT NULL, time_zone TEXT NOT NULL, locale TEXT NOT NULL,
    currency TEXT NOT NULL, week_start INTEGER NOT NULL, units TEXT NOT NULL, show_streaks INTEGER NOT NULL,
    visible_modules TEXT NOT NULL /* JSON array */, version INTEGER NOT NULL, created_at TEXT, updated_at TEXT)`
  - `lock(id TEXT PK CHECK (id='lock'), salt BLOB NOT NULL, iterations INTEGER NOT NULL, wrapped_key BLOB NOT NULL,
    wrap_iv BLOB NOT NULL, failed_attempts INTEGER NOT NULL DEFAULT 0, locked_until TEXT)`
  - `app_settings(key TEXT PK, value TEXT NOT NULL)` — holds `auto_lock_minutes`, `last_backup_at`.

- [ ] **Step 1: Write failing tests:**
  - `runs pending migrations and sets user_version`: fresh DB, two fake migrations, outcome `migrated` 0→2.
  - `does nothing when current`: second call returns `current`.
  - `restores the copy when a migration throws`: migration 2 has invalid SQL; outcome `restored`; table from
    migration 1 still has its row; `user_version` is 1; snapshot cleared.
  - `restores a copy left by an interrupted run`: pre-load the snapshot store with bytes of a DB holding one row,
    then `migrate`; outcome `restored`; row present.
  - `foundation migration creates profile, lock and app_settings` with the real `MIGRATIONS`.
- [ ] **Step 2: Run**, expect FAIL. **Step 3: Implement.** **Step 4: Run**, expect 5 passed; lint, typecheck, `npm test`.
- [ ] **Step 5: Commit** `feat(local): migrations with pre-migration copy`.

### Task 3: Local router and error envelope

**Files:**
- Create: `frontend/src/local/router.ts`, `frontend/src/local/errors.ts`, `frontend/src/local/router.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface LocalRequest { method: HttpMethod; path: string /* e.g. '/habits?archived=1', no /api/v1 */; body?: unknown }
  export interface LocalResponse { status: number; json: unknown /* undefined for 204 */ }
  export interface HandlerContext { db: Database; params: Record<string, string>; query: URLSearchParams; body: unknown; now: Date; keys: KeyRing | null }
  export type Handler = (ctx: HandlerContext) => LocalResponse | Promise<LocalResponse>
  export class LocalRouter {
    register(method: HttpMethod, pattern: string /* '/habits/:id' */, handler: Handler): void
    dispatch(req: LocalRequest, base: Omit<HandlerContext, 'params' | 'query' | 'body'>): Promise<LocalResponse>
  }
  // errors.ts
  export class LocalError extends Error { constructor(status: number, code: string, message: string, fields?: Record<string, string[]>) }
  export const ok: (data: unknown, meta?: object) => LocalResponse        // 200 { data, meta? }
  export const created: (data: unknown) => LocalResponse                  // 201
  export const noContent: () => LocalResponse                              // 204
  export function validate<T>(schema: z.ZodType<T>, body: unknown): T     // throws 422 validation_failed with fields
  ```
  `dispatch` maps: no route → 501 `not_available_offline`, message "This part of Life OS isn't available offline
  yet."; `LocalError` → its envelope; SQLite `SQLITE_FULL` or `QuotaExceededError` → 507 `storage_full`, message
  "Your device is out of space. Free some space, then try again."; anything else → 500 `local_error`, message
  "Something went wrong on this device. Try again.", never including record content. `keys` is `null` while locked;
  handlers that need decryption throw 423 `locked`. `KeyRing` is defined in Task 5.

- [ ] **Step 1: Failing tests:** route params and query parsed; unknown route gives 501 `not_available_offline`;
  `validate` gives 422 with `fields`; a handler throwing an error whose message contains `SQLITE_FULL` gives 507
  `storage_full`; a generic throw gives 500 with the fixed message.
- [ ] **Steps 2–4:** run (FAIL), implement, run (5 passed), lint, typecheck, `npm test`.
- [ ] **Step 5: Commit** `feat(local): router and error envelope`.

### Task 4: Worker host, client and apiRequest transport

**Files:**
- Create: `frontend/src/local/worker.ts`, `frontend/src/local/client.ts`, `frontend/src/local/transport.ts`,
  `frontend/src/local/transport.test.ts`
- Modify: `frontend/src/services/api-client.ts`, `frontend/src/services/api-client.test.ts`,
  `frontend/src/test/setup.ts`, `frontend/src/main.tsx`

**Interfaces:**
- Consumes: `LocalRouter`, `Database`, `migrate`.
- Produces:
  ```ts
  // api-client.ts
  export type ApiTransport = (req: LocalRequest & { signal?: AbortSignal }) => Promise<LocalResponse>
  export function setApiTransport(t: ApiTransport): void   // apiRequest's status/JSON handling stays as it is
  export const fetchTransport: ApiTransport                 // today's fetch path, kept for MSW-based tests
  // client.ts — the main thread's view of the worker
  export type WorkerState = { kind: 'starting' } | { kind: 'busy' } | { kind: 'ready'; migration: MigrationOutcome; setup: boolean /* profile exists */ } | { kind: 'failed'; message: string }
  export interface LocalClient { state(): WorkerState; subscribe(l: () => void): () => void; request(req: LocalRequest): Promise<LocalResponse>; retry(): void }
  export function startLocalClient(worker?: Worker): LocalClient
  export function useWorkerState(): WorkerState
  // transport.ts
  export function localTransport(client: LocalClient): ApiTransport
  ```
  `FormData` bodies (journal uploads) are converted to `{ fields, files: { name, type, bytes } [] }` before
  posting. Responses carrying binary (`Uint8Array`) are passed through for later plans.
- `main.tsx`: `setApiTransport(localTransport(startLocalClient()))`; remove the `NotConnectedScreen` branch and
  delete `src/pwa/not-connected.tsx` and its test case. Test setup keeps `fetchTransport` as the default so every
  existing MSW test still passes until its module is ported.

- [ ] **Step 1: Failing tests:** `apiRequest uses the configured transport` (transport stub returns 200 envelope;
  schema parses; `fetch` spy never called); `maps transport errors through toApiError` (422 envelope → `ApiError`
  with `fields`); `localTransport round-trips through a LocalClient` using an in-process fake client;
  `FormData is converted` (file bytes arrive in the request).
- [ ] **Steps 2–4:** run (FAIL), implement, run; full `npm test` must show the same pass count as before plus the new tests.
- [ ] **Step 5: Commit** `feat(local): worker transport for apiRequest`.

### Task 5: Keys and lock service

**Files:**
- Create: `frontend/src/local/crypto/keys.ts`, `frontend/src/local/crypto/keys.test.ts`,
  `frontend/src/local/lock/lock-service.ts`, `frontend/src/local/lock/lock-service.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // keys.ts
  export interface KeyRing { dataKey: CryptoKey }                          // non-extractable after unwrap
  export interface WrappedKey { salt: Uint8Array; iterations: number; wrappedKey: Uint8Array; wrapIv: Uint8Array }
  export async function createKeyRing(pin: string): Promise<{ ring: KeyRing; wrapped: WrappedKey }>
  export async function unwrapKeyRing(pin: string, w: WrappedKey): Promise<KeyRing | null>   // null = wrong PIN
  export async function rewrap(ring: KeyRing, oldPin: string, newPin: string, w: WrappedKey): Promise<WrappedKey | null>
  export async function encryptBytes(ring: KeyRing, plain: Uint8Array): Promise<Uint8Array>   // iv || ciphertext
  export async function decryptBytes(ring: KeyRing, sealed: Uint8Array): Promise<Uint8Array>
  export async function encryptText(ring: KeyRing, text: string): Promise<Uint8Array>
  export async function decryptText(ring: KeyRing, sealed: Uint8Array): Promise<string>
  export function isValidPin(pin: string): boolean                        // /^\d{6,12}$/
  // lock-service.ts — runs in the worker, owns the KeyRing in memory
  export type LockStatus = { state: 'no_pin' } | { state: 'locked'; retry_after_seconds: number } | { state: 'unlocked' }
  export class LockService {
    constructor(db: Database, now: () => Date)
    status(): LockStatus
    setup(pin: string, profile: ProfileInput): Promise<void>      // first run; one transaction with the profile row
    unlock(pin: string): Promise<LockStatus>                      // applies the delay rule from Global Constraints
    lock(): void
    changePin(current: string, next: string): Promise<boolean>
    keys(): KeyRing | null
  }
  ```
  `createKeyRing` wraps an extractable data key with AES-KW or AES-GCM under the PBKDF2 key, then keeps only the
  non-extractable unwrapped copy in memory. The data key is extractable only inside `createKeyRing`/`rewrap`.
  `ProfileInput = { display_name: string; currency: string }`; the profile also stores the device time zone
  (`Intl.DateTimeFormat().resolvedOptions().timeZone`), locale (`navigator.language`), week start 1, units
  `metric`, `show_streaks` true, all modules visible.

- [ ] **Step 1: Failing tests (keys):** round-trip text and bytes; `unwrapKeyRing` with wrong PIN → `null`;
  `rewrap` then unwrap with new PIN decrypts data written before; ciphertext of the same text twice differs (fresh
  IV); `isValidPin` accepts `123456` and `123456789012`, rejects `12345`, `1234567890123`, `12a456`. Use a small
  iteration count via a test-only parameter; assert the default constant is `600_000`.
- [ ] **Step 2: Failing tests (lock):** `no_pin` on a fresh DB; `setup` then `locked`; correct PIN → `unlocked` and
  `keys()` not null; 5 wrong PINs → still `retry_after_seconds: 0`; 6th wrong → 30; 7th → 60; delay capped at 900;
  while delayed, even the right PIN is refused; success resets the counter; `lock()` clears `keys()`; failed
  attempt count survives a reopen of the DB.
- [ ] **Steps 3–5:** run (FAIL), implement, run; lint, typecheck, `npm test`. **Step 6: Commit** `feat(local): PIN keys and lock service`.

### Task 6: Foundation handlers, lock screens and app shell

**Files:**
- Create: `frontend/src/local/handlers/foundation.ts`, `foundation.test.ts`; `frontend/src/modules/lock/api.ts`,
  `frontend/src/modules/lock/pages.tsx`, `frontend/src/modules/lock/pages.test.tsx`
- Modify: `frontend/src/modules/auth/api.ts` (`meSchema.email` → `z.email().nullable()`; remove login, logout,
  register, two-factor, password hooks), `frontend/src/app/router.tsx`, `frontend/src/app/guards.tsx`,
  `frontend/src/app/layouts/app-layout.tsx` (Lock instead of Sign out; email line only when present),
  `frontend/src/app/static-pages.tsx` (Welcome page: no sign-in links), `frontend/src/app/app-shell.test.tsx`,
  `frontend/src/test/server.ts`, `docs/api/openapi.yaml` (`Me.email` nullable)
- Delete: `frontend/src/modules/auth/pages.tsx`, `pages.test.tsx`

**Interfaces:**
- Consumes: `LockService`, `LocalRouter`, `useWorkerState`.
- Produces handlers (all under the local router):
  - `GET /local/lock` → `{ data: LockStatus }`; `POST /local/lock/setup` `{ pin, display_name, currency }` → 204;
    `POST /local/lock/unlock` `{ pin }` → `{ data: LockStatus }`; `POST /local/lock/lock` → 204;
    `POST /local/lock/change` `{ current_pin, new_pin }` → 204 or 422 `fields.current_pin`;
    `PUT /local/settings/auto-lock` `{ minutes: 1|5|15|30 }` → 204.
  - `GET /me` → profile as `Me` (`id` a fixed UUID stored on setup, `email: null`, `state: 'active'`,
    `email_verified: true`, `two_factor_enabled: false`, `currency_minor_unit` from `Intl.NumberFormat`);
    `PATCH /me` for `show_streaks` with `version` check (409 `version_conflict` with `current`).
  - `GET /dashboard/today` → `local_date` and `time_zone` from the profile, every section `null` (each later plan
    fills its own section).
  - `GET /notifications/unread-count` → `{ data: { count: 0 } }`, `GET /notifications` → empty page,
    `POST /notifications/read-all` → 204, until Plan 6.
  - Every route except `/local/lock`, `/local/lock/setup`, `/local/lock/unlock` returns 423 `locked` while locked.
- Hooks in `modules/lock/api.ts`: `useLockStatus()`, `useSetup()`, `useUnlock()`, `useLockNow()`, `useChangePin()`.
- Guards: `RequireUnlocked` replaces `RequireMember`: worker `starting` → loading; `busy` → "Life OS is open in
  another tab or window" + Retry; `failed` → error with message; `no_pin` → `/setup`; `locked` → `/unlock?next=`;
  `unlocked` → `AppLayout`. If the migration outcome was `restored`, show once: "An update couldn't finish, so
  Life OS went back to your data from before the update."
- Routes: remove `sign-in`, `two-factor`, `register`, `forgot-password`, `reset-password`, `verify-email`; add
  `setup`, `unlock` (public layout), `settings/security` (change PIN, auto-lock).
- Setup page fields: display name (optional, default "You"), currency (select of ISO 4217 codes, default from
  device region via `Intl.Locale(navigator.language).maximize().region` mapped by a small table; PHP for PH),
  PIN, confirm PIN. Shows: "If you forget this PIN, your journal can't be recovered by anyone. You can erase
  everything and start again."
- Unlock page: PIN field (numeric keypad, `inputMode="numeric"`, `autoComplete="off"`), countdown while delayed,
  link "Forgot your PIN?" → explains erase and links to Erase (Task 7).
- Auto-lock: on `visibilitychange` hidden, start a timer of `auto_lock_minutes`; when it ends, call
  `/local/lock/lock` and clear the TanStack Query cache (`queryClient.clear()`).

- [ ] **Step 1: Failing handler tests** (in-memory DB + router): `/me` 423 while locked; `/me` after unlock returns
  profile with `email: null`; `/dashboard/today` returns `local_date` in the profile's time zone and null sections;
  setup twice → 409 `already_set_up`; unknown route still 501.
- [ ] **Step 2: Failing page tests** (Testing Library, transport stubbed): setup rejects mismatched PINs and a
  5-digit PIN with field errors; setup shows the forgotten-PIN sentence; unlock shows the countdown when
  `retry_after_seconds > 0`; account menu shows "Lock" and no "Sign out"; `RequireUnlocked` routes `no_pin` →
  `/setup`, `locked` → `/unlock`, `busy` → the other-tab message.
- [ ] **Steps 3–5:** run (FAIL), implement (invoke `frontend-design` first for the setup and unlock screens),
  run; update `app-shell.test.tsx` cases that asserted sign-out; lint, typecheck, `npm test`.
- [ ] **Step 6: Commit** `feat(lock): PIN setup, unlock and auto-lock replace sign-in`.

### Task 7: Backup, restore and erase

**Files:**
- Create: `frontend/src/local/backup/backup-format.ts`, `backup-format.test.ts`, `backup-service.ts`,
  `backup-service.test.ts`; `frontend/src/modules/settings/backup-page.tsx`, `backup-page.test.tsx`,
  `frontend/src/modules/settings/backup-reminder.tsx`
- Modify: settings index in `frontend/src/modules/notifications/settings-page.tsx` (replace "Security" and
  "Privacy" rows with built "Security" and "Backup and data" rows), `frontend/src/app/router.tsx`, Today page
  (reminder banner)

**Interfaces:**
- Produces:
  ```ts
  // backup-format.ts
  export const BACKUP_MAGIC = 'LIFEOS-BACKUP'
  export interface BackupHeader { format: 1; schema_version: number; created_at: string; app_version: string; kdf: { salt: string /* base64 */; iterations: number }; wrapped_key: string; wrap_iv: string }
  export interface BackupEntry { name: string; bytes: Uint8Array }   // 'database.sqlite3' first, then 'files/...'
  export async function encodeBackup(header: BackupHeader, ring: KeyRing, entries: BackupEntry[]): Promise<Uint8Array>
  export function readHeader(file: Uint8Array): BackupHeader         // throws BackupFormatError('not_backup' | 'truncated')
  export async function decodeBackup(file: Uint8Array, ring: KeyRing): Promise<BackupEntry[]>   // throws BackupFormatError('damaged')
  ```
  File layout: `BACKUP_MAGIC` bytes, `\n`, header JSON (UTF-8), `\n`, then `encryptBytes(ring, container)` where
  `container` is entries as `[u32 nameLength][name UTF-8][u64 size][bytes]`, little-endian.
  - Backup service routes: `POST /local/backup/export` → `{ data: { file_name: 'life-os-backup-YYYY-MM-DD.lifeos', bytes } }`
    and sets `last_backup_at`; `POST /local/backup/inspect` `{ file }` → header summary; `POST /local/backup/import`
    `{ file, pin }`; `POST /local/erase` `{ confirm: 'ERASE' }`; `GET /local/backup/status` →
    `{ last_backup_at, reminder_due, storage_persisted }`.
  - Import rules: `not_backup` / `truncated` / `damaged` → 422 with code; wrong PIN → 422 `wrong_pin`;
    `schema_version` greater than the app's → 422 `backup_too_new` "This backup is from a newer version of Life OS.
    Update the app, then try again."; on success the device adopts the backup's wrapped key (the PIN becomes the
    one used when the backup was made, and the screen says so), then runs `migrate`, then the app reloads.
    The current database is replaced only after the file fully decrypts.
  - Erase: deletes the database file, snapshots and OPFS files, then reloads into `/setup`. Reachable while locked
    (from the forgotten-PIN path) with the typed confirmation.
  - On first unlock, the main thread calls `navigator.storage.persist()` once and the result is stored.
- Backup page copy includes: "Your backup is protected only by your PIN. Keep the file private: not in shared
  folders or public links." and, when `storage_persisted` is false, "Your browser may clear Life OS data when
  space runs low. Back up often."

- [ ] **Step 1: Failing format tests:** round trip of two entries; `readHeader` on random bytes → `not_backup`;
  a file cut in half → `truncated` or `damaged`; a flipped ciphertext byte → `damaged`.
- [ ] **Step 2: Failing service tests:** export then import into a fresh DB restores rows; import with wrong PIN
  leaves current rows untouched; import of a header with `schema_version` 999 → `backup_too_new`, rows untouched;
  import of a backup from schema 1 into an app at a higher test schema runs migrations; `reminder_due` true at 15
  days, false at 13; erase leaves `no_pin`.
- [ ] **Step 3: Failing page tests:** export button downloads a file named `life-os-backup-…`; import asks to
  confirm replacement and for the PIN; erase needs `ERASE` typed; storage-not-persisted warning shows.
- [ ] **Steps 4–6:** run (FAIL), implement (invoke `frontend-design` first for the page), run; lint, typecheck, `npm test`.
- [ ] **Step 7: Commit** `feat(backup): encrypted backup, restore and erase`.

### Task 8: Installable app on a sub-path, offline, with updates

**Files:**
- Modify: `frontend/vite.config.ts` (`base: process.env.LIFEOS_BASE ?? '/'`; worker format `es`; remove the
  `/api` and `/sanctum` dev proxy), `frontend/src/pwa/vite-plugin.ts` (relative precache paths, include `*.wasm`,
  emit `version.json`), `frontend/src/pwa/sw-template.js` (relative paths, scope = base, fall back to
  `index.html` under base), `frontend/src/pwa/pwa.ts` (register `${BASE_URL}sw.js` with scope `BASE_URL`;
  `checkForUpdate()`), `frontend/public/manifest.webmanifest` (`id`, `start_url`, `scope`, icon `src` relative:
  `./today`, `./`), `frontend/src/main.tsx` (`createBrowserRouter(routes, { basename: import.meta.env.BASE_URL })`),
  `frontend/index.html` (CSP meta below), `frontend/src/pwa/pwa.test.tsx`
- Create: `frontend/src/modules/settings/app-page.tsx`, `app-page.test.tsx` (route `settings/app`)

**Interfaces:**
- Produces: `export async function checkForUpdate(): Promise<'available' | 'current' | 'offline'>` (fetches
  `${BASE_URL}version.json` with `cache: 'no-store'`, compares with the build's `__APP_VERSION__`, calls
  `registration.update()`); `version.json` = `{ "version": "<package version>", "build": "<short commit>" }`.
- `index.html` adds `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self';
  img-src 'self' blob: data:; worker-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'
  'unsafe-inline'">`. This enforces "no member data leaves the device" in the browser.
- Settings → App page: "Install Life OS" (existing `promptInstall`, or the iOS steps dialog), "Check for updates"
  (shows "You have the latest version", "A new version is ready" + Reload, or "You're offline"), version and build.

- [ ] **Step 1: Failing tests:** `precacheList` returns relative paths and includes `assets/*.wasm`; generated
  worker's `strategyFor` treats `${base}index.html` as the navigation fallback; `version.json` emitted with
  `version` and `build`; `checkForUpdate` returns `offline` when fetch rejects and `available` when versions differ;
  App page renders the three outcomes.
- [ ] **Step 2: Run** (FAIL). **Step 3: Implement.** **Step 4: Run**; then
  `LIFEOS_BASE=/life-os-app/ npm run build` and check `dist/sw.js`, `dist/version.json`, `dist/manifest.webmanifest`
  contain no absolute `/assets` or `/icons` paths: `grep -n '"/assets\|"/icons' dist/sw.js dist/manifest.webmanifest`
  prints nothing.
- [ ] **Step 5: Commit** `feat(pwa): offline install on a sub-path with update check`.

### Task 9: End-to-end check of the built app

**Files:**
- Create: `frontend/e2e-offline/offline.spec.ts`, `frontend/playwright.offline.config.ts`; add script
  `"test:offline": "playwright test -c playwright.offline.config.ts"`

The config builds with `LIFEOS_BASE=/life-os-app/` and serves `dist` with `vite preview --base /life-os-app/`,
Chromium only.

- [ ] **Step 1: Write the specs:**
  - `first run`: open `/life-os-app/`, set up with PIN `246810`, land on Today, display name visible.
  - `lock and unlock`: reload → unlock screen; wrong PIN shows an error; right PIN → Today.
  - `works offline`: after first load, `context.setOffline(true)`, reload, unlock, Today renders.
  - `no outside requests`: record every request during the flows above; all URLs start with the preview origin
    plus `/life-os-app/`.
  - `backup round trip`: export (capture the download), erase, set up again, import with the old PIN, profile name
    restored.
  - `second tab`: open a second page on the same origin; it shows "Life OS is open in another tab or window".
- [ ] **Step 2: Run** `npm run test:offline`. Expected: 6 passed. Fix the app, not the specs, on failure.
- [ ] **Step 3: Commit** `test(e2e): offline foundation flows`.

### Task 10: Publish script, ADR and docs

**Files:**
- Create: `frontend/scripts/publish-site.mjs`, `docs/decisions/ADR-0027-offline-single-device.md`
- Modify: `frontend/package.json` (`"publish:site": "node scripts/publish-site.mjs"`), `docs/decisions/README.md`,
  `frontend/README.md`, `CLAUDE.md` (Current state: Life OS runs offline on one device; backend retired in
  practice), `docs/requirements/OPEN-QUESTIONS.md` (OQ-01 and OQ-03 closed by ADR-0027)

- `publish-site.mjs` follows `C:/Users/LiteHaus/desktop/project/my-recipe-book/scripts/publish-site.mjs`:
  `SITE_REPO = 'https://github.com/jeanoperario0-sketch/life-os-app.git'`,
  `SITE_URL = 'https://jeanoperario0-sketch.github.io/life-os-app/'`, `KEEP = ['.git', 'README.md', '.nojekyll']`;
  refuses a dirty tree; builds with `LIFEOS_BASE=/life-os-app/`; checks `index.html`, `sw.js`, `version.json`
  exist; clones depth 1 into a temp folder; replaces files; commits `Publish Life OS <version> (build <commit>)`;
  pushes without force; pushes nothing when unchanged.
- ADR-0027 (Accepted, owner 2026-12-10): records every owner decision in the spec §1 and §5.4, supersedes
  ADR-0024, ADR-0025, ADR-0026 for member data and runtime, amends ADR-0003 (no sign-in), ADR-0004 (no server
  authorization; one member per device), ADR-0008 (keys from the PIN on the device), ADR-0015 (no Capacitor
  release); lists the accepted PIN brute-force limit.
- [ ] **Step 1:** Write the ADR and doc changes. **Step 2:** Write the script; run `node --check
  scripts/publish-site.mjs`. **Step 3:** lint, typecheck, `npm test`, `npm run build`. **Step 4: Commit**
  `docs: ADR-0027 offline single-device; publish script`.
- [ ] **Step 5: Stop and ask the owner** before creating the public repository
  `jeanoperario0-sketch/life-os-app`, turning on GitHub Pages, or running `npm run publish:site`. Those publish
  outside this machine.
