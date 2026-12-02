# Life OS — Data Dictionary

| Field | Value |
|---|---|
| Phase | 03 — Data design |
| Version | 1.0 (draft for owner review) |
| Date | 2026-12-01 |
| Companion | `ERD.md` (types, constraints, indexes, conventions) |

---

## 1. Sensitivity classes

From SRS §6.3.

| Class | Name | Handling summary |
|---|---|---|
| C0 | Public | Shared content; no restrictions |
| C1 | Internal | System data with no personal data |
| C2 | Personal | Identifies a person or device; encrypted in transit and at rest; may appear in audit records; included in export |
| C3 | Sensitive personal | Member-created content; never in logs, monitoring, queues, cache, notification text, or device storage; no operator access; included in export |
| C4 | Secret | Credentials and tokens; never logged, never exported, never displayed after creation |

**Column rule:** a column has its table's class unless its row in this dictionary states another class. Keys (`id`, `owner_id`) are C2 (pseudonymous identifiers linked to a person).

## 2. Standard columns

Not repeated in table entries below.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `id` | `uuid` | No | Primary key, UUIDv7 from the application | C2 |
| `owner_id` | `uuid` | No | Owning account (`users.id`); drives owner scope and cascade deletion | C2 |
| `version` | `integer` | No | Optimistic-lock counter, starts at 1 (ADR-0005) | C1 |
| `created_at` | `timestamptz` | No | Row creation instant (UTC) | C2 |
| `updated_at` | `timestamptz` | No | Last update instant (UTC), set by the application | C2 |
| `local_date` | `date` | No | Member's calendar date at action time (ADR-0006) | C3 |
| `archived_at` | `timestamptz` | Yes | Set when hidden but kept; NULL = active | C3 |
| `position` | `integer` | No | Member-chosen display order (0-based) | C1 |

---

## 3. Table summary

"Owner" = has `owner_id` and owner scope. Retention codes refer to SRS §6.4 and ERD §7.

