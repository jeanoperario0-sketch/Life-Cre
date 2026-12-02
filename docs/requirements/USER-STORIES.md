# Life OS — User Stories

| Field | Value |
|---|---|
| Document ID | LIFEOS-US-01 |
| Version | 0.1 (draft for owner review) |
| Date | 2026-12-01 |
| Parent | `01-SRS.md` |

## Conventions

- **ID:** `US-NNN`, unique and never reused. Gaps in numbering are reserved for future stories in the same area.
- **Priority** uses the SRS keywords (MUST, SHOULD, COULD). It equals the strongest keyword among the requirements the story verifies for its release.
- **Release:** R1 (MVP), R2, R3, Later — as defined in SRS §0.3.
- **Traces:** requirement IDs from `01-SRS.md` that this story verifies. The SRS traceability matrix (Appendix A) is the inverse of this list.
- **Acceptance criteria** use Given / When / Then. Values written as `P-NN` are SRS parameters (SRS §0.5); tests read the configured value.
- "Member" means a signed-in account owner. "Another account" means any account other than the member's own.

---

## Core platform

### US-001 — Register an account
**As a** guest, **I want** to create an account with my email and a password, **so that** my records are private to me.
Priority: MUST · Release: R1 · Traces: FR-CORE-001, FR-CORE-018, ACC-003, ACC-004, NFR-SEC-002, NFR-SEC-003, NFR-PRV-005

- **AC1** Given registration mode `open`, when I submit a display name, an unused email, a password of at least P-04 characters, and accept terms and privacy notice, then an account is created in state `pending_verification` and one verification email is sent.
- **AC2** Given I do not accept the terms, when I submit, then no account is created and the form names the missing consent.
- **AC3** Given an email that differs from an existing account's email only by letter case, when I submit, then no second account is created.
- **AC4** Given a password shorter than P-04, when I submit, then the response is a validation error naming the minimum length, and no account is created.
- **AC5** Given a created account, when the database is inspected, then the password column holds a bcrypt (cost ≥ 12) or Argon2id hash and no plain password exists in the database or logs.
- **AC6** Given a created account, then the accepted terms version and privacy notice version and the acceptance timestamp are stored.

### US-002 — Verify my email
**As a** new member, **I want** to confirm my email address, **so that** I can recover my account later.
Priority: MUST · Release: R1 · Traces: FR-CORE-001, ACC-004, DATA-003

- **AC1** Given a verification link younger than P-01, when I open it, then my account becomes `active` and I am signed in.
- **AC2** Given a link older than P-01, when I open it, then I see "This link has expired" and a button that sends a new link; the account stays `pending_verification`.
- **AC3** Given an account in `pending_verification`, when it calls any module endpoint, then the response is HTTP 403 with error code `email_unverified`.
- **AC4** Given an account in `pending_verification` older than P-32, when the daily purge job runs, then the account and all its rows are deleted.

### US-003 — Register with an invitation
**As an** invited guest, **I want** to register with my invitation, **so that** I can join an invite-only release.
Priority: MUST · Release: R1 · Traces: FR-CORE-002, DATA-004

- **AC1** Given mode `invite_only` and a valid unused invitation for my email younger than P-03, when I register, then the account is created and the invitation is marked used.
- **AC2** Given mode `invite_only` and no invitation, an expired invitation, a used invitation, or an invitation for a different email, when I register, then no account is created and the error code is `invitation_invalid`.
- **AC3** Given mode `open`, when I register without an invitation, then registration succeeds.
- **AC4** Given an invitation expired for more than 30 days, when the purge job runs, then the invitation row is deleted.

### US-004 — Sign in
**As a** member, **I want** to sign in with my email and password, **so that** I can reach my data on any device.
Priority: MUST · Release: R1 · Traces: FR-CORE-003, NFR-SEC-004, NFR-SEC-006

- **AC1** Given correct credentials for an `active` account without MFA, when I sign in, then I land on the Today dashboard.
- **AC2** Given a wrong password, and separately an unknown email, when I sign in, then both responses have the same status code and the same message text.
- **AC3** Given P-05 failed attempts within one minute for the same email and IP, when I try again, then the response is HTTP 429 with a `Retry-After` header.
- **AC4** Given a successful web sign-in, then the session cookie has the `HttpOnly`, `Secure`, and `SameSite=Lax` attributes.

### US-005 — Sign out
**As a** member, **I want** to sign out, **so that** nobody else can use my session on a shared device.
Priority: MUST · Release: R1 · Traces: FR-CORE-004, NFR-SEC-006

- **AC1** Given I am signed in, when I sign out, then I see the sign-in page.
- **AC2** Given I signed out, when the old session cookie or token is replayed to `GET /api/v1/me`, then the response is HTTP 401.

### US-006 — Reset a forgotten password
**As a** guest who forgot my password, **I want** a reset link by email, **so that** I can get back into my account.
Priority: MUST · Release: R1 · Traces: FR-CORE-005, DATA-005

- **AC1** Given any email address, when I request a reset, then the response text is identical whether or not an account exists.
- **AC2** Given a reset link younger than P-02, when I set a valid new password, then I can sign in with it and every other session of the account returns HTTP 401.
- **AC3** Given a reset link already used once, or older than P-02, when I open it, then I see "This link is no longer valid" and can request a new one.
- **AC4** Given a successful reset, then a "password changed" email is sent to the account address.

### US-007 — Change my password
**As a** member, **I want** to change my password, **so that** I can keep my account secure.
Priority: MUST · Release: R1 · Traces: FR-CORE-006, NFR-SEC-003

