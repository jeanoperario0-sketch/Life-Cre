# ADR-0010: Redis usage and cache policy — no sensitive data in Redis

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 02)
- **Related:** CTX principle 3, NFR-REL-006, NFR-PRV-003, CON-04, T-20

## Context

Redis is auxiliary (CTX principle 3). Managed Redis is often less protected and less durable than the database. Caching member data would copy C3 content into a second store.

## Decision

1. Redis is used for: queue transport, rate-limiter counters, scheduler and job locks, and an application cache limited to C0/C1 data (prompt library, default categories, configuration).
2. **No C2–C4 and no member content in Redis**, including queue payloads (IDs only) and cache values.
3. Web sessions use the PostgreSQL session driver.
4. Rate limiting uses Redis with a database fallback store for authentication endpoints so limits stay enforced during a Redis outage. The fallback mechanism is confirmed at Phase 03 (built-in failover store if available, otherwise a small custom store).
5. Dashboard and report data are computed from PostgreSQL per request; no member-data cache in R1. Adding one requires a new ADR.
6. Redis is reachable only on the private network, with authentication and TLS where the provider supports it.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Cache dashboard aggregates in Redis | Puts C3 in Redis; not needed at R1 scale |
| Redis sessions | A Redis outage would sign everyone out and block CRUD (violates NFR-REL-006) |
| No Redis at all | Baseline includes Redis; useful for queues and limiter at scale |

## Consequences

- **Positive:** Redis compromise or loss exposes no member content and loses no durable state.
- **Negative:** Slightly more database load for sessions and reads; needs good indexes.
