# ADR-0024: Production runtime: images, failover cache and queue, readiness, edge, invitations

- **Status:** **Superseded by ADR-0027 for member data and runtime** (owner, 2026-12-10). Was: Accepted (Phase 14, 2026-12-02). Provider, region and budget remain **Proposed** under ADR-0016 (OQ-06).
- **Date:** 2026-12-02
- **Deciders:** Architect (Phase 14); owner chose provider-neutral hosting, a local repository only, a mobile
  scaffold, and Capacitor's default minimum OS versions
- **Related:** ADR-0003, ADR-0008, ADR-0009, ADR-0010, ADR-0011, ADR-0012, ADR-0015, ADR-0016, NFR-REL-005,
  NFR-REL-008, NFR-BAK-001..005, D-21, D-22, D-25, D-28, D-34, `docs/operations/`

## Context

Phase 13 found no production definition (D-21), no CI (D-22), and a liveness check that did not cover the
database, queue or scheduler (D-34). ADR-0009 §4 planned a PostgreSQL outbox for jobs when Redis is down; it was
never built. Hosting is undecided, so the runtime must work on any provider with managed PostgreSQL, Redis, S3
and SMTP, and be testable locally at no cost.

## Decision

1. **Images.** One backend image (`php:8.5-fpm-alpine`, production Composer dependencies only, non-root
   `www-data`, `tini`, OPcache without timestamp checks, `memory_limit` 256M) runs every role: `api`, `worker`,
   `worker-exports`, `worker-fallback`, `scheduler`, `migrate`. One edge image (unprivileged nginx) serves the
   build and terminates TLS. Images hold no secrets; tags are immutable.
2. **Compose on a host.** `infrastructure/deployment/compose.yml` is the deployment definition, with environment
   files per environment. Kubernetes is not needed at this scale (ADR-0016).
3. **Failover instead of the outbox.** `CACHE_STORE=failover` (`redis`, then `database`) and
   `QUEUE_CONNECTION=failover` (`redis`, then `database`), with a `worker-fallback` draining the database queue.
   This replaces ADR-0009 §4: Laravel's built-in failover drivers give the same guarantee (a job is never lost
   because Redis is down) without a custom outbox table and flush command.
4. **Readiness.** `/up` stays the liveness check. `/health/ready` checks the database, the cache, Redis
   (optional) and heartbeats written every minute by the scheduler and by a job on each watched queue. It
   returns 503 when any check fails and never exposes error text. It is registered outside the `web` and `api`
   groups, so it starts no session. Closes D-34.
5. **Edge.** nginx sets the CSP (`default-src 'self'`, no inline scripts, `frame-ancestors 'none'`), HSTS,
   `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` and COOP; redirects HTTP to HTTPS;
   rate-limits `/api/` and `/api/v1/auth/`; logs JSON without query strings; passes its request ID to the API;
   re-resolves the API container's address so a redeploy needs no edge restart.
6. **Attachments stream through the API** from every disk. ADR-0012 §3 redirected object-storage downloads to a
   signed URL; under the CSP's `img-src 'self'` the browser blocks that redirect, and the bucket should stay on
   the private network. Streaming costs a PHP worker for the transfer (images are at most 10 MB), which is
   acceptable at this scale. Export downloads already streamed.
7. **Redis client: Predis.** A Composer package instead of the compiled `phpredis` extension: nothing to compile
   or patch in the image; performance is sufficient for cache and queue use.
8. **Production guard in staging too.** `ProductionConfig` now also refuses to boot without `LIFEOS_DATA_KEYS`,
   with a per-process cache or queue, or with local disks, and runs when `APP_ENV` is `production` or `staging`.
   `DataCipher` no longer falls back to `APP_KEY` in staging.
9. **Invitations.** Registration is invite-only in production (`LIFEOS_REGISTRATION_MODE=invite_only`). Until an
   operator role exists (OQ-08), invitations come from `php artisan lifeos:invite <email>`, which stores only a
   hash and prints the link for the operator to send.
10. **PWA.** A small service worker generated at build time precaches the shell, never handles `/api`,
    `/sanctum` or health paths, serves navigations network-first with the cached shell offline, and waits for
    the member to choose **Reload** before updating.
11. **Native minimum OS versions** are Capacitor 9's defaults: Android 8.0 (API 26), iOS 16.0 (owner,
    2026-12-02; closes OQ-25 and the ADR-0015 open item). Native shells are a scaffold until R3.
12. **CI/CD.** GitHub Actions: CI on every pull request; a release workflow that builds and pushes images,
    deploys `main` to staging and version tags to production behind a required reviewer, with separate
    environment secrets. It is off until `LIFEOS_DEPLOY_ENABLED=true`.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Build the ADR-0009 outbox | More code for what the failover drivers already provide |
| Signed-URL redirects for attachments, with the bucket origin in the CSP | Exposes the bucket host, needs per-provider CSP, and signed links land in browser history |
| Workbox for the service worker | A dependency and generated code for a worker that only precaches a shell |
| Kubernetes or a PaaS-specific definition | Not needed for one small service; would tie the definition to a provider before OQ-06 |
| `phpredis` | Its PECL download failed in the image build; Predis avoids the compiled extension entirely |

## Consequences

- **Positive:** One definition runs locally, on staging and on production; the release rehearsal exercises the
  real images, guard, migrations, health, headers and email flow at no cost; a Redis outage degrades instead of
  dropping jobs; readiness catches stopped workers within 5 minutes.
- **Negative:** Attachment downloads hold a PHP worker while they stream. A single Docker host has no automatic
  failover (availability target P-26 = 99.5 % allows it; revisit with OQ-06). The workflows are untested until
  the repository is on GitHub.
