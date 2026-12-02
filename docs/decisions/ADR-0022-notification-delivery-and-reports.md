# ADR-0022: Notification delivery, weekly summary and reports

- **Status:** Accepted (architect decision within the approved SRS, Phase 11, 2026-12-02). Items marked *assumption* need owner confirmation.
- **Date:** 2026-12-02
- **Deciders:** Architect
- **Related:** FR-NOT-001..008, FR-RPT-001, US-110..113, US-120, EC-02, EC-14, EC-19, NFR-PRV-002, NFR-PERF-005, OQ-04, OQ-18, OQ-26, ADR-0009, ADR-0021, `docs/architecture/11-notifications-and-reports.md`

## Context

Phase 11 asks for notifications, preferences, quiet hours, approved email and push channels, retries and idempotency, weekly and monthly summaries, and optional integrations. In-app notifications, reminders, quiet hours and transactional email exist from Phases 05–08. OQ-04 (reminder channels), OQ-18 (analytics) and OQ-26 (integrations) are open. FR-RPT-001 defines a weekly report; EC-19 says reports use calendar months.

## Decision

1. **Channels.** In-app and transactional email only. Reminder email and push are not built until OQ-04 is answered. The preferences API accepts `in_app` and `email`; the settings screen shows email only where it is sent (security and export, both locked on).
2. **One source of preference rules.** `Domain\Notifications\Preferences` defines categories, locks and defaults. Journal prompt and weekly summary are off by default (FR-NOT-008). Export-ready in-app is locked on (SRS §7.3).
3. **Weekly summary notification.**
   - It is a generic in-app note ("Your weekly summary is ready") with a link to `/insights?week=…`. No figures (FR-NOT-006).
   - It is due from 08:00 local on the member's first day of week, for two days. *Assumption:* the hour and window (`lifeos.weekly_summary_hour`, `weekly_summary_window_days`).
   - Quiet hours hold it; the next dispatcher run after they end sends it.
   - At most one per member and week, enforced by a partial unique index on `notifications (owner_id, data->>'week')` and `ON CONFLICT DO NOTHING`. This is an additive ERD change (§5.4 addendum).
   - There is no monthly summary notification: no requirement names one.
4. **Retries.**
   - Reminder and summary jobs: 5 tries with backoff. They are idempotent through unique keys and row state.
   - Security emails (`AccountNotice`): queued on `mail` after commit, 5 tries with backoff.
   - Emails that carry one-time tokens stay synchronous, so tokens never reach queue storage or `failed_jobs` (PB-12).
5. **Reports.**
   - The weekly report follows FR-RPT-001.
   - The monthly report uses the same measures over a calendar month (EC-19). *Assumption:* the brief's "monthly summaries" means this report, not a new notification.
   - Both are computed on request, never stored.
   - Rounding: habit percent is rounded down; mood average is one decimal, half up; sleep average is rounded down to the minute.
   - Hidden areas are null.
6. **Navigation.** Insights is the sixth primary item on tablet and desktop (UX 01 §2.1). On phones it is reached from the Today "Your week" card and the account menu (UX-D2 option a, *assumption* until the owner confirms UX-D2).
7. **Analytics and integrations.** None. No usage events, analytics SDK, OAuth clients or token stores exist. Building either needs OQ-18 or OQ-26 answered and a new ADR with least-privilege scopes, disconnect and data handling.

## Alternatives considered

- **Store weekly reports.** Rejected: one more copy of C3 data to export, delete and keep in sync; the queries are period-bounded and indexed.
- **A `summary_deliveries` table for idempotency.** Rejected: a partial unique index on `notifications` gives the same guarantee without a new table.
- **Queue every email.** Rejected for token emails: queue payloads and `failed_jobs` would hold reset and verification tokens.
- **Offer email toggles for reminders now.** Rejected: a toggle that sends nothing misleads the member.

## Consequences

- **Positive:** Duplicate reminders and summaries are impossible at the database level. Preferences behave the same in the API, the jobs and the screen. Reports reconcile with the finance summary.
- **Negative:** A mail provider that accepts a message and then times out can cause one repeated email on retry (at-least-once transport). Reports are not yet load-tested on a year of data (NFR-PERF-005).
- **Follow-up:** Owner to answer OQ-04 (reminder email, push), OQ-18, OQ-26, and to confirm UX-D2 and the *assumptions* in items 3, 5 and 6.
