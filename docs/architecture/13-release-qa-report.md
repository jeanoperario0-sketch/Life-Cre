# 13 — Release QA Report (Phase 13)

| Field | Value |
|---|---|
| Version | 1.0 |
| Date | 2026-12-02 |
| Scope | Whole application: `backend/`, `frontend/`, `infrastructure/`, `docker-compose.yml` |
| Environment | Local Docker Compose (PostgreSQL 17, PHP 8.5 CLI image), Windows 11 host, synthetic data only |
| Status | **Not a certification.** This is an internal engineering review. No penetration test, formal accessibility audit (WCAG conformance claim), or compliance assessment was performed. |

## 1. Summary

- All automated suites pass after the fixes below (§2).
- The review found **no critical issues**. It found 4 high, 12 medium, 15 low and 4 info items. All 4 highs, 8 of the 12 mediums (D-10 only partly) and 5 lows were fixed in this phase, each with a regression test (§4).
- Open items that block a **production** release are not code defects in the app. They are missing pieces of the release itself: no CI pipeline, no production deployment definition (nginx, TLS, CSP, production PHP image, managed backups), and no git repository (§5, §6).

## 2. Test results (exact, after fixes)

| Suite | Command | Result |
|---|---|---|
| Backend (Pest: feature, authorization, contract) | `docker compose run --rm -T php ./vendor/bin/pest` | **338 passed** (3,435 assertions), 0 failed |
| Frontend type check | `npx tsc -b --noEmit` | pass |
| Frontend lint | `npm run lint` | 0 errors, 7 warnings (pre-existing: fast-refresh exports, one React Compiler notice) |
| Frontend unit and component (Vitest) | `npx vitest run` | **221 passed** (19 files), 0 failed |
| Frontend build | `npm run build` | pass; main chunk 677 kB raw / 208 kB gzip (warning, D-29) |
| E2E, mocked API, Chromium (phone 412 px, tablet 820 px, desktop 1440 px) | `npx playwright test` | **32 passed**, 1 skipped (by design), 0 failed |
| E2E, mocked API, Firefox desktop, WebKit desktop, WebKit iPhone 13, Chromium 320 px | `npx playwright test -c playwright.browsers.config.ts --workers=2` | **39 passed, 3 failed**, 2 skipped. The 3 failures are D-32 (Firefox, 2 tests) and D-33 (WebKit, 1 test); see §3.6 |
| E2E, real stack (Vite → Laravel API → PostgreSQL), Chromium desktop and phone | `npx playwright test -c playwright.real.config.ts` | **12 passed** (14.1 min), 0 failed |
| Dependency audit, frontend production deps | `npm audit --omit=dev` | 0 vulnerabilities |
| Dependency audit, backend | `docker compose run --rm -T php composer audit` | No security vulnerability advisories found |
| Migrations: up, full rollback, up again (scratch database) | `artisan migrate`, `migrate:rollback --step=999`, `migrate` | all migrations ran both ways, 0 errors |
| Backup and restore drill (local) | `pg_dump -Fc` → `pg_restore` into a new database | pass: same tables, indexes, migrations, row counts; 7/7 journal entries decrypt (§3.8) |
| Health check | `GET /up` on the running API | 200 |

### 2.1 Final counts

All counts above come from the last run after every Phase 13 fix (2026-12-02). Pint reported one style issue in a new test, which it fixed. The cross-browser failures were not suppressed or skipped; they are recorded as D-32 and D-33.

Tests added in this phase: 13 backend tests (calendar ×2, habits N+1, email-change link, two-step limit, re-authentication limit, owner indexes, log channels, stack-trace parameters, CSV formulas, production settings, export retry, route coverage) and 1 frontend test (undated tasks error).

## 3. Review by area

### 3.1 Authentication, authorization, account isolation, IDOR

Checked: every route in `routes/api.php`; the fail-closed owner scope (`OwnerScope`, `OwnerContext`); `OwnedModel` guarding; every foreign id in Form Requests; cross-account jobs; sign-in, two-step, reset, email change, sessions, tokens, deletion.