| Table | Domain | Rel | Class | Owner | Purpose | Retention |
|---|---|---|---|---|---|---|
| `migrations` | Framework | R1 | C1 | No | Applied migration batches | Permanent |
| `cache` | Framework | R1 | C1 | No | Database cache store (rate-limit fallback) | Expiration |
| `cache_locks` | Framework | R1 | C1 | No | Cache locks | Expiration |
| `failed_jobs` | Framework | R1 | C1 | No | Failed background jobs | 30 days (DB-03) |
| `outbox_jobs` | Notifications/platform | R1 | C1 | No | Jobs waiting for Redis | Until dispatched |
| `users` | Identity | R1 | C2/C4 | Root | Account, credentials, profile, preferences | DATA-002, DATA-003 |
| `sessions` | Identity | R1 | C4 | Via `user_id` | Web sessions | Session GC |
| `personal_access_tokens` | Identity | R3 | C4 | Via `tokenable_id` | Native device tokens | Until revoked/expired |
| `password_reset_tokens` | Identity | R1 | C4 | No (email key) | Reset tokens | DATA-005 |
| `invitations` | Identity | R1 | C2/C4 | No | Invite-only registration | DATA-004 |
| `consents` | Identity | R1 | C2 | Yes | Accepted terms and privacy versions | Life of account |
| `user_module_settings` | Identity | R1 | C2 | Yes | Hidden/visible areas | Life of account |
| `security_events` | Audit | R1 | C2 | Pseudonymous | Security audit trail | DATA-009 |
| `notifications` | Notifications | R1 | C2 | Yes | In-app inbox | DATA-007 |
| `notification_preferences` | Notifications | R1 | C2 | Yes | Category × channel switches | Life of account |
| `notification_settings` | Notifications | R1 | C2 | Yes | Quiet hours | Life of account |
| `reminder_rules` | Notifications | R1 | C3 | Yes | When to remind about what | Life of source |
| `reminder_deliveries` | Notifications | R1 | C2 | Yes | Each reminder occurrence and outcome | 90 days (DB-03) |
| `push_devices` | Notifications | R2 | C2 | Yes | Push endpoints/tokens | DATA-013 |
| `file_objects` | Files | R2 | C3 | Yes | Metadata of stored images | With referencing record |
| `water_goals` | PhysicalCare | R1 | C3 | Yes | Daily water goal over time | DATA-001 |
| `water_entries` | PhysicalCare | R1 | C3 | Yes | Water intake | DATA-001 |
| `sleep_logs` | PhysicalCare | R1 | C3 | Yes | Sleep periods and quality | DATA-001 |
| `activity_types` | PhysicalCare | R2 | C3 | Yes | Custom activity types | DATA-001 |
| `activities` | PhysicalCare | R2 | C3 | Yes | Exercise log | DATA-001 |
| `care_routines` | PhysicalCare | R2 | C3 | Yes | Self-care routines | DATA-001 |
| `care_routine_steps` | PhysicalCare | R2 | C3 | Yes | Steps of a routine | DATA-001 |
| `care_routine_checks` | PhysicalCare | R2 | C3 | Yes | Step done on a date | DATA-001 |
| `meals` | PhysicalCare | R2 | C3 | Yes | Meal notes | DATA-001 |
| `focus_sessions` | MentalCare | R2 | C3 | Yes | Focus timer sessions | DATA-001 |
| `mood_checkins` | EmotionalCare | R1 | C3 | Yes | Mood check-ins | DATA-001 |
| `emotion_tags` | EmotionalCare | R1 | C3 | Yes | Custom emotion tags | DATA-001 |
| `mood_checkin_tags` | EmotionalCare | R1 | C3 | Yes | Tags on a check-in | DATA-001 |
| `wellbeing_activities` | EmotionalCare | R2 | C0 | No | Approved activity content | Deactivate only |
| `wellbeing_completions` | EmotionalCare | R2 | C3 | Yes | Completed activities | DATA-001 |
| `habits` | Habits | R1 | C3 | Yes | Habit definitions | DATA-001 |
| `habit_schedules` | Habits | R1 | C3 | Yes | Schedule versions | DATA-001 |
| `habit_completions` | Habits | R1 | C3 | Yes | Completion per date | DATA-001 |
| `habit_skips` | Habits | R1 | C3 | Yes | Neutral skipped day (ADR-0018) | DATA-001 |
| `journal_prompts` | Journal | R1 | C0 | No | Approved prompts | Deactivate only |
| `journal_entries` | Journal | R1 | C3 | Yes | Journal, gratitude, reflections | DATA-001 |
| `journal_drafts` | Journal | R1 | C3 | Yes | Autosaved drafts | DATA-006 |
| `journal_tags` | Journal | R1 | C3 | Yes | Tags for entries and notes | DATA-001 |
| `journal_entry_tags` | Journal | R1 | C3 | Yes | Entry ↔ tag | DATA-001 |
| `notes` | Journal | R2 | C3 | Yes | Undated notes | DATA-001 |
| `reflection_templates` | Journal | R2 | C3 | Yes | Member-made reflection questions (ADR-0020) | DATA-001 |
| `note_tags` | Journal | R2 | C3 | Yes | Note ↔ tag | DATA-001 |
| `journal_entry_attachments` | Journal | R2 | C3 | Yes | Entry ↔ image | DATA-001 |
| `skills` | PersonalDevelopment | R3 | C3 | Yes | Skills and levels | DATA-001 |
| `courses` | PersonalDevelopment | R3 | C3 | Yes | Courses and progress | DATA-001 |
| `library_items` | PersonalDevelopment | R3 | C3 | Yes | Reading/media list | DATA-001 |
| `learning_sessions` | PersonalDevelopment | R3 | C3 | Yes | Time spent learning | DATA-001 |
| `tasks` | Planner | R2 | C3 | Yes | Tasks | DATA-001 |
| `routine_blocks` | Planner | R2 | C3 | Yes | Recurring time blocks | DATA-001 |
| `events` | Planner | R2 | C3 | Yes | Calendar events | DATA-001 |
| `event_exceptions` | Planner | R2 | C3 | Yes | Changed/cancelled occurrences | DATA-001 |
| `goals` | Goals | R2 | C3 | Yes | Goals | DATA-001 |
| `goal_milestones` | Goals | R2 | C3 | Yes | Milestones | DATA-001 |
| `goal_links` | Goals | R2 | C3 | Yes | Goal ↔ habit/task | DATA-001 |
| `finance_categories` | Finance | R1 | C3 | Yes | Expense and income categories | DATA-001 |
| `expenses` | Finance | R1 | C3 | Yes | Expenses | DATA-001 |
| `incomes` | Finance | R2 | C3 | Yes | Income | DATA-001 |
| `budgets` | Finance | R2 | C3 | Yes | Monthly budgets | DATA-001 |
| `savings_goals` | Finance | R2 | C3 | Yes | Savings targets | DATA-001 |
| `savings_contributions` | Finance | R2 | C3 | Yes | Contributions | DATA-001 |
| `data_exports` | Privacy | R1 | C2 | Yes | Export requests and archive pointers | DATA-008 |
| `account_deletions` | Privacy | R1 | C2 | Yes | Deletion requests | Until account deleted |
| `deletion_ledger` | Privacy | R1 | C1 | Pseudonymous | Deleted account IDs for restore safety | DB-04 |
| `idempotency_keys` | Platform | R1 | C3 | Yes | Replay protection with stored responses | P-35 |
| `ai_consents` | Assistant | Later | C2 | Yes | AI opt-in and categories | Until revoked/account deleted |
| `ai_conversations` | Assistant | Later | C3 | Yes | AI conversation headers | Member-deletable |
| `ai_messages` | Assistant | Later | C3 | Yes | AI messages | Member-deletable |

---

## 4. Table entries

### 4.1 Framework and platform

#### `migrations` — C1
Purpose: record which migrations ran. Framework-managed.

#### `cache`, `cache_locks` — C1
Purpose: database cache store used only as the rate-limiter fallback during Redis outages (ADR-0010).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `key` | `varchar(255)` | No | Hashed limiter key (hash of email + IP), never raw values | C1 |
| `value` | `text` | No | Counter value | C1 |
| `owner` (locks) | `varchar(255)` | No | Lock owner token | C1 |
| `expiration` | `integer` | No | Unix seconds | C1 |