- **AC1** Given I enter the correct current password and a valid new password, when I save, then the password changes and all my other sessions return HTTP 401.
- **AC2** Given a wrong current password, when I save, then the password does not change and the error names the current password field.
- **AC3** Given a new password of 64 characters including spaces, when I save, then it is accepted.

### US-008 — See and end my active sessions
**As a** member, **I want** to see where I am signed in and end sessions, **so that** I can remove a lost device.
Priority: SHOULD · Release: R1 · Traces: FR-CORE-007, NFR-SEC-012

- **AC1** Given I am signed in on two devices, when I open Sessions, then I see two entries, each with device description, approximate location or "Unknown", and last active time; the current one is labelled "This device".
- **AC2** Given I revoke the other session, then that device's next request returns HTTP 401 and an audit record `session_revoked` is written.
- **AC3** Given I choose "Sign out all other devices", then every session except the current one returns HTTP 401.

### US-009 — Turn on two-step sign-in
**As a** member, **I want** to add an authenticator app code to sign-in, **so that** a stolen password is not enough to read my journal.
Priority: SHOULD · Release: R1 · Traces: FR-CORE-008

- **AC1** Given I scan the setup code and enter a valid TOTP code, when I confirm, then MFA is enabled and I am shown recovery codes exactly once.
- **AC2** Given MFA is enabled, when I sign in with a correct password, then I must enter a valid TOTP code or an unused recovery code before reaching Today.
- **AC3** Given a recovery code was used once, when it is used again, then sign-in fails.
- **AC4** Given I re-authenticate and choose "Turn off", then MFA is disabled and an "MFA disabled" email is sent.

### US-010 — Edit my profile and time zone
**As a** member, **I want** to set my name, time zone, locale, and week start, **so that** dates and reminders match my life.
Priority: MUST · Release: R1 · Traces: FR-CORE-009, ACC-003, NFR-L10N-002

- **AC1** Given I change time zone from `Asia/Manila` to `Europe/London`, when I open Today, then "today" is computed in `Europe/London`, and records created earlier keep their original local dates.
- **AC2** Given an invalid time zone identifier, when I save, then the response is a validation error and nothing changes.
- **AC3** Given I change my email, then I must re-enter my password, the new address receives a verification link, the old address receives a notice, and the email changes only after verification.
- **AC4** Given I enter an email already used by another account, then the response is the same "check your inbox" message as for a free address and the account email does not change.

### US-011 — Set theme and units
**As a** member, **I want** to choose light or dark theme and metric or imperial units, **so that** the app is comfortable and familiar.
Priority: MUST · Release: R1 · Traces: FR-CORE-010

- **AC1** Given I select theme "dark" on one device, when I sign in on another device, then the dark theme is applied.
- **AC2** Given I select imperial units, then water amounts display in fl oz and stored values remain unchanged in ml.
- **AC3** Given theme "system", when the OS switches to dark mode, then the app switches to dark without reload.

### US-012 — Choose which modules I see
**As a** member, **I want** to hide modules I do not use, **so that** the app shows only what matters to me.
Priority: SHOULD · Release: R1 · Traces: FR-CORE-011, FR-CORE-017

- **AC1** Given I hide Finance, then Finance is absent from navigation, Today, reminders, and reports, and `GET /api/v1/expenses` still returns my existing records.
- **AC2** Given I show Finance again, then all previous finance records appear unchanged.
- **AC3** (COULD) Given I finish registration, when onboarding is offered, then I can choose visible modules and up to five starter habits, or skip onboarding in one action.

### US-013 — See my day on the Today dashboard
**As a** member, **I want** one screen for today, **so that** I can check in in under a minute.
Priority: MUST · Release: R1 · Traces: FR-CORE-012, NFR-PERF-002

- **AC1** Given I have 3 habits due today and 1 complete, then Today shows "1 of 3" and lists all three with status.
- **AC2** Given I have not logged a mood today, then Today shows the mood check-in control; after logging, it shows the logged mood and time.
- **AC3** Given water goal 2,000 ml and 750 ml logged, then Today shows 750 of 2,000 ml.
- **AC4** Given no journal entry dated today, then Today shows the journal prompt; given one exists, it shows "Entry written".
- **AC5** Given Finance is visible, then Today shows this month's total spend.
- **AC6** Given the Lighthouse mobile preset, when Today loads, then LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1.

### US-014 — Export all my data
**As a** member, **I want** a copy of everything I stored, **so that** I own my data and can leave at any time.
Priority: MUST · Release: R1 · Traces: FR-CORE-013, NFR-SEC-012, NFR-PRV-006, DATA-008

- **AC1** Given I re-authenticate and request an export, then a job starts and I see "Preparing your export".
- **AC2** Given the job completes within P-14, then I receive an in-app notification and an email that contain no personal content.
- **AC3** Given the archive, then it contains one JSON file per module with every record I own, and a CSV file for each tabular module; a seeded test account with one record in every R1 module has 100 % of records present.
- **AC4** Given the download link, when another account opens it, then the response is HTTP 404; when I open it after P-15, then I see "This export has expired" and the archive no longer exists in storage.
- **AC5** Then audit records `export_requested` and `export_downloaded` exist.

### US-015 — Delete my account
**As a** member, **I want** to delete my account and all my data, **so that** nothing about me remains when I leave.
Priority: MUST · Release: R1 · Traces: FR-CORE-014, ACC-004, NFR-SEC-012, NFR-PRV-006, NFR-BAK-007, DATA-001, DATA-002, DATA-009

