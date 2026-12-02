# Life OS — Software Requirements Specification (SRS)

| Field | Value |
|---|---|
| Document ID | LIFEOS-SRS-01 |
| Phase | 01 — Discovery and requirements |
| Version | 1.0 |
| Date | 2026-12-01 |
| Status | Approved by owner on 2026-12-01 as the Phase 02 baseline. Open questions in `OPEN-QUESTIONS.md` remain open; requirements that cite them stay conditional. |
| Companion files | `USER-STORIES.md`, `OPEN-QUESTIONS.md` (same folder) |

---

## 0. How to read this document

### 0.1 Sources inspected

| Code | Source | What it contributes |
|---|---|---|
| ARCH | `life-os-technical-architecture.md` v1.0 | Objectives, platforms, stack, module map, security baseline, API conventions, roadmap, open decisions |
| CTX | Master project context (owner brief) and `CLAUDE.md` | Architecture principles, sensitive-data rules, working agreement |
| PITCH | `docs/pitch/investor-demo-pitch.md` | Proposed launch slice and positioning. Not an approved requirement source. |
| PROTO | `prototype/index.html` | Demonstrated interactions (Today dashboard, day dial, habits, mood, water, journal, expenses). Not an approved requirement source. |
| PROP | Analyst proposal in this SRS | Requirement inferred to make a stated objective testable. Needs owner confirmation. |

Every requirement carries a source code in the traceability matrix (Appendix A). Requirements whose only source is PITCH, PROTO, or PROP are proposals until the owner approves this SRS.

### 0.2 Requirement keywords

The first keyword in a requirement sets its priority. Later keywords in the same requirement state how the feature must behave once it is built; they do not change its priority. Example: a SHOULD feature containing a MUST clause may be deferred, but if it ships, the MUST clause is mandatory.

| Keyword | Meaning |
|---|---|
| **MUST** | Mandatory for the target release. The release cannot ship without it. |
| **SHOULD** | Expected in the target release. Deferral requires a recorded owner decision. |
| **COULD** | Desirable. Included only if capacity allows. No release is blocked by it. |
| **WON'T** | Explicitly excluded from the stated scope (see §1.5). |

A requirement marked "MUST (if built)" in the matrix is a mandatory constraint that applies only when its parent COULD feature is implemented.

### 0.3 Release targets

| Release | Meaning |
|---|---|
| R1 | MVP. First release to real users. |
| R2 | First expansion after MVP. |
| R3 | Second expansion, including native mobile shells. |
| Later | Not scheduled. Requires owner decision before planning. |

Release assignments follow §8 and are subject to OQ-16 (MVP scope confirmation).

### 0.4 Identifier scheme

| Prefix | Area |
|---|---|
| FR-CORE | Core platform (identity, profile, settings, dashboard, export, deletion, files) |
| FR-PHY | Physical care |
| FR-MEN | Mental care |
| FR-EMO | Emotional care |
| FR-HAB | Habits |
| FR-GOAL | Goals |
| FR-PLAN | Planner, routines, calendar |
| FR-JRN | Journal and notes |
| FR-DEV | Personal development |
| FR-FIN | Finance |
| FR-NOT | Notifications |
| FR-RPT | Reports and analytics |
| FR-AI | Optional AI assistant |
| NFR-SEC / PRV / A11Y / PERF / REL / MNT / BAK / CMP / L10N | Non-functional areas |
| OFF | Offline and synchronization |
| DATA | Data classification and retention |
| US | User story (`USER-STORIES.md`) |
| OQ | Open question (`OPEN-QUESTIONS.md`) |
| A | Assumption |
| P | Configurable parameter (§0.5) |
| W | Workflow |
| RSK | Risk |

### 0.5 Parameters

Many requirements depend on a numeric value. To keep requirements testable without inventing final values, each value is a named parameter. Proposed values are engineering baselines. **All parameters are pending owner confirmation (OQ-27)** unless marked otherwise. Tests MUST read the configured value, not a hard-coded number.

| ID | Parameter | Proposed value | Decision |
|---|---|---|---|
| P-01 | Email verification link lifetime | 24 hours | OQ-27 |
| P-02 | Password reset link lifetime | 60 minutes | OQ-27 |
| P-03 | Invitation lifetime | 7 days | OQ-02 |
| P-04 | Minimum password length | 12 characters | OQ-27 |
| P-05 | Sign-in attempt limit | 5 per minute per email + IP pair | OQ-27 |
| P-06 | Session idle timeout | No proposal | OQ-22 |
| P-07 | Backfill window for logs (habits, water, mood) | 7 days | OQ-27 |
| P-08 | Default daily water goal | 2,000 ml (editable; not health advice) | OQ-27 |
| P-09 | Maximum short note length (mood, expense, log notes) | 1,000 characters | OQ-27 |
| P-10 | Maximum journal entry body length | 20,000 characters | OQ-27 |
| P-11 | Journal autosave delay after last keystroke | 5 seconds | OQ-27 |
| P-12 | Maximum upload size | 10 MB | OQ-27 |
| P-13 | Signed file URL lifetime | 15 minutes | OQ-27 |
| P-14 | Data export completion limit | 24 hours | OQ-27 |
| P-15 | Export download link lifetime | 24 hours | OQ-27 |
| P-16 | Maximum time to complete account deletion in primary storage | 30 days | OQ-12 |
| P-17 | Account deletion cancellation window | No proposal (0 or N days) | OQ-12 |
| P-18 | In-app notification retention | 90 days | OQ-27 |
| P-19 | Reminder delivery latency (99th percentile) | 5 minutes | OQ-27 |
| P-20 | Security audit log retention | 365 days | OQ-10 |
| P-21 | Application log retention | 30 days | OQ-27 |
| P-22 | Error report retention | 90 days | OQ-27 |
| P-23 | Backup retention | 35 days | OQ-06 |
| P-24 | Recovery point objective (RPO) | 1 hour | OQ-06 |
| P-25 | Recovery time objective (RTO) | 4 hours | OQ-06 |
| P-26 | Monthly availability target | 99.5 % | OQ-06 |
| P-27 | API p95 latency, single-resource read or write | 300 ms | OQ-27 |
| P-28 | API p95 latency, list endpoints | 500 ms | OQ-27 |
| P-29 | Baseline load for performance tests | 50 requests per second | OQ-27 |
| P-30 | Initial-route JavaScript budget | 250 KB gzip | OQ-27 |
| P-31 | Page size | Default 25, maximum 100 | OQ-27 |
| P-32 | Unverified account lifetime | 7 days | OQ-27 |
| P-33 | Line coverage for domain services and actions | 80 % | OQ-27 |
| P-34 | Fix time for known vulnerabilities in production dependencies | Critical 7 days, high 30 days | OQ-27 |
| P-35 | Idempotency key window | 24 hours | OQ-27 |
| P-36 | General API rate limit per account | 120 requests per minute | OQ-27 |
| P-37 | Minimum user age | No proposal | OQ-09 |
| P-38 | Backup restore test frequency | Quarterly | OQ-06 |
| P-39 | Offline detection time | 5 seconds | OQ-27 |
| P-40 | Maximum attempts per background job | 5 | OQ-27 |

---

## 1. Vision, objectives, scope, users, assumptions

### 1.1 Vision

Life OS gives one person one private place to look after their body, mind, and emotions, keep their habits and plans, write about their life, and track their money. It replaces a stack of single-purpose apps with one connected, secure product on web and mobile. (ARCH §1, CTX)

### 1.2 Objectives

| ID | Objective | Measured by |
|---|---|---|
| OBJ-1 | One organized place to manage routines, goals, wellness, journal, and finance. | All R1 modules reachable from one signed-in navigation; Today dashboard aggregates R1 modules (FR-CORE-012). |
| OBJ-2 | Work on desktop, tablet, and mobile. | NFR-CMP-001..004 pass on the supported matrix. |
| OBJ-3 | Keep personal data private, secure, and available across devices. | NFR-SEC, NFR-PRV, NFR-BAK requirements pass; zero cross-account access in automated tests (NFR-SEC-005). |
| OBJ-4 | Modular architecture that can evolve without premature complexity. | NFR-MNT-001 boundary check passes in CI. |
| OBJ-5 | Foundation for future integrations and optional AI. | Data model and API meet OFF-005 and FR-AI constraints; AI absent unless enabled (OQ-07). |

Business success metrics (activation, retention, conversion) are not defined in any source. They are tracked as OQ-15.

### 1.3 Scope (in)

Modules in scope across all releases, per the ARCH §4 module map:

- Core platform: authentication, profile, preferences, notifications, file management, Today dashboard, export, deletion.
- Self-care: physical care (hygiene and skincare routines, nutrition and water, exercise, sleep, health records), mental care (learning and reading, focus and reflection), emotional care (mood and emotions, gratitude and journaling, well-being activities).
- Planning and productivity: habits, goals, tasks and daily planner, calendar and routines.
- Personal development: journal and notes, skills and courses, personal library.
- Finance: income, expenses, budgets and savings.
- Insights and assistance: reports and analytics, optional AI assistant.

### 1.4 Platforms

Responsive web app, installable PWA, Android app, iOS app (ARCH §1). Native shells use Capacitor and ship in R3 per ARCH §11 phase 12 (see A-07).

### 1.5 Exclusions (WON'T, all releases unless the owner reopens them)

| ID | Exclusion | Reason |
|---|---|---|
| EX-01 | Diagnosis, treatment, clinical risk scoring, or medical advice | CTX, ARCH §8: wellness features are tracking tools only. |
| EX-02 | Crisis intervention or emergency response by the product | Same as EX-01. The product points to external help (FR-EMO-004). |
| EX-03 | Bank or card account connections, payments, money movement | PROP: not in any source; high security and regulatory cost. Reopen via OQ-05. |
| EX-04 | Investment, tax, or financial advice | PROP: consistent with EX-01 for finance. |
| EX-05 | Calorie or macronutrient calculation | PROP: nutrition scope is a simple log; nutrition data sources not defined. |
| EX-06 | Social features (feeds, followers, public profiles, community) | PROP: conflicts with owner-only data principle (CTX). |
| EX-07 | Shared or household accounts and sharing records with other people | CTX, ARCH §8: owner-only unless a sharing feature is explicitly designed. Reopen via OQ-05. |
| EX-08 | Microservices architecture | CTX principle 1. |
| EX-09 | Advertising and sale of user data | PROP: incompatible with sensitive-data rules. |

Items not excluded but unscheduled (health platform integrations, external calendar sync, AI, billing) are listed in §8 as Later and in OPEN-QUESTIONS.

### 1.6 Target users

No user research exists. The personas below are working descriptions derived from ARCH §1 and PITCH. They are not validated (OQ-15).

