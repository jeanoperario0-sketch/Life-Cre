# ADR-0006: Time and local-date model

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 02)
- **Related:** NFR-L10N-002, FR-HAB-002..004, FR-NOT-002, EC-01..04, RSK-10

## Context

Streaks, daily goals, reminders, budgets, and reports depend on the member's calendar day. Members travel, change time zones, and live through daylight-saving changes. Time zone defects are a high-likelihood risk (RSK-10).

## Decision

1. Store instants as `timestamptz` in UTC.
2. Store the member's IANA time zone in the profile.
3. Every day-bound record stores `local_date` (DATE) captured at action time, plus `occurred_at`.
4. Clients send `local_date`; the server accepts it only within ±1 day of "today" in the profile time zone and within the backfill window P-07. Future dates are rejected for logs.
5. Changing the time zone never rewrites stored `local_date` values.
6. Habit schedules are versioned rows (`effective_from` local date) so statistics use the schedule that applied on each date.
7. Reminder rules store local time, weekdays, and time zone; `next_fire_at` (UTC) is recomputed after each fire with the tz database. Skipped local times fire at the next valid minute; repeated local times fire once.
8. Monthly and weekly periods are computed in the member's time zone and week start.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Derive local date from UTC timestamp at read time | Changes history when the time zone changes; costly queries |
| Server computes local date only | Wrong at midnight boundaries when requests are delayed (EC-03) |
| Store reminders as UTC times | Breaks across daylight-saving changes |

## Consequences

- **Positive:** History is stable; DST and travel behave predictably; queries filter by `local_date` with simple indexes.
- **Negative:** Two time fields on many tables; validation logic must be shared and well tested.
- **Follow-up:** Dedicated test suite for EC-01..04 with fixed clocks and DST transition dates.
