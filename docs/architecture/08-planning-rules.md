# 08 — Planning Rules: habits, goals, tasks, routine blocks, calendar

Behavior that the SRS leaves to design, fixed for Phase 08. Each rule names its test.
Dates are the member's local dates (ADR-0006). "Today" is the member's current local date in their profile time zone. Nothing here is stored as a derived value: streaks, rates and progress are computed per request (ERD §1.7).

## 1. Habits

### 1.1 Days and outcomes

| Term | Rule |
|---|---|
| Start | A habit is tracked from the `effective_from` of its first schedule (the creation date). Days before it are not tracked; logging them is rejected (`before_habit_start`). |
| Scheduled day | `daily`: every day. `weekdays`: days in the mask. `times_per_week`: no fixed days; every day can count toward the week. The schedule for a date is the latest `habit_schedules` row with `effective_from` ≤ that date. |
| Done | A completion row exists and `count` ≥ the habit's target (`check`: 1). A `count` habit below target is **partial**, not done. |
| Skipped | A `habit_skips` row exists (ADR-0018). Only for scheduled days of `daily` / `weekdays` habits. |
| Missed | A scheduled day before today that is neither done nor skipped. Missed days are not stored; they are what remains. |
| Pending | Today, when it is not done or skipped. Today never counts as missed (FR-HAB-003). |
| Extra | A completion on an unscheduled day of a `weekdays` habit. Kept in history; neither extends nor breaks a streak. |

### 1.2 Streaks (FR-HAB-003, US-053)

- **Day-based habits** (`daily`, `weekdays`): walk back from today. Today adds 1 if done; if pending, it is ignored. Each earlier scheduled day: done → +1; skipped → passes through without counting; missed → stop. Unscheduled days pass through.
- **Week-based habits** (`times_per_week`): weeks start on the member's `week_start`. A week is met when its done days ≥ N for that week's schedule. The current week counts if met; if not yet met it is ignored. Earlier weeks: met → +1, not met → stop.
- A change between day-based and week-based schedules ends the walk: the streak counts only periods of the current kind. The longest streak is the longest run of the current kind over the whole history.
- When `show_streaks` is false, both streak numbers are `null` (ADR-0018).
- Copy is supportive: "3-day streak", "Longest: 12". No loss or shame wording.

### 1.3 Completion rates (7 and 30 days)

- Window: the last N local dates ending today.
- Day-based schedules: expected = scheduled days in the window on or after the start, minus skipped days; today counts only when done. Done = done scheduled days.
- Week-based schedules: each date in the window adds N ÷ 7 to expected (today only when done); every done day adds 1 to done.
- Rate = round(done ÷ expected × 100), capped at 100. `null` when expected is 0.
- AC: 21 of 30 scheduled days done → 70 % (US-053 AC3).

### 1.4 Edits and history

| Case | Rule |
|---|---|
| Schedule change | Applies from today forward (FR-HAB-004): a `habit_schedules` row with `effective_from = today`; a second change on the same day replaces that row. Past rates and streak days use the schedule that was in effect on each date. Reminders follow the new days at once. |
| Target change (`count` habits) | Applies to all days, because the target is not versioned in the ERD. Stored counts never change. Known limitation. |
| Completion type | Cannot change after creation (it would reinterpret history). Create a new habit instead. |
| Duplicate completion | `PUT …/completions/{date}` sets the day's count; repeating it changes nothing (NFR-REL-002). One row per habit and date (unique). |
| Undo | `DELETE …/completions/{date}` removes the day's completion; `DELETE …/skips/{date}` removes a skip. |
| Complete a skipped day | Allowed; the skip is removed in the same transaction. |
| Skip a done day | Rejected (`habit_day_completed`). Undo the completion first. |
| Backfill | Today − P-07 to today (+1 day tolerance, EC-03); older → `outside_backfill_window`, later → `future_date`. |
| Archive | Hidden from Today, the planner and reminders; history kept; editing its days is rejected (`habit_archived`); restore brings it back with reminders on (FR-HAB-005). |
| Delete | Habit, schedules, completions, skips, reminder rules and goal links removed permanently (FR-HAB-005, US-055 AC2). |
| Order | `PUT /habits/order` with every active habit id once; positions persist for all devices (FR-HAB-006). |