- **AC1** Given I re-authenticate and type the confirmation phrase, when I confirm, then the account becomes `pending_deletion`, all sessions return HTTP 401, sign-in is refused, and a "deletion requested" email is sent.
- **AC2** Given the deletion job has run (no later than P-16), then zero rows referencing my account ID exist in any application table and zero objects exist under my storage prefix.
- **AC3** Given deletion completed, then security audit records keep only the pseudonymous account ID and contain no email address.
- **AC4** Given deletion completed, then the deletion ledger holds my pseudonymous ID and timestamp.
- **AC5** Given a backup taken before my deletion is restored to a test environment, when the restore runbook finishes, then my account data is absent before the environment accepts traffic.
- **AC6** Given P-17 > 0 (OQ-12), when I sign in within P-17 and choose "Cancel deletion", then the account returns to `active` with data intact.

### US-016 — Understand what Life OS is and where to get help
**As a** member, **I want** clear wording that Life OS is not medical care and a quick path to help, **so that** I am not misled when I struggle.
Priority: MUST · Release: R1 · Traces: FR-CORE-016, FR-EMO-004, FR-EMO-005

- **AC1** Given registration, then the wellness disclaimer is shown before account creation; it is also on Settings → About.
- **AC2** Given I am on the mood, journal, or settings screen, then the support resources page is reachable in at most two interactions.
- **AC3** Given the support resources page, then it states that Life OS does not provide emergency help and tells me to contact local emergency services.
- **AC4** Given the release content review checklist, then no screen, notification, report, or email contains a diagnosis, clinical label, or risk score.

---

## Physical care

### US-020 — Log water
**As a** member, **I want** to add water in one tap, **so that** tracking takes no effort.
Priority: MUST · Release: R1 · Traces: FR-PHY-001

- **AC1** Given I tap "Add a glass" (250 ml default amount), then today's total increases by 250 ml and the progress display updates without page reload.
- **AC2** Given an entry dated within P-07, when I edit or delete it, then that day's total updates.
- **AC3** Given a date older than P-07, when I add an entry for it, then it is rejected with a message naming the allowed window.

### US-021 — Set my water goal
**As a** member, **I want** to set my own daily water goal, **so that** progress reflects my choice.
Priority: MUST · Release: R1 · Traces: FR-PHY-001

- **AC1** Given no goal set, then the goal shown is P-08 with the text "You can change this goal".
- **AC2** Given I set 2,500 ml, then today's progress uses 2,500 ml and past days keep the goal that applied to them.
- **AC3** Given a goal of 0 or negative, when I save, then it is rejected.

### US-022 — Log my sleep
**As a** member, **I want** to record when I slept and how well, **so that** I can see my sleep pattern.
Priority: SHOULD · Release: R1 · Traces: FR-PHY-002

- **AC1** Given bedtime 23:30 on 1 March and wake time 07:00 on 2 March, when I save, then duration is 7 h 30 min and the record belongs to 2 March.
- **AC2** Given a new record overlapping an existing one, when I save, then it is rejected with error code `sleep_overlap`.
- **AC3** Given a quality value outside 1–5 or a note longer than P-09, when I save, then it is rejected.

### US-023 — Log an activity
**As a** member, **I want** to log exercise, **so that** I can see how active I am.
Priority: SHOULD · Release: R2 · Traces: FR-PHY-003

- **AC1** Given type "Walk", duration 30, intensity "moderate", when I save, then the activity appears in my list for that date.
- **AC2** Given duration 0 or more than 1,440 minutes, when I save, then it is rejected.
- **AC3** Given I add a custom type "Climbing", then it is available for my next activity.

### US-024 — Follow a self-care routine
**As a** member, **I want** a checklist for my skincare or hygiene routine, **so that** I do each step in order.
Priority: SHOULD · Release: R2 · Traces: FR-PHY-004

- **AC1** Given a routine "Evening skincare" with 4 steps scheduled daily, when I check 3 steps today, then completion shows 75 % for today.
- **AC2** Given I reorder steps, then the new order persists on all devices.
- **AC3** Given tomorrow begins in my time zone, then all steps show unchecked for the new day and yesterday keeps 75 %.

### US-025 — Log a meal
**As a** member, **I want** a quick meal note, **so that** I remember what I ate.
Priority: COULD · Release: R2 · Traces: FR-PHY-005

- **AC1** Given meal type "Lunch", time 12:30, description "Rice and vegetables", when I save, then it appears in that day's meal list.
- **AC2** Then no calorie or nutrient value is calculated or shown.

---

## Mental care

### US-030 — Run a focus session
**As a** member, **I want** a focus timer, **so that** I can protect deep work time.
Priority: SHOULD · Release: R2 · Traces: FR-MEN-001

- **AC1** Given I start a 25-minute session, when I reload the page after 10 minutes, then the timer shows 10 minutes elapsed (±5 seconds).
- **AC2** Given I pause for 5 minutes and stop after 30 minutes total wall time, then actual duration recorded is 25 minutes.
- **AC3** Given I start on my laptop, when I open my phone, then the same running session is shown.

### US-031 — Write a guided reflection
**As a** member, **I want** prompts for a daily or weekly reflection, **so that** I review my days with structure.
Priority: SHOULD · Release: R2 · Traces: FR-MEN-002

- **AC1** Given I complete a weekly reflection, then it is saved as a journal entry of type `reflection` and appears in the journal list filter "Reflection".
- **AC2** Given I leave every prompt empty, when I save, then nothing is saved and I am told at least one answer is needed.

### US-032 — Log a learning session
**As a** member, **I want** to log time spent learning against a skill, course, or book, **so that** I see my progress.
Priority: SHOULD · Release: R3 · Traces: FR-MEN-003

- **AC1** Given a course "Spanish A2", when I log 45 minutes today, then the course shows 45 minutes total learning time this week.
- **AC2** Given a session without a linked item, when I save, then it is rejected with a message asking me to pick a skill, course, or library item.

---

## Emotional care

