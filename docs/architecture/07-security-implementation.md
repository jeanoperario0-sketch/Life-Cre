# 07 — Security Implementation Notes (Phase 05, 07, 08 and 09)

| Field | Value |
|---|---|
| Version | 1.0 |
| Date | 2026-12-01 |
| Code | `backend/` (Laravel 13), `frontend/` |
| Decisions | ADR-0003, ADR-0004, ADR-0005, ADR-0007, ADR-0008, ADR-0010, ADR-0011, ADR-0012, ADR-0017, ADR-0020 |

What is implemented, where, and which test proves it. Items still open are listed at the end.

## 1. Authentication and sessions

| Control | Implementation | Test |
|---|---|---|
| Web sign-in with Sanctum SPA sessions | `SessionAuthController`; `statefulApi()` in `bootstrap/app.php`; same-origin web app | `Auth/SignInTest` |
| Same error for unknown email and wrong password; equal hashing cost | `CheckCredentials` (dummy hash for unknown emails) | `SignInTest` "same answer…" |
| Rate limits: sign-in 5/min per email+IP (P-05), reset 3/h per email, register 10/h per IP, two-factor 5/min, API 120/min per account (P-36) | `AppServiceProvider::rateLimits()`; limiter keys hashed | `SignInTest` "rate-limits…" |
| Session cookie HttpOnly, SameSite=Lax, encrypted; `Secure` via `SESSION_SECURE_COOKIE` in deployed environments | `config/session.php`, `.env` | `SignInTest` cookie test |
| **Session ids stored as SHA-256** | `HashedDatabaseSessionHandler` (ADR-0017) | `SignInTest` cookie test, session list test |
| **No remember-me token** (would be plaintext) | `User::$rememberTokenName = ''` (ADR-0017) | — |
| Passwords: framework hasher (bcrypt cost 12), min 12 / max 128, no composition rules; breached check behind `LIFEOS_BREACHED_PASSWORD_CHECK` | `Password::defaults()` | `RegistrationTest` |
| Password reset: broker stores hashed single-use tokens, 60 min; same response for unknown email; reset revokes all sessions and tokens | `PasswordResetController` | `SignInTest` reset tests |
| Password change revokes every other session/token | `RevokeAccess`, `MeController::updatePassword` | `SignInTest` |
| TOTP two-step: secret encrypted; **recovery codes stored as SHA-256**, shown once, single use | `TwoFactorService`, `TwoFactorController` | `SignInTest` two-step tests |
| Native tokens: Sanctum (SHA-256 at rest), per device, expiry `native_token_days` (OQ-22 proposal), revocable | `TokenController`, `SessionController` | `SignInTest` token test |
| Re-authentication (password + TOTP if on) for email change, two-step changes, export, deletion | `Reauthenticate` | `ExportAndDeletionTest`, `ProfileTest` |
| Email verification by signed, expiring URL (no stored token); unverified accounts blocked with `email_unverified` | `VerifyEmailAddress`, `EnsureAccountUsable` | `RegistrationTest` |
| Email change by signed link to the new address; both addresses notified; taken address answered identically | `MeController::requestEmailChange/confirmEmailChange` | `ProfileTest` |

## 2. Authorization and ownership

