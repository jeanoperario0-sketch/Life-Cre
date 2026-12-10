# Offline foundation (Plan 1): follow-ups for Plans 2–7

Plan 1 of 7 is on branch `feat/offline-local-first`. These items came out of the per-task reviews and
the final whole-branch review. They were not fixed in Plan 1. Each one names where it belongs.

## Before Plan 2 ships migration 0002

- **Start-failure classification.** In `local/host.ts`, every start failure that is not "busy" or
  "newer data" shows "Life OS can't open its data on this device" and offers Erase. Classify failures
  instead. Storage full gets its own message ("free some space, then Retry") with no Erase. Erase is
  offered only for an unreadable file (`SQLITE_CORRUPT` / `SQLITE_NOTADB`). Any other failure gets
  Retry, with copy that does not blame the data. `snapshots.save` runs outside the `try` in `migrate()`.
- **Update e2e.**
  1. Build A, set up, add data.
  2. Build B with a new version and a migration.
  3. Check for updates, then Reload.
  4. Data intact, `user_version` raised.
  5. Also cover an older cached copy facing newer data, then Reload.
- **The `restored` migration outcome.** `host.ts` opens the app after a migration was rolled back, so
  the new code runs against the old schema. Decide what should happen and test it.
- **Migration tests.**
  - The "restores when migration throws" test passes through ROLLBACK alone, so the
    `importBytes(saved)` catch path is unproven.
  - A crash between COMMIT and `clear()` rolls back a migration that succeeded.
  - The catch loses the original migration error.
  - The foundation test checks only the profile CHECK.

## Module plans (2–6)

- Bind every value in SQL. sqlite-wasm prints the SQL text of a failed statement as a console warning,
  so member data must never be inlined.
- `rowMode 'object'` drops duplicate column names in joins. Alias every column.
- A multi-statement `exec` binds parameters only to the first statement.
- First registered route wins, so a literal route can be shadowed by a `:param` route. Register literal
  routes first.
- `localTransport` drops `idempotencyKey`. Revisit when handlers need ADR-0005 idempotency.
- `isCurrency` accepts any 3 letters. Check against `Intl.supportedValuesOf('currency')` (Plan 5).
- Backup entry names under `files/` are not validated. Plan 4 (journal attachments) must validate them.
  Peak memory on import and export is several times the database size; trim it in Plan 4.
- Register member-data tables in `MEMBER_DATA_TABLES` so the backup reminder starts once real data
  exists.
- The Today intro links to Self-care before it is on the device.

## Security and data safety (any plan, before the change named)

- **Restore iteration floor.** The floor compares against the current `PBKDF2_ITERATIONS`. Change it to
  a fixed minimum of 600,000 *before* the iteration count is ever raised. Otherwise every older backup
  becomes unrestorable.
- **Storage-full mapping.** `errors.ts` maps `SQLITE_IOERR_WRITE`, `SQLITE_IOERR_FSYNC` and
  `SQLITE_IOERR_TRUNCATE` to `storage_full` without quota evidence. That is harmless under sahpool,
  but wrong under another VFS.
- A damaged wrapped key counts as a wrong PIN. Document this, or add a check value.
- `status()` writes `locked_until` while clamping, which can throw if the database is closed.
- In `host.ts`, `start()` sets `db` before the new router and lock are in place, so a request can land
  on the old router in that window.
- A migration failure during an import is reported as "damaged". Give it distinct copy.
- Clamp a restored `last_backup_at` to `min(created_at, now)`.
- A hung import keeps erase at 409 for the life of the worker.

## PWA and updates

- **Other tabs after an update.** Other tabs keep running old code; tell them.
- **Precache check.** `check-precache.mjs` checks an allow-list of extensions. Check "everything except
  `sw.js`, `version.json` and source maps" instead.
- **Untested refill.** No e2e deletes the caches to exercise the refill in a real browser.
- **Refill after a newer deploy.** A refill retries on each miss until the new service worker takes
  over.
- **No trailing slash.** `/life-os-app` without the trailing slash does not open offline.
- **Persistent storage.** Persistent storage is asked once only. Add "Ask again" on the Backup page.
- **iPhone.** On iOS Safari, `accept=".lifeos"` may grey out the file in the picker. Older Safari also
  lacks `createWritable`, which the snapshot copies use.

## Plan 7 (retire the server)

- `.github/actions/smoke`, the smoke step in `release.yml`, and `android-apk.yml` refer to the retired
  server and APK.
- Delete `frontend/src/pwa/android.tsx` (its URL is empty now).
- Remove `ensureCsrfCookie`, the 401 branch in `fetchMe`, and the server copy in `api-client.ts`
  ("Can't reach Life OS. Check your connection", "Sign in to continue."). Keep `fetchTransport` while
  the MSW tests need it.
- Mark OQ-02, OQ-08 and OQ-12 in `OPEN-QUESTIONS.md` as moot.
- CI builds the app twice (once in the build step, once in the Playwright webServer).

## Test hygiene

- The suite is timing-sensitive under load: 5 s test timeouts and 3 s `findBy` waits. Run it with
  `--maxWorkers=2` on a loaded machine, or set `maxWorkers` and `testTimeout` in the Vitest config.
- The host-wiring test runs the real 600k PBKDF2 (slow); `HostDeps` lacks an iterations seam.
- One test redefines `URL.createObjectURL` without restoring it.
- `vi.restoreAllMocks` is not called in a `finally`.
- `fake-worker.ts` lives in `src/local`, not `src/test`.