- No IDOR found. Every member route is behind `auth:sanctum` + `owner`. Every owned model is scoped, and every foreign id is resolved through a scoped query. Other members' ids return 404. These rules are proven by the existing per-domain ownership tests.
- Defects: D-04, D-05, D-06, D-12 (fixed); D-17, D-18, D-19, D-20 (open, low).

### 3.2 Validation, output encoding, CSRF/CORS, rate limits, secrets, dependencies, uploads

- **Validation:** Form Requests with `validated()` everywhere; no mass assignment; no user input in `orderBy` or raw SQL.
- **XSS:** no `dangerouslySetInnerHTML`. Rich text renders as React elements with http(s) links only. Uploads are served with `nosniff`, a fixed filename, `no-store` and `default-src 'none'`.
- **CSRF and CORS:** Sanctum stateful API with the XSRF cookie; CORS only for native origins, without credentials.
- **Uploads:** 10 MB limit; type detected from the bytes (JPEG, PNG, WebP); re-encoded, so EXIF is dropped; private disk; owner-checked download; 20 per entry under a lock.
- **Secrets:** nothing committed; `.env*` ignored; production refuses to start without `LIFEOS_DATA_KEYS`.
- Defects: D-09, D-10, D-11, D-24 (fixed or partly fixed); D-21, D-22, D-23, D-25 (open).

### 3.3 Privacy leakage

- **Logs:** only two log calls in the app. Validation errors don't echo input. Error envelopes have no SQL or traces.
- **Queues:** payloads carry ids only. Link emails with tokens are not queued.
- **Notifications:** generic keys and links only.
- **Exports:** secrets are excluded, and every table is filtered by its owner column.
- **Analytics:** none. No third-party scripts or fonts, no service worker, and no member data in browser storage.
- **Error reporting:** none installed (D-31).
- Defects: D-07, D-08, D-09, D-11, D-13 (fixed); D-23, D-26 (open).

### 3.4 Indexes, slow queries, performance, loading states

- **Fixed:** D-01 (calendar), D-02 (habits list N+1), D-03 (owner indexes), D-14 (search refetch).
- **Open:** D-15, D-16, D-27, D-28, D-29.
- **Loading states:** every main page renders `LoadingState` and `ErrorState`. One silent failure was found and fixed (D-30).
- Reports and the money summary aggregate in SQL on `(owner_id, local_date)` indexes. Not load-tested against a year of data (NFR-PERF-005); see §6.

### 3.5 Accessibility: keyboard, screen-reader semantics, contrast, responsive

- **Automated:** axe-core (WCAG 2.0/2.1/2.2 A and AA tags, contrast included) runs on every main page in the mocked E2E suite, in light and dark themes. Vitest component tests also run axe.
- **Results:**
  - No serious or critical violations on Chromium at 412, 820 and 1440 px.
  - Firefox showed none on the pages checked one at a time (§3.6). WebKit showed none either.
- **Keyboard:** the E2E covers the skip link, focus moving to the page heading on navigation, and the account menu opening with Enter and closing with Escape. Focus returns to the trigger.
- **Responsive:** no horizontal scroll at 320, 390 (iPhone 13), 412, 820, 1280 and 1440 px on the pages covered.
- **Not done:** manual screen-reader passes (NVDA, VoiceOver, TalkBack), and testing with zoom at 200 % and 400 %. Automated checks find only part of WCAG issues; a manual audit is needed before claiming conformance.

### 3.6 Browsers and mobile sizes

| Engine | Sizes | Result |
|---|---|---|
| Chromium | 320, 412 (Pixel 7), 820, 1440 px | pass |
| Firefox | 1280 px | pass, except 2 tests where Firefox's content process crashed during repeated axe scans in one page. The same pages pass axe one at a time and render without crashing (probe). This is test tooling, not the app (D-32). |
| WebKit | 1280 px, iPhone 13 (390 px) | pass, except the keyboard test: WebKit does not move Tab focus to links by default, like Safari's default setting. Needs a manual check on real Safari (D-33). |

WebKit on Windows approximates Safari. Real iOS Safari, Android Chrome and macOS Safari were not tested. The Capacitor shells are not built yet.

### 3.7 Migrations and rollback