#### `failed_jobs` — C1
Purpose: failed queue jobs for alerting and retry (NFR-REL-004).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `uuid` | `uuid` | No | Job UUID | C1 |
| `connection`, `queue` | `text` | No | Queue connection and name | C1 |
| `payload` | `text` | No | Serialized job with identifiers only | C2 |
| `exception` | `text` | No | Sanitized exception class and message (no SQL bindings) | C1 |
| `failed_at` | `timestamptz` | No | Failure time | C1 |

#### `outbox_jobs` — C1
Purpose: buffer job dispatches while Redis is unavailable (ADR-0009).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `job_class` | `text` | No | Job class name | C1 |
| `queue` | `text` | No | Target queue | C1 |
| `payload` | `jsonb` | No | Constructor identifiers only | C2 |
| `available_at` | `timestamptz` | No | Earliest dispatch time | C1 |
| `attempts` | `smallint` | No | Dispatch attempts | C1 |

#### `idempotency_keys` — C3
Purpose: make create requests safe to retry (NFR-REL-002, ADR-0005). Sources: NFR-REL-002, US-143.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `key` | `text` | No | Client-generated key (8–255 chars); PK with `owner_id` | C1 |
| `request_hash` | `char(64)` | No | SHA-256 of method, path, body | C1 |
| `status` | `text` | No | `processing` or `done` | C1 |
| `response_code` | `smallint` | Yes | Stored HTTP status | C1 |
| `response_body` | `jsonb` | Yes | Stored response, may contain member content | C3 |

### 4.2 Identity

#### `users` — C2 (with C4 columns)
Purpose: one row per account: identity, credentials, profile, preferences, state. Sources: FR-CORE-001..010, ACC-001..004.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `email` | `text` | No | Sign-in email, unique case-insensitively | C2 |
| `email_verified_at` | `timestamptz` | Yes | Verification time; NULL = unverified | C2 |
| `password` | `text` | No | Password hash | C4 |
| `two_factor_secret` | `text` | Yes | Encrypted TOTP secret | C4 |
| `two_factor_recovery_codes` | `jsonb` | Yes | SHA-256 hashes of unused recovery codes (ADR-0017) | C4 |
| `two_factor_confirmed_at` | `timestamptz` | Yes | MFA confirmed time | C2 |
| `display_name` | `text` | No | Name shown in the app (1–80) | C2 |
| `state` | `text` | No | `pending_verification`, `active`, `pending_deletion`, `disabled` | C2 |
| `time_zone` | `text` | No | IANA zone for local dates and reminders | C2 |
| `locale` | `text` | No | Formatting locale (`en`, `en-US`) | C2 |
| `currency` | `char(3)` | No | Account currency (ISO 4217); locked while finance rows exist | C2 |
| `week_start` | `smallint` | No | First day of week, ISO 1–7 | C2 |
| `theme` | `text` | No | `light`, `dark`, `system` | C2 |
| `units` | `text` | No | `metric`, `imperial` | C2 |
| `show_streaks` | `boolean` | No | Show habit streak numbers (ADR-0018); rates always shown | C2 |
| `is_operator` | `boolean` | No | Operator role flag (pending OQ-08); never mass-assignable | C2 |
| `password_changed_at` | `timestamptz` | Yes | Last password change | C2 |
| `last_sign_in_at` | `timestamptz` | Yes | Last successful sign-in (derived; ERD §1.7) | C2 |

#### `sessions` — C4
Purpose: server-side web sessions (database driver, ADR-0003).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `id` | `varchar(255)` | No | SHA-256 hash of the session ID (ADR-0017) | C4 |
| `user_id` | `uuid` | Yes | Signed-in account; NULL before sign-in | C2 |
| `ip_address` | `varchar(45)` | Yes | Client IP for the sessions list | C2 |
| `user_agent` | `text` | Yes | Device description source | C2 |
| `payload` | `text` | No | Encrypted session state (auth, CSRF); no member content | C4 |
| `last_activity` | `integer` | No | Unix seconds of last request | C2 |

#### `personal_access_tokens` — C4
Purpose: one revocable token per native device (R3). Sources: ADR-0003, FR-CORE-007.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `tokenable_type`, `tokenable_id` | `text`, `uuid` | No | Always `user` + `users.id` | C2 |
| `name` | `text` | No | Device description shown in Sessions | C2 |
| `token` | `char(64)` | No | SHA-256 of the token secret | C4 |
| `abilities` | `text` | Yes | Token scopes | C1 |
| `last_used_at`, `expires_at` | `timestamptz` | Yes | Usage and expiry | C2 |

#### `password_reset_tokens` — C4
Purpose: pending password resets (FR-CORE-005).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `email` | `text` | No | Lower-cased email (PK) | C2 |
| `token` | `text` | No | Hashed reset token | C4 |
| `created_at` | `timestamptz` | No | Creation time; valid for P-02 | C2 |

#### `invitations` — C2 (token C4)
Purpose: invite-only registration (FR-CORE-002).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `email` | `text` | No | Invited address | C2 |
| `token_hash` | `char(64)` | No | SHA-256 of the invitation token | C4 |
| `invited_by` | `uuid` | Yes | Inviting operator or member | C2 |
| `expires_at` | `timestamptz` | No | Expiry (P-03) | C2 |
| `used_at`, `used_by` | `timestamptz`, `uuid` | Yes | Redemption time and account | C2 |

