# ADR-0003: Authentication with Fortify and Sanctum — cookies for web, tokens for native

- **Status:** Accepted, except session lifetime (P-06) which is **Proposed — owner approval required (OQ-22)**. **Amended by ADR-0027** (owner, 2026-12-10): no sign-in on the device; a PIN lock replaces it.
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 02); owner for OQ-21, OQ-22
- **Related:** FR-CORE-001..008, NFR-SEC-002..007, ARCH §2

## Context

The baseline names Laravel Sanctum. Web and PWA run on the same origin as the API. Capacitor apps run in WebViews with `capacitor://localhost` or `https://localhost` origins, where cookies to the API domain behave as cross-site. Life OS needs email verification, password reset, TOTP MFA with recovery codes, and re-authentication for sensitive actions.

## Decision

1. **Web and PWA:** Sanctum SPA authentication with session cookies (HttpOnly, Secure, SameSite=Lax) and CSRF protection. API and SPA are served from the same origin.
2. **Native apps (R3):** Sanctum personal access tokens, one per device, stored in Keychain/Keystore through a maintained secure-storage plugin. Tokens are revocable from Sessions and revoked on password change or reset.
3. **Flows:** Laravel Fortify in headless mode provides registration, verification, reset, password confirmation, TOTP two-factor, and recovery codes. Routes are mounted under `/api/v1/auth`.
4. **Sessions** are stored in PostgreSQL (database driver), not Redis (ADR-0010).
5. **Hashing:** framework default hasher (bcrypt cost ≥ 12, or Argon2id if supported in the deployment image).
6. **MFA** is optional for members (pending OQ-21) and required for operator accounts.
7. **Session idle timeout** P-06 — proposed: web 2-hour idle with optional 30-day "remember me"; native long-lived token protected by app lock. **Owner approval required (OQ-22).**

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Tokens for web too (stored in JS) | Exposes tokens to XSS; cookies are safer for browsers |
| Cookies for native | Cross-site cookie restrictions in WKWebView; fragile |
| Laravel Passport / OAuth2 server | Unneeded complexity; no third-party clients |
| Hosted identity provider | Adds a processor holding C2 data; cost; not in baseline |
| Hand-written auth flows | Security-critical code better maintained upstream |

## Consequences

- **Positive:** Strong browser session security; one backend for both client types; upstream-maintained MFA.
- **Negative:** Two auth transports to test; native CORS allow-list needed in R3.
- **Follow-up:** Confirm Fortify and Sanctum versions at Phase 03; decide OQ-21 and OQ-22.