### US-040 — Log how I feel
**As a** member, **I want** to record my mood in a few seconds, **so that** I can notice patterns.
Priority: MUST · Release: R1 · Traces: FR-EMO-001

- **AC1** Given I choose "Good" and the tag "Calm", when I save, then a check-in with value 4, tag "Calm", and current timestamp is stored.
- **AC2** Given I already logged a mood today, when I log another, then both check-ins exist.
- **AC3** Given a note longer than P-09, when I save, then it is rejected with remaining-character count.
- **AC4** Given the mood control, then each option has a text label and is operable by keyboard arrow keys.

### US-041 — Correct or remove a mood check-in
**As a** member, **I want** to edit or delete a check-in, **so that** my record is accurate.
Priority: MUST · Release: R1 · Traces: FR-EMO-001

- **AC1** Given a check-in, when I change its value from 2 to 3, then the stored value is 3 and Today reflects it.
- **AC2** Given I delete a check-in and confirm, then `GET` for that check-in returns HTTP 404.
- **AC3** Given a date older than P-07, when I create a check-in for it, then it is rejected.

### US-042 — Write what I am grateful for
**As a** member, **I want** to list up to three things I am grateful for, **so that** I build a gratitude habit.
Priority: SHOULD · Release: R1 · Traces: FR-EMO-002

- **AC1** Given I enter two items, when I save, then a journal entry of type `gratitude` with two items is stored.
- **AC2** Given zero items or four items, when I save, then it is rejected.

### US-043 — Do a well-being activity
**As a** member, **I want** short guided activities like a breathing exercise, **so that** I have a tool when I feel stressed.
Priority: COULD · Release: R2 · Traces: FR-EMO-003

- **AC1** Given I complete a 2-minute breathing activity, then a completion record with activity ID and timestamp is stored.
- **AC2** Given reduced-motion is on, then the activity's animation is replaced by a non-animated step display.
- **AC3** Given any activity, then its content is from the approved content set (OQ-13).

---

## Habits

### US-050 — Create a habit
**As a** member, **I want** to define a habit and when I plan to do it, **so that** Life OS can track it.
Priority: MUST · Release: R1 · Traces: FR-HAB-001, FR-HAB-007

- **AC1** Given name "Read 20 pages", schedule "specific weekdays" Mon/Wed/Fri, completion type `check`, when I save, then the habit appears on Today only on Monday, Wednesday, and Friday.
- **AC2** Given completion type `count` with target 8, then the habit shows progress as "n of 8".
- **AC3** Given an empty name, a name over 80 characters, or "N times per week" with N = 0 or 8, when I save, then it is rejected.
- **AC4** (COULD, R2) Given starter templates, when I pick "Morning stretch", then the form is pre-filled and editable before saving.

### US-051 — Check off a habit
**As a** member, **I want** to mark a habit done in one tap, **so that** tracking is effortless.
Priority: MUST · Release: R1 · Traces: FR-HAB-002

- **AC1** Given a `check` habit due today, when I tap it, then it is complete for today's local date and Today updates within 1 second on a normal connection.
- **AC2** Given I tap it again, then the completion for today is removed.
- **AC3** Given a `count` habit with target 8, when I tap "+1" three times, then progress shows 3 of 8.
- **AC4** Given I act at 23:59:30 local time, then the completion belongs to that local date even if the server receives it after midnight.

### US-052 — Fill in a day I missed
**As a** member, **I want** to log a habit for a recent past day, **so that** a forgotten entry does not break my streak.
Priority: MUST · Release: R1 · Traces: FR-HAB-002

- **AC1** Given a date within P-07, when I mark the habit complete for that date, then streak and rates recompute including that date.
- **AC2** Given a date older than P-07, when I try, then it is rejected with a message naming the window.
- **AC3** Given a future date, when I try, then it is rejected.

### US-053 — See my streak and completion rate
**As a** member, **I want** streaks and rates, **so that** I can see consistency.
Priority: MUST · Release: R1 · Traces: FR-HAB-003

- **AC1** Given a Mon/Wed/Fri habit completed on the last four scheduled days and not scheduled on other days, then current streak is 4.
- **AC2** Given a daily habit completed yesterday and not yet today, then the current streak includes yesterday and is not broken until today's local date ends.
- **AC3** Given 21 of 30 scheduled days completed in the last 30 days, then the 30-day rate shows 70 %.
- **AC4** Given a "3 times per week" habit, then a week counts as met when completions ≥ 3 and the streak counts consecutive met weeks.

### US-054 — Change a habit's schedule without rewriting history
**As a** member, **I want** schedule changes to apply only going forward, **so that** my past record stays true.
Priority: MUST · Release: R1 · Traces: FR-HAB-004

- **AC1** Given a daily habit with a 30-day rate of 80 %, when I change it to weekdays today, then the rates for dates before today are unchanged.
- **AC2** Given the change, then Today hides the habit on Saturday and Sunday from today onward.

### US-055 — Archive or delete a habit
**As a** member, **I want** to pause or remove habits, **so that** my list stays relevant.
Priority: MUST · Release: R1 · Traces: FR-HAB-005

- **AC1** Given I archive a habit, then it disappears from Today and reminders stop, and it appears under "Archived" with full history; restoring brings it back.
- **AC2** Given I delete a habit and confirm, then the habit and all its completions return HTTP 404 and are absent from reports.
- **AC3** Given I cancel the delete confirmation, then nothing changes.

### US-056 — Put habits in my order
**As a** member, **I want** to reorder habits, **so that** they follow my day.
Priority: SHOULD · Release: R1 · Traces: FR-HAB-006

- **AC1** Given I move "Evening walk" above "Read", then the new order shows on Today on every device.
- **AC2** Given keyboard-only use, then I can reorder with buttons or keys, without drag-and-drop.