#### `consents` — C2
Purpose: evidence of accepted terms and privacy notice versions (FR-CORE-018).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `document` | `text` | No | `terms` or `privacy` | C1 |
| `document_version` | `text` | No | Version accepted | C1 |
| `accepted_at` | `timestamptz` | No | Acceptance time | C2 |

#### `user_module_settings` — C2
Purpose: which areas the member shows (FR-CORE-011). Absence of a row means visible.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `module` | `text` | No | Area code | C1 |
| `is_visible` | `boolean` | No | Shown in navigation, Today, reminders, reports | C2 |

### 4.3 Audit

#### `security_events` — C2
Purpose: append-only security audit trail (NFR-SEC-012). Pseudonymous after account deletion.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `account_id` | `uuid` | Yes | Account concerned; NULL for unknown-email sign-in failures; no FK | C2 |
| `actor` | `text` | No | `member`, `operator`, `system` | C1 |
| `event_type` | `text` | No | Event code (ERD §5.3) | C1 |
| `occurred_at` | `timestamptz` | No | Event time | C2 |
| `ip_address` | `inet` | Yes | Client IP | C2 |
| `user_agent` | `text` | Yes | Client user agent (≤ 512) | C2 |
| `metadata` | `jsonb` | No | Identifiers only (export ID, hashed session ID) | C2 |

### 4.4 Notifications

#### `notifications` — C2
Purpose: in-app inbox (FR-NOT-001). Content is a message key, never member content.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `category` | `text` | No | Notification category | C1 |
| `message_key` | `text` | No | Key of generic, localized text | C1 |
| `data` | `jsonb` | No | Link targets (record IDs) | C2 |
| `read_at` | `timestamptz` | Yes | Read time; NULL = unread | C2 |

#### `notification_preferences` — C2
Purpose: per category and channel switches (FR-NOT-003). Security and export emails cannot be disabled (CHECK).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `category` | `text` | No | Notification category | C1 |
| `channel` | `text` | No | `in_app`, `email`, `push` | C1 |
| `is_enabled` | `boolean` | No | Delivery allowed | C2 |

#### `notification_settings` — C2
Purpose: quiet hours (FR-NOT-003, FR-NOT-007).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `quiet_start`, `quiet_end` | `time` | Yes | Local quiet period; end < start crosses midnight; both NULL = none | C2 |

#### `reminder_rules` — C3
Purpose: reminder schedule for habits, routines, tasks, and the journal prompt (FR-NOT-002, ADR-0009). C3 because times and sources reveal routines.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `source_type` | `text` | No | What the reminder is for | C3 |
| `source_id` | `uuid` | Yes | Source record (polymorphic, no FK) | C2 |
| `local_time` | `time` | No | Local fire time | C3 |
| `weekdays` | `smallint` | No | ISO weekday bitmask | C3 |
| `time_zone` | `text` | No | Copy of profile zone (derived) | C2 |
| `is_enabled` | `boolean` | No | Rule active | C2 |
| `next_fire_at` | `timestamptz` | Yes | Next UTC fire time (derived) | C3 |
| `fire_on` | `date` | Yes | One-time rule: the only local date it fires on; disabled after firing (ADR-0018, task reminders) | C3 |

#### `reminder_deliveries` — C2
Purpose: one row per reminder occurrence; guarantees single delivery and records outcomes for P-19 measurement.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `rule_id` | `uuid` | No | Rule | C2 |
| `scheduled_for` | `timestamptz` | No | Planned time | C2 |
| `deliver_after` | `timestamptz` | No | Planned time or quiet-hours end | C2 |
| `status` | `text` | No | `pending`, `deferred`, `delivered`, `skipped`, `failed` | C1 |
| `skip_reason` | `text` | Yes | Why skipped | C1 |
| `attempts` | `smallint` | No | Delivery attempts | C1 |
| `delivered_at` | `timestamptz` | Yes | Delivery time | C2 |

#### `push_devices` — C2
Purpose: push endpoints per device (FR-NOT-005, DATA-013).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `platform` | `text` | No | `web`, `ios`, `android` | C1 |
| `device_name` | `text` | No | Shown in settings | C2 |
| `native_token` | `text` | Yes | APNs/FCM token | C2 |
| `web_endpoint`, `web_p256dh`, `web_auth` | `text` | Yes | Web Push subscription | C2 |
| `last_seen_at` | `timestamptz` | Yes | Last successful registration | C2 |

### 4.5 Files

#### `file_objects` — C3
Purpose: metadata for private images in object storage (FR-CORE-015, ADR-0012). The image itself is C3; GPS metadata is removed before storage.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `purpose` | `text` | No | `journal_attachment`, `meal_photo`, `avatar` | C1 |
| `storage_key` | `text` | No | Server-generated object key | C2 |
| `mime_type` | `text` | No | Verified content type | C1 |
| `byte_size` | `bigint` | No | Size in bytes | C1 |
| `width_px`, `height_px` | `integer` | Yes | Image dimensions | C1 |
| `sha256` | `char(64)` | No | Content hash for integrity | C2 |

