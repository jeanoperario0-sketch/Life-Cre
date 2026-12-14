# ADR-0004: Ownership enforcement — fail-closed owner scope, policies, and 404 for other accounts

- **Status:** Accepted, except operator access path which is **Proposed — owner approval required (OQ-08)**. **Amended by ADR-0027** (owner, 2026-12-10): no server authorization; one member per device, the lock is the only gate.
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 02); owner for OQ-08
- **Related:** ACC-001, ACC-002, NFR-SEC-005, NFR-PRV-004, CTX principle 4

## Context

Every record is owned by exactly one account. The most likely serious defect in this kind of system is an insecure direct object reference (one account reading another's record by ID).

## Decision

1. Every owned model uses an `OwnedByAccount` trait: `owner_id` column, global scope `owner_id = current owner`, `owner_id` set from context on create and never mass-assignable.
2. An `OwnerContext` is set by middleware for HTTP requests and explicitly by queued jobs from their payload. **If no context is set, querying an owned model throws** (fail closed).
3. Route model binding resolves through the scope; another account's ID yields HTTP 404.
4. Every controller action calls a policy, which re-checks ownership and state rules.
5. Owner-scoped `exists` validation for every cross-record reference in input.
6. Maintenance jobs (deletion, purges) use an explicit `SystemScope::forMaintenance()` that writes an audit event.
7. Per-endpoint cross-account tests are mandatory (NFR-MNT-003).
8. **Operators (proposed):** no HTTP admin interface in R1; operator actions are artisan commands that never output C3 and write audit events. **Owner approval required (OQ-08).**

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Policies only, no global scope | One missed `authorize()` call leaks data; scope gives a second layer |
| PostgreSQL row-level security | Strong, but needs per-request session variables with pooled PHP-FPM connections and complicates migrations and tests; deferred, may be added later as defense in depth |
| 403 for other accounts' records | Reveals that the ID exists |
| Admin panel in R1 | Larger attack surface; no proven need (OQ-08) |

## Consequences

- **Positive:** Two independent layers prevent IDOR; jobs cannot accidentally read across accounts.
- **Negative:** Developers must set context in jobs and use the named maintenance scope; tests must cover it.
- **Follow-up:** Reconsider row-level security after R1 if audits recommend it.