---

## Goals

### US-060 — Create a goal with milestones or a target
**As a** member, **I want** to set a goal and measure progress, **so that** I know how close I am.
Priority: MUST · Release: R2 · Traces: FR-GOAL-001, FR-GOAL-002

- **AC1** Given a goal with 4 milestones and 1 checked, then progress shows 25 %.
- **AC2** Given a numeric target 10 km and current value 12 km, then progress shows 100 % (capped).
- **AC3** Given a title over 120 characters, when I save, then it is rejected.

### US-061 — Link habits and tasks to a goal
**As a** member, **I want** to connect habits and tasks to a goal, **so that** I see what moves it forward.
Priority: SHOULD · Release: R2 · Traces: FR-GOAL-003

- **AC1** Given I link a habit with a 30-day rate of 60 %, then the goal page lists that habit with 60 %.
- **AC2** Given I try to link a habit owned by another account by ID, then the response is HTTP 404 and no link is created.

### US-062 — Finish, abandon, or delete a goal
**As a** member, **I want** to close goals, **so that** my active list stays current.
Priority: MUST · Release: R2 · Traces: FR-GOAL-004

- **AC1** Given I mark a goal completed, then it leaves the active list and shows under "Completed" with its completion date.
- **AC2** Given a goal with 2 linked habits and 3 linked tasks, when I delete it and confirm, then the goal returns HTTP 404 and the habits and tasks still exist with no goal link.

---

## Planner and calendar

### US-070 — Manage tasks
**As a** member, **I want** to add tasks with due dates and priority, **so that** I do not forget them.
Priority: MUST · Release: R2 · Traces: FR-PLAN-001, FR-PLAN-005

- **AC1** Given a task "Renew passport", due 15 March, priority high, when I save, then it appears in the planner on 15 March.
- **AC2** Given I complete then reopen a task, then its status returns to open.
- **AC3** Given an empty title or a title over 200 characters, when I save, then it is rejected.
- **AC4** (COULD) Given a weekly recurring task completed this week, then next week's occurrence appears as open.

### US-071 — Plan my day
**As a** member, **I want** one view of everything for a date, **so that** I can plan it.
Priority: MUST · Release: R2 · Traces: FR-PLAN-002

- **AC1** Given today, then the planner shows tasks due today, open overdue tasks, habits due today, routine blocks, and events, each in its own group.
- **AC2** Given a future date, then overdue tasks are not shown.
- **AC3** Given a date with no items, then the planner shows "Nothing planned" and an "Add task" action.

### US-072 — Set routine time blocks
**As a** member, **I want** recurring blocks like "Deep work 09:00–12:00", **so that** my day has a shape.
Priority: SHOULD · Release: R2 · Traces: FR-PLAN-003

- **AC1** Given a weekday block 09:00–12:00, then it appears Monday to Friday and not on weekends.
- **AC2** Given a block 23:00–07:00, then it appears as one block crossing midnight.
- **AC3** Given an end time equal to start time, when I save, then it is rejected.

### US-073 — See my calendar
**As a** member, **I want** week and month views, **so that** I can see what is coming.
Priority: SHOULD · Release: R2 · Traces: FR-PLAN-004

- **AC1** Given a weekly recurring event, when I change only one occurrence with "this event", then other occurrences are unchanged.
- **AC2** Given "this and following" on the 3rd occurrence, then occurrences 1–2 keep old values and 3 onward use new values.
- **AC3** Given month view, then tasks with due dates, routine blocks, and events for each day are visible or summarized as "+n more".

---

## Journal and notes

### US-080 — Write a journal entry
**As a** member, **I want** to write a private entry, **so that** I can reflect on my day.
Priority: MUST · Release: R1 · Traces: FR-JRN-001, NFR-SEC-008

- **AC1** Given a body of 500 characters, when I save, then the entry is stored with today's local date as entry date.
- **AC2** Given a body longer than P-10, then save is blocked and the remaining-character count shows a negative number.
- **AC3** Given a body containing `<script>alert(1)</script>`, when the entry is displayed, then no script executes and the text is shown inert.
- **AC4** Given I pick a past entry date, then the entry appears under that date in the list.

### US-081 — Use the daily prompt
**As a** member, **I want** a prompt when I do not know what to write, **so that** starting is easy.
Priority: SHOULD · Release: R1 · Traces: FR-JRN-002

- **AC1** Given the same local date, when I open Journal twice, then the same prompt is shown.
- **AC2** Given I choose "Another prompt", then a different prompt from the approved set is shown.
- **AC3** Given I ignore the prompt, then I can save an entry without referencing it.

### US-082 — Browse and filter my entries
**As a** member, **I want** to scroll and filter my journal, **so that** I can find past entries.
Priority: MUST · Release: R1 · Traces: FR-JRN-003, NFR-PERF-004

- **AC1** Given 60 entries, when I open Journal, then the first page shows the 25 newest (P-31) and further pages load on request.
- **AC2** Given filter type "gratitude" and a date range, then only matching entries are listed.
- **AC3** Given a request with `per_page=500`, then the API returns at most 100 items.

### US-083 — Search my journal
**As a** member, **I want** to search my entries by word, **so that** I can find a memory quickly.
Priority: SHOULD · Release: R2 · Traces: FR-JRN-004, NFR-SEC-014

- **AC1** Given an entry containing "lighthouse", when I search "lighthouse", then that entry is in the results.
- **AC2** Given another account has an entry containing "lighthouse", then it never appears in my results.
- **AC3** Given the OQ-11 decision, then search works as specified in its ADR (for example client-side search if bodies are encrypted at application level).