### 4.6 Physical care

#### `water_goals` — C3
Purpose: daily water goal effective from a date, so past days keep their goal (FR-PHY-001, US-021).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `effective_from` | `date` | No | First local date the goal applies | C3 |
| `daily_goal_ml` | `integer` | No | Goal in millilitres (1–20,000) | C3 |

#### `water_entries` — C3
Purpose: water intake entries (FR-PHY-001). Daily total is computed.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `occurred_at` | `timestamptz` | No | When logged | C3 |
| `amount_ml` | `integer` | No | Amount in millilitres (1–5,000) | C3 |

#### `sleep_logs` — C3
Purpose: sleep periods (FR-PHY-002). Duration computed; overlaps blocked by exclusion constraint.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `bed_at`, `wake_at` | `timestamptz` | No | Sleep start and end (≤ 24 h) | C3 |
| `local_date` | `date` | No | Local date of waking | C3 |
| `quality` | `smallint` | No | Self-rating 1–5 | C3 |
| `note` | `text` | Yes | Optional note | C3 |

#### `activity_types` — C3
Purpose: member-defined activity types; built-in types are codes in `activities.type_code`.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `name` | `text` | No | Type name (unique per member, case-insensitive) | C3 |

#### `activities` — C3
Purpose: exercise log (FR-PHY-003).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `type_code` | `text` | Yes | Built-in type (exactly one of type_code/custom_type_id) | C3 |
| `custom_type_id` | `uuid` | Yes | Custom type | C2 |
| `started_at` | `timestamptz` | No | Start time | C3 |
| `duration_minutes` | `smallint` | No | 1–1,440 | C3 |
| `distance_m` | `integer` | Yes | Distance in metres | C3 |
| `intensity` | `text` | No | `low`, `moderate`, `high` | C3 |
| `note` | `text` | Yes | Optional note | C3 |

#### `care_routines` — C3
Purpose: self-care routines such as skincare (FR-PHY-004).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `name` | `text` | No | Routine name | C3 |
| `time_of_day` | `text` | No | `morning`, `midday`, `evening`, `night`, `any` | C3 |
| `weekdays` | `smallint` | No | ISO weekday bitmask | C3 |

#### `care_routine_steps` — C3
Purpose: ordered steps; archived instead of deleted when removed so history stays correct.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `routine_id` | `uuid` | No | Parent routine | C2 |
| `name` | `text` | No | Step name | C3 |

#### `care_routine_checks` — C3
Purpose: a step done on a local date. Completion % computed.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `step_id` | `uuid` | No | Step | C2 |
| `checked_at` | `timestamptz` | No | Check time | C3 |

#### `meals` — C3
Purpose: simple meal notes, no nutrient calculation (FR-PHY-005, EX-05).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `meal_type` | `text` | No | `breakfast`, `lunch`, `dinner`, `snack` | C3 |
| `eaten_at` | `timestamptz` | No | Meal time | C3 |
| `description` | `text` | No | Free text | C3 |
| `photo_file_id` | `uuid` | Yes | Optional photo (pending DB-02) | C2 |

### 4.7 Mental and emotional care

#### `focus_sessions` — C3
Purpose: focus timer that survives reloads (FR-MEN-001). One running session per member. Actual duration computed from `started_at`, `ended_at`, `paused_seconds`.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `label` | `text` | Yes | Optional label | C3 |
| `planned_minutes` | `smallint` | Yes | Planned length | C3 |
| `started_at` | `timestamptz` | No | Start | C3 |
| `paused_at` | `timestamptz` | Yes | Current pause start | C3 |
| `paused_seconds` | `integer` | No | Accumulated pause time (input to computation) | C3 |
| `ended_at` | `timestamptz` | Yes | End; NULL = running | C3 |

#### `mood_checkins` — C3
Purpose: mood check-ins (FR-EMO-001). Never analyzed for diagnosis (FR-EMO-005).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `mood` | `smallint` | No | 1 Low, 2 Meh, 3 Okay, 4 Good, 5 Great | C3 |
| `note` | `text` | Yes | Optional note (app limit P-09) | C3 |
| `occurred_at` | `timestamptz` | No | Check-in time | C3 |

#### `emotion_tags` — C3
Purpose: member-created emotion tags.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `name` | `text` | No | Tag text | C3 |

#### `mood_checkin_tags` — C3
Purpose: tags on a check-in: predefined code or custom tag (exactly one).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `mood_checkin_id` | `uuid` | No | Check-in | C2 |
| `tag_code` | `text` | Yes | Predefined tag (list pending DB-05) | C3 |
| `emotion_tag_id` | `uuid` | Yes | Custom tag | C2 |

#### `wellbeing_activities` — C0
Purpose: approved self-guided activity content (FR-EMO-003, OQ-13).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `code` | `text` | No | Stable content key (PK) | C0 |
| `kind` | `text` | No | Activity kind | C0 |
| `title` | `text` | No | Display title | C0 |
| `duration_seconds` | `integer` | No | Typical length | C0 |
| `content` | `jsonb` | No | Steps and copy | C0 |
| `content_version` | `text` | No | Approved content version | C0 |
| `is_active` | `boolean` | No | Offered to members | C0 |

