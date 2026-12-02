# ADR-0011: Logging, security audit, and error monitoring with redaction

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 02)
- **Related:** NFR-SEC-012, NFR-PRV-003, NFR-REL-005, CTX principle 10, T-09, T-11

## Context

Logs and error tools are the most common accidental leak path for private content. Security events must still be traceable.

## Decision

1. **Application logs:** JSON to stdout with `request_id`, route name, status, duration, account UUID, job name. No request or response bodies, no SQL bindings, no email addresses. A Monolog processor drops deny-listed keys.
2. **Security audit:** append-only `security_events` table (NFR-SEC-012 events) with account UUID, event type, timestamp, IP, user agent. The application database role cannot update or delete rows except through the retention purge job. Email is removed from related rows at account deletion.
3. **Error monitoring:** Sentry or equivalent with PII sending off, request body capture off, a `before_send` scrubber removing cookies, `Authorization`, `X-XSRF-TOKEN`, query strings, and local variables. Frontend SDK configured the same way with no session replay.
4. **Request IDs:** generated at the edge or API, returned in `meta.request_id` and error envelopes, and present in every log line for support.
5. **Health checks** for app, database, Redis, queue, and scheduler heartbeat, alerting after 5 minutes (NFR-REL-005).
6. **Automated leak test** (US-145) runs in CI.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Log request bodies for debugging | Violates CTX principle 10 |
| Audit events in the application log only | Harder to query, retention tied to log platform, easier to lose |
| Session replay tools | Would capture journal text on screen |

## Consequences

- **Positive:** Debugging uses request IDs and audit trails without content.
- **Negative:** Some bugs are harder to reproduce without payloads; developers use local synthetic data instead.
