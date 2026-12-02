# ADR-0017: Implement authentication flows with Laravel primitives instead of Fortify

- **Status:** Accepted (supersedes ADR-0003 item 3 only; the rest of ADR-0003 stands)
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 05)
- **Related:** ADR-0003, ADR-0007, FR-CORE-001..008, NFR-SEC-002..007, owner rule "never store plaintext passwords or tokens"

## Context

ADR-0003 chose Laravel Fortify (headless) for registration, verification, password reset, and TOTP two-factor. While implementing Phase 05 three conflicts appeared:

1. **Plaintext secrets.** Fortify stores recovery codes encrypted (reversible), and Laravel's "remember me" stores `remember_token` in plain text. The owner rule for this phase is to never store plaintext tokens. Recovery codes only need verification, so they can be hashed.
2. **Response contract.** Fortify returns bare JSON (`{"two_factor": true}`) and its own status codes from several internal pipelines. ADR-0007 requires one envelope (`{ data }` / `{ error }`) everywhere. Overriding every Fortify response binding and pipeline step costs more than writing the small controllers directly.
3. **Enumeration.** Fortify's failed reset-link response reveals that an email is unknown unless overridden (FR-CORE-005 forbids this).

## Decision

1. Implement auth endpoints as thin controllers under `/api/v1/auth` using framework primitives that are maintained upstream: `Auth` guards, `Hash`, the password broker (hashed reset tokens), signed URLs for email verification, `RateLimiter`, and Sanctum.
2. TOTP uses `pragmarx/google2fa` (the library Fortify itself uses). The TOTP secret is stored encrypted (it must be reversible to verify codes). **Recovery codes are stored as hashes** and are shown once.
3. **No Laravel "remember me".** `users` has no `remember_token`; idle session lifetime is configuration (P-06, OQ-22).
4. **Session IDs are stored hashed.** A `HashedDatabaseSessionHandler` stores `sha256(session_id)` as the row key. A database leak does not yield usable session IDs.
5. Sanctum personal access tokens (native apps) are stored hashed by Sanctum (SHA-256).

## Consequences

- **Positive:** every stored credential except the TOTP secret is a one-way hash; every response follows ADR-0007; enumeration-safe responses are explicit and tested.
- **Negative:** more auth code owned by the project; must be covered by feature tests (it is: `tests/Feature/Auth/*`).
- **Follow-up:** `ERD.md` §5.2 updated: `users.remember_token` removed; `sessions.id` holds a SHA-256 hash.