#### `wellbeing_completions` — C3
Purpose: completed activities.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `activity_code` | `text` | No | Activity | C0 |
| `completed_at` | `timestamptz` | No | Completion time | C3 |
| `duration_seconds` | `integer` | Yes | Time spent | C3 |

### 4.8 Habits

#### `habits` — C3
Purpose: habit definitions (FR-HAB-001, 005, 006). Streaks and rates computed.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `name` | `text` | No | 1–80 chars | C3 |
| `description` | `text` | Yes | Optional detail | C3 |
| `life_area` | `text` | Yes | Area label (DB-01) | C3 |
| `completion_type` | `text` | No | `check` or `count` | C3 |
| `daily_target` | `smallint` | Yes | Target for `count` habits (1–99) | C3 |

#### `habit_schedules` — C3
Purpose: schedule versions so history keeps the schedule that applied (FR-HAB-004).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `habit_id` | `uuid` | No | Habit | C2 |
| `effective_from` | `date` | No | First local date of this schedule | C3 |
| `schedule_type` | `text` | No | `daily`, `weekdays`, `times_per_week` | C3 |
| `weekdays` | `smallint` | Yes | Bitmask for `weekdays` | C3 |
| `times_per_week` | `smallint` | Yes | 1–7 for `times_per_week` | C3 |

#### `habit_completions` — C3
Purpose: completion of a habit on a local date; one row per habit per day (FR-HAB-002).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `habit_id` | `uuid` | No | Habit | C2 |
| `count` | `smallint` | No | Times done that day (1 for `check`) | C3 |
| `completed_at` | `timestamptz` | No | Time of latest tick | C3 |

#### `habit_skips` — C3
Purpose: a scheduled day the member chose to skip; neutral for streaks and rates (ADR-0018). `daily` and `weekdays` habits only; never on a day that has a completion.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `habit_id` | `uuid` | No | Habit | C2 |
| `local_date` | `date` | No | Skipped local date | C3 |

### 4.9 Journal and notes

#### `journal_prompts` — C0
Purpose: approved prompts for daily writing and reflections (FR-JRN-002, FR-MEN-002, OQ-13).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `code` | `text` | No | Stable key (PK) | C0 |
| `kind` | `text` | No | `daily`, `reflection_daily`, `reflection_weekly` | C0 |
| `text` | `text` | No | Prompt text | C0 |
| `content_version` | `text` | No | Approved version | C0 |
| `is_active` | `boolean` | No | In rotation | C0 |

#### `journal_entries` — C3 (most sensitive)
Purpose: free entries, gratitude lists, and reflections (FR-JRN-001, FR-EMO-002, FR-MEN-002).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `entry_type` | `text` | No | `free`, `gratitude`, `reflection` | C3 |
| `body_format` | `text` | No | Format of `body` matching the type | C1 |
| `entry_date` | `date` | No | Date the entry is about (member-chosen) | C3 |
| `title` | `text` | Yes | Optional title [ENC] | C3 |
| `body` | `text` | No | Text, gratitude items JSON, or reflection answers JSON [ENC] | C3 |
| `prompt_code` | `text` | Yes | Prompt used | C0 |
| `mood_checkin_id` | `uuid` | Yes | Linked mood (same owner) | C2 |

#### `journal_drafts` — C3
Purpose: server-side autosave (FR-JRN-006). One draft per entry plus one new-entry draft.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `journal_entry_id` | `uuid` | Yes | Entry being edited; NULL for a new entry | C2 |
| `entry_type`, `entry_date` | `text`, `date` | No | Draft settings | C3 |
| `title`, `body` | `text` | Yes / No | Draft text [ENC] | C3 |

#### `journal_tags` — C3
Purpose: member tags for entries and notes. Plaintext so filters work (ADR-0008).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `name` | `text` | No | Tag text | C3 |

#### `journal_entry_tags`, `note_tags` — C3
Purpose: join rows between entries/notes and tags. Columns: `owner_id`, `journal_entry_id`/`note_id`, `tag_id`.

#### `notes` — C3
Purpose: undated notes (FR-JRN-007).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `title` | `text` | Yes | [ENC] | C3 |
| `body` | `text` | No | [ENC] | C3 |
| `is_pinned` | `boolean` | No | Shown first | C3 |

#### `reflection_templates` — C3
Purpose: the member's own reflection questions (Phase 09, ADR-0020). No templates are shipped while OQ-13 is open.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `name` | `text` | No | [ENC] Template name, 1–80 characters | C3 |
| `questions` | `text` | No | [ENC] JSON array of 1–20 questions, each up to 300 characters | C3 |

#### `journal_entry_attachments` — C3
Purpose: images attached to entries (FR-JRN-008).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `journal_entry_id` | `uuid` | No | Entry | C2 |
| `file_object_id` | `uuid` | No | Image | C2 |
| `position` | `smallint` | No | Order (0–19) | C1 |

### 4.10 Personal development