| Control | Implementation | Test |
|---|---|---|
| Owner scope on every owned model; **throws without an owner context** | `OwnerScope`, `OwnedByAccount`, `OwnerContext` | `OwnershipTest` "fails closed" |
| Owner context set per request, cleared after | `SetOwnerContext` middleware (`owner`) | all feature tests |
| Policy re-checks `owner_id` on update/delete | `OwnedRecordPolicy` (registered in `DomainServiceProvider`) | `OwnershipTest` |
| Another account's id → 404, record unchanged; non-UUID ids → 404 | scope + `whereUuid` routes | `OwnershipTest` (12 routes) |
| `owner_id` never mass-assignable; taken from session | `OwnedModel::$guarded`, creating hook | `OwnershipTest` "sets owner_id…" |
| Cross-record references validated inside the owner scope; DB composite FKs `(id, owner_id)` as a second guard | `SaveGratitudeEntry::moodLink`, `SaveMoodCheckin::syncTags`, migrations | `OwnershipTest` "rejects references…" |
| Cross-account maintenance only via `SystemScope::forMaintenance()` with audit event | purge and deletion commands | `ExportAndDeletionTest` |
| **Exception: reminder dispatcher.** `reminders:dispatch` reads `reminder_rules` and `reminder_deliveries` across accounts every minute with the query builder. It selects scheduling columns only (no member content) and is not wrapped in `SystemScope`, which would write an audit event every minute. Each delivery then runs in `DeliverReminder` under `OwnerContext::runAs(owner)`. | `DispatchDueReminders`, `DeliverReminder` | `RoutineReminderTest` "keeps reminders private" |
| Ownership tests for every Phase 07 route (other account's id → 404, nothing leaks into lists) | activity, meals, focus sessions, care routines and steps, check dates, reminder times | `ActivityTest`, `MealTest`, `FocusSessionTest`, `CareRoutineTest`, `RoutineReminderTest` |
| Ownership tests for every Phase 09 route (entries, drafts, tags, attachments and downloads, notes, templates, skills, courses, library items, sessions; search returns only the caller's rows) | owner scope, `OwnedRecordPolicy`, `JournalAttachments::find` | `JournalTest`, `JournalPrivacyTest`, `GrowthTest` |
| Ownership tests for every Phase 10 route (expenses, income, categories and replacements, budgets, savings goals and contributions, summary and erase; another member's category id is refused as a record category, budget or replacement) | owner scope, `OwnedRecordPolicy`, composite FKs `(id, owner_id, kind)` | `FinanceTest` "keeps member A's money records away from member B" |
| Phase 11: reports, preferences and quiet hours read only the caller's rows; another member's notification id returns 404. **Exception: weekly summary dispatcher** `summaries:dispatch` reads opt-in flag, time zone and first day of week across accounts (no content) and runs each member's job under `OwnerContext::runAs`, like the reminder dispatcher | `PeriodReport`, `DispatchWeeklySummaries`, `SendWeeklySummary` | `ReportTest` "reports nothing from another member", `DeliveryTest` "shows each member only their own notifications…" |
| Ownership tests for every Phase 08 route | habits and day marks, tasks, routine blocks, events and their scopes, goals, milestones, links (linking another member's habit or task → 404, US-061 AC2), planner day and calendar lists | `HabitTest`, `TaskTest`, `PlannerTest`, `GoalTest` |

## 3. Transport, browser and API hygiene

| Control | Implementation | Test |
|---|---|---|
| CSRF on cookie-authenticated writes | Sanctum stateful middleware | `PrivacyAndTransportTest` (419 with no write) |
| CORS: only `CORS_ALLOWED_ORIGINS` (native app origins); never `*` | `config/cors.php` | `PrivacyAndTransportTest` |
| Security headers: `nosniff`, CSP `default-src 'none'; frame-ancestors 'none'`, `Referrer-Policy`, `X-Frame-Options`, `Cache-Control: no-store`; HSTS when HTTPS | `SecurityHeaders` | `PrivacyAndTransportTest` |
| One error envelope; stable codes; no stack traces or SQL | `ErrorEnvelope` | `PrivacyAndTransportTest`, every `expectError()` |
| Request id on every response and log line | `AssignRequestId` | `PrivacyAndTransportTest` |
| Idempotent creates (`Idempotency-Key`, stored in PostgreSQL, 24 h) | `Idempotency` middleware | `SelfCareTest` |
| Idempotency replay bodies are encrypted with the journal key (they can hold journal text) | `Idempotency` middleware, `DataCipher` | `JournalPrivacyTest` |
| Search words in the request body, never the URL; 30 searches a minute; uploads 20 a minute | `POST /journal-entries/search`, `/notes/search`; `AppServiceProvider` limiters `journal-search`, `uploads` | `JournalTest`, `JournalPrivacyTest` |
| Optimistic concurrency (409 with current record) | `OwnedModel::updateVersioned`, `ErrorEnvelope` | `SelfCareTest`, `ProfileTest`, frontend conflict test |

## 4. Privacy

| Control | Implementation | Test |
|---|---|---|
| No member content in logs: redaction processor on every channel; DB errors logged as SQLSTATE only | `TapRedaction`, `RedactSensitiveContext`, `bootstrap/app.php` report hook | `PrivacyAndTransportTest` marker test |
| Export: re-authenticated, background job, every owned table (coverage test), JSON + CSV, owner-only download, 24 h expiry, purge | `BuildExport`, `TableExporter`, `ExportController`, `lifeos:purge` | `ExportAndDeletionTest` |
| Deletion: re-auth + typed `DELETE`; pending state; sign-out everywhere; cancellable for P-17 (7 days, OQ-12 proposal); hard delete with cascade; files erased; ledger; restore re-apply | `AccountDeletionController`, `DeleteAccount`, `privacy:*` commands | `ExportAndDeletionTest` |
| Notification text generic only | `AccountNotice`, `AppNotification` (message keys) | — (template review) |
| Reminders carry a message key and a link path only; never the routine name, step names or completion (FR-NOT-006). In-app channel only (OQ-04). | `CareRoutineReminderSource`, `DeliverReminder` | `RoutineReminderTest` "delivers a generic in-app reminder" |
| Reminder delivery log purged after P-18 (90 days). **Assumption:** the SRS sets no separate retention for `reminder_deliveries`; P-18 (notification retention) is applied. Confirm with the owner. | `lifeos:purge` | — |
| Phase 08 tables included in export (coverage test) | exporters `habits` (`habits`, `habit_schedules`, `habit_completions`, `habit_skips`), `planner` (`tasks`, `routine_blocks`, `events`, `event_exceptions`), `goals` (`goals`, `goal_milestones`, `goal_links`) | `ExportAndDeletionTest` coverage |
| Habit, task and routine-block reminders carry a message key and link only (`habit_reminder.generic`, `task_reminder.due`, `routine_block.starting`); never a habit, task or block name. One-time task reminders (ADR-0018) never fire late. | `HabitReminderSource`, `TaskReminderSource`, `RoutineBlockReminderSource` | `HabitTest`, `TaskTest`, `PlannerTest` |
| Phase 07 tables included in export (coverage test) | `DomainServiceProvider` exporters: `activity_types`, `activities`, `meals`, `care_routines`, `care_routine_steps`, `care_routine_checks`, `focus_sessions`, `reminder_rules`, `reminder_deliveries` | `ExportAndDeletionTest` coverage |
| No nutrition, calorie or health interpretation (EX-05); copy is tracking-only | meal notes are free text; activity has no calories | `MealTest` "returns no calorie or nutrient values" |
| **Journal encryption at rest (ADR-0008, accepted).** AES-256-GCM, dedicated key ring `LIFEOS_DATA_KEYS`, column-bound; entries, drafts, notes, templates. Key rotation with `lifeos:reencrypt`. Details: `09-journal-and-growth.md` | `DataCipher`, `Encrypted` cast, `ReencryptData` | `JournalPrivacyTest`, `DataCipherTest`, `KeyRotationTest` |
| Journal attachments: content-checked JPEG/PNG/WebP, 10 MB, 40 MP, 20 per entry; re-encoded to drop EXIF/location; private disk; owner-checked download streamed with `no-store` from every disk (ADR-0024 §6) | `StoreImage`, `JournalAttachments`, `files` disk | `JournalPrivacyTest` |
| Phase 09 tables included in export, decrypted, with image files; deletion removes rows and stored files | `JournalExporter`, `personal-development` exporter, `FileObjectEraser` | `JournalPrivacyTest`, `ExportAndDeletionTest` coverage |
| **Money (Phase 10, ADR-0021).** Exact `bigint` minor units with ISO 4217 code; decimal-string input refused (never rounded) when it has too many decimals; currency locked by DB FK and a `currency_locked` refusal; no mixing of currencies; erase needs re-authentication and is rate-limited. Details: `10-finance-rules.md` | `Shared\Money\Amount`, `Currency`, `MonthlySummary`, `EraseFinanceData` | `MoneyTest`, `FinanceTest` |
| Phase 10 tables included in export with exact and decimal amounts; CSV cells starting with `= + - @` are neutralised; account deletion removes every finance row | `FinanceExporter` | `FinanceTest`, `ExportAndDeletionTest` |
| **Notifications (Phase 11, ADR-0022).** Generic text and link ids only (FR-NOT-006); weekly summary carries the week date, no figures. Duplicates prevented by unique keys; retried jobs are idempotent. Security emails queued after commit with retries; token emails stay synchronous so tokens never reach queue storage (PB-12). No product analytics (OQ-18) and no integrations (OQ-26). Details: `11-notifications-and-reports.md` | `Preferences`, `DeliverReminder`, `SendWeeklySummary`, `AccountNotice` | `DeliveryTest` |
| No member data in browser storage; query cache in memory only | `frontend/src/services/query-client.ts` | Playwright offline check (Phase 06) |

## 5. Not yet implemented or pending decisions

| Item | Reason | Tracking |
|---|---|---|
| Image bytes are not application-encrypted (storage encryption and access control only) | Outside ADR-0008 scope; ask the owner if wanted | ADR-0020 |
| Shipped reflection prompts and support resources content | Awaiting content decision | OQ-13 |
| Operator role and tools | Awaiting owner decision | OQ-08 |
| Session idle length beyond 120 min proposal | Awaiting owner decision | OQ-22 |
| Redis-backed queues, rate-limit failover store | Reminder jobs run on the `reminders` queue; local uses the database driver. Redis and the dispatch outbox are deployment work | ADR-0009, ADR-0010 |
| Email and push reminders | Awaiting owner decision; in-app only | OQ-04 |
| Meal photos (`meals.photo_file_id`) | File storage exists (Phase 09); the meal photo decision is still open | DB-02 |
| Breached-password check enabled | Needs outbound network decision | NFR-SEC-003 (SHOULD) |
| Error monitoring (Sentry) with scrubbing | Needs provider choice | OQ-06, ADR-0011 |
| Security review against OWASP ASVS L2 | Before R1 release | NFR-SEC-016 |
| Production HTTPS/HSTS at Nginx | Deployment work | ADR-0016 |

## Phase 13 hardening

Details, reproduction steps and the open items are in [13-release-qa-report.md](13-release-qa-report.md). Phase 13 was an internal review, not the ASVS L2 assessment listed above, which is still required.

| Control | Where | Tests |
|---|---|---|
| Sensitive-action re-check: 5 wrong passwords or codes in 15 min per account lock all sensitive actions (429); failures audited as `reauth_failed`; password change needs the two-step code | `App\Http\Support\Reauthenticate` | `SignInTest` |
| Two-step sign-in codes: 10 failures in 15 min per account, across browser and app sign-in | `TwoFactorService::verifySignIn` | `SignInTest` |
| Email-change link void after a password change or reset, or another email change | `MeController::emailChangeState` | `ProfileTest` |
| Log redaction on every channel; no function arguments in stack traces (`zend.exception_ignore_args`, `#[\SensitiveParameter]`) | `config/logging.php`, PHP image ini | `PrivacyAndTransportTest` |
| Spreadsheet-formula escaping in every export CSV | `App\Domain\Privacy\Csv` | `PrivacyAndTransportTest` |
| Export retries are safe; failed exports become `failed`; temp archive always removed | `BuildExport` | `ExportAndDeletionTest` |
| Production refuses to boot with debug on, log or array mail, insecure session cookie, localhost stateful domains, or http `APP_URL` | `App\Support\ProductionConfig` | `PrivacyAndTransportTest` |
| Client IP behind the TLS proxy | `TRUSTED_PROXIES` env, `bootstrap/app.php` | — |
| `failed_jobs` pruned after 7 days | `routes/console.php` | — |
