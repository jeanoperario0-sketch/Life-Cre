# 03 — Cross-Cutting Design

| Field | Value |
|---|---|
| Phase | 02 |
| Version | 1.0 (draft for owner review) |
| Date | 2026-12-01 |
| Decisions | ADR-0003 to ADR-0013 |

Covers authentication, authorization and ownership, API, errors, logging, queues, cache, scheduler, storage, encryption, and time. **[OWNER]** marks items that need owner approval.

---

## 1. Authentication (ADR-0003)

### 1.1 Mechanisms

| Client | Mechanism | Storage of credential | Release |
|---|---|---|---|
| Web SPA / PWA (same origin) | Laravel Sanctum SPA authentication: session cookie + CSRF token | HttpOnly, Secure, SameSite=Lax cookie; session row in PostgreSQL | R1 |
| Capacitor apps | Sanctum personal access token, one per device, named with device description | Keychain (iOS) / Keystore (Android) through a secure-storage plugin | R3 |
| Operators | Same as web, separate role flag, MFA required **[OWNER: OQ-08]** | Same as web | R1 |

Authentication flows (register, verify, reset, TOTP MFA, recovery codes, password confirmation) use **Laravel Fortify** in headless mode, so routes and controllers are ours and the security logic is maintained upstream. Fortify's routes are mounted under `/api/v1/auth/*`.

### 1.2 Web sign-in sequence

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser (SPA)
    participant N as Nginx
    participant A as Laravel API
    participant DB as PostgreSQL
    participant R as Redis
    B->>N: GET /sanctum/csrf-cookie
    N->>A: forward
    A-->>B: Set-Cookie XSRF-TOKEN
    B->>N: POST /api/v1/auth/login {email, password} + X-XSRF-TOKEN
    N->>A: forward (request id)
    A->>R: rate limiter check (email+IP, P-05)
    A->>DB: load user, verify hash
    alt MFA enabled
        A-->>B: 200 {data: {two_factor: true}}
        B->>A: POST /api/v1/auth/two-factor-challenge {code}
    end
    A->>DB: create session row, write security_event sign_in_succeeded
    A-->>B: 200 + Set-Cookie session (HttpOnly, Secure, SameSite=Lax)
```

### 1.3 Rules

| Rule | Requirement |
|---|---|
| Passwords hashed with the framework hasher (bcrypt cost ≥ 12 or Argon2id) | NFR-SEC-002 |
| Minimum length P-04, maximum ≥ 64, no composition rules; breached-password check optional | NFR-SEC-003 |
| Same response for unknown email and wrong password; same response for reset requests | FR-CORE-003, 005 |
| Password change or reset revokes all other sessions and tokens | FR-CORE-005, 006 |
| Account states `pending_verification`, `active`, `pending_deletion`, `disabled` checked by middleware on every request | ACC-004 |
| Re-authentication (password confirm, then TOTP if enabled) for: email change, MFA change, export, account deletion | FR-CORE-009, 013, 014 |
| Session idle timeout P-06 **[OWNER: OQ-22]** | NFR-SEC-006 |

---

## 2. Authorization and ownership (ADR-0004)

### 2.1 Three layers

```mermaid
flowchart LR
    req["Authenticated request"] --> ctx["1. Owner context<br/>middleware sets OwnerContext(user_id)"]
    ctx --> scope["2. Owner scope<br/>global Eloquent scope on every owned model<br/>WHERE owner_id = :current"]
    scope --> bind{"Route model binding<br/>finds record?"}
    bind -- "no (other owner or missing)" --> nf["404 not_found"]
    bind -- yes --> pol["3. Policy<br/>owner match + state rules<br/>(e.g. cannot edit archived)"]
    pol -- deny --> forb["403 forbidden"]
    pol -- allow --> act["Action executes"]