- **Rollback:** on a scratch database (`lifeos_qa_rollback`), all migrations ran up, rolled back fully and ran up again with no errors. This proves every `down()` runs. Per the project rule, `down()` must never be run against production.
- **New migrations in this phase are additive:**
  - 15 `(owner_id)` indexes and `care_routine_steps (routine_id)`.
  - A widened `security_events.event_type` CHECK.
- On a large production table, build the indexes with `CREATE INDEX CONCURRENTLY`; see the migration note.

### 3.8 Backup, restore and health checks

- **Health:** Laravel's `/up` returns 200 when the app boots. It does not check the database, queue or scheduler (D-34). The compose `db` service has a `pg_isready` healthcheck.
- **Backup and restore:** only a local drill. The dev database was dumped with `pg_dump -Fc` and piped into `pg_restore` in a new database (`lifeos_qa_restore`). Both databases had 67 tables, 202 indexes and 18 migrations, with equal row counts. All 7 encrypted journal entries in the restored copy decrypted with the same key ring. No production backup exists, because hosting is undecided (ADR-0016 Proposed, OQ-06). The required targets are RPO 1 h, RTO 4 h, 35-day retention and quarterly restore tests (P-23..P-25, P-38). Encrypted journal data needs `LIFEOS_DATA_KEYS` to be read after a restore, so the key ring must be backed up separately from the database and restored with it.
- **Deletion after restore:** `ExportAndDeletionTest` covers re-applying the deletion ledger after a restore.

## 4. Defects (severity-ranked)

Severity: **Critical**: data loss or cross-account exposure, exploitable now. **High**: wrong data shown or a requirement blocked for members, or a severe performance failure at expected scale. **Medium**: security weakness that needs an extra condition, privacy risk in a likely configuration, or a release-process gap. **Low**: hardening, edge cases. **Info**: notes.

### 4.1 Fixed in this phase (each has a regression test)