### 1.5 Reminders

- Times per habit, up to 5 (same limit as care routines).
- The reminder days follow the schedule: `daily` and `times_per_week` → every day; `weekdays` → the mask.
- Skipped as `already_satisfied` when the day is done or skipped, or, for `times_per_week`, when the week is already met.
- Generic text only: "You have habits to check off today" (`habit_reminder.generic`, FR-NOT-006).

## 2. Tasks (FR-PLAN-001, FR-PLAN-005, US-070)

### 2.1 Fields and consistency

- A task may have no date. `due_time` needs `due_date`; a repeat needs `due_date`; a reminder needs both (`validation_failed` on the field otherwise). The database enforces the first two as well.
- Priority is `low`, `medium` (default) or `high`. The interface shows it as an icon and a word, never colour alone.
- Dates and times are wall-clock values in the member's zone.

### 2.2 Completing, reopening, repeating

| Case | Rule |
|---|---|
| Complete | `POST /tasks/{id}/complete` sets `status = done` and `completed_at`. Repeating it changes nothing (idempotent). |
| Repeating task | Completing it creates one new open task with the same title, notes, priority, time and reminder setting. Its date is the first occurrence **after today** in the member's zone, so finishing a late task never creates a backlog of past copies. The repeat moves to the new task; the finished one keeps `recurrence = null` and stays in history as done. The response returns the new task in `meta.next_task`. |
| Monthly repeat | Steps from the original day of month; the last day of a shorter month stands in for a missing day (31 Jan → 28 Feb → 31 Mar). |
| Reopen | `POST /tasks/{id}/reopen` sets the task open again and restores its reminder if the moment is still ahead. A next task already created by the repeat stays; the member can delete it. |
| Overdue | An open task with a date before today. Shown only on today's planner (US-071 AC2) and counted on Today. |
| Edit | `PATCH` sends every editable field plus `version`; a stale version answers `409 version_conflict` with the current task. The reminder moves with the date and time. |
| Delete | Permanent, with its reminder rule and any goal link. |

### 2.3 Reminders (ADR-0018)

- One-time, in-app only, at the due date and time in the member's zone (`reminder_rules.fire_on`).
- A moment already past when the task is saved is stored disabled and never fires late.
- Skipped as `already_satisfied` once the task is done. Deleting the task deletes the rule.
- Generic text only: "A task is due now" (`task_reminder.due`, FR-NOT-006). Category `task_reminder`, module `habits` (the planner lives in the Habits → Plan area).

## 3. Goals (FR-GOAL-001..004, US-060..062)

### 3.1 Progress

- The progress method is chosen at creation and cannot change: `milestones` or `numeric`.
- `milestones`: percent = floor(done ÷ total × 100). `null` when the goal has no milestones.
- `numeric`: percent = floor(current ÷ target × 100), capped at 100. The member enters `current_value`; it may go past the target.
- Rounding down means a goal shows 100 % only when it is fully met. Linked habits and tasks do not change progress; they are shown beside it (habit 30-day rate, task status).

### 3.2 Status

| From | To | Rule |
|---|---|---|
| active | completed, abandoned ("Set aside"), archived | `completed_at` is stamped only for completed. |
| completed, abandoned, archived | active | `completed_at` is cleared. |

Reaching 100 % does not complete a goal by itself; the member decides. The list shows one status at a time, active by default.

### 3.3 Milestones and links

