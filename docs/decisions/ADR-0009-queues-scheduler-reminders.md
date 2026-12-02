# ADR-0009: Background processing — queues, scheduler, and reminder delivery

- **Status:** Accepted, except reminder channels (email, push) which are **Proposed — owner approval required (OQ-04)**
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 02); owner for OQ-04
- **Related:** FR-NOT-002, FR-NOT-006, FR-NOT-007, NFR-REL-004, NFR-REL-006, DATA-001..013, ARCH §2

## Context

Reminders must fire at local times within P-19, survive daylight-saving changes, skip completed habits, respect quiet hours, and not depend on Redis for correctness. Exports, deletions, and purges are slow or periodic.

## Decision

1. **Queues** on Redis: `critical`, `reminders`, `default`, `exports`, `maintenance`, with separate worker pools for `exports` (long timeout) and the rest.
2. **Job payloads carry identifiers only**, never C3 content.
3. **Jobs are idempotent**, retried with exponential backoff up to P-40, and failures are stored in PostgreSQL `failed_jobs` with alerting.
4. **Outbox:** if dispatch to Redis fails, the job request is written to a PostgreSQL outbox table and re-dispatched by `outbox:flush` every minute. *Superseded by ADR-0024 §3 (2026-12-02):* the failover queue writes the job to the PostgreSQL `jobs` table and `worker-fallback` runs it; no outbox table is built.
5. **Scheduler:** one `schedule:work` instance with `onOneServer()`; task list in `03-cross-cutting-design.md` §6.
6. **Reminder model:** `reminder_rules` (owner, source type, source ID, local time, weekdays, time zone, `next_fire_at`) in PostgreSQL. Every minute the dispatcher claims due rules (`FOR UPDATE SKIP LOCKED`), inserts `reminder_deliveries(rule_id, scheduled_for)` with a unique constraint, dispatches a delivery job, and recomputes `next_fire_at`.
7. **Delivery job** checks module visibility, category preferences, quiet hours (reschedule), and `ReminderSource::isSatisfied()` (skip), then sends generic text through enabled channels.
8. **Channels:** in-app always (R1). Email reminders and push are **proposed** as: R1 optional email reminders off by default; web push R2; native push R3. **Owner approval required (OQ-04).**
9. Optional: Laravel Horizon for queue monitoring, decided at Phase 03.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Delayed jobs per reminder occurrence | Large queue backlog; DST and schedule edits require cancelling queued jobs |
| Cron per member | Does not scale; hard to reason about |
| Client-side local notifications | Not reliable on web (PL-02); duplicates schedule on device; revisit for native with OQ-03 |
| Database queue driver | Viable fallback, but Redis is the baseline and handles bursts better |

## Consequences

- **Positive:** PostgreSQL holds the truth; Redis loss delays but never loses reminders; DST handled in one function.
- **Negative:** Dispatcher must be monitored (heartbeat); `next_fire_at` computation needs thorough tests.
- **Follow-up:** Load test for US-111 AC6 (10,000 reminders within P-19).