| ID | Sev | Area | Defect | Reproduction (before fix) | Fix | Test |
|---|---|---|---|---|---|---|
| D-01 | High | Planner | Calendar and day planner read every past one-off event, with `limit(1000)` and no order. Once a member had over 1,000 past events, events inside the viewed range could disappear. | Seed 1,100 past one-off events and 1 in range; `GET /calendar?from=2026-12-07&to=2026-12-13` → in-range event missing | One-off events must end on or after the range start; deterministic order | `PlannerTest` "shows events in the range even when a member has over 1,000 past one-off events", "keeps a long one-off event…" |
| D-02 | High | Performance | Habits list ran about 5 queries per habit (stats, today's count, reminder times), up to about 1,000 queries per request, loading every completion ever logged per habit | `DB::enableQueryLog()` around `GET /habits` with 2 vs 12 habits → count grows per habit | `HabitViews::presentMany`: one stats batch and one reminder-times batch; today's count from the batch | `HabitTest` "lists habits with the same number of queries for 2 or 12 habits" |
| D-03 | High | Performance | 15 owned tables had no full index starting with `owner_id`, so every account deletion (and the hourly purge of unverified accounts) scanned each of those tables in full through `ON DELETE CASCADE`; owner lists that include archived rows scanned too | `EXPLAIN ANALYZE DELETE FROM users WHERE id = …` | Migration `2026_12_05_100000_add_owner_indexes` | `SchemaIndexTest` (fails if any owned table lacks one) |
| D-35 | High | Privacy / data portability | An export that threw once was left `running`. The retry returned early, so the export never finished, and the one-active-export rule blocked every later export. The temporary archive with decrypted data was left on disk when the job threw. | Make one exporter throw once; run the job twice → status stays `running`; `POST /exports` → conflict | Retry rebuilds `running` exports; `failed()` marks `failed`; temp file removed in `finally` | `ExportAndDeletionTest` "finishes an export after a transient failure…" |
| D-04 | Medium | Auth | Email-change link stayed valid after a password reset and after a later email change. Takeover chain: attacker with the password requests a change; owner resets the password as the warning email says; attacker still opens the link, then resets the password at the new address. | `POST /me/email` → reset password → open the link → email changed | Link carries a signed fingerprint of the current email and password-change time; disabled or leaving accounts refused | `ProfileTest` "cancels a pending email-change link…" |
| D-05 | Medium | Auth | Two-step code guesses limited per session only. Each new sign-in gave 5 more guesses, with no per-account cap; app-token sign-in failures were not audited. | Alternate `POST /auth/login` and 5 × `POST /auth/two-factor-challenge` | Per-account limit (10 failures / 15 min) across browser and app sign-in; token failures audited | `SignInTest` "locks two-step codes per account across new sign-ins and app tokens" |
| D-06 | Medium | Auth | Password re-check on sensitive actions (password, email, two-step, export, deletion, finance erase) was limited only by the general 120/min API limit and not audited. Password change skipped the two-step code. | Loop `PUT /me/password` with guesses using a stolen session | `Reauthenticate`: 5 failures / 15 min per account → 429; `reauth_failed` audit event; password change uses it (code required when two-step is on) | `SignInTest` "limits and audits wrong current passwords…" |
| D-07 | Medium | Privacy | Log redaction tap only on `single`, `daily`, `stderr`; `monthly`, `slack`, `papertrail` (third party), `syslog`, `errorlog` unredacted | Set `LOG_CHANNEL=papertrail` | Tap on every channel | `PrivacyAndTransportTest` "redacts on every log channel…" |
| D-08 | Medium | Privacy | Stack traces could include function arguments: the first 15 characters of journal plaintext (`DataCipher::encrypt`), keys (`fromConfig`), search words, passwords | Invalid `LIFEOS_DATA_KEYS`, open a journal endpoint, read `laravel.log` | `zend.exception_ignore_args=On` in the PHP image; `#[\SensitiveParameter]` on those parameters | `PrivacyAndTransportTest` "keeps journal text and keys out of stack traces" |
| D-09 | Medium | Config | Production could start with `MAIL_MAILER=log` (reset and verify links with tokens written to logs), `APP_DEBUG=true`, insecure session cookie, localhost stateful domains, http `APP_URL` | Deploy with `.env.example` defaults | `ProductionConfig` check: the app refuses to boot in production on any of these | `PrivacyAndTransportTest` "lists unsafe production settings…" |
| D-10 | Medium | Deployment | No trusted-proxy setting. Behind the planned TLS proxy, every client would share the proxy's IP for rate limits (one abuser locks out sign-up and reset for all), and HTTPS would not be detected | Run behind any reverse proxy | `TRUSTED_PROXIES` env (comma-separated), read in `bootstrap/app.php`. **Partly fixed:** the proxy and its headers are still undefined (D-21) | Covered by the full suite booting with it empty |
| D-11 | Low | Exports | Spreadsheet formula injection in journal and table CSVs (finance was already escaped) | Note titled `=HYPERLINK(…)`, export, open in a spreadsheet | One `Csv` writer for all exporters | `PrivacyAndTransportTest` "neutralises spreadsheet formulas…" |
| D-12 | Low | Isolation | Today read `reminder_rules` for all accounts (aggregated; results were keyed by the caller's habits, so nothing leaked) | `GET /dashboard/today` with `DB::listen` | Explicit `owner_id` filter | Existing Today tests |
| D-13 | Low | Privacy | `failed_jobs` never pruned; rows can hold an email address | — | `queue:prune-failed --hours=168` daily | Scheduler definition |
| D-14 | Low | Performance | Journal search re-ran every loaded page on window focus and after 30 s; each page decrypts up to 2,000 entries | Search, load 5 pages, switch windows | `staleTime: Infinity`, no refetch on focus; writes still invalidate | Existing journal tests |
| D-24 | Medium | Contract | 21 routes were missing from `docs/api/openapi.yaml` (profile update, modules, password, email change and confirm, email verify, two-step ×3, sessions ×3, exports ×4, deletion ×2, app tokens, mark one notification read, delete emotion tag), so the contract-backed tests could not cover them | Compare `artisan route:list` with the contract | All documented, including the Phase 13 behavior (`code` on password change, 429 lock on sensitive actions, failed exports) | `PrivacyAndTransportTest` "documents every API route" (fails on any undocumented method and path; verified by removing one path) |
| D-30 | Low | UX | Day planner's "No date" tasks rendered nothing on a load error, which read as "no tasks" | Make `GET /tasks?view=undated` return 500 | Inline `ErrorState` with retry | `planner.test.tsx` "says when tasks without a date fail to load…" |

### 4.2 Open (not fixed)

| ID | Sev | Area | Defect | Reproduction | Remediation |
|---|---|---|---|---|---|
| D-21 | Medium | Deployment | No production definition: no nginx config, so no CSP, HSTS, `frame-ancestors` or `nosniff` for the SPA; no production PHP image (`memory_limit`, OPcache, the Phase 13 ini); no TLS | `infrastructure/` holds only the dev Dockerfile and `init.sql` | Decide hosting (OQ-06, ADR-0016). Write the nginx config with CSP `script-src 'self'`, `frame-ancestors 'none'`, HSTS, nosniff, no query-string logging on token URLs; production image with the same ini |
| D-22 | Medium | Process | No CI pipeline (`.github/workflows` absent) and no git repository, although the project rules require CI on every PR | `ls .github` | Create the repository; add a workflow: Pint, Pest, `tsc`, lint, Vitest, build, mocked Playwright, `composer audit`, `npm audit` |
| D-15 | Medium | Performance | Streaks walk every day since a habit started, and Today, the planner, goal detail and the habits list load all completions (suspected about 1 s for 30 habits × 3 years) | Seed 30 habits × 3 years; time `GET /habits` and `GET /dashboard/today` | Load only the window each view needs; keep the longest streak stored, or compute on integer day numbers |
| D-16 | Medium | Performance | Further N+1 queries: milestones per goal (up to 200 goals), care routine steps and reminders, task reminders (25 per page), routine block reminders (up to 100) | `DB::listen` on each list | Batch with `whereIn`, as done for habits |
| D-17 | Low | Auth | TOTP code can be reused within its ~90 s window | Reuse a code just used | `verifyKeyNewer` and store the last used time step |
| D-18 | Low | Auth | Two-step secret and recovery codes kept in the idempotency replay cache for 24 h (encrypted); request-body hash is unsalted and may cover `current_password` | Repeat `POST /me/two-factor/confirm` with the same `Idempotency-Key` | Exclude credential routes from `idempotent`; HMAC the body hash |
| D-19 | Low | Auth | Account enumeration: open-registration error reveals an existing email; reset response time differs because reset mail is sent synchronously | `POST /auth/register` with a known email (open mode) | Generic response and a notice to the owner; send reset mail after the response |
| D-20 | Low | Auth | Disabling an account does not revoke sessions or tokens; reminders still fire for accounts awaiting deletion; no password rehash on sign-in | Disable a signed-in account; `GET /me` still works | Revoke on disable; skip `pending_deletion` in `DeliverReminder`; `Hash::needsRehash` |
| D-23 | Low | Privacy | Reset token stays in the address bar and history; email-change confirm URL puts the new address in access logs | Open a reset link | `history.replaceState` after reading; no query-string logging on these paths |
| D-25 | Low | Robustness | Malformed ids or cursors give 500 instead of 4xx (`PUT /journal-drafts/abc`, bad search cursor); a 6000×6000 image can exhaust the 128 MB default memory limit | `PUT /api/v1/journal-drafts/abc` | Validate UUIDs and cursor dates first; cap pixels at about 24 MP or raise `memory_limit` |
| D-26 | Low | Privacy | Export archive with decrypted data stays unencrypted at rest for up to `export_link_hours` | — | Encrypt the archive, or require SSE-KMS on the exports bucket |
| D-27 | Low | Performance | Purge deletes in single unbounded statements; done-tasks and focus-session sorts lack matching indexes; weekly-summary dispatcher walks all active users | — | Batch deletes; add the indexes listed in the review |
| D-28 | Low | Validation and dependencies | `preferences` array has no maximum; `pragmarx/google2fa: "*"`; `shadcn` CLI in production dependencies | — | `max:` on the array; pin `^9.1`; move `shadcn` to devDependencies or vendor its CSS |
| D-29 | Low | Performance | Main JS chunk 677 kB (208 kB gzip): Zod schemas and form libraries load up front | `npm run build` | Split auth and form code; check with a bundle visualizer |
| D-31 | Info | Monitoring | No error reporter (Sentry or similar) | — | When added: no default PII, scrub request bodies, `before_send` redaction |
| D-32 | Info | Test tooling | Firefox content process crashes on repeated axe scans in one page (Windows, headless) | Cross-browser config, Firefox, insights test | Split multi-page axe tests or run Firefox with one worker; not an app defect |
| D-33 | Info | Accessibility | WebKit does not Tab to links by default, so the skip-link test fails there | Cross-browser config, WebKit desktop, keyboard test | Manual check on real Safari, with "Press Tab to highlight each item" on and off |
| D-34 | Info | Operations | `/up` does not check the database, queue or scheduler | — | Add a readiness endpoint that checks the database and the last scheduler heartbeat |

## 5. Release recommendation

- **Code:** no open critical or high defects after this phase.
- **Release:** not ready for production until D-21 (deployment definition with TLS and headers), D-22 (repository and CI) and a production backup with a tested restore (§3.8) exist. *Phase 14 status: §7.*
- **Also before release:** a manual screen-reader pass, and a load test of reports and habits on one year of data.

## 6. Residual risks

| Risk | Why it remains | Mitigation now |
|---|---|---|
| Untested on real devices and Safari | Only WebKit on Windows | Manual pass before release (§3.6) |
| Accessibility conformance unknown | Automated checks only | axe in CI; manual audit planned |
| Performance at one-year data volume | Not load-tested (NFR-PERF-005) | Indexed, period-bounded queries; D-15 and D-16 listed |
| Backup and restore in production | No hosting yet | Local drill only; key ring must be backed up with the database |
| Third-party processors (mail, hosting) | Not chosen | Generic notification text; no analytics |
| Members' own free text in AI (Phase 12) | Not built | Proposal only; guard tests |

## 7. Phase 14 follow-up (2026-12-02)

Phase 14 built the production runtime and release process (ADR-0024, `docs/operations/`). Status of the
release-related defects:

| ID | Status after Phase 14 | Evidence |
|---|---|---|
| D-21 | **Fixed for the definition; deployment pending.** Production images, nginx with TLS, CSP, HSTS, `frame-ancestors`, `nosniff`, compose definition, environment templates, production guard extended | Release rehearsal; smoke suite header test |
| D-22 | **Partly fixed.** Local git repository; CI and release workflows written. Not run: no GitHub remote (owner choice) | `.github/workflows/` |
| D-25 | **Partly fixed.** `memory_limit` 256M in the production image bounds large-image work. Malformed ids or cursors still return 500 | `lifeos-production.ini` |
| D-28 | **Partly fixed.** `pragmarx/google2fa` pinned to `^9.1`. `preferences` maximum and the `shadcn` CLI in production dependencies remain | `composer.json` |
| D-31 | Open: error reporter needs owner approval as a processor | `docs/operations/monitoring-and-alerts.md` |
| D-34 | **Fixed.** `/health/ready` checks database, cache, Redis, scheduler and queue heartbeats; 503 on failure; no session | `tests/Feature/Operations/HealthTest.php` |
| D-36 (new, Medium) | **Fixed.** With S3 storage, journal image downloads redirected to the bucket's signed URL, which the new CSP (`img-src 'self'`) blocks, and a private-network bucket is unreachable from browsers. Downloads now stream through the owner-checked API from every disk | `JournalPrivacyTest` "streams attachments through the API from object storage"; failed before the fix, passes after; checked on the rehearsal with SeaweedFS |
| D-37 (new, Low) | **Open, documented.** A deploy on one host has about 30 s of 502 while the single API container is replaced | `docs/operations/deployment.md` |

Backup and restore: an encrypted dump of the rehearsal database restored into a throwaway container with
matching counts (`docs/operations/runbooks/restore.md`). A production drill is still required (go/no-go Gate 4).

Results after Phase 14 (2026-12-02): Pint pass (315 files); Pest 347 passed; tsc pass; oxlint 0 errors and 7
warnings; Vitest 227 passed; build pass (main chunk 689 kB, 213 kB gzip); Playwright mocked 32 passed and 1
skipped; smoke suite against the release rehearsal 13 passed and 1 skipped by design. Real-stack Playwright
12 passed. The cross-browser suite was not re-run.

Release decision: **no-go** until the owner decisions and provider setup in `docs/operations/go-no-go.md` are done.