### US-084 — Edit or delete an entry
**As a** member, **I want** to change or remove an entry, **so that** my journal says what I mean.
Priority: MUST · Release: R1 · Traces: FR-JRN-005, DATA-001

- **AC1** Given I edit an entry and save, then the new text is stored and `updated_at` changes.
- **AC2** Given I delete an entry and confirm, then it returns HTTP 404 and no row for it exists in the primary database.
- **AC3** Given I cancel the confirmation, then the entry is unchanged.

### US-085 — Never lose what I am writing
**As a** member, **I want** my unfinished entry saved automatically, **so that** a closed tab does not lose my words.
Priority: SHOULD · Release: R1 · Traces: FR-JRN-006, DATA-006

- **AC1** Given I type and stop for P-11, then a server draft exists with my text.
- **AC2** Given I close the tab and reopen Journal on another device, then I am offered "Continue your draft" with the text.
- **AC3** Given I save or discard, then the draft no longer exists.
- **AC4** Given a draft untouched for 30 days, when the purge job runs, then the draft is deleted.

### US-086 — Keep notes
**As a** member, **I want** undated notes, **so that** I can keep lists and ideas apart from my journal.
Priority: SHOULD · Release: R2 · Traces: FR-JRN-007

- **AC1** Given I pin a note, then it appears above unpinned notes.
- **AC2** Given I tag a note "ideas", then filtering by "ideas" shows it.

### US-087 — Attach a photo
**As a** member, **I want** to add a photo to an entry, **so that** I remember the moment.
Priority: COULD · Release: R2 · Traces: FR-CORE-015, FR-JRN-008, NFR-SEC-015

- **AC1** Given a 3 MB JPEG with GPS EXIF data, when I attach it, then it is stored and the stored file has no GPS metadata.
- **AC2** Given a file over P-12, or a `.jpg` file whose content is not an image, when I attach it, then it is rejected.
- **AC3** Given the image URL, when it is opened after P-13, then access is denied; when another account requests the attachment, the API returns HTTP 404.

### US-088 — Lock the app on my phone
**As a** member using the mobile app, **I want** the app to require my fingerprint, face, or PIN, **so that** someone holding my phone cannot read my journal.
Priority: SHOULD · Release: R3 · Traces: FR-JRN-009

- **AC1** Given app lock is on, when I open or return to the app, then content is hidden until device authentication succeeds.
- **AC2** Given the app is in the app switcher, then the preview shows no content.

---

## Personal development

### US-090 — Track a skill
**As a** member, **I want** to rate a skill now and set a target, **so that** I can see growth.
Priority: SHOULD · Release: R3 · Traces: FR-DEV-001

- **AC1** Given skill "Public speaking" at level 2 with target 4, then the skill shows 2 → 4 and linked learning time.
- **AC2** Given a level outside 1–5, when I save, then it is rejected.

### US-091 — Track a course
**As a** member, **I want** to track courses and progress, **so that** I finish what I start.
Priority: SHOULD · Release: R3 · Traces: FR-DEV-002

- **AC1** Given 12 of 40 lessons done, then progress shows 30 %.
- **AC2** Given status changes to "completed", then a finish date defaulting to today is stored.

### US-092 — Keep a reading list
**As a** member, **I want** a personal library, **so that** I track what I read and want to read.
Priority: SHOULD · Release: R3 · Traces: FR-DEV-003

- **AC1** Given a book with 320 pages and current page 80, then progress shows 25 %.
- **AC2** Given status "finished" and rating 4, then the item appears under "Finished" with 4 stars and a text label "4 out of 5".

---

## Finance

### US-100 — Add an expense
**As a** member, **I want** to record what I spent quickly, **so that** I know where my money goes.
Priority: MUST · Release: R1 · Traces: FR-FIN-001

- **AC1** Given account currency USD, amount 12.50, category "Food", when I save, then 1250 minor units and currency `USD` are stored.
- **AC2** Given amount 0, a negative amount, or 12.505, when I save, then it is rejected with a message showing a valid example.
- **AC3** Given account currency JPY, when I enter 12.5, then it is rejected because JPY has no minor unit.
- **AC4** Given I edit or delete an expense, then this month's totals update.

### US-101 — Manage spending categories
**As a** member, **I want** my own categories, **so that** spending is grouped the way I think.
Priority: MUST · Release: R1 · Traces: FR-FIN-002

- **AC1** Given a new account, then default categories exist.
- **AC2** Given I rename "Food" to "Groceries", then all existing expenses show "Groceries".
- **AC3** Given a category with 5 expenses, when I delete it, then I must choose a replacement and all 5 move to it; without a choice, nothing is deleted.

### US-102 — See my monthly spending
**As a** member, **I want** totals per month and category, **so that** I can see my habits.
Priority: MUST · Release: R1 · Traces: FR-FIN-006, FR-FIN-007

- **AC1** Given expenses of 10.00 Food and 5.00 Transport in March, then March shows total 15.00, Food 10.00, Transport 5.00.
- **AC2** Given no expenses in a month, then the summary shows 0.00 and "No expenses this month".
- **AC3** Given I have finance records, when I try to change account currency, then the change is refused and the message explains export-then-delete.

### US-103 — Record income
**As a** member, **I want** to record income, **so that** I can compare what comes in and goes out.
Priority: SHOULD · Release: R2 · Traces: FR-FIN-003

- **AC1** Given income 1,000.00 "Salary" on 1 March, then March income total shows 1,000.00.
- **AC2** Given amount 0 or negative, when I save, then it is rejected.

### US-104 — Set a monthly budget
**As a** member, **I want** budgets per category, **so that** I notice overspending early.
Priority: SHOULD · Release: R2 · Traces: FR-FIN-004

