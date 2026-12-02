# 11 — Notifications, Reports and Data Use (Phase 11)

| Field | Value |
|---|---|
| Version | 1.0 |
| Date | 2026-12-02 |
| Code | `backend/app/Domain/Notifications`, `backend/app/Domain/Reports`; `frontend/src/modules/notifications`, `frontend/src/modules/reports` |
| Decisions | ADR-0009 (reminders), ADR-0022 (this phase) |
| Contract | `docs/api/openapi.yaml`, tags Notifications and Reports |

Each rule names the test that proves it. "Built" means built and tested in this phase or earlier; "not built" items are listed in §6 with the decision that blocks them.

## 1. Scope

Built:

- in-app notification centre with unread count, read and read-all, and 90-day retention (FR-NOT-001; Phase 05, extended here);
- habit, routine and task reminders at local time, with quiet hours and DST handling (FR-NOT-002, FR-NOT-007; Phases 07–08);
- one place for notification preferences and defaults, with a settings screen (FR-NOT-003, US-112);
- weekly summary notification, off by default (FR-NOT-008);
- transactional security emails, now queued with retries (FR-NOT-004);
- weekly report (FR-RPT-001, US-120) and a calendar-month report with the same measures (EC-19);
- Insights screen, "Your week" card on Today, and the sixth navigation item (UX 01 §2.1, UX-D2 option a).

Not built (§6): reminder email, push, journal-prompt reminders, trend charts, integrations, product analytics.

## 2. Channels and preferences

| Category | In-app default | Email | Member can turn off |
|---|---|---|---|
| Account and security | On | Always on | In-app only |
| Habit, routine, task reminders | On | Not sent (OQ-04) | Yes |
| Weekly summary | **Off** (FR-NOT-008) | Not sent (OQ-04) | Yes |
| Journal prompt | **Off** (FR-NOT-008) | Not sent | Yes (no prompt reminder is built) |
| Export ready | Always on | Always on | No (SRS §7.3) |

- `App\Domain\Notifications\Preferences` holds categories, channels, locks and defaults. The settings API and every sender use it. Before Phase 11, the weekly summary and journal prompt defaulted to on in the API; that is fixed.
- The API accepts only `in_app` and `email`. Storing an email preference for a reminder does nothing, because no reminder email exists. The settings screen does not offer it and says reminder email and push are not available.
- Quiet hours: one window per member, local time, may cross midnight. Reminders and the weekly summary due inside it wait until it ends (EC-14).

Tests: `DeliveryTest` "keeps journal prompts and weekly summaries off until turned on…", "skips a habit reminder when habit reminders are off…", "holds a reminder inside quiet hours that cross midnight…"; frontend `settings.test.tsx`.

## 3. Delivery, retries and duplicates

| Rule | Implementation | Test |
|---|---|---|
| One delivery per reminder occurrence, even if two dispatchers read the same rule | `reminder_deliveries UNIQUE (rule_id, scheduled_for)` with `INSERT … ON CONFLICT DO NOTHING`; rules locked `FOR UPDATE SKIP LOCKED` | `DeliveryTest` "creates one delivery per occurrence…" |
| A reminder job that fails mid-way rolls back and is retried; a second run of a delivered job does nothing | `DeliverReminder`: 5 tries, backoff 10/30/60/120 s; delivery row locked; only `pending` rows are acted on | "retries a reminder after a transient failure without sending it twice" |
| After the last attempt the delivery is `failed` and is never sent later | `DeliverReminder::failed` | "marks a reminder failed after its last attempt…" |
| At most one weekly summary per member and week | Unique index `notifications_weekly_summary_uq (owner_id, data->>'week') WHERE category = 'weekly_summary'`; insert is `ON CONFLICT DO NOTHING` | "sends one generic weekly summary…", "refuses a second weekly summary for the same week at the database" |
| Weekly summary timing | `summaries:dispatch` every 15 min. Due from 08:00 local on the member's first day of week, for 2 days (`lifeos.weekly_summary_hour`, `weekly_summary_window_days`). Inside quiet hours the job does nothing and a later run sends it | "sends one generic weekly summary from 08:00 local…", "waits for quiet hours to end…", "follows each member time zone and first day of week" |
| Preference or account state is checked again when the job runs | `SendWeeklySummary` re-reads the preference and `users.state` | "does nothing if the member turns the summary off after it was queued, or is leaving" |
| Security emails are queued after commit and retried | `AccountNotice implements ShouldQueue`: queue `mail`, `afterCommit`, 5 tries, backoff 30/120/300/900 s | "queues security emails with retries after commit…", "sends no security email for a change that rolls back…" |
| Emails with one-time tokens (verification, reset, new-email confirmation) are sent synchronously | Not queued, so tokens never sit in queue storage or `failed_jobs` (PB-12) | same test |

Delivery is at-least-once at the transport level: a mail provider that accepts a message and then times out can cause one repeat on retry. In-app notifications are exactly-once because of the unique keys above.