| ID | Persona | Needs | Primary modules |
|---|---|---|---|
| PER-1 | Routine builder | Build and keep daily habits and self-care routines with light reminders. | Habits, physical care, Today, notifications |
| PER-2 | Reflective writer | Private journaling, mood check-ins, gratitude, and seeing patterns over time. | Journal, emotional care, reports |
| PER-3 | Organized planner | Goals broken into tasks, a daily plan, calendar of routines. | Goals, planner, calendar |
| PER-4 | Budget-conscious adult | Simple expense logging and budgets beside wellness, without bank connections. | Finance, Today |

Excluded user groups: clinicians, coaches, family members, or anyone accessing another person's data (EX-07). Minimum age is unresolved (OQ-09, P-37).

### 1.7 Assumptions

Each assumption is a working basis for this SRS. If the owner rejects one, the listed requirements change.

| ID | Assumption | Affects | Confirm via |
|---|---|---|---|
| A-01 | Every account is used by exactly one person. | §2, all FR | OQ-01 |
| A-02 | Identity is email address plus password. Social sign-in and passkeys are not in R1. | FR-CORE-001..008 | OQ-20 |
| A-03 | R1 user interface is English only. Dates, numbers, and currency follow the user's locale. | NFR-L10N | OQ-17 |
| A-04 | All data entry is manual. No wearable, health platform, bank, or calendar integrations in R1–R3. | FR-PHY, FR-FIN, FR-PLAN | OQ-26 |
| A-05 | Each account uses one currency. | FR-FIN | OQ-19 |
| A-06 | The Gregorian calendar is used. The user chooses the first day of the week. | FR-HAB, FR-RPT | — |
| A-07 | R1 ships as responsive web plus installable PWA. Android and iOS shells ship in R3 (ARCH §11 phase 12). | NFR-CMP, FR-NOT-005 | OQ-16 |
| A-08 | "Learning & Reading" (mental care) and "Personal Library" (personal development) share one data model. Mental care records learning sessions against library items, skills, or courses. | FR-MEN-003, FR-DEV | OQ-16 |
| A-09 | Gratitude entries and reflections are journal entry types stored in the journal, not separate stores. | FR-EMO-002, FR-MEN-002, FR-JRN-001 | — |
| A-10 | No billing or plan entitlements in R1. The Free/Plus model in PITCH is a proposal only. | All | OQ-15 |
| A-11 | The technology stack in ARCH §2 is the baseline. | NFR-MNT | — |
| A-12 | The system is deployed as one multi-account service with strict per-account isolation (see §2). | §2, NFR-SEC-005 | OQ-01 |

---

## 2. Account model and user roles

### 2.1 Single-user versus shared accounts — resolution

ARCH §13 Q1 asks whether Life OS is a single-user personal app or a multi-user platform. This SRS separates the engineering question from the product question.

| Question | Status | Resolution |
|---|---|---|
| Can one account be used by more than one person (shared or household account)? | **Resolved: No** for all scheduled releases. | Source: CTX ("enforce owner-only access") and ARCH §8 ("users can access only their own records unless an explicitly authorized sharing feature is designed"). Sharing is EX-07. |
| Must the data model and API isolate data per account? | **Resolved: Yes.** | Every user-owned record has exactly one owning account. Isolation is enforced server-side (NFR-SEC-005). This works for both a single-owner deployment and a public multi-user service. |
| Will Life OS be a single-person private deployment or a service where the public can sign up? | **Unresolved — OQ-01, OQ-02.** | The system supports both through a registration mode setting (FR-CORE-002). The owner chooses the R1 default. |
| Will any later release allow sharing selected records with another person (partner, coach, clinician)? | **Unresolved — OQ-05.** | Not designed. Requires its own requirements, threat model, and ADR before any work. |

### 2.2 Account rules

| ID | Requirement | Rel |
|---|---|---|
| ACC-001 | Each user-owned record **MUST** reference exactly one owning account. | R1 |
| ACC-002 | An API operation **MUST NOT** read, change, or delete a record owned by another account. (Verified by NFR-SEC-005 tests.) | R1 |
| ACC-003 | One email address **MUST** map to at most one account (case-insensitive comparison). | R1 |
| ACC-004 | An account **MUST** be in exactly one state: `pending_verification`, `active`, `pending_deletion`, `disabled`. Allowed transitions are listed in §6.1 W-01, W-09. | R1 |

### 2.3 Roles

| Role | Description | Capabilities | Status |
|---|---|---|---|
| Guest | Not signed in. | View public pages, register (per registration mode), sign in, request password reset, open an invitation link. | Resolved |
| Member | Signed-in account owner. | Full create, read, update, delete on own records; own settings, export, deletion. No access to any other account's data. | Resolved |
| Operator | Person running the service. | **Proposed minimum:** issue and revoke invitations (if invite-only); view account metadata (email, created date, state, last sign-in date); disable and re-enable an account; trigger account deletion on a verified request. **Never:** read or export any Sensitive (C3) content through the product. | **Unresolved — OQ-08.** Requirements NFR-PRV-004 apply regardless. |

### 2.4 Permission matrix

`O` = own records only. `—` = no access. `M` = metadata only (no C3 content).

| Capability | Guest | Member | Operator (proposed) |
|---|---|---|---|
| Register / accept invite | Yes (per mode) | — | — |
| Sign in, reset password | Yes | Yes | Yes (own operator account) |
| Module content (all FR-PHY…FR-AI) | — | O | — |
| Profile, preferences, sessions, MFA | — | O | — |
| Data export | — | O | — |
| Account deletion | — | O | Trigger on verified request (OQ-08) |
| Invitations | — | — | Create, revoke (OQ-02, OQ-08) |
| Account list and state | — | — | M |
| Security audit log | — | Own security events (SHOULD, FR-CORE-007) | M |

---

## 3. Functional requirements

Each table lists ID, requirement, and target release. Priority equals the keyword in the requirement. Stories that verify each requirement are in Appendix A.

### 3.1 Core platform (FR-CORE)

| ID | Requirement | Rel |
|---|---|---|
| FR-CORE-001 | The system **MUST** let a guest create an account with email, password, and display name, and **MUST** send a verification email whose link expires after P-01. An account stays `pending_verification` and cannot access module content until verified. | R1 |
| FR-CORE-002 | The system **MUST** support a server-side registration mode setting with values `open` and `invite_only`. In `invite_only`, registration without a valid, unused, unexpired (P-03) invitation for that email **MUST** be rejected. The R1 default is set by OQ-02. | R1 |
| FR-CORE-003 | The system **MUST** let a member sign in with email and password. A failed sign-in **MUST** return the same message whether or not the email exists. | R1 |
| FR-CORE-004 | The system **MUST** let a member sign out. Sign-out **MUST** invalidate the current session or token on the server. | R1 |
| FR-CORE-005 | The system **MUST** let a guest request a password reset. The emailed link **MUST** be single-use and expire after P-02. A successful reset **MUST** revoke all other sessions and tokens of that account. The request response **MUST NOT** reveal whether the email exists. | R1 |
| FR-CORE-006 | The system **MUST** let a member change their password after entering the current password. All other sessions **MUST** be revoked. | R1 |
| FR-CORE-007 | The system **SHOULD** show a member their active sessions (device description, approximate location from IP or "unknown", last active time) and let them revoke any session except the current one, or all others at once. | R1 |
| FR-CORE-008 | The system **SHOULD** let a member enable time-based one-time-password (TOTP) multi-factor authentication with single-use recovery codes, and disable it after re-authentication. Whether MFA is optional or mandatory is OQ-21. | R1 |
| FR-CORE-009 | The system **MUST** let a member edit display name, time zone (IANA identifier), locale, currency (ISO 4217, see FR-FIN-001), and first day of week. Changing email **MUST** require re-authentication and verification of the new address; the old address **MUST** receive a notice. | R1 |
| FR-CORE-010 | The system **MUST** let a member set theme (light, dark, system) and measurement units (metric, imperial) and apply them on every device after sign-in. | R1 |
| FR-CORE-011 | The system **SHOULD** let a member hide modules they do not use. Hidden modules **MUST NOT** appear in navigation, Today dashboard, reminders, or reports. Hiding a module **MUST NOT** delete its data. | R1 |
| FR-CORE-012 | The system **MUST** provide a Today dashboard showing, for the member's current local date: habits due and their status, mood check-in status, water progress against goal, whether a journal entry exists, and spend for the current month (if finance is visible). From R2 it **SHOULD** also show today's tasks and routine blocks. | R1 |
| FR-CORE-013 | The system **MUST** let a member request an export of all their data. The export **MUST** run as a background job, include every C2 and C3 record owned by the account (JSON per module, plus CSV for tabular data), finish within P-14, notify the member, and be downloadable only by that signed-in member through a link that expires after P-15. | R1 |
| FR-CORE-014 | The system **MUST** let a member delete their account after re-authentication and explicit confirmation. On confirmation the account **MUST** move to `pending_deletion`, all sessions **MUST** be revoked, and sign-in **MUST** be blocked. All account data in the primary database and object storage **MUST** be permanently deleted within P-16. Cancellation behavior depends on P-17 (OQ-12). | R1 |
| FR-CORE-015 | The system **SHOULD** support private file uploads (images) for journal attachments and avatars, limited to JPEG, PNG, WebP, and HEIC up to P-12, stored in private object storage and served only through signed URLs valid for P-13. Location metadata (EXIF GPS) **MUST** be removed before storage. | R2 |
| FR-CORE-016 | The system **MUST** show a wellness disclaimer during registration and on a settings page: Life OS is a personal tracking and planning tool and not a substitute for professional medical or mental-health care. | R1 |
| FR-CORE-017 | The system **COULD** offer onboarding where a new member picks visible modules and starter habits. | R1 |
| FR-CORE-018 | The system **MUST** require acceptance of the current terms and privacy notice at registration and record the accepted version and timestamp. When either document changes, the member **MUST** accept the new version before continuing. | R1 |

### 3.2 Physical care (FR-PHY)

| ID | Requirement | Rel |
|---|---|---|
| FR-PHY-001 | The system **MUST** let a member log water intake as amounts in their unit (ml or fl oz), set a daily goal (default P-08), see today's total and progress, and edit or delete entries for today or any date within P-07. | R1 |
| FR-PHY-002 | The system **SHOULD** let a member log sleep with bedtime, wake time (which may fall on the next calendar date), quality rating 1–5, and an optional note up to P-09. The system **MUST** compute duration and attribute the record to the date of wake time. Overlapping sleep records **MUST** be rejected. | R1 |
| FR-PHY-003 | The system **SHOULD** let a member log an activity with type (predefined list plus custom), start date and time, duration in minutes (1–1,440), optional distance, intensity (low, moderate, high), and optional note. | R2 |
| FR-PHY-004 | The system **SHOULD** let a member define self-care routines (for example skincare or hygiene) as an ordered list of steps with a time-of-day label and schedule, check off steps per day, and see completion per day. | R2 |
| FR-PHY-005 | The system **COULD** let a member log meals with meal type, time, free-text description, and optional photo (FR-CORE-015). No nutrient calculation (EX-05). | R2 |
| FR-PHY-006 | The system **COULD** store health records (for example medications, appointments, measurements). Scope and regulatory review are unresolved (OQ-14). No work starts before OQ-14 is closed. | Later |
| FR-PHY-007 | The system **COULD** import data from health platforms (Apple Health, Android Health Connect) or wearables. Unresolved (OQ-26). | Later |

