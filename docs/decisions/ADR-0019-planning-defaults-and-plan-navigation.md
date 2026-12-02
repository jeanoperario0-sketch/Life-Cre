# ADR-0019: Planning defaults and the "Plan" navigation label

- **Status:** Accepted (owner decision, Phase 08, 2026-12-02)
- **Date:** 2026-12-02
- **Deciders:** Owner; Architect
- **Related:** FR-PLAN-001..005, FR-GOAL-002, FR-CORE-011, FR-NOT-002, US-072, US-073, UX-D4, ADR-0018, `docs/architecture/08-planning-rules.md`

## Context

Building Phase 08 needed choices the SRS, wireframes and ERD leave open. They were implemented as proposals and listed for the owner, who approved all seven on 2026-12-02. This record makes them the baseline.

## Decision

1. **Navigation.** The primary item "Habits" becomes "Plan" (route `/plan`, active also on `/habits`). Plan holds Habits, Goals, Day and Calendar. This settles UX-D4 as option (a): rename in R2.
2. **Reminder module.** Task and routine-block reminders belong to the Habits area (`module = habits`). Hiding Habits (FR-CORE-011) hides Plan and silences those reminders, like habit reminders.
3. **Monthly repeats on days a month lacks.** Monthly tasks and events count from the first date and use the last day of a shorter month (31 Jan → 28 Feb → 31 Mar). They never drift to an earlier day.
4. **"Change only this event".** Changes the title and times of that one occurrence. The series' repeat settings stay as they are; changing them needs "this and following" or the whole series.
5. **Goal completion.** Reaching 100 % does not complete a goal. The member marks it completed.
6. **Month calendar.** Leaves routine blocks out, because they repeat every week. The week view and the day planner show them.
7. **Archiving routine blocks.** The interface offers archive and restore as well as delete. Archive takes the block off the planner and calendar and pauses its reminder; restore brings both back. Archived blocks are listed on Plan → Day on request.

## Consequences

- Rules are documented in `docs/architecture/08-planning-rules.md` §2–§5 and tested (`TaskRecurrenceTest`, `EventOccurrencesTest`, `PlannerTest`, `GoalTest`, frontend `planner.test.tsx`, `goals.test.tsx`).
- No schema change: all seven fit the Phase 03 DDL plus ADR-0018.
- If a later release separates Plan from Habits in settings, decision 2 needs a new module key and a migration of existing reminder rules.