Queue worker: `php artisan queue:work --queue=reminders,mail,exports,maintenance,default`.

## 4. Reports

`GET /reports/weekly?week=YYYY-MM-DD` and `GET /reports/monthly?month=YYYY-MM`. Computed on request from the member's own records under the owner scope; never stored (ERD §1.5).

| Measure | Rule |
|---|---|
| Period | Week: 7 local dates from the member's first day of week (`users.week_start`). Month: a calendar month (EC-19); leap February ends on the 29th. Default: the current period in the member's time zone. Future periods → `future_period`; a week key that is not a first day → `not_week_start`. |
| In progress | `in_progress` is true while the period contains today. Day-based counts stop at today. |
| Habits | Done versus expected habit days. A scheduled day counts once; a skipped day is not expected; today is expected only once done. A times-per-week habit counts its target for each week that starts in the period, once the week is over or as soon as it is met. Archived habits count up to their archive date. Percent rounded down. |
| Mood | Check-in count and mean on the 1–5 scale, one decimal, half up, with integer arithmetic. |
| Sleep | Logs whose wake date is in the period; mean duration rounded down to the minute. |
| Water | Days whose total reached the goal in effect that day (default goal if none set), out of days counted so far. |
| Spending | Same lines and reconciliation as the finance summary (ADR-0021): one currency, category lines add up to the total. |
| Journal | Count of entries (all types) dated in the period. |
| Hidden areas | Section is `null` (FR-CORE-011, US-120 AC2). |

Wording is descriptive: no scores, advice or cause claims (FR-EMO-005).

Tests: `ReportTest` "reports exactly the seeded week (US-120 AC1)", "omits hidden areas…", "builds a calendar-month report that matches the finance summary", "handles leap February…", "uses the member time zone and first day of week…", "does not expect today until it is done…", "reports nothing from another member", "needs sign-in", "rounds the mood average half up…"; frontend `insights.test.tsx`.

Performance (NFR-PERF-005): every query is bounded by the period's dates and uses the existing `(owner_id, local_date)` indexes. Not load-tested against one year of data yet.

## 5. Privacy and data use

- **Notification text** is a message key plus link ids (`data.link`, and `data.week` for the summary). No figures, names or content (FR-NOT-006). Tested in `DeliveryTest` and the Phase 07 reminder tests.
- **Ownership:** notifications, preferences, quiet hours and reports are read through the owner scope. The two dispatchers are the only cross-account reads; they read scheduling columns only (opt-in flag, time zone, first day of week, rule times) and hand each member to a job that runs under `OwnerContext::runAs`. Documented as exceptions in `07-security-implementation.md`.
- **Product analytics: none.** OQ-18 is open and its default is none. Life OS sends no usage events, has no analytics SDK and no third-party tracker (NFR-PRV-002). Reports are computed for the member only and are not aggregated across members.
- **Integrations: none.** OQ-26 is open and A-04 says no health platform, wearable, calendar or bank integration in R1–R3. No OAuth client, token store or connector exists, so there is nothing to authorize or disconnect. When OQ-26 is decided, an ADR must define least-privilege scopes, token storage, a disconnect action that revokes and deletes tokens, and export and deletion of imported data.

### Retention

| Data | Kept | Removed by |
|---|---|---|
| `notifications` (incl. weekly summaries) | 90 days (P-18) | `lifeos:purge`, hourly; account deletion cascades |
| `reminder_deliveries` | 90 days (assumption: P-18) | `lifeos:purge`; cascades with rule or account |
| `reminder_rules` | While the source exists | Source deletion or account deletion |
| `notification_preferences`, `notification_settings` | While the account exists | Account deletion (cascade) |
| Queued jobs (`jobs`, `failed_jobs`) | Payload is ids, a template name and an address; no member content or tokens | Laravel `queue:prune-failed` per operations policy (OQ-06) |
| Reports | Not stored | — |
| Analytics | Not collected | — |

Export: the account export already includes `notification_preferences` and `notification_settings` (section `account/`) and `notifications`, `reminder_rules` and `reminder_deliveries` (section `notifications/`). Weekly summaries are ordinary `notifications` rows, so they are exported and deleted with the rest (`ExportAndDeletionTest` coverage).

## 6. Not built, and why

| Item | Blocked by | Note |
|---|---|---|
| Reminder email | OQ-04 | Only transactional email is approved (SRS §7.2) |
| Web push, APNs, FCM; device registration | OQ-04, FR-NOT-005 (R2 SHOULD) | `push_devices` table is designed (ERD §5.4) but not migrated |
| Journal-prompt reminder | FR-NOT-008 (R2 SHOULD); prompt content OQ-13 | Preference exists, off by default |
| Monthly summary notification | No requirement (FR-NOT-008 names the weekly one only) | Monthly report is on Insights only |
| Trend charts, custom ranges | FR-RPT-002 (SHOULD) | Not in this phase's brief |
| Health, wearable, calendar, bank integrations | OQ-26, A-04, EX-03 | §5 |
| Product analytics | OQ-18 | §5 |