```

| Layer | What it does | Failure mode |
|---|---|---|
| Owner context | Set once per request from the authenticated user. Queue jobs set it explicitly from the job payload's `owner_id`. | If no context exists, the owner scope **throws** (fail closed). It never returns all rows. |
| Owner scope | Global scope on every model using the `OwnedByAccount` trait. Creating a model sets `owner_id` from context; `owner_id` is never mass-assignable. | Another account's ID resolves to "not found" → 404 (NFR-SEC-005). |
| Policies | Every controller action calls `authorize()`. Policies re-check `owner_id` (defense in depth) and state rules. | 403 only for the member's own record in a forbidden state. |

Cross-domain references in requests (for example `habit_id` in a goal link, `mood_checkin_id` in a journal entry) are validated with an owner-scoped `exists` rule, so another account's ID fails validation as "not found".

### 2.2 System and operator access

- Jobs that must act for one account (export, deletion, reminders) set owner context to that account. Jobs never run unscoped queries over owned tables, except `Privacy` deletion and purge jobs, which use a named `SystemScope::forMaintenance()` call that writes an audit event.
- Operators have no endpoint that returns C3 content (NFR-PRV-004). R1 operator actions are artisan commands that write audit events **[OWNER: OQ-08]**.
- PostgreSQL row-level security was considered as an extra layer and deferred (ADR-0004 alternatives).

### 2.3 Required tests per endpoint (NFR-MNT-003)

1. Success as owner.
2. Validation failure.
3. Unauthenticated → 401.
4. Another account's record → 404 and no change.
5. Owner-scoped references to another account's IDs → 422 with `not_found` on that field.

---

## 3. API design (ADR-0005, ADR-0006, ADR-0007)

### 3.1 Conventions

| Topic | Convention |
|---|---|
| Base path | `/api/v1` |
| Format | JSON, UTF-8, `snake_case` fields |
| IDs | UUIDv7 strings (client may supply on create, OFF-005) |
| Timestamps | ISO 8601 UTC with `Z` (`2026-12-01T13:47:00Z`) |
| Local dates | `YYYY-MM-DD` in the member's time zone, field name `local_date` |
| Money | `{ "amount_minor": 1250, "currency": "USD" }` |
| Versioning of records | Integer `version` on every member record; sent back on update |
| Collections | Cursor pagination: `?cursor=…&per_page=25` (max 100, P-31); response `meta.next_cursor` |
| Filtering | Explicit query params per endpoint (`from`, `to`, `type`, `tag`); no generic query language |
| Sorting | Fixed default per endpoint; optional `sort` from an allow-list |
| Creates | `POST` with optional `Idempotency-Key` header (required by our clients) |
| Updates | `PATCH` with `version`; `PUT` not used |
| Deletes | `DELETE`, returns 204 |
| Documentation | OpenAPI 3.1 in `docs/api/openapi.yaml`; CI validates responses (NFR-MNT-004) |

### 3.2 Envelope

Success:

```json
{
  "data": { "id": "0193a0e2-…", "type": "habit", "name": "Read 20 pages", "version": 3 },
  "meta": { "request_id": "req_01J…" }
}
```

Collection:

```json
{
  "data": [ { "id": "…" } ],
  "meta": { "request_id": "req_01J…", "next_cursor": "eyJpZCI6…", "per_page": 25 }
}
```

Error (NFR-REL-007):

```json
{
  "error": {
    "code": "validation_failed",
    "message": "Some fields need attention.",
    "fields": { "amount_minor": ["Enter an amount greater than 0."] },
    "request_id": "req_01J…"
  }
}
```

### 3.3 Error codes (stable)

| HTTP | `code` | When |
|---|---|---|
| 400 | `bad_request` | Malformed JSON or headers |
| 401 | `unauthenticated` | No valid session or token |
| 403 | `forbidden` | Own record, action not allowed in its state |
| 403 | `email_unverified` | Account `pending_verification` |
| 403 | `reauthentication_required` | Sensitive action without recent password confirmation |
| 404 | `not_found` | Missing or owned by another account |
| 409 | `version_conflict` | Stale `version`; body includes `current` record |
| 409 | `idempotency_key_reused` | Same key, different request body |
| 419 | `csrf_token_mismatch` | Cookie request without valid CSRF token |
| 422 | `validation_failed` | Field errors in `fields` |
| 422 | `invitation_invalid` | Invite-only registration rejected (FR-CORE-002) |
| 422 | `outside_backfill_window` | Date older than P-07 |
| 422 | `sleep_overlap` | FR-PHY-002 |
| 422 | `currency_locked` | FR-FIN-007 |
| 429 | `rate_limited` | With `Retry-After` |
| 500 | `server_error` | Unexpected; message is generic; no stack trace |
| 503 | `service_unavailable` | Maintenance or dependency outage |

Messages are plain, actionable sentences (written for display). The frontend may replace them with localized text keyed by `code`.

### 3.4 Idempotency (NFR-REL-002, ADR-0005)

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API (idempotency middleware)
    participant DB as PostgreSQL
    C->>A: POST /api/v1/habit-completions  Idempotency-Key: k1
    A->>DB: INSERT idempotency_keys(owner_id, key=k1, request_hash, status=processing) ON CONFLICT DO NOTHING
    alt new key
        A->>DB: run action in transaction
        A->>DB: UPDATE idempotency_keys SET status=done, response_code, response_body
        A-->>C: 201 {data}
    else existing key, same hash, done
        A-->>C: replay stored 201 {data}
    else existing key, different hash
        A-->>C: 409 idempotency_key_reused
    else existing key, processing
        A-->>C: 409 request_in_progress (client retries after 1 s)
    end
```

Keys and stored responses live in PostgreSQL (not Redis) so a Redis outage cannot cause duplicates. Stored response bodies are C3 and are deleted after P-35 by a purge job and on account deletion.