### 3.3 Mental care (FR-MEN)

| ID | Requirement | Rel |
|---|---|---|
| FR-MEN-001 | The system **SHOULD** provide focus sessions: start, pause, resume, stop, optional label and planned duration, and recorded actual duration. The session start time **MUST** be stored on the server so a reload or device switch shows the correct elapsed time. | R2 |
| FR-MEN-002 | The system **SHOULD** provide guided reflections (daily and weekly prompts) saved as journal entries of type `reflection` (A-09). | R2 |
| FR-MEN-003 | The system **SHOULD** let a member log a learning session (date, duration, optional note) linked to a skill, course, or library item (A-08). | R3 |

### 3.4 Emotional care (FR-EMO)

| ID | Requirement | Rel |
|---|---|---|
| FR-EMO-001 | The system **MUST** let a member log a mood check-in with a 5-point scale (labels: Low, Meh, Okay, Good, Great), optional emotion tags (predefined list plus custom), optional note up to P-09, and timestamp. Multiple check-ins per day **MUST** be allowed. Members **MUST** be able to edit and delete check-ins, and to backdate within P-07. | R1 |
| FR-EMO-002 | The system **SHOULD** let a member write a gratitude entry of one to three items, stored as journal entry type `gratitude` (A-09). | R1 |
| FR-EMO-003 | The system **COULD** provide a library of self-guided well-being activities (for example a timed breathing exercise) and log completions. Content source and approval are unresolved (OQ-13). | R2 |
| FR-EMO-004 | The system **MUST** provide a support resources page reachable in at most two interactions from the mood, journal, and settings screens. The page **MUST** state that Life OS does not provide emergency help and **MUST** direct users to local emergency services. Region-specific content and its approval are OQ-13. | R1 |
| FR-EMO-005 | The system **MUST NOT** produce a diagnosis, clinical label, or risk score from any member data, in any module, notification, report, or AI output. Verified by content review checklist before each release. | R1 |

### 3.5 Habits (FR-HAB)

| ID | Requirement | Rel |
|---|---|---|
| FR-HAB-001 | The system **MUST** let a member create a habit with name (1–80 characters), optional description, life area, completion type (`check` or `count` with a daily target 1–99), schedule (`daily`, `specific weekdays`, or `N times per week` with N 1–7), and optional reminder times (FR-NOT-002). | R1 |
| FR-HAB-002 | The system **MUST** let a member mark a habit complete (or increment its count) for today or any date within P-07, and undo it. Dates are the member's local dates in their time zone. Repeated identical submissions **MUST NOT** create duplicate completions (NFR-REL-002). | R1 |
| FR-HAB-003 | The system **MUST** show for each habit: current streak, longest streak, and completion rate for the last 7 and 30 days. A day not scheduled for the habit **MUST NOT** break or extend a streak. Today **MUST NOT** break a streak until the local day ends. | R1 |
| FR-HAB-004 | The system **MUST** apply a schedule change from the member's current local date forward. Past completions and statistics for dates before the change **MUST** remain unchanged. | R1 |
| FR-HAB-005 | The system **MUST** let a member archive a habit (hidden from Today and reminders, history kept, restorable) and delete a habit (habit and all completions permanently removed after confirmation). | R1 |
| FR-HAB-006 | The system **SHOULD** let a member reorder habits; the order **MUST** persist across devices. | R1 |
| FR-HAB-007 | The system **COULD** offer starter habit templates. | R2 |

### 3.6 Goals (FR-GOAL)

| ID | Requirement | Rel |
|---|---|---|
| FR-GOAL-001 | The system **MUST** let a member create a goal with title (1–120 characters), optional description, life area, optional target date, and a progress method: `milestones` or `numeric target` (target value, unit, current value). Status values: `active`, `completed`, `abandoned`, `archived`. | R2 |
| FR-GOAL-002 | The system **MUST** compute goal progress as completed milestones ÷ total milestones, or current value ÷ target value, capped at 100 % and shown as a whole percentage. Milestones are ordered and checkable. | R2 |
| FR-GOAL-003 | The system **SHOULD** let a member link habits and tasks to a goal and show each linked habit's 30-day completion rate on the goal. | R2 |
| FR-GOAL-004 | The system **MUST** let a member edit, complete, abandon, archive, and delete a goal. Deleting a goal **MUST** unlink, not delete, its linked habits and tasks. | R2 |

### 3.7 Planner, routines, calendar (FR-PLAN)

| ID | Requirement | Rel |
|---|---|---|
| FR-PLAN-001 | The system **MUST** let a member create, edit, complete, reopen, and delete tasks with title (1–200 characters), optional notes, optional due date and optional time, priority (low, medium, high), and optional goal link. | R2 |
| FR-PLAN-002 | The system **MUST** provide a daily planner view for any selected date showing tasks due that date, overdue open tasks (on today only), habits scheduled that date, routine blocks, and calendar events. | R2 |
| FR-PLAN-003 | The system **SHOULD** let a member define routine blocks with name, start and end time (may cross midnight), recurrence (daily, weekdays, chosen weekdays), and life area. Routine blocks feed the Today dashboard day view (FR-CORE-012). | R2 |
| FR-PLAN-004 | The system **SHOULD** provide month and week calendar views showing tasks with due dates, routine blocks, and events. Events have title, start, end or all-day flag, and recurrence (none, daily, weekly, monthly). Editing one occurrence of a recurring event **MUST** offer "this event" or "this and following". | R2 |
| FR-PLAN-005 | The system **COULD** support recurring tasks. | R2 |
| FR-PLAN-006 | The system **COULD** sync with external calendars. Unresolved (OQ-26). | Later |

### 3.8 Journal and notes (FR-JRN)

| ID | Requirement | Rel |
|---|---|---|
| FR-JRN-001 | The system **MUST** let a member create a journal entry with optional title, body up to P-10 characters (plain text with basic formatting: bold, italic, lists, links), entry date (default today, any past date allowed), type (`free`, `gratitude`, `reflection`), optional tags, and optional link to a mood check-in. | R1 |
| FR-JRN-002 | The system **SHOULD** show one daily prompt per local date from an approved prompt set (OQ-13) and let the member request a different prompt or write without one. | R1 |
| FR-JRN-003 | The system **MUST** list a member's entries newest first with pagination (P-31) and filters for date range, type, and tag. | R1 |
| FR-JRN-004 | The system **SHOULD** provide full-text search over the member's own entries. Feasibility depends on OQ-11 (application-level encryption). | R2 |
| FR-JRN-005 | The system **MUST** let a member edit and delete entries. Delete **MUST** require confirmation and is permanent in the primary database. | R1 |
| FR-JRN-006 | The system **SHOULD** autosave an entry being written as a server-side draft P-11 after the last keystroke while online, and restore the draft when the member returns. A draft **MUST** be deleted when the entry is saved or discarded. | R1 |
| FR-JRN-007 | The system **SHOULD** provide notes separate from dated entries: title, body, tags, pinned flag. | R2 |
| FR-JRN-008 | The system **COULD** allow image attachments on entries (FR-CORE-015). | R2 |
| FR-JRN-009 | The native apps **SHOULD** offer an app lock (device biometrics or PIN) that hides content when the app is opened or resumed. | R3 |

### 3.9 Personal development (FR-DEV)

| ID | Requirement | Rel |
|---|---|---|
| FR-DEV-001 | The system **SHOULD** let a member track skills: name, life area, self-rated current level 1–5, target level 1–5, notes, and linked learning sessions (FR-MEN-003). | R3 |
| FR-DEV-002 | The system **SHOULD** let a member track courses: title, provider (text), optional URL, status (`planned`, `in progress`, `completed`, `dropped`), progress (lessons done ÷ total or percent), start and finish dates. | R3 |
| FR-DEV-003 | The system **SHOULD** let a member keep a personal library: title, author or creator, type (book, audiobook, article, podcast, video, other), status (`want`, `in progress`, `finished`, `abandoned`), progress (current page ÷ total or percent), rating 1–5, notes. | R3 |

### 3.10 Finance (FR-FIN)

