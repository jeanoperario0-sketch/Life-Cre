# Operations (Phase 14)

How Life OS is built, deployed, watched, backed up, restored, and released. Decisions: ADR-0016 (topology),
ADR-0024 (production runtime), ADR-0015 (PWA and Capacitor).

> **Retired by ADR-0027 (2026-12-10).** Life OS now runs offline on one device and is published as static files
> to GitHub Pages; no server is run or deployed. The server runtime below (ADR-0024..0026) is kept for history until
> a later plan removes it. Current: `pwa.md` and `docs/architecture/14-offline-local-first.md`.

**Status on 2026-12-02.** Hosting is provider-neutral: no provider, region or budget is chosen (OQ-06), nothing
is deployed, no paid service is used, no DNS is changed, and no app is published. Everything below runs locally
in the release rehearsal (`scripts/release-rehearsal.sh`) with stand-ins for the managed services. A git
repository exists locally with no remote; the CI and release workflows are written but have never run on GitHub.

| Document | Covers |
|---|---|
| [home-server.md](home-server.md) | Free: run Life OS on your PC and use it on your phone over Tailscale (ADR-0026) |
| [deployment.md](deployment.md) | Images, the compose definition, host layout, first and routine deploys, release rehearsal |
| [secrets.md](secrets.md) | Secret inventory, staging and production separation, storage, rotation, CI rules |
| [database.md](database.md) | PostgreSQL provisioning, roles, TLS, backups, point-in-time recovery, migrations policy |
| [runtime-services.md](runtime-services.md) | Redis, queue workers, scheduler, object storage, mail |
| [ci-cd.md](ci-cd.md) | Workflows, branch protection, environment approvals, setup commands |
| [monitoring-and-alerts.md](monitoring-and-alerts.md) | Health checks, logs, uptime and error monitoring, alert rules |
| [pwa.md](pwa.md) | Manifest, icons, install flow, service worker, offline behavior |
| [mobile.md](mobile.md) | Capacitor Android and iOS scaffold, permissions, builds, device tests, store checklist |
| [go-no-go.md](go-no-go.md) | Release gate for R1 |
| [release-notes/R1.0.0.md](release-notes/R1.0.0.md) | Release notes draft |
| [runbooks/release.md](runbooks/release.md) | Releasing a version and post-release verification |
| [runbooks/rollback.md](runbooks/rollback.md) | Rolling back a bad release |
| [runbooks/incident-response.md](runbooks/incident-response.md) | Incidents, including suspected data exposure |
| [runbooks/restore.md](runbooks/restore.md) | Restoring the database and files; restore drills |

## What was verified locally (2026-12-02)

- Production images build; the API image runs as `www-data` with no dev dependencies, no tests and no `.env`.
- The production configuration guard refuses unsafe settings in production and staging.
- Migrations run as the release job; `/health/ready` reports database, cache, Redis, scheduler and both queue
  heartbeats as `ok`; the edge keeps working after the API container is replaced.
- Security headers on the app and API; HTTP redirects to HTTPS; query strings never reach the access log.
- A synthetic account created through invite, registration and the emailed verification link.
- Smoke suite: 13 passed, 1 skipped by design (the signed-in pass runs on one project), twice in a row.
- Encrypted backup of the rehearsal database and a restore drill into a throwaway container; table, migration
  and account counts match the source.

## What was not verified

Anything on real infrastructure: managed PostgreSQL point-in-time recovery, TLS certificates from a public CA,
DNS, the GitHub workflows, environment approvals, uptime and error monitoring, store builds, and real devices.
These are owner actions in [go-no-go.md](go-no-go.md).