### 3.5 Optimistic concurrency (NFR-REL-003)

`UPDATE … SET …, version = version + 1 WHERE id = ? AND owner_id = ? AND version = ?`. Zero rows updated → load current → 409 `version_conflict` with `error.current`. The frontend `ConflictDialog` shows both versions (W-11).

---

## 4. Logging, audit, and monitoring (ADR-0011)

| Stream | Content | Store | Retention | Never contains |
|---|---|---|---|---|
| Application log | JSON lines: timestamp, level, request_id, route name, status, duration, account UUID, job name | stdout → log platform | P-21 | Request or response bodies, query bindings, C3, C4, email addresses |
| Security audit | security_events rows (NFR-SEC-012 list) | PostgreSQL, append-only (no update/delete grants for the app role except purge job) | P-20 | C3, C4 |
| Error monitoring | Exception class, stack trace, route, request_id, account UUID | Sentry or equivalent | P-22 | Request bodies, cookies, headers `Authorization`/`Cookie`/`X-XSRF-TOKEN`, local variables, breadcrumbs with URLs containing query values |
| Metrics | Counts and latencies (no labels with personal data) | Monitoring | Provider default | Any personal data |

Controls:

1. A Monolog processor removes keys matching a deny-list (`password`, `token`, `body`, `title`, `note`, `amount`, `email`, …) from log context before writing.
2. Error monitoring is configured with default PII sending off, a `before_send` scrubber, and no request body capture.
3. SQL query logging is off in staging and production.
4. NFR-PRV-003 test: write marker strings into every C3 field, force a validation error and an exception, assert markers are absent from captured logs and captured error events.

---

## 5. Queues (ADR-0009)

| Queue | Jobs | Priority | Notes |
|---|---|---|---|
| `critical` | Verification, reset, and security emails | Highest | Small, fast |
| `reminders` | Reminder delivery | High | Must meet P-19 |
| `default` | In-app notifications, email-change notices | Normal | |
| `exports` | Data export build | Low | Long-running, separate worker with higher timeout and memory |
| `maintenance` | Deletion pipeline, purge jobs | Low | Uses `SystemScope::forMaintenance()` |

Rules:

1. **Payloads carry IDs only** (owner ID, record ID, scheduled time). No C3 content in Redis (ADR-0010).
2. Every job is idempotent: deliveries use a unique key (`reminder_rule_id + scheduled_for`) enforced by a unique index; exports check state before starting.
3. Retries: exponential backoff (10 s, 60 s, 5 min, 30 min), up to P-40 attempts. Failures go to `failed_jobs` in PostgreSQL and raise an alert.
4. Queue transport is Redis. If Redis is down, actions that only need PostgreSQL continue (NFR-REL-006); job dispatch failures are recorded in an outbox table and re-dispatched by the scheduler when Redis returns (see §7).

---

## 6. Scheduler (ADR-0009)

One scheduler instance (`schedule:work`) with `onOneServer()` and `withoutOverlapping()`.

| Task | Frequency | Action | Requirement |
|---|---|---|---|
| `reminders:dispatch` | Every minute | Select `reminder_rules` with `next_fire_at <= now()`; enqueue delivery; recompute `next_fire_at` in the member's time zone | FR-NOT-002, 007 |
| `outbox:flush` | Every minute | Re-dispatch jobs recorded while Redis was unavailable | NFR-REL-006 |
| `privacy:process-deletions` | Every 15 minutes | Run deletion pipeline for due accounts | FR-CORE-014 |
| `purge:unverified-accounts` | Daily | DATA-003 | P-32 |
| `purge:invitations` | Daily | DATA-004 | P-03 |
| `purge:tokens` | Daily | DATA-005 | P-01, P-02 |
| `purge:drafts` | Daily | DATA-006 | 30 days |
| `purge:notifications` | Daily | DATA-007 | P-18 |
| `purge:exports` | Hourly | DATA-008 (plus bucket lifecycle rule) | P-15 |
| `purge:security-events` | Daily | DATA-009 | P-20 |
| `purge:idempotency-keys` | Hourly | §3.4 | P-35 |
| `health:heartbeat` | Every minute | Scheduler liveness for NFR-REL-005 | NFR-REL-005 |

### Reminder timing model

