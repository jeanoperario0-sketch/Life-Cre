# ADR-0005: Record identity, optimistic concurrency, and idempotent creates

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 02)
- **Related:** OFF-005, NFR-REL-002, NFR-REL-003, EC-05, EC-06, W-11

## Context

Members use several devices and unreliable mobile networks. Offline sync may come later (OQ-03). Duplicate taps and lost updates must not corrupt data.

## Decision

1. **Primary keys:** UUIDv7 for all member records (time-ordered for index locality). Clients may supply the ID on create; the server validates format and uniqueness.
2. **Timestamps:** `created_at`, `updated_at` as `timestamptz` (UTC).
3. **Version:** integer `version` starting at 1, incremented on every update. `PATCH` requests must send `version`; a stale version returns 409 `version_conflict` with the current record.
4. **Idempotency:** all `POST` creates accept `Idempotency-Key`. Keys are stored in PostgreSQL table `idempotency_keys(owner_id, key, request_hash, status, response_code, response_body, created_at)` with a unique index on `(owner_id, key)`, kept P-35. Same key + same body replays the stored response; same key + different body returns 409 `idempotency_key_reused`.
5. The frontend generates one key per user action and reuses it on retries.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Auto-increment integers | Enumerable; cannot be generated on clients for future offline creates |
| UUIDv4 | Random index inserts; v7 gives ordering at no cost |
| Last-write-wins | Silent data loss on journal edits (violates NFR-REL-003) |
| ETag/If-Match headers instead of body `version` | Valid, but a body field is simpler for clients and OpenAPI; may add ETags later |
| Idempotency keys in Redis | Redis loss would allow duplicates; PostgreSQL is the source of truth |

## Consequences

- **Positive:** Safe retries, no silent overwrites, schema ready for offline sync.
- **Negative:** Every update path must check `version`; idempotency table needs purging; stored responses are C3 and must be deleted with the account.
- **Follow-up:** Conflict UI (`ConflictDialog`) in the frontend shared components.