- **AC1** Given a Food budget 300.00 and 240.00 spent, then Food shows 60.00 remaining.
- **AC2** Given 320.00 spent, then Food shows "20.00 over" with an icon and text, not colour alone.
- **AC3** Given a new month starts in my time zone, then spent resets to 0 for the new month and last month's figures stay in history.

### US-105 — Save toward a goal
**As a** member, **I want** savings goals with contributions, **so that** I see progress to a target.
Priority: SHOULD · Release: R2 · Traces: FR-FIN-005

- **AC1** Given target 1,000.00 and contributions 150.00 and 100.00, then progress shows 25 %.
- **AC2** Given I delete a contribution, then progress recomputes.

---

## Notifications

### US-110 — Read my notifications
**As a** member, **I want** an inbox for app notifications, **so that** I do not miss reminders.
Priority: MUST · Release: R1 · Traces: FR-NOT-001, DATA-007

- **AC1** Given 3 unread notifications, then the badge shows 3; after "Mark all as read", it shows no badge.
- **AC2** Given a notification older than P-18, when the purge job runs, then it is deleted.

### US-111 — Get a habit reminder on time
**As a** member, **I want** a reminder at the time I chose, **so that** I remember my habit.
Priority: MUST · Release: R1 · Traces: FR-NOT-002, FR-NOT-006, FR-NOT-007, NFR-REL-004, NFR-L10N-002

- **AC1** Given a reminder at 21:00 in `America/New_York`, then it is delivered between 21:00 and 21:00 + P-19 local time, including on the days before and after a daylight-saving change.
- **AC2** Given the habit is already complete today, then no reminder is sent.
- **AC3** Given quiet hours 22:00–07:00 and a reminder at 22:30, then it is delivered once at 07:00.
- **AC4** Given any reminder, then its text contains the habit category wording only (for example "Time for your evening habits") and no journal text, mood, health, or money values.
- **AC5** Given the delivery job fails twice and succeeds on the third attempt, then exactly one notification is delivered.
- **AC6** Given 10,000 scheduled reminders in a load test, then at least 99 % are delivered within P-19.

### US-112 — Control my notifications
**As a** member, **I want** to choose which notifications I get and when, **so that** Life OS does not nag me.
Priority: MUST · Release: R1 · Traces: FR-NOT-003, FR-NOT-008

- **AC1** Given I turn off habit reminders for in-app, then no habit reminder appears in the inbox.
- **AC2** Given the account and security email category, then its toggle is disabled with the text "Security emails can't be turned off".
- **AC3** Given quiet hours start after end (22:00–07:00), when I save, then they are accepted as crossing midnight.
- **AC4** (R2) Given a new account, then journal prompt reminders and the weekly summary are off by default.

### US-113 — Get security emails
**As a** member, **I want** an email when something important changes on my account, **so that** I can react to misuse.
Priority: MUST · Release: R1 · Traces: FR-NOT-004

- **AC1** Given each event in FR-NOT-004 (verification, reset, password changed, email changed, MFA changed, export ready, deletion requested, deletion completed), then exactly one email of the matching template is sent.
- **AC2** Given an email change, then both the old and new addresses receive a notice.
- **AC3** Given any of these emails, then it contains no C3 content.

### US-114 — Turn on push notifications
**As a** member, **I want** push reminders on my device, **so that** I get them when the app is closed.
Priority: SHOULD · Release: R2 (OQ-04) · Traces: FR-NOT-005, FR-NOT-006, NFR-CMP-004, DATA-013

- **AC1** Given I have not opted in, then the browser or OS permission prompt never appears on its own; it appears only after I tap "Turn on push".
- **AC2** Given I remove a device in settings, then that device's push token is deleted and no more pushes reach it.
- **AC3** Given an installed iOS PWA where web push is not supported, then settings explain the limit in one sentence.
- **AC4** Given any push, then the lock-screen text contains no C3 content.

---

## Reports

### US-120 — See my week
**As a** member, **I want** a weekly summary across modules, **so that** I see my week at a glance.
Priority: MUST · Release: R2 · Traces: FR-RPT-001, FR-EMO-005, NFR-PERF-005

- **AC1** Given week start Monday and a seeded week (habits 10 of 14 done, 5 mood check-ins averaging 3.4, sleep average 7 h 10 min, water goal met 4 days, spend 85.00, 3 journal entries), then the report shows exactly those values.
- **AC2** Given Finance is hidden, then the report has no finance section.
- **AC3** Given an account with one year of data, then the report returns within 2 s p95, or shows a progress state and completes.
- **AC4** Given any report wording, then it is descriptive only and passes the no-diagnosis content checklist.

### US-121 — See trends
**As a** member, **I want** charts over time, **so that** I can see change.
Priority: SHOULD · Release: R2 · Traces: FR-RPT-002, FR-RPT-003, NFR-A11Y-004

- **AC1** Given range 30 days, then mood, sleep, habit completion, and spend charts show 30 daily points or "no data" markers.
- **AC2** Given any chart, then a "View as table" control shows the same values as a table.
- **AC3** (COULD, R3) Given a side-by-side view of mood and sleep, then the wording contains no causal claim ("because", "causes", "leads to") and no advice.

---

## Optional AI (blocked by OQ-07)

### US-130 — Choose whether AI can see my data
**As a** member, **I want** to decide if and what an AI assistant can read, **so that** my private data stays under my control.
Priority: COULD (constraints MUST if built) · Release: Later · Traces: FR-AI-001, FR-AI-002, FR-AI-003