#### `skills` — C3
Purpose: self-rated skills and targets (FR-DEV-001).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `name` | `text` | No | Skill | C3 |
| `life_area` | `text` | Yes | Area label | C3 |
| `current_level`, `target_level` | `smallint` | No | 1–5 | C3 |
| `notes` | `text` | Yes | Notes | C3 |

#### `courses` — C3
Purpose: courses and member-entered progress (FR-DEV-002). Percent for lessons mode is computed.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `title`, `provider`, `url` | `text` | No / Yes / Yes | Course details | C3 |
| `status` | `text` | No | `planned`, `in_progress`, `completed`, `dropped` | C3 |
| `progress_mode` | `text` | No | `lessons` or `percent` | C1 |
| `lessons_done`, `lessons_total` | `smallint` | Yes | Lessons mode inputs | C3 |
| `progress_percent` | `smallint` | Yes | Percent mode input (member-entered) | C3 |
| `started_on`, `finished_on` | `date` | Yes | Dates | C3 |

#### `library_items` — C3
Purpose: personal reading and media list (FR-DEV-003).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `title`, `creator` | `text` | No / Yes | Item details | C3 |
| `item_type` | `text` | No | Media type | C3 |
| `status` | `text` | No | `want`, `in_progress`, `finished`, `abandoned` | C3 |
| `progress_mode` | `text` | No | `pages` or `percent` | C1 |
| `current_page`, `total_pages` | `integer` | Yes | Pages mode inputs | C3 |
| `progress_percent` | `smallint` | Yes | Percent mode input | C3 |
| `rating` | `smallint` | Yes | 1–5 | C3 |
| `notes` | `text` | Yes | Notes | C3 |

#### `learning_sessions` — C3
Purpose: time spent learning, linked to exactly one skill, course, or library item (FR-MEN-003, A-08).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `skill_id`, `course_id`, `library_item_id` | `uuid` | Yes | Exactly one set | C2 |
| `duration_minutes` | `smallint` | No | 1–1,440 | C3 |
| `note` | `text` | Yes | Note | C3 |

### 4.11 Planner

#### `tasks` — C3
Purpose: tasks with due date and priority (FR-PLAN-001, 005).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `title` | `text` | No | 1–200 chars | C3 |
| `notes` | `text` | Yes | Details | C3 |
| `due_date`, `due_time` | `date`, `time` | Yes | Due date and optional local time | C3 |
| `priority` | `text` | No | `low`, `medium`, `high` | C3 |
| `status` | `text` | No | `open`, `done` | C3 |
| `completed_at` | `timestamptz` | Yes | Set when done | C3 |
| `recurrence` | `text` | Yes | `daily`, `weekly`, `monthly` (COULD) | C3 |

#### `routine_blocks` — C3
Purpose: recurring time blocks for the day view and dial (FR-PLAN-003).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `name` | `text` | No | Block name | C3 |
| `life_area` | `text` | Yes | Area label | C3 |
| `start_time`, `end_time` | `time` | No | Local times; end < start crosses midnight | C3 |
| `weekdays` | `smallint` | No | ISO weekday bitmask | C3 |

#### `events` — C3
Purpose: calendar events with simple recurrence (FR-PLAN-004).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `title` | `text` | No | Event title | C3 |
| `is_all_day` | `boolean` | No | All-day flag | C3 |
| `starts_at`, `ends_at` | `timestamptz` | Yes | Timed events | C3 |
| `start_date`, `end_date` | `date` | Yes | All-day events | C3 |
| `time_zone` | `text` | No | Zone for expanding recurrences | C2 |
| `recurrence` | `text` | No | `none`, `daily`, `weekly`, `monthly` | C3 |
| `recurrence_until` | `date` | Yes | Series end | C3 |
| `previous_event_id` | `uuid` | Yes | Series this one was split from | C2 |

#### `event_exceptions` — C3
Purpose: cancelled or changed single occurrences ("this event").

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `event_id` | `uuid` | No | Series | C2 |
| `occurrence_date` | `date` | No | Occurrence changed | C3 |
| `is_cancelled` | `boolean` | No | Occurrence removed | C3 |
| `title`, `starts_at`, `ends_at` | various | Yes | Overrides | C3 |

### 4.12 Goals

#### `goals` — C3
Purpose: goals with milestone or numeric progress (FR-GOAL-001, 002, 004). Progress % computed.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `title`, `description` | `text` | No / Yes | Goal details | C3 |
| `life_area` | `text` | Yes | Area label | C3 |
| `target_date` | `date` | Yes | Target date | C3 |
| `progress_method` | `text` | No | `milestones` or `numeric` | C1 |
| `target_value`, `current_value` | `numeric(14,4)` | Yes | Numeric mode inputs (exact decimals) | C3 |
| `unit` | `text` | Yes | Unit label for numeric mode | C3 |
| `status` | `text` | No | `active`, `completed`, `abandoned`, `archived` | C3 |
| `completed_at` | `timestamptz` | Yes | Completion time | C3 |

#### `goal_milestones` — C3
Purpose: ordered checkable milestones.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `goal_id` | `uuid` | No | Goal | C2 |
| `title` | `text` | No | Milestone | C3 |
| `completed_at` | `timestamptz` | Yes | Done time | C3 |