| ID | Requirement | Rel |
|---|---|---|
| FR-FIN-001 | The system **MUST** let a member record an expense with amount (greater than 0, precision of the account currency's minor unit), date, category, and optional note up to P-09, and edit or delete it. Amounts **MUST** be stored as integer minor units with an ISO 4217 currency code. All amounts use the account currency (A-05). | R1 |
| FR-FIN-002 | The system **MUST** provide default expense categories and let a member add, rename, and delete custom categories. Deleting a category that has entries **MUST** require choosing a replacement category for those entries. | R1 |
| FR-FIN-003 | The system **SHOULD** let a member record income with amount, date, source category, and optional note. | R2 |
| FR-FIN-004 | The system **SHOULD** let a member set a monthly budget overall and per category, and show spent, remaining, and over-budget status for the current month. | R2 |
| FR-FIN-005 | The system **SHOULD** let a member create savings goals with name, target amount, optional target date, and logged contributions, and show progress percentage. | R2 |
| FR-FIN-006 | The system **MUST** show a monthly spending summary: total and per-category totals for any selected month, with the current month as default. | R1 |
| FR-FIN-007 | The system **MUST** refuse a change of account currency while finance records exist, and explain how to proceed (export, then delete records). Multi-currency support is OQ-19. | R1 |
| FR-FIN-008 | The system **COULD** import expenses from a CSV file. | Later |

### 3.11 Notifications (FR-NOT)

| ID | Requirement | Rel |
|---|---|---|
| FR-NOT-001 | The system **MUST** provide an in-app notification centre with unread count, list newest first, mark as read, and mark all as read. Notifications older than P-18 **MUST** be deleted. | R1 |
| FR-NOT-002 | The system **MUST** let a member set reminder times for habits (R1) and for routines and tasks (R2). Reminders **MUST** fire at the member's local time in their current time zone, including across daylight-saving changes. | R1 |
| FR-NOT-003 | The system **MUST** let a member enable or disable each notification category per available channel, and set quiet hours (start and end local time). Security notifications by email (FR-NOT-004) **MUST NOT** be disableable. | R1 |
| FR-NOT-004 | The system **MUST** send transactional email for: email verification, password reset, password changed, email changed (to old and new address), MFA enabled or disabled, export ready, deletion requested, and deletion completed. A new-device sign-in notice **SHOULD** also be sent. | R1 |
| FR-NOT-005 | The system **SHOULD** support push notifications (web push where supported; APNs and FCM through Capacitor). Push **MUST** be opt-in, the permission prompt **MUST** follow an explicit member action, and members **MUST** be able to remove a registered device. Release depends on OQ-04. | R2 (OQ-04) |
| FR-NOT-006 | Push, email, and lock-screen notification text **MUST NOT** contain journal text, mood values, emotion tags, health or sleep details, or money amounts. Only generic text (for example "Time for your evening habits") is allowed. | R1 |
| FR-NOT-007 | 99 % of reminders **MUST** be delivered within P-19 of the scheduled time. A reminder scheduled inside quiet hours **MUST** be held until quiet hours end. A habit reminder **SHOULD** be skipped if the habit is already complete for that date. | R1 |
| FR-NOT-008 | The system **SHOULD** offer a daily journal-prompt reminder and a weekly summary notification, both off by default. | R2 |

### 3.12 Reports and analytics (FR-RPT)

| ID | Requirement | Rel |
|---|---|---|
| FR-RPT-001 | The system **MUST** produce a weekly report for any past week (aligned to the member's first day of week) with: habit completion rate, mood check-in count and average, average sleep duration, number of days the water goal was met, total spend and per-category spend, and journal entry count. Hidden modules (FR-CORE-011) are omitted. | R2 |
| FR-RPT-002 | The system **SHOULD** show trend charts for 7, 30, 90 days and a custom range for mood, sleep duration, habit completion, and spend. | R2 |
| FR-RPT-003 | The system **COULD** show descriptive side-by-side views of two measures (for example mood and sleep) over the same period. Wording **MUST** be descriptive and **MUST NOT** claim cause or give advice (FR-EMO-005). | R3 |
| FR-RPT-004 | The system **COULD** show a daily score (as demonstrated in PROTO). Adoption and formula require OQ-23. | Later |

### 3.13 Optional AI assistant (FR-AI)

All FR-AI work is blocked by OQ-07. The constraints below apply if and when the module is built.

| ID | Requirement | Rel |
|---|---|---|
| FR-AI-001 | The AI assistant **COULD** be offered. If built, it **MUST** be off by default and turned on only through an explicit consent screen that names the AI provider and the data categories involved. Consent **MUST** be revocable at any time. | Later |
| FR-AI-002 | If built, the assistant **MUST** only access the data categories the member selects (journal, mood, habits, sleep, finance). The default selection is none. | Later |
| FR-AI-003 | If built, member data **MUST** be sent to the AI provider only for a request the member started. The provider contract **MUST** prohibit training on member data. Opted-out accounts **MUST** generate zero AI provider calls (verified by test). | Later |
| FR-AI-004 | If built, every AI output **MUST** be labelled as AI-generated, **MUST NOT** diagnose or give medical, legal, tax, or investment advice, and **MUST** show the support resources page (FR-EMO-004) instead of responding when the request indicates possible crisis. | Later |
| FR-AI-005 | The assistant **COULD** generate a weekly review summary from the selected data categories. | Later |
| FR-AI-006 | If built, AI conversation history **MUST** be included in data export and **MUST** be deletable by the member, per conversation and all at once. | Later |

---

## 4. Non-functional requirements

### 4.1 Security (NFR-SEC)

| ID | Requirement | Rel |
|---|---|---|
| NFR-SEC-001 | All deployed environments **MUST** serve only HTTPS (TLS 1.2 or later), redirect HTTP to HTTPS, and send HSTS. | R1 |
| NFR-SEC-002 | Passwords **MUST** be stored only as salted hashes using the framework hasher (bcrypt cost ≥ 12 or Argon2id). Plain passwords **MUST NOT** be logged or stored. | R1 |
| NFR-SEC-003 | Passwords **MUST** be at least P-04 characters and accept at least 64 characters. Composition rules (forced symbols, digits) **MUST NOT** be imposed. Known-breached passwords **SHOULD** be rejected. | R1 |
| NFR-SEC-004 | The API **MUST** rate-limit sign-in (P-05), password reset requests, registration, MFA verification, and all authenticated requests (P-36), returning HTTP 429 with a `Retry-After` header. | R1 |
| NFR-SEC-005 | Every protected endpoint **MUST** enforce authentication and a server-side authorization policy that checks record ownership. A request for a record owned by another account **MUST** return 404 and change nothing. Each endpoint **MUST** have an automated cross-account test. | R1 |
| NFR-SEC-006 | Web sessions **MUST** use HttpOnly, Secure, SameSite=Lax cookies (Sanctum SPA mode). Mobile tokens **MUST** be stored only in platform secure storage (Keychain, Keystore). Session idle timeout follows P-06 (OQ-22). | R1 |
| NFR-SEC-007 | Cookie-authenticated state-changing requests **MUST** be CSRF-protected. CORS **MUST** allow only configured application origins. | R1 |
| NFR-SEC-008 | All input **MUST** be validated server-side (Form Requests). Models **MUST** guard against mass assignment. Formatted journal text **MUST** be sanitized against an allow-list before storage and rendering. | R1 |
| NFR-SEC-009 | Responses **MUST** include a Content Security Policy without `unsafe-inline` scripts, `X-Content-Type-Options: nosniff`, `frame-ancestors 'none'`, and `Referrer-Policy: strict-origin-when-cross-origin`. | R1 |
| NFR-SEC-010 | Secrets **MUST** live in environment or secret management, never in the repository. CI **MUST** run secret scanning and fail on findings. | R1 |
| NFR-SEC-011 | CI **MUST** scan dependencies for known vulnerabilities. Critical and high findings in production dependencies **MUST** be fixed within P-34. | R1 |
| NFR-SEC-012 | The system **MUST** write a security audit record for: sign-in success and failure, sign-out, password change and reset, email change, MFA change, session revocation, export request and download, deletion request, and operator actions. Records hold account ID, event type, timestamp, IP address, and user agent, and **MUST NOT** hold C3 content or C4 secrets. Retention P-20. | R1 |
| NFR-SEC-013 | Database storage, object storage, and backups **MUST** be encrypted at rest. | R1 |
| NFR-SEC-014 | Journal bodies and notes **SHOULD** be encrypted at the application level. Decision and trade-offs (search, AI, support) are OQ-11. | R1 (OQ-11) |
| NFR-SEC-015 | Uploads **MUST** be validated by content sniffing (not file extension), limited to P-12, stored in a private bucket, and served only through signed URLs (P-13). | R2 |
| NFR-SEC-016 | Before R1 release, a security review against OWASP ASVS Level 2 **MUST** be completed and every failed control fixed or accepted in writing by the owner. | R1 |

### 4.2 Privacy (NFR-PRV)

| ID | Requirement | Rel |
|---|---|---|
| NFR-PRV-001 | Every stored personal data field **MUST** trace to a functional requirement in this SRS. Fields without a trace **MUST NOT** be collected. Verified at schema review (Phase 02 data dictionary). | R1 |
| NFR-PRV-002 | The product **MUST NOT** include advertising SDKs or third-party trackers. Product analytics, if adopted (OQ-18), **MUST** exclude C3 data. | R1 |
| NFR-PRV-003 | Application logs, error reports, and analytics **MUST NOT** contain C3 content or C4 secrets. Error reporting **MUST** scrub request bodies, cookies, and authorization headers. An automated test **MUST** submit known marker strings in C3 fields and confirm they are absent from logs and captured error events. | R1 |
| NFR-PRV-004 | Operators **MUST NOT** have any product interface or API to view or export another account's C3 content. Direct database access **MUST** be limited to named personnel, logged, and governed by a written break-glass procedure. | R1 |
| NFR-PRV-005 | A privacy notice and terms **MUST** be published and versioned (FR-CORE-018). Authorship and legal review are OQ-10. | R1 |
| NFR-PRV-006 | Members **MUST** be able to access (view in product), correct (edit), export (FR-CORE-013), and delete (item-level deletes and FR-CORE-014) all their data. | R1 |
| NFR-PRV-007 | The applicable legal regimes (for example data protection law of the owner's and users' jurisdictions) **MUST** be identified and their requirements added to this SRS before R1 release. Unresolved (OQ-10). | R1 |
| NFR-PRV-008 | Non-production environments **MUST NOT** contain production personal data. They **MUST** use synthetic seed data. | R1 |

### 4.3 Accessibility (NFR-A11Y)

| ID | Requirement | Rel |
|---|---|---|
| NFR-A11Y-001 | Web and app interfaces **MUST** conform to WCAG 2.2 Level AA. | R1 |
| NFR-A11Y-002 | Every function **MUST** be operable by keyboard alone with a visible focus indicator and no keyboard trap. | R1 |
| NFR-A11Y-003 | Every control **MUST** expose an accessible name, role, and state. Key flows (W-01 to W-07) **MUST** be tested manually with a screen reader on each supported platform (NVDA or JAWS on Windows, VoiceOver on macOS and iOS, TalkBack on Android when shipped). | R1 |
| NFR-A11Y-004 | Every chart **MUST** have an equivalent data table or text summary. | R2 |
| NFR-A11Y-005 | Information **MUST NOT** be conveyed by colour alone. Animation **MUST** respect the operating system reduced-motion setting. | R1 |
| NFR-A11Y-006 | Content **MUST** reflow at 320 CSS px width without horizontal scrolling and remain usable at 200 % text size. | R1 |
| NFR-A11Y-007 | CI **MUST** run automated accessibility checks (axe) on every R1 page with zero critical or serious violations. | R1 |
| NFR-A11Y-008 | Touch targets **MUST** be at least 24 × 24 CSS px. Primary actions on mobile **SHOULD** be at least 44 × 44 CSS px. | R1 |

### 4.4 Performance (NFR-PERF)

| ID | Requirement | Rel |
|---|---|---|
| NFR-PERF-001 | At P-29 load, server-side p95 latency **MUST** be ≤ P-27 for single-resource reads and writes and ≤ P-28 for list endpoints. | R1 |
| NFR-PERF-002 | The Today dashboard **MUST** reach Largest Contentful Paint ≤ 2.5 s, Interaction to Next Paint ≤ 200 ms, and Cumulative Layout Shift ≤ 0.1 under the Lighthouse mobile preset (simulated mid-tier device, Slow 4G). | R1 |
| NFR-PERF-003 | JavaScript for the initial route **MUST** be ≤ P-30 gzip. Other routes **MUST** be code-split. | R1 |
| NFR-PERF-004 | Every collection endpoint **MUST** paginate (P-31). No endpoint may return an unbounded list. | R1 |
| NFR-PERF-005 | A weekly report (FR-RPT-001) for an account with one year of data **MUST** return in ≤ 2 s p95, or be generated asynchronously with a progress state. | R2 |

### 4.5 Reliability (NFR-REL)

| ID | Requirement | Rel |
|---|---|---|
| NFR-REL-001 | Production **MUST** meet P-26 monthly availability, excluding maintenance announced at least 48 hours ahead. | R1 |
| NFR-REL-002 | Create endpoints **MUST** accept an `Idempotency-Key` header. A repeated key within P-35 **MUST** return the original result and create no new record. | R1 |
| NFR-REL-003 | Update endpoints **MUST** use optimistic concurrency (record version). A stale version **MUST** return HTTP 409 with the current record, and the client **MUST** let the member choose which version to keep. An update **MUST NOT** silently overwrite a newer one. | R1 |
| NFR-REL-004 | Background jobs **MUST** be idempotent, retry with exponential backoff up to P-40 attempts, and record failures for alerting. | R1 |
| NFR-REL-005 | The system **MUST** expose health checks for the application, PostgreSQL, Redis, and queue workers, and alert an on-call contact when any check fails for more than 5 minutes. | R1 |
| NFR-REL-006 | If Redis is unavailable, create, read, update, and delete of member records **SHOULD** continue (PostgreSQL is the source of truth); reminders may be delayed and **MUST** be delivered once Redis recovers. | R1 |
| NFR-REL-007 | All API errors **MUST** use one documented JSON envelope with a stable machine-readable code and a human-readable message. Production responses **MUST NOT** include stack traces. | R1 |
| NFR-REL-008 | Database migrations **SHOULD** be backward compatible with the previous application release to allow deploys without downtime. | R1 |

### 4.6 Maintainability (NFR-MNT)

| ID | Requirement | Rel |
|---|---|---|
| NFR-MNT-001 | Backend domains and frontend feature modules **MUST** have no cyclic dependencies, enforced by an automated check in CI. | R1 |
| NFR-MNT-002 | CI **MUST** run lint, static analysis (PHPStan, TypeScript strict mode), tests, and build on every pull request; merging **MUST** be blocked on failure. | R1 |
| NFR-MNT-003 | Domain services and actions **MUST** reach P-33 line coverage. Every endpoint **MUST** have feature tests for success, validation failure, unauthenticated access, and cross-account access. | R1 |
| NFR-MNT-004 | The OpenAPI document **MUST** describe every endpoint. CI **MUST** validate API responses in feature tests against it. | R1 |
| NFR-MNT-005 | Every schema change **MUST** be a migration committed with the code that needs it. | R1 |
| NFR-MNT-006 | Every material architecture change **MUST** have an ADR in `docs/decisions/`. | R1 |
| NFR-MNT-007 | Code **MUST** pass the project formatters and linters (Laravel Pint, ESLint, Prettier) in CI. | R1 |

### 4.7 Backups and recovery (NFR-BAK)

| ID | Requirement | Rel |
|---|---|---|
| NFR-BAK-001 | PostgreSQL **MUST** have automated daily full backups plus continuous WAL archiving, achieving RPO ≤ P-24. | R1 |
| NFR-BAK-002 | Backups **MUST** be encrypted and stored in a separate account or region from the primary database. | R1 |
| NFR-BAK-003 | Backups **MUST** be kept for P-23 and then destroyed. | R1 |
| NFR-BAK-004 | Service **MUST** be restorable within RTO ≤ P-25 using a documented runbook. | R1 |
| NFR-BAK-005 | A full restore to an isolated environment **MUST** be tested at P-38 frequency, with results recorded. | R1 |
| NFR-BAK-006 | Object storage holding member files **MUST** be backed up or versioned with the same retention (P-23). | R2 |
| NFR-BAK-007 | The system **MUST** keep a deletion ledger (pseudonymous account IDs and deletion timestamps, no personal data). After any restore, every account in the ledger deleted after the backup timestamp **MUST** be deleted again before the restored system serves traffic. | R1 |

### 4.8 Compatibility (NFR-CMP)

| ID | Requirement | Rel |
|---|---|---|
| NFR-CMP-001 | The web app **MUST** support the latest two major versions of Chrome, Edge, Firefox, and Safari on desktop, and Safari on iOS and Chrome on Android. | R1 |
| NFR-CMP-002 | Layouts **MUST** work from 320 to 2560 CSS px width. | R1 |
| NFR-CMP-003 | Native apps **MUST** support the minimum Android and iOS versions set by OQ-25. | R3 |
| NFR-CMP-004 | The web app **SHOULD** be installable as a PWA where the browser supports it. Platform limits (for example iOS web push only for installed PWAs) **MUST** be documented in the help page. | R1 |

### 4.9 Localization (NFR-L10N)

| ID | Requirement | Rel |
|---|---|---|
| NFR-L10N-001 | User-facing strings **SHOULD** be externalized so translation needs no code change. R1 ships English only (A-03, OQ-17). | R1 |
| NFR-L10N-002 | Timestamps **MUST** be stored in UTC. Dates **MUST** be computed in the member's time zone. Dates, times, numbers, and currency **MUST** be formatted for the member's locale. | R1 |

---

## 5. User stories

All user stories, with unique IDs and measurable acceptance criteria, are in `USER-STORIES.md`. Story IDs are cross-referenced to requirements in Appendix A.

Summary by area:

| Area | Story IDs | R1 stories |
|---|---|---|
| Core platform | US-001 – US-016 | 16 |
| Physical care | US-020 – US-025 | 3 |
| Mental care | US-030 – US-032 | 0 |
| Emotional care | US-040 – US-043 | 3 |
| Habits | US-050 – US-056 | 7 |
| Goals | US-060 – US-062 | 0 |
| Planner and calendar | US-070 – US-073 | 0 |
| Journal and notes | US-080 – US-088 | 5 |
| Personal development | US-090 – US-092 | 0 |
| Finance | US-100 – US-105 | 3 |
| Notifications | US-110 – US-114 | 4 |
| Reports | US-120 – US-121 | 0 |
| AI | US-130 – US-132 | 0 |
| Cross-cutting | US-140 – US-145 | 6 |

---

## 6. Workflows, edge cases, data classification, retention

### 6.1 Key workflows

Steps are in order. Each workflow names the requirements it exercises.

**W-01 Registration and verification** (FR-CORE-001, 002, 016, 018; ACC-004)
1. Guest opens registration. In `invite_only` mode, the guest must arrive with a valid invitation link.
2. Guest enters display name, email, password; accepts terms and privacy notice; sees wellness disclaimer.
3. System validates input, creates account in `pending_verification`, sends verification email.
4. Guest opens link within P-01. Account becomes `active`. Guest is signed in.
5. If the link expired, guest requests a new one. Unverified accounts older than P-32 are deleted.

**W-02 Sign in** (FR-CORE-003, 008; NFR-SEC-004, 012)
1. Member enters email and password.
2. If MFA is enabled, member enters TOTP code or a recovery code.
3. System creates session, records audit event, opens Today dashboard.
4. On failure, system shows one generic message and counts toward P-05.

**W-03 Daily check-in from Today** (FR-CORE-012, FR-HAB-002, FR-EMO-001, FR-PHY-001, FR-JRN-001, FR-FIN-001)
1. Member opens Today. System shows the member's local date and today's items.
2. Member marks habits complete, logs mood, adds water, writes a short entry, adds an expense — in any order.
3. Each action saves immediately and updates Today without a full page reload.

**W-04 Habit lifecycle** (FR-HAB-001..005, FR-NOT-002)
1. Member creates habit with schedule and optional reminder.
2. Reminder fires at local time (unless quiet hours or already complete).
3. Member completes habit; streak and rates update.
4. Member changes schedule; change applies from today; history unchanged.
5. Member archives or deletes habit.

**W-05 Journal entry** (FR-JRN-001, 002, 005, 006)
1. Member opens Journal; daily prompt shown.
2. Member writes; draft autosaves P-11 after typing stops.
3. Member saves; draft deleted; entry appears first in list.
4. Member later edits (version check, NFR-REL-003) or deletes with confirmation.

**W-06 Expense and monthly summary** (FR-FIN-001, 002, 006; FR-FIN-004 from R2)
1. Member adds expense with amount, category, date.
2. Monthly summary and Today spend update.
3. From R2, budget status updates and shows over-budget state.

**W-07 Reminder delivery** (FR-NOT-002, 003, 006, 007; NFR-REL-004)
1. Scheduler finds reminders due in the next minute in each member's time zone.
2. For each: skip if category disabled or habit complete; defer if inside quiet hours.
3. Queue job delivers to each enabled channel with generic text.
4. Failed deliveries retry up to P-40 times; permanent failures are recorded.

**W-08 Data export** (FR-CORE-013, NFR-SEC-012)
1. Member requests export after re-authentication.
2. Background job builds archive; audit event recorded.
3. Member is notified in-app and by email ("Your export is ready", no content).
4. Member downloads while signed in within P-15. Archive is deleted after expiry.

**W-09 Account deletion** (FR-CORE-014, NFR-BAK-007, FR-NOT-004)
1. Member re-authenticates and confirms by typing a confirmation phrase.
2. Account moves to `pending_deletion`; all sessions revoked; email sent.
3. If P-17 > 0, member may cancel by signing in within P-17 (OQ-12).
4. Deletion job removes all database rows and files within P-16; ledger entry written; completion email sent to the address on file.

**W-10 Password reset** (FR-CORE-005)
1. Guest requests reset; same response whether email exists or not.
2. Guest opens link within P-02, sets new password.
3. All sessions revoked; "password changed" email sent.

**W-11 Concurrent edit on two devices** (NFR-REL-003)
1. Member opens the same journal entry on phone and laptop.
2. Saves on phone (version 2). Later saves on laptop based on version 1.
3. Server returns 409 with version 2. Laptop shows both versions and lets member keep either or copy text before choosing.

### 6.2 Edge cases

| ID | Case | Required behavior | Trace |
|---|---|---|---|
| EC-01 | Member changes time zone | Past records keep their stored local date. Today and reminders use the new zone from the change onward. | FR-CORE-009, NFR-L10N-002 |
| EC-02 | Daylight-saving change | A 21:00 reminder fires at 21:00 local on both sides of the change. A skipped local hour fires at the next valid minute; a repeated hour fires once. | FR-NOT-002 |
| EC-03 | Action near local midnight | Completion belongs to the local date at the moment the member acted, sent from the client and validated within ±1 day of server time. | FR-HAB-002 |
| EC-04 | Backfill older than P-07 | Rejected with a message naming the allowed window. | FR-HAB-002, FR-PHY-001, FR-EMO-001 |
| EC-05 | Double tap or retry on poor network | Idempotency key prevents duplicates. | NFR-REL-002 |
| EC-06 | Same record edited on two devices | 409 conflict flow (W-11). | NFR-REL-003 |
| EC-07 | Journal body exceeds P-10 | Save blocked with remaining-character count; draft kept. | FR-JRN-001 |
| EC-08 | Expense amount 0, negative, or too many decimals | Rejected with message showing a valid example. | FR-FIN-001 |
| EC-09 | Delete category in use | Must pick replacement category. | FR-FIN-002 |
| EC-10 | Change currency with existing finance records | Refused with explanation. | FR-FIN-007 |
| EC-11 | Delete goal with linked habits and tasks | Links removed; habits and tasks kept. | FR-GOAL-004 |
| EC-12 | Habit schedule changed mid-week | Weekly targets for the current week use the new schedule from today; earlier days keep old schedule. | FR-HAB-004 |
| EC-13 | Sleep across midnight or overlapping sleep | Duration computed across dates; overlap rejected. | FR-PHY-002 |
| EC-14 | Reminder inside quiet hours | Held until quiet hours end; sent once. | FR-NOT-007 |
| EC-15 | Account deleted with export in progress | Export job cancelled; archive deleted. | FR-CORE-013, 014 |
| EC-16 | Export link opened after expiry or by another account | Expired → "link expired, request a new export". Other account → 404. | FR-CORE-013 |
| EC-17 | New email already used by another account | Generic "check your inbox" response; the other account's owner gets a notice; no enumeration. | FR-CORE-009, ACC-003 |
| EC-18 | Lost MFA device | Sign in with recovery code; each code works once. No other recovery path is defined (OQ-08). | FR-CORE-008 |
| EC-19 | Leap day and month length | Monthly budgets and reports use calendar months; 29 February handled. | FR-FIN-004, FR-RPT-001 |
| EC-20 | Connection lost while saving | Offline indicator shown; input kept in memory; no false success message. | OFF-002 |
| EC-21 | Restore from backup after deletions | Deletion ledger re-applied before serving traffic. | NFR-BAK-007 |
| EC-22 | Hidden module has reminders | Reminders suppressed while hidden; resume when shown. | FR-CORE-011 |
| EC-23 | Terms version changes | Member must accept before continuing; accepted version recorded. | FR-CORE-018 |

### 6.3 Data classification

| Class | Name | Examples | Handling |
|---|---|---|---|
| C0 | Public | Marketing pages, help content, prompt library, support resources | No restrictions. |
| C1 | Internal | Configuration, aggregate non-identifying metrics, deletion ledger | Staff only. No personal data. |
| C2 | Personal | Email, display name, profile settings, IP addresses, device and session metadata, push tokens, audit records | Encrypted in transit and at rest. May appear in security audit logs. Included in export. Operators see metadata only (M). |
| C3 | Sensitive personal | All member-created module content: journal entries, notes, reflections, gratitude, mood and emotion tags, sleep, water, activity, meals, routines, health records, habits, goals, tasks, events, learning, library, finance records, AI conversations | Encrypted in transit and at rest; application-level encryption for journal and notes per OQ-11. Never in logs, error reports, analytics, or notification text. No operator access. Included in export. |
| C4 | Secret | Password hashes, session and API tokens, MFA secrets, recovery codes, reset and verification tokens, service credentials | Never logged, never exported, never shown after creation (recovery codes shown once). |

Habits, goals, and tasks are classified C3 because their free text can reveal health, financial, or emotional information.

### 6.4 Retention and deletion

| ID | Data | Retention | Deletion trigger and method |
|---|---|---|---|
| DATA-001 | C3 module records | Life of account | Member deletes item → permanent delete in primary DB immediately. Account deletion → FR-CORE-014. Backups age out per P-23. |
| DATA-002 | Account and profile (C2) | Life of account | Account deletion within P-16. |
| DATA-003 | Unverified accounts | P-32 | Scheduled job deletes. |
| DATA-004 | Invitations | P-03 | Expired invitations deleted after 30 further days. |
| DATA-005 | Reset and verification tokens | P-02 / P-01 | Invalid after use or expiry; purged daily. |
| DATA-006 | Journal drafts | Until saved, discarded, or 30 days | Scheduled job deletes stale drafts. |
| DATA-007 | In-app notifications | P-18 | Scheduled job deletes. |
| DATA-008 | Export archives | P-15 | Deleted at expiry or on account deletion. |
| DATA-009 | Security audit records | P-20 | Deleted at expiry. After account deletion, records **MUST** keep only the pseudonymous account ID; email is removed. Whether IP addresses must be removed on deletion is OQ-10. |
| DATA-010 | Application logs | P-21 | Rotated and deleted. |
| DATA-011 | Error reports | P-22 | Provider retention setting. |
| DATA-012 | Backups | P-23 | Destroyed at expiry; ledger re-applied after restore (NFR-BAK-007). |
| DATA-013 | Push device tokens | Until device removed, token invalid, or sign-out on that device | Deleted on any of those events. |
| DATA-014 | Inactive accounts | Unresolved | OQ-24. No automatic deletion until decided. |

Each DATA row **MUST** have an automated purge job or provider setting and a test or configuration check proving it runs.

---

## 7. Offline, synchronization, and notification channels

### 7.1 Offline and synchronization

ARCH §13 Q3 (which data works offline and how conflicts resolve) is unresolved (OQ-03). This SRS defines only what is safe without that decision.

| ID | Requirement | Rel |
|---|---|---|
| OFF-001 | The client **MUST** detect loss of connectivity within P-39 and show a persistent offline indicator. | R1 |
| OFF-002 | While offline, actions that write data **MUST** be disabled or fail with an explicit message. Input in progress **MUST** stay in memory until saved or discarded by the member. Sensitive (C3) input **MUST NOT** be persisted to device storage until OQ-03 decides local storage rules. | R1 |
| OFF-003 | When connectivity returns, the client **MUST** remove the offline indicator and refresh stale data automatically. | R1 |
| OFF-004 | The PWA **SHOULD** cache the application shell (code, styles, icons) so it opens offline and shows an offline screen. The cache **MUST NOT** contain C2–C4 data. | R1 |
| OFF-005 | Every member record **MUST** use a UUID primary key (client-generatable), UTC `created_at` and `updated_at`, and an integer version, so offline sync can be added without schema redesign. | R1 |
| OFF-006 | Offline read caching, an offline write queue, and conflict resolution **COULD** be added after OQ-03 decides which modules, which storage (encrypted), and which conflict strategy apply. | Later |

Conflict strategy options for OQ-03 are listed there. Until decided, online multi-device conflicts use NFR-REL-003.

### 7.2 Notification channels

| Channel | R1 status | Decision |
|---|---|---|
| In-app notification centre | **MUST** (FR-NOT-001) | Resolved |
| Transactional email (account and security) | **MUST** (FR-NOT-004) | Resolved — required for verification and reset |
| Reminder email | Not specified | OQ-04 |
| Web push (PWA) | SHOULD, release per OQ-04 | OQ-04 |
| Mobile push (APNs, FCM) | SHOULD, with native apps (R3) | OQ-04 |
| SMS | Not planned | OQ-04 |

### 7.3 Notification categories and preferences

Default on/off per channel is pending OQ-04. The table shows which combinations are allowed.

| Category | In-app | Email | Push | Member can disable |
|---|---|---|---|---|
| Account and security | Yes | Yes | No | No (email); Yes (in-app) |
| Habit reminders | Yes | OQ-04 | Yes (when available) | Yes |
| Routine and task reminders (R2) | Yes | OQ-04 | Yes | Yes |
| Journal prompt reminder (R2) | Yes | OQ-04 | Yes | Yes (off by default, FR-NOT-008) |
| Weekly summary (R2) | Yes | OQ-04 | Yes | Yes (off by default, FR-NOT-008) |
| Export ready | Yes | Yes | No | No |

Preferences also include quiet hours (FR-NOT-003). All notification text follows FR-NOT-006.

---

## 8. Prioritization: MVP versus later releases

### 8.1 Basis

ARCH §11 orders development phases (core, self-care, planning, personal records, finance, insights). PITCH proposes a thinner launch slice that crosses several of those phases (Today, habits, mood, water, journal, basic expenses). This SRS proposes R1 as that cross-module slice because it is the smallest set that delivers OBJ-1 ("one organized place"). **The owner must confirm R1 scope (OQ-16).**

### 8.2 Release contents (proposed)

| Release | Contents |
|---|---|
| **R1 — MVP** (web + PWA) | Core platform (FR-CORE-001..014, 016, 018; 017 COULD); Today dashboard; water (FR-PHY-001); sleep (FR-PHY-002, SHOULD); mood (FR-EMO-001); gratitude (FR-EMO-002, SHOULD); support resources and no-diagnosis rule (FR-EMO-004, 005); habits (FR-HAB-001..006); journal (FR-JRN-001..003, 005, 006); expenses, categories, monthly summary, currency rule (FR-FIN-001, 002, 006, 007); in-app notifications, habit reminders, preferences, transactional email, notification privacy (FR-NOT-001..004, 006, 007); all R1 NFRs; OFF-001..005. |
| **R2** | Goals; tasks, planner, routines, calendar; exercise, self-care routines, meals; focus sessions, reflections; well-being activities (COULD); notes, search, attachments; income, budgets, savings; weekly report and trends; push notifications (per OQ-04); journal and weekly reminders; uploads. |
| **R3** | Personal development (skills, courses, library); learning sessions; Android and iOS apps via Capacitor; app lock; descriptive comparisons (FR-RPT-003). |
| **Later** | AI assistant (FR-AI, OQ-07); health records (OQ-14); health platform, wearable, and calendar integrations (OQ-26); CSV import; daily score (OQ-23); offline write and sync (OQ-03); sharing (OQ-05); billing (OQ-15). |

### 8.3 R1 exit criteria

R1 can ship only when all of the following are true:

1. Every R1 MUST requirement has passing verification as listed in Appendix A.
2. Every R1 SHOULD requirement is either passing or deferred by a recorded owner decision.
3. OQ items marked "Blocks R1" in `OPEN-QUESTIONS.md` are closed.
4. NFR-SEC-016 security review is complete.
5. Backup restore test (NFR-BAK-005) has passed once.
6. Accessibility audit (NFR-A11Y-001..003) is complete with no open AA failures.

---

## 9. Risks, dependencies, constraints, assumptions, owner decisions

### 9.1 Risks

| ID | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| RSK-01 | Scope too broad (13 module areas) delays launch | High | High | R1 slice (§8); COULD items dropped first; OQ-16. |
| RSK-02 | Breach of journal, wellness, or finance data | Medium | High | NFR-SEC, NFR-PRV, OWASP ASVS review, cross-account tests, encryption, audit logs. |
| RSK-03 | Health data triggers sector or special-category legal duties | Medium | High | Exclude health records until OQ-14 and OQ-10 close; legal review before R1. |
| RSK-04 | Users read wellness features as clinical advice, or use the app in crisis | Medium | High | FR-CORE-016, FR-EMO-004, FR-EMO-005; content review per release. |
| RSK-05 | PWA limits (iOS push, background timers) weaken reminders | High | Medium | In-app plus email baseline; native apps in R3; document limits (NFR-CMP-004). |
| RSK-06 | Offline sync complexity and data loss | Medium | High | Online-first R1 (OFF-001..005); sync only after OQ-03 and an ADR. |
| RSK-07 | Notification fatigue causes uninstalls | Medium | Medium | Opt-in, quiet hours, skip completed habits, off-by-default summaries. |
| RSK-08 | App store rejection (privacy labels, account deletion, health claims) | Medium | Medium | In-app deletion (FR-CORE-014); no medical claims; privacy notice (NFR-PRV-005). |
| RSK-09 | AI provider mishandles sensitive data | Medium | High | AI deferred; FR-AI-001..006 constraints; contract review. |
| RSK-10 | Time zone and DST defects corrupt streaks and reminders | High | Medium | NFR-L10N-002; EC-01..03 test suites. |
| RSK-11 | Application-level encryption blocks search, support, or AI | Medium | Medium | OQ-11 decision with ADR before journal build. |
| RSK-12 | Restored backup brings back deleted accounts | Low | High | Deletion ledger (NFR-BAK-007); restore test. |
| RSK-13 | No validated user research; features miss real needs | High | Medium | Personas are unvalidated (§1.6); OQ-15; early private beta. |

### 9.2 Dependencies

| ID | Dependency | Needed for | Decision |
|---|---|---|---|
| DEP-01 | Hosting provider and region | All environments | OQ-06 |
| DEP-02 | Transactional email provider | FR-NOT-004 | OQ-06 |
| DEP-03 | S3-compatible object storage | FR-CORE-013, 015 | OQ-06 |
| DEP-04 | Error monitoring (Sentry or equivalent) with scrubbing | NFR-PRV-003 | — |
| DEP-05 | Domain and TLS certificates | NFR-SEC-001 | OQ-06 |
| DEP-06 | Web push (VAPID), APNs, FCM | FR-NOT-005 | OQ-04 |
| DEP-07 | Apple and Google developer accounts | R3 native apps | OQ-25 |
| DEP-08 | Breached-password service (optional) | NFR-SEC-003 | OQ-27 |
| DEP-09 | Legal review of privacy notice and terms | NFR-PRV-005, 007 | OQ-10 |
| DEP-10 | Approved wellness content (prompts, activities, support resources) | FR-JRN-002, FR-EMO-003, 004 | OQ-13 |
| DEP-11 | AI provider | FR-AI | OQ-07 |

### 9.3 Constraints

| ID | Constraint | Source |
|---|---|---|
| CON-01 | Stack per ARCH §2 (React, TypeScript, Vite, Tailwind, shadcn/ui, Laravel, Sanctum, PostgreSQL, Redis, Capacitor). | ARCH, CTX |
| CON-02 | Modular monolith; no microservices without evidence. | CTX principle 1 |
| CON-03 | REST API under `/api/v1`, documented in OpenAPI. | ARCH §9 |
| CON-04 | PostgreSQL is the source of truth; Redis is auxiliary. | CTX principle 3 |
| CON-05 | Wellness features are tracking tools, not diagnosis or treatment. | CTX, ARCH §8 |
| CON-06 | Owner-only access to records. | CTX, ARCH §8 |
| CON-07 | Budget, team size, and deadlines are not defined. | OQ-06, OQ-15 |

### 9.4 Assumptions

See §1.7 (A-01 to A-12).

### 9.5 Unresolved owner decisions

All open decisions are in `OPEN-QUESTIONS.md` (OQ-01 to OQ-28), each with the requirements it affects, options, an analyst recommendation, and whether it blocks R1.

---

## Appendix A — Traceability matrix

Columns: requirement, priority, release, source, verifying user stories, verification method.
Verification codes: **U** unit test, **F** backend feature (API) test, **C** frontend component test, **E** end-to-end (Playwright), **M** manual test, **R** review or audit, **O** operational check (configuration, monitoring, runbook).

### A.1 Functional requirements

| Req | Pri | Rel | Source | Stories | Verify |
|---|---|---|---|---|---|
| ACC-001 | MUST | R1 | CTX | US-140 | F, R |
| ACC-002 | MUST | R1 | CTX, ARCH §8 | US-140 | F |
| ACC-003 | MUST | R1 | PROP | US-001, US-010 | F |
| ACC-004 | MUST | R1 | PROP | US-001, US-002, US-015 | U, F |
| FR-CORE-001 | MUST | R1 | ARCH §4, §9 | US-001, US-002 | F, E |
| FR-CORE-002 | MUST | R1 | ARCH §13 | US-003 | F |
| FR-CORE-003 | MUST | R1 | ARCH §9 | US-004 | F, E |
| FR-CORE-004 | MUST | R1 | ARCH §8 | US-005 | F |
| FR-CORE-005 | MUST | R1 | ARCH §8 | US-006 | F, E |
| FR-CORE-006 | MUST | R1 | ARCH §8 | US-007 | F |
| FR-CORE-007 | SHOULD | R1 | PROP | US-008 | F, C |
| FR-CORE-008 | SHOULD | R1 | PROP | US-009 | F, E |
| FR-CORE-009 | MUST | R1 | ARCH §4 | US-010 | F, C |
| FR-CORE-010 | MUST | R1 | ARCH §4 | US-011 | F, C |
| FR-CORE-011 | SHOULD | R1 | PROP | US-012 | F, E |
| FR-CORE-012 | MUST | R1 | PITCH, PROTO | US-013 | F, C, E |
| FR-CORE-013 | MUST | R1 | ARCH §8 | US-014 | F, E |
| FR-CORE-014 | MUST | R1 | ARCH §8 | US-015 | F, E |
| FR-CORE-015 | SHOULD | R2 | ARCH §4 | US-087 | F |
| FR-CORE-016 | MUST | R1 | ARCH §8, CTX | US-016 | C, R |
| FR-CORE-017 | COULD | R1 | PROP | US-012 | C |
| FR-CORE-018 | MUST | R1 | PROP | US-001 | F |
| FR-PHY-001 | MUST | R1 | ARCH §4, PROTO | US-020, US-021 | F, C |
| FR-PHY-002 | SHOULD | R1 | ARCH §4 | US-022 | U, F |
| FR-PHY-003 | SHOULD | R2 | ARCH §4 | US-023 | F |
| FR-PHY-004 | SHOULD | R2 | ARCH §4 | US-024 | F, C |
| FR-PHY-005 | COULD | R2 | ARCH §4 | US-025 | F |
| FR-PHY-006 | COULD | Later | ARCH §4 | — (blocked OQ-14) | — |
| FR-PHY-007 | COULD | Later | ARCH §1 | — (blocked OQ-26) | — |
| FR-MEN-001 | SHOULD | R2 | ARCH §4 | US-030 | F, C |
| FR-MEN-002 | SHOULD | R2 | ARCH §4 | US-031 | F |
| FR-MEN-003 | SHOULD | R3 | ARCH §4 | US-032 | F |
| FR-EMO-001 | MUST | R1 | ARCH §4, §9, PROTO | US-040, US-041 | F, C, E |
| FR-EMO-002 | SHOULD | R1 | ARCH §4 | US-042 | F |
| FR-EMO-003 | COULD | R2 | ARCH §4 | US-043 | F |
| FR-EMO-004 | MUST | R1 | CTX, ARCH §8 | US-016 | E, R |
| FR-EMO-005 | MUST | R1 | CTX, ARCH §8 | US-016, US-120 | R |
| FR-HAB-001 | MUST | R1 | ARCH §4, §9 | US-050 | F, C |
| FR-HAB-002 | MUST | R1 | ARCH §9, PROTO | US-051, US-052 | U, F, E |
| FR-HAB-003 | MUST | R1 | ARCH §4 | US-053 | U |
| FR-HAB-004 | MUST | R1 | PROP | US-054 | U, F |
| FR-HAB-005 | MUST | R1 | PROP | US-055 | F |
| FR-HAB-006 | SHOULD | R1 | PROP | US-056 | F, C |
| FR-HAB-007 | COULD | R2 | PROP | US-050 | C |
| FR-GOAL-001 | MUST | R2 | ARCH §4, §9 | US-060 | F |
| FR-GOAL-002 | MUST | R2 | ARCH §4 | US-060 | U |
| FR-GOAL-003 | SHOULD | R2 | PROP | US-061 | F |
| FR-GOAL-004 | MUST | R2 | PROP | US-062 | F |
| FR-PLAN-001 | MUST | R2 | ARCH §4 | US-070 | F, C |
| FR-PLAN-002 | MUST | R2 | ARCH §4 | US-071 | F, E |
| FR-PLAN-003 | SHOULD | R2 | ARCH §4, PROTO | US-072 | U, F |
| FR-PLAN-004 | SHOULD | R2 | ARCH §4 | US-073 | U, F, C |
| FR-PLAN-005 | COULD | R2 | PROP | US-070 | U |
| FR-PLAN-006 | COULD | Later | ARCH §1 | — (blocked OQ-26) | — |
| FR-JRN-001 | MUST | R1 | ARCH §4, §9 | US-080 | F, E |
| FR-JRN-002 | SHOULD | R1 | PROTO | US-081 | C |
| FR-JRN-003 | MUST | R1 | ARCH §9 | US-082 | F |
| FR-JRN-004 | SHOULD | R2 | PROP | US-083 | F |
| FR-JRN-005 | MUST | R1 | PROP | US-084 | F, E |
| FR-JRN-006 | SHOULD | R1 | PROP | US-085 | F, C |
| FR-JRN-007 | SHOULD | R2 | ARCH §4 | US-086 | F |
| FR-JRN-008 | COULD | R2 | ARCH §4 | US-087 | F |
| FR-JRN-009 | SHOULD | R3 | PROP | US-088 | M |
| FR-DEV-001 | SHOULD | R3 | ARCH §4 | US-090 | F |
| FR-DEV-002 | SHOULD | R3 | ARCH §4 | US-091 | F |
| FR-DEV-003 | SHOULD | R3 | ARCH §4 | US-092 | F |
| FR-FIN-001 | MUST | R1 | ARCH §4, §9, PROTO | US-100 | U, F, E |
| FR-FIN-002 | MUST | R1 | PROP | US-101 | F |
| FR-FIN-003 | SHOULD | R2 | ARCH §4 | US-103 | F |
| FR-FIN-004 | SHOULD | R2 | ARCH §4 | US-104 | U, F |
| FR-FIN-005 | SHOULD | R2 | ARCH §4 | US-105 | U, F |
| FR-FIN-006 | MUST | R1 | ARCH §4 | US-102 | U, F |
| FR-FIN-007 | MUST | R1 | PROP | US-102 | F |
| FR-FIN-008 | COULD | Later | PROP | — | — |
| FR-NOT-001 | MUST | R1 | ARCH §4 | US-110 | F, C |
| FR-NOT-002 | MUST | R1 | ARCH §2 | US-111 | U, F |
| FR-NOT-003 | MUST | R1 | ARCH §13 | US-112 | F, C |
| FR-NOT-004 | MUST | R1 | ARCH §8 | US-113 | F |
| FR-NOT-005 | SHOULD | R2 | ARCH §2, §13 | US-114 | M, E |
| FR-NOT-006 | MUST | R1 | CTX | US-111, US-114 | U, R |
| FR-NOT-007 | MUST | R1 | PROP | US-111 | U, F, O |
| FR-NOT-008 | SHOULD | R2 | PROP | US-112 | F |
| FR-RPT-001 | MUST | R2 | ARCH §4 | US-120 | U, F |
| FR-RPT-002 | SHOULD | R2 | ARCH §4 | US-121 | C |
| FR-RPT-003 | COULD | R3 | PITCH | US-121 | R |
| FR-RPT-004 | COULD | Later | PROTO | — (blocked OQ-23) | — |
| FR-AI-001 | COULD | Later | ARCH §1, §4 | US-130 | F, E |
| FR-AI-002 | MUST (if built) | Later | CTX | US-130 | F |
| FR-AI-003 | MUST (if built) | Later | CTX | US-130 | F |
| FR-AI-004 | MUST (if built) | Later | CTX, ARCH §8 | US-131 | R, M |
| FR-AI-005 | COULD | Later | PITCH | US-131 | F |
| FR-AI-006 | MUST (if built) | Later | ARCH §8 | US-132 | F |
| OFF-001 | MUST | R1 | ARCH §13 | US-141 | C, E |
| OFF-002 | MUST | R1 | CTX | US-141 | C, E |
| OFF-003 | MUST | R1 | PROP | US-141 | C |
| OFF-004 | SHOULD | R1 | ARCH §2 | US-141 | E |
| OFF-005 | MUST | R1 | PROP | US-142 | R, F |
| OFF-006 | COULD | Later | ARCH §13 | — (blocked OQ-03) | — |

### A.2 Non-functional requirements

| Req | Pri | Rel | Source | Stories | Verify |
|---|---|---|---|---|---|
| NFR-SEC-001 | MUST | R1 | ARCH §8 | US-140 | O |
| NFR-SEC-002 | MUST | R1 | ARCH §8 | US-001 | U, R |
| NFR-SEC-003 | MUST | R1 | ARCH §8 | US-001, US-007 | F |
| NFR-SEC-004 | MUST | R1 | ARCH §8 | US-004 | F |
| NFR-SEC-005 | MUST | R1 | CTX, ARCH §8 | US-140 | F |
| NFR-SEC-006 | MUST | R1 | ARCH §2 | US-004, US-005 | F, R |
| NFR-SEC-007 | MUST | R1 | ARCH §8 | US-140 | F |
| NFR-SEC-008 | MUST | R1 | CTX, ARCH §8 | US-080, US-140 | F |
| NFR-SEC-009 | MUST | R1 | ARCH §8 | US-140 | F, O |
| NFR-SEC-010 | MUST | R1 | ARCH §8 | — | O |
| NFR-SEC-011 | MUST | R1 | PROP | — | O |
| NFR-SEC-012 | MUST | R1 | ARCH §8 | US-008, US-014, US-015 | F |
| NFR-SEC-013 | MUST | R1 | ARCH §8 | — | O |
| NFR-SEC-014 | SHOULD | R1 | PROP | US-083 | R (OQ-11) |
| NFR-SEC-015 | MUST | R2 | ARCH §8 | US-087 | F |
| NFR-SEC-016 | MUST | R1 | ARCH §11 | — | R |
| NFR-PRV-001 | MUST | R1 | CTX, ARCH §8 | — | R |
| NFR-PRV-002 | MUST | R1 | CTX | — | R |
| NFR-PRV-003 | MUST | R1 | CTX, ARCH §8 | US-145 | F, O |
| NFR-PRV-004 | MUST | R1 | CTX | US-140 | R, O |
| NFR-PRV-005 | MUST | R1 | PROP | US-001 | R |
| NFR-PRV-006 | MUST | R1 | ARCH §8 | US-014, US-015 | F, E |
| NFR-PRV-007 | MUST | R1 | ARCH §13 | — | R (OQ-10) |
| NFR-PRV-008 | MUST | R1 | CTX | — | O |
| NFR-A11Y-001 | MUST | R1 | ARCH §5, CTX | US-144 | R, M |
| NFR-A11Y-002 | MUST | R1 | CTX | US-144 | E, M |
| NFR-A11Y-003 | MUST | R1 | CTX | US-144 | M |
| NFR-A11Y-004 | MUST | R2 | CTX | US-121 | C |
| NFR-A11Y-005 | MUST | R1 | CTX | US-144 | C, M |
| NFR-A11Y-006 | MUST | R1 | CTX | US-144 | E |
| NFR-A11Y-007 | MUST | R1 | PROP | US-144 | E |
| NFR-A11Y-008 | MUST | R1 | PROP | US-144 | R |
| NFR-PERF-001 | MUST | R1 | PROP | — | O (load test) |
| NFR-PERF-002 | MUST | R1 | PROP | US-013 | O (Lighthouse CI) |
| NFR-PERF-003 | MUST | R1 | PROP | — | O (bundle check) |
| NFR-PERF-004 | MUST | R1 | ARCH §9 | US-082 | F |
| NFR-PERF-005 | MUST | R2 | PROP | US-120 | F, O |
| NFR-REL-001 | MUST | R1 | PROP | — | O |
| NFR-REL-002 | MUST | R1 | PROP | US-143 | F |
| NFR-REL-003 | MUST | R1 | PROP | US-142 | F, E |
| NFR-REL-004 | MUST | R1 | ARCH §6 | US-111 | F |
| NFR-REL-005 | MUST | R1 | ARCH §10 | — | O |
| NFR-REL-006 | SHOULD | R1 | CTX | — | M (failure drill) |
| NFR-REL-007 | MUST | R1 | ARCH §9, CTX | US-143 | F |
| NFR-REL-008 | SHOULD | R1 | PROP | — | R |
| NFR-MNT-001 | MUST | R1 | CTX | — | O (CI) |
| NFR-MNT-002 | MUST | R1 | ARCH §10 | — | O (CI) |
| NFR-MNT-003 | MUST | R1 | ARCH §10 | — | O (CI) |
| NFR-MNT-004 | MUST | R1 | ARCH §9 | — | O (CI) |
| NFR-MNT-005 | MUST | R1 | ARCH §6, CTX | — | R |
| NFR-MNT-006 | MUST | R1 | ARCH §13, CTX | — | R |
| NFR-MNT-007 | MUST | R1 | PROP | — | O (CI) |
| NFR-BAK-001 | MUST | R1 | ARCH §8 | — | O |
| NFR-BAK-002 | MUST | R1 | ARCH §8 | — | O |
| NFR-BAK-003 | MUST | R1 | ARCH §8 | — | O |
| NFR-BAK-004 | MUST | R1 | ARCH §10 | — | O (drill) |
| NFR-BAK-005 | MUST | R1 | ARCH §8 | — | O (drill) |
| NFR-BAK-006 | MUST | R2 | ARCH §8 | — | O |
| NFR-BAK-007 | MUST | R1 | PROP | US-015 | F, O |
| NFR-CMP-001 | MUST | R1 | ARCH §1 | — | E (browser matrix) |
| NFR-CMP-002 | MUST | R1 | ARCH §1 | US-144 | E |
| NFR-CMP-003 | MUST | R3 | ARCH §1 | — | M |
| NFR-CMP-004 | SHOULD | R1 | ARCH §1, §2 | US-114 | M |
| NFR-L10N-001 | SHOULD | R1 | PROP | — | R |
| NFR-L10N-002 | MUST | R1 | PROP | US-010, US-111 | U, F |

### A.3 Data retention

| Req | Pri | Rel | Source | Stories | Verify |
|---|---|---|---|---|---|
| DATA-001 | MUST | R1 | ARCH §8 | US-084, US-015 | F |
| DATA-002 | MUST | R1 | ARCH §8 | US-015 | F |
| DATA-003 | MUST | R1 | PROP | US-002 | F |
| DATA-004 | MUST | R1 | PROP | US-003 | F |
| DATA-005 | MUST | R1 | ARCH §8 | US-006 | F |
| DATA-006 | MUST | R1 | PROP | US-085 | F |
| DATA-007 | MUST | R1 | PROP | US-110 | F |
| DATA-008 | MUST | R1 | ARCH §8 | US-014 | F |
| DATA-009 | MUST | R1 | ARCH §8 | US-015 | F |
| DATA-010 | MUST | R1 | ARCH §8 | — | O |
| DATA-011 | MUST | R1 | ARCH §8 | — | O |
| DATA-012 | MUST | R1 | ARCH §8 | — | O |
| DATA-013 | MUST | R1 | PROP | US-114 | F |
| DATA-014 | — | Later | ARCH §8 | — (blocked OQ-24) | — |

### A.4 Coverage summary

- Every FR, OFF, and DATA requirement either maps to at least one user story or is marked blocked by an open question.
- NFRs without a story are verified by operational checks (O) or review (R); they are not user-visible behavior.
- Every user story in `USER-STORIES.md` lists the requirement IDs it verifies.

---

## Appendix B — Glossary

| Term | Meaning |
|---|---|
| Member | A signed-in account owner. |
| Operator | A person who runs the service (role pending OQ-08). |
| Local date | Calendar date in the member's configured time zone. |
| Backfill | Logging an entry for a past local date. |
| Streak | Consecutive scheduled days on which a habit was completed. |
| Routine block | A recurring time range in the day (for example "Deep work 09:00–12:00"). |
| Quiet hours | A daily local time range in which reminders are held. |
| C0–C4 | Data classes in §6.3. |
| Idempotency key | Client-generated unique value that makes a retried create request safe. |
| RPO / RTO | Maximum tolerated data loss / maximum time to restore service. |

## Appendix C — Proposed ADR topics for Phase 02

These follow from this SRS and need ADRs before implementation. They are listed, not decided.

1. Record identity and concurrency: UUIDs, version column, idempotency keys (OFF-005, NFR-REL-002, NFR-REL-003).
2. Web authentication mode: Sanctum SPA cookies for web, tokens for Capacitor (NFR-SEC-006).
3. Application-level encryption for journal and notes (NFR-SEC-014, OQ-11).
4. Time zone and local-date model (NFR-L10N-002, EC-01..03).
5. Reminder scheduling design (FR-NOT-002, FR-NOT-007, NFR-REL-006).
6. Deletion pipeline and deletion ledger (FR-CORE-014, NFR-BAK-007).
7. Module boundary enforcement tooling (NFR-MNT-001).

## Change log

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-01 | First draft from ARCH v1.0, CTX, PITCH, PROTO. |
| 1.0 | 2026-12-01 | Approved by owner as baseline for Phase 02. No content change. Open questions unchanged. |