- **AC1** Given a new account, then the AI assistant is off and the data category selection is empty.
- **AC2** Given I open the consent screen, then it names the AI provider and each data category, and nothing is enabled until I confirm.
- **AC3** Given I am opted out, when a full test suite runs, then zero calls reach the AI provider for my account.
- **AC4** Given I revoke consent, then subsequent AI requests are refused and no data is sent.

### US-131 — Get an AI weekly review
**As a** member who opted in, **I want** a short summary of my week, **so that** I can reflect faster.
Priority: COULD · Release: Later · Traces: FR-AI-004, FR-AI-005

- **AC1** Given I opted in for habits and mood only, then the summary uses only habits and mood data.
- **AC2** Given any output, then it shows an "AI-generated" label.
- **AC3** Given a request that indicates possible crisis (per approved test phrases), then the assistant shows the support resources page instead of a generated answer.
- **AC4** Given the content checklist, then no output diagnoses or gives medical, legal, tax, or investment advice.

### US-132 — Delete my AI history
**As a** member, **I want** to delete AI conversations, **so that** nothing I asked stays stored.
Priority: COULD (constraints MUST if built) · Release: Later · Traces: FR-AI-006

- **AC1** Given 3 conversations, when I delete one, then 2 remain; when I choose "Delete all", then 0 remain.
- **AC2** Given a data export, then all remaining AI conversations are included.

---

## Cross-cutting

### US-140 — Only I can reach my records
**As a** member, **I want** a guarantee that no other account can read or change my data, **so that** I can trust Life OS with private information.
Priority: MUST · Release: R1 · Traces: ACC-001, ACC-002, NFR-SEC-001, NFR-SEC-005, NFR-SEC-007, NFR-SEC-008, NFR-SEC-009, NFR-PRV-004

- **AC1** Given accounts A and B, when A calls `GET`, `PUT`, `PATCH`, and `DELETE` on each of B's record types by ID, then every response is HTTP 404 and B's records are unchanged. This test exists for every protected endpoint.
- **AC2** Given a create request from A that sets an owner field to B's ID, then the record is owned by A or the request is rejected; it is never owned by B.
- **AC3** Given an HTTP request to a deployed environment, then it redirects to HTTPS and the response has HSTS, CSP, `X-Content-Type-Options`, and `frame-ancestors 'none'`.
- **AC4** Given a cookie-authenticated `POST` without a valid CSRF token, then it is rejected with HTTP 419 or 403.
- **AC5** Given the operator interface, then no screen or endpoint returns C3 content.

### US-141 — Know when I am offline and lose nothing
**As a** member on a poor connection, **I want** to know when I am offline, **so that** I do not think something saved when it did not.
Priority: MUST · Release: R1 · Traces: OFF-001, OFF-002, OFF-003, OFF-004

- **AC1** Given the network drops, then an offline indicator appears within P-39.
- **AC2** Given I am typing a journal entry when the network drops, when I tap Save, then I see "You're offline. Your text is kept on this screen until you reconnect." and the text is still in the editor.
- **AC3** Given connectivity returns, then the indicator disappears within P-39 and visible data refreshes.
- **AC4** Given the installed PWA opened with no network, then an offline screen shows and the service worker cache contains no API responses.
- **AC5** Given offline, then device storage (localStorage, IndexedDB, Cache Storage) contains no C3 text.

### US-142 — Edit on two devices without silent overwrites
**As a** member using a phone and a laptop, **I want** to be warned when I edit an outdated copy, **so that** I do not lose changes.
Priority: MUST · Release: R1 · Traces: OFF-005, NFR-REL-003

- **AC1** Given a record at version 2, when an update based on version 1 is sent, then the response is HTTP 409 with the version 2 record.
- **AC2** Given the 409, then the client shows both versions and lets me keep mine, keep theirs, or copy text before choosing.
- **AC3** Given any member record, then it has a UUID ID, UTC `created_at` and `updated_at`, and an integer version.

### US-143 — Tap twice, save once
**As a** member on a slow network, **I want** repeated taps or retries to create only one record, **so that** my data stays clean.
Priority: MUST · Release: R1 · Traces: NFR-REL-002, NFR-REL-007

- **AC1** Given two identical create requests with the same `Idempotency-Key` within P-35, then one record exists and both responses return it.
- **AC2** Given any error, then the response body matches the documented error envelope with a stable `code`, and contains no stack trace in production.

### US-144 — Use Life OS with keyboard, screen reader, and small screens
**As a** member with a disability or a small phone, **I want** every feature to be usable, **so that** Life OS works for me.
Priority: MUST · Release: R1 · Traces: NFR-A11Y-001, NFR-A11Y-002, NFR-A11Y-003, NFR-A11Y-005, NFR-A11Y-006, NFR-A11Y-007, NFR-A11Y-008, NFR-CMP-002

- **AC1** Given keyboard only, then W-01 to W-07 can be completed with a visible focus indicator at every step.
- **AC2** Given a screen reader on each supported platform, then every control in W-01 to W-07 announces name, role, and state.
- **AC3** Given axe in CI, then every R1 page has zero critical or serious violations.
- **AC4** Given 320 CSS px width and 200 % text size, then no horizontal scrolling is needed and no content is cut off.
- **AC5** Given reduced motion is on, then no non-essential animation plays.
- **AC6** Given any status (habit done, over budget, offline), then it is shown with text or an icon, not colour alone.

### US-145 — My private content never appears in logs
**As a** member, **I want** my journal, mood, and money data kept out of logs and error reports, **so that** staff and tools cannot see it.
Priority: MUST · Release: R1 · Traces: NFR-PRV-003

- **AC1** Given a test that writes a unique marker string into every C3 field and forces a validation error and a server error, then the marker is absent from application logs and captured error events.
- **AC2** Given captured error events, then request bodies, cookies, and `Authorization` headers are absent.