- Up to 50 milestones. Checking one off is idempotent. Removing one moves the later ones up. Reordering sends every milestone id once (`invalid_milestone_order`). Numeric goals have no milestones (`409 not_milestone_goal`).
- Links are made from the goal: `POST /goals/{id}/links` with one of `habit_id` or `task_id`. The habit or task must belong to the member; another member's id answers `404` (US-061 AC2). Linking twice is harmless.
- The Planner domain does not depend on Goals (dependency rule), so links live only in `goal_links`. Deleting a habit or task removes its links; deleting a goal removes only the links, never the habits or tasks (FR-GOAL-004).

## 4. Routine blocks (FR-PLAN-003, US-072)

- A block has a name, an optional life area, a start and end wall time, and weekdays (ISO 1 = Monday … 7 = Sunday, at least one).
- End before start means the block crosses midnight. Equal times are rejected (US-072 AC3).
- A block that crosses midnight shows on its start day and again on the next morning ("From last night", `continues_from_previous_day = true`) (US-072 AC2).
- A weekday-only block never appears on Saturday or Sunday (US-072 AC1).
- Reminder: optional, at the start time on the block's days, in-app, generic text ("A planned block is starting", `routine_block.starting`), category `routine_reminder`. A block has no done state, so the reminder is never skipped as satisfied. Editing the start time or days moves the reminder; archiving pauses it; deleting removes it.
- Archive (`POST …/archive`) takes a block off the planner and calendar and pauses its reminder; restore brings both back. The interface lists archived blocks on Plan → Day on request, with restore and delete (ADR-0019).
- The month calendar leaves blocks out, because they repeat every week; the week view and the day planner show them.

## 5. Events and the calendar (FR-PLAN-004, US-073, EC-02)

### 5.1 Time

- Timed events store UTC instants plus the member's zone at creation (`events.time_zone`). Repeats keep the **wall time** in that zone: a weekly 09:00 event in New York stays at 09:00 across the March DST change (UTC moves from 14:00 to 13:00). A wall time that falls in a DST gap moves to the time after the jump; a repeated hour uses its first occurrence (same rule as reminders).
- An occurrence keeps the original length in minutes.
- All-day events store local dates and may span several days; they appear on every day they cover.
- An occurrence belongs to the member's local date of its start. The interface converts the member's wall time to UTC before saving; the browser's own zone is never used (ADR-0006).

### 5.2 Repeats

- `none`, `daily`, `weekly` or `monthly`, with an optional last date (`recurrence_until`, inclusive).
- Monthly repeats use the same day-of-month rule as tasks (31st → last day of shorter months), always counted from the first date so they never drift.
- The server expands occurrences for the requested range (at most 42 days, the 6-week month grid). `occurrence_date` is the local start date in the event's zone and identifies one occurrence.

### 5.3 Changing a repeating event (US-073)

| Scope | Rule |
|---|---|
| `this` | Upserts an `event_exceptions` row for `occurrence_date`: a new title and times for that day, or `is_cancelled` on delete. Other occurrences are untouched. The series' repeat settings do not change. |
| `following` | Ends the original series the day before `occurrence_date` and creates a new series from that date with `previous_event_id` pointing back. Exceptions of the original on or after that date are deleted. On the series' first date, it is the same as `all`. |
| `all` (default) | Edits or deletes the whole series. |

- A date that is not an occurrence of the series answers `422 not_an_occurrence`.
- Exception writes bump the series' `version`, so a stale editor gets `409 version_conflict`.

### 5.4 Planner day and calendar

- `GET /planner/day?date=` returns, for one local date: overdue tasks (only when the date is today), tasks due that day (time first, then untimed), habits scheduled that day (status `upcoming` for future dates), routine blocks (including the morning part of last night's block), and event occurrences.
- `GET /calendar?from&to` returns tasks with a due date in the range, the active routine blocks (the client places them by weekday), and event occurrences.
- Today (FR-CORE-012) adds a `plan` section: up to five open tasks due today, the counts of tasks due and overdue, and today's blocks. It follows the Habits area's visibility (FR-CORE-011).
