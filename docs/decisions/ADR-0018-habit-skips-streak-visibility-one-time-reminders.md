# ADR-0018: Neutral habit skips, member-controlled streak visibility, one-time reminders

- **Status:** Accepted (owner decision, Phase 08, 2026-12-02)
- **Date:** 2026-12-02
- **Deciders:** Owner (via Phase 08 questions); Architect
- **Related:** FR-HAB-002..005, FR-NOT-002, FR-PLAN-001, US-051..055, ADR-0006, ADR-0009, ERD §5.2, §5.4, §5.8

## Context

The Phase 08 brief asks for habit "completion/skip history", streaks that are "supportive and user-controlled", and reminder scheduling for habits, routines and tasks. The SRS and ERD (v1.0) have:

- no skip concept, only completions (`habit_completions`);
- streaks that are always shown (FR-HAB-003);
- reminder rules that repeat on weekdays (`reminder_rules.weekdays`, ADR-0009), which cannot express "once, on the task's due date".

The owner chose an option for each gap.

## Decision

1. **Neutral skip.** A member can mark a scheduled day of a `daily` or `weekdays` habit as skipped, for today or a date inside the backfill window (P-07), and undo it.
   - A skipped day neither breaks nor extends a streak, and is left out of completion rates (numerator and denominator).
   - A day is either completed or skipped, never both. Completing a skipped day removes the skip; skipping a completed day is rejected (`habit_day_completed`).
   - `times_per_week` habits have no fixed days, so they cannot be skipped (`skip_not_supported`).
   - Stored in a new append-only table `habit_skips (habit_id, local_date)`, unique per habit and date. Undo deletes the row.
   - Skips are exported with the habit's other data and deleted with the habit or the account.
2. **Member-controlled streaks.** New profile field `users.show_streaks boolean NOT NULL DEFAULT true`. When false, the API returns `current_streak` and `longest_streak` as `null` and the apps show completion rates only. Copy never uses loss or shame language ("streak lost", "broken"). Rates stay visible because FR-HAB-003 requires them.
3. **One-time reminders.** `reminder_rules` gains `fire_on date NULL`. A rule with `fire_on` fires once, at `local_time` on that local date, then has no next fire time (`next_fire_at = NULL`). A one-time moment already in the past when the rule is saved is stored disabled and never fires late. `weekdays` holds that date's weekday bit so the existing check stays valid. Task reminders use this; they are cancelled when the task is completed or deleted, and moved when the due date or time changes.

## Consequences

- **ERD changes:** `habit_skips` (new, R1 table group), `users.show_streaks`, `reminder_rules.fire_on`. Data dictionary updated.
- **API:** skip endpoints; `skipped` added to the Today habit status; `show_streaks` on `/me`.
- **Behavior rules** for missed days, schedule edits, duplicate completions and history are written down in `docs/architecture/08-planning-rules.md`.
- Not chosen: skip-as-miss (history only) and leaving skips out; always-visible streaks; deferring task reminders.