```mermaid
sequenceDiagram
    participant S as Scheduler (every minute)
    participant DB as PostgreSQL
    participant Q as Redis queue "reminders"
    participant W as Worker
    participant P as ReminderSource (e.g. Habits)
    participant Ch as Channels (in-app, email*, push*)
    S->>DB: SELECT rules WHERE next_fire_at <= now() FOR UPDATE SKIP LOCKED
    S->>DB: INSERT reminder_deliveries(rule_id, scheduled_for) ON CONFLICT DO NOTHING
    S->>Q: dispatch DeliverReminder(delivery_id)
    S->>DB: UPDATE rule SET next_fire_at = next local occurrence (IANA tz, DST-aware)
    Q->>W: DeliverReminder(delivery_id)
    W->>DB: load owner prefs, quiet hours, module visibility
    alt inside quiet hours
        W->>DB: reschedule delivery to quiet-hours end
    else module hidden or category disabled
        W->>DB: mark skipped
    else
        W->>P: isSatisfied(owner, source_id, local_date)?
        alt satisfied
            W->>DB: mark skipped
        else
            W->>Ch: send generic text (FR-NOT-006)
            W->>DB: mark delivered
        end
    end
```

`*` Email and push channels for reminders depend on OQ-04 **[OWNER]**.

---

## 7. Cache and Redis (ADR-0010)

| Use | Store | Contains | If Redis is down |
|---|---|---|---|
| Queue transport | Redis | Job IDs and identifiers only | Dispatch recorded in PostgreSQL outbox; flushed later |
| Rate limiter counters | Redis, failover to database store | Hashed keys (email+IP hash) and counts | Auth endpoints use database store; slower, still enforced |
| Scheduler locks | Redis | Lock names | Scheduler pauses; resumes when Redis returns; reminders catch up from `next_fire_at` |
| Application cache | Redis | Only C0/C1: prompt library, default categories, configuration | Cache bypassed; read from PostgreSQL |
| Web sessions | **PostgreSQL** (database driver) | Session data | Unaffected |

No C2–C4 data and no member content is cached in Redis. Dashboard and report reads come from PostgreSQL with proper indexes; caching them is not needed at R1 scale and would put C3 data in Redis. If a future cache of member data is needed, it requires an ADR.

Whether the framework version in Phase 03 provides a built-in failover cache store is verified at scaffolding; otherwise a small custom store wraps Redis with database fallback for the limiter only.

---

## 8. Object storage (ADR-0012)

| Bucket / prefix | Contents | Access | Lifecycle |
|---|---|---|---|
| `lifeos-private/exports/{owner_uuid}/{export_uuid}.zip` | Data exports | Download only through `GET /api/v1/exports/{id}/download` (owner-checked), which redirects to a signed URL valid P-13 | Delete after P-15 (job + bucket lifecycle rule as backup) |
| `lifeos-private/files/{owner_uuid}/{file_uuid}` (R2) | Attachments, avatars | Signed URLs valid P-13 after owner check | Deleted with record or account |
| `lifeos-private/tmp/` | Upload processing | Workers only | Delete after 1 day |

Rules: all buckets private, server-side encryption on, versioning or backup for `files/` (NFR-BAK-006), no public ACLs, keys never derived from member input. Uploads go through the API (not direct presigned PUT) so content sniffing, size limits, and EXIF removal happen before storage (NFR-SEC-015).

---

## 9. Encryption and keys

| Layer | Mechanism | Status |
|---|---|---|
| In transit | TLS 1.2+ everywhere, HSTS | Decided (NFR-SEC-001) |
| At rest (database, backups, buckets) | Provider encryption (AES-256 or equivalent) | Decided (NFR-SEC-013) |
| Application level for journal title/body, drafts, notes | Envelope encryption with a dedicated data key per environment, key ID stored with ciphertext, rotation supported | **Proposed — ADR-0008 [OWNER: OQ-11]** |
| Secrets | Environment / secret manager; never in repository | Decided (NFR-SEC-010) |

---

## 10. Time model (ADR-0006)

1. All instants are `timestamptz` in UTC.
2. Every day-bound record stores `local_date` (DATE) computed in the member's time zone at the moment of the action, plus `occurred_at`.
3. Profile stores an IANA time zone. Changing it affects only new records and future reminders (EC-01).
4. The client sends `local_date`; the server accepts it only if it is within ±1 day of "today" in the profile time zone and within P-07 for backfills (EC-03, EC-04).
5. Habit schedules are versioned rows with `effective_from` (local date) so history keeps the schedule that applied (FR-HAB-004).
6. Reminders store local time + days of week + time zone; `next_fire_at` is recomputed after each fire using the tz database, handling skipped and repeated hours (EC-02).

---

## 11. Configuration and secrets

| Setting | Where | Notes |
|---|---|---|
| `REGISTRATION_MODE` (`open`/`invite_only`) | Environment | Default per OQ-02 **[OWNER]** |
| Parameters P-01…P-40 | `config/lifeos.php` reading environment with documented defaults | Tests read config, not literals |
| Secrets (DB, Redis, S3, mail, Sentry DSN, VAPID, app key, data encryption key) | Secret manager in staging/production; `.env` locally (git-ignored) | CI secret scanning (NFR-SEC-010) |