#### `goal_links` — C3
Purpose: link a goal to one habit or one task (FR-GOAL-003). Deleting either side removes only the link.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `goal_id` | `uuid` | No | Goal | C2 |
| `habit_id`, `task_id` | `uuid` | Yes | Exactly one set | C2 |

### 4.13 Finance

All amounts: `bigint` minor units + `char(3)` currency equal to the account currency (composite FK). No floating point.

#### `finance_categories` — C3
Purpose: expense and income categories, defaults created per account at sign-up (FR-FIN-002).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `kind` | `text` | No | `expense` or `income` | C1 |
| `name` | `text` | No | Category name (unique per kind, case-insensitive) | C3 |
| `is_default` | `boolean` | No | Created from the default set | C1 |

#### `expenses` — C3
Purpose: expenses (FR-FIN-001). Monthly totals computed.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `category_id` | `uuid` | No | Expense category | C2 |
| `category_kind` | `text` | No | Generated constant `expense` (FK guard) | C1 |
| `amount_minor` | `bigint` | No | Amount in minor units (> 0) | C3 |
| `currency` | `char(3)` | No | Account currency | C2 |
| `note` | `text` | Yes | Optional note | C3 |

#### `incomes` — C3
Purpose: income records (FR-FIN-003). Same columns as `expenses` with `category_kind = 'income'`.

#### `budgets` — C3
Purpose: monthly budget overall or per category, effective from a month until replaced (FR-FIN-004). Spent and remaining computed.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `category_id` | `uuid` | Yes | Category; NULL = overall | C2 |
| `effective_from_month` | `date` | No | First day of the first month it applies | C3 |
| `amount_minor` | `bigint` | No | Budget amount | C3 |
| `currency` | `char(3)` | No | Account currency | C2 |

#### `savings_goals` — C3
Purpose: savings targets (FR-FIN-005). Progress computed.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `name` | `text` | No | Goal name | C3 |
| `target_amount_minor` | `bigint` | No | Target | C3 |
| `currency` | `char(3)` | No | Account currency | C2 |
| `target_date` | `date` | Yes | Target date | C3 |

#### `savings_contributions` — C3
Purpose: contributions to a savings goal.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `savings_goal_id` | `uuid` | No | Goal | C2 |
| `amount_minor` | `bigint` | No | Amount (> 0) | C3 |
| `currency` | `char(3)` | No | Account currency | C2 |
| `note` | `text` | Yes | Note | C3 |

### 4.14 Privacy

#### `data_exports` — C2
Purpose: export requests and archive pointers (FR-CORE-013). The archive object is C3.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `status` | `text` | No | `queued`, `running`, `ready`, `expired`, `failed`, `cancelled` | C1 |
| `storage_key` | `text` | Yes | Object key of the archive | C2 |
| `byte_size` | `bigint` | Yes | Archive size | C1 |
| `started_at`, `completed_at` | `timestamptz` | Yes | Job times | C2 |
| `expires_at` | `timestamptz` | Yes | Download deadline (derived) | C2 |
| `downloaded_at` | `timestamptz` | Yes | First download | C2 |
| `failure_code` | `text` | Yes | Machine code on failure | C1 |

#### `account_deletions` — C2
Purpose: pending and in-progress deletion requests (FR-CORE-014). Removed by cascade when the account is deleted.

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `status` | `text` | No | `pending`, `processing`, `cancelled` | C1 |
| `requested_at` | `timestamptz` | No | Request time | C2 |
| `cancel_until` | `timestamptz` | No | End of cancellation window (derived, P-17) | C2 |
| `started_at` | `timestamptz` | Yes | Deletion job start | C2 |

#### `deletion_ledger` — C1
Purpose: pseudonymous list of deleted account IDs, re-applied after a backup restore (NFR-BAK-007).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `account_id` | `uuid` | No | Deleted account UUID (PK, no FK) | C1 |
| `deleted_at` | `timestamptz` | No | Completion time | C1 |

### 4.15 Assistant (Later, provisional — OQ-07)

#### `ai_consents` — C2
Purpose: explicit AI opt-in with provider and data categories (FR-AI-001, 002).

| Column | Type | Null | Meaning | Class |
|---|---|---|---|---|
| `provider` | `text` | No | Provider named on the consent screen | C1 |
| `data_categories` | `text[]` | No | Allowed categories; default empty | C2 |
| `consented_at`, `revoked_at` | `timestamptz` | No / Yes | Consent lifecycle | C2 |

#### `ai_conversations`, `ai_messages` — C3
Purpose: AI history, member-deletable and exported (FR-AI-006). `ai_messages.role` is `member` or `assistant`; `content` and conversation `title` are [ENC].

---

## 5. Export coverage

Every table with `owner_id` (plus the member's own `users` profile columns, excluding C4) is included in the data export through its domain's `UserDataExporter` (ADR-0013). Excluded from export: C4 columns, `sessions.payload`, `idempotency_keys.response_body` (duplicates of exported records), `reminder_deliveries` (operational), `security_events` other than the member's own events if the SHOULD in FR-CORE-007 is built. **[OWNER]** Confirm that operational tables may be excluded from export (proposed; check against OQ-10 legal review).
