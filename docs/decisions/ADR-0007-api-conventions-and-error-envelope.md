# ADR-0007: REST API conventions, response envelope, and stable error codes

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 02)
- **Related:** ARCH §9, CON-03, NFR-REL-007, NFR-PERF-004, NFR-MNT-004

## Context

Web and native clients, tests, and OpenAPI documentation need one predictable contract. Errors must be machine-readable and displayable.

## Decision

1. Base path `/api/v1`; resource-oriented routes; `POST` create, `GET` read, `PATCH` update (with `version`), `DELETE` remove (204).
2. Success envelope `{ "data": …, "meta": { "request_id": … } }`; collections add `meta.next_cursor` and `meta.per_page`.
3. Error envelope `{ "error": { "code", "message", "fields"?, "current"?, "request_id" } }`.
4. Stable error codes as listed in `03-cross-cutting-design.md` §3.3. New codes are added, never renamed.
5. Cursor pagination on every collection; default 25, maximum 100 (P-31).
6. Field naming `snake_case`; IDs UUIDv7; instants ISO 8601 UTC; `local_date` as `YYYY-MM-DD`; money as `amount_minor` + `currency`.
7. Laravel API Resources produce all responses; a central exception handler maps exceptions to the envelope and never includes stack traces outside local development.
8. OpenAPI 3.1 document in `docs/api/openapi.yaml` is the contract; feature tests validate responses against it.
9. Breaking changes require `/api/v2`; additive changes stay in v1.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| GraphQL | Not in baseline; harder per-field authorization review; REST is enough |
| JSON:API specification | Heavier than needed; custom envelope is simpler and still consistent |
| Offset pagination | Unstable under inserts; slower on large tables |
| RFC 9457 problem+json | Considered; chosen envelope is simpler for clients and carries `fields`; may map to problem+json later if needed |

## Consequences

- **Positive:** One client error handler; predictable tests; documentation stays in sync.
- **Negative:** Cursor pagination prevents "jump to page N" (not needed by any requirement).
