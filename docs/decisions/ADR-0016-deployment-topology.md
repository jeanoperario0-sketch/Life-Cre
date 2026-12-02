# ADR-0016: Deployment topology — containers from one image, managed data services

- **Status:** **Proposed — owner approval required (OQ-06)** for provider, region, and targets; container layout Accepted
- **Date:** 2026-12-01
- **Deciders:** Owner (provider, region, budget); Architect (layout)
- **Related:** ARCH §2, §10, NFR-REL-001, NFR-BAK-001..005, P-23..P-26, P-38

## Context

The baseline specifies Docker and Nginx. Backups, point-in-time recovery, and encryption are mandatory. Budget, provider, and region are undecided.

## Decision

1. **Containers (accepted):** one backend image run as `api` (PHP-FPM), `worker` (per queue pool), `scheduler` (single); one `nginx` image serving the SPA build and proxying `/api` and `/sanctum`.
2. **Data services (proposed):** managed PostgreSQL with automated daily backups, WAL-based point-in-time recovery, encryption at rest, and backups copied to a separate account or region; managed Redis on a private network; S3-compatible object storage with SSE.
3. **Targets (proposed):** RPO P-24 = 1 hour, RTO P-25 = 4 hours, availability P-26 = 99.5 %, backup retention P-23 = 35 days, restore test P-38 quarterly.
4. **Environments:** local Docker Compose (PostgreSQL, Redis, MinIO or equivalent, Mailpit or equivalent); CI ephemeral services; staging and production with separate accounts and secrets.
5. **Releases:** GitHub Actions builds images, runs checks, deploys to staging, runs smoke tests, then promotes to production after approval (ARCH §10). Migrations are backward compatible for one release (NFR-REL-008).
6. **Provider and region:** chosen by owner considering jurisdiction (OQ-10), budget, and managed PITR availability. **Owner approval required (OQ-06).**

7. **Implementation (Phase 14, 2026-12-02):** provider-neutral images, compose definition, release rehearsal, CI and release workflows, and runbooks: ADR-0024 and `docs/operations/`. Local stand-ins: MinIO is replaced by SeaweedFS (the MinIO images left Docker Hub). Nothing is deployed until the owner decides item 6.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Self-managed PostgreSQL in containers | Backups, PITR, and patching become our burden; higher risk |
| Kubernetes | Unnecessary for this scale; container platform or simple VM orchestration suffices |
| Serverless functions | Poor fit for Laravel queues and scheduler; not in baseline |

## Consequences

- **Positive:** Reproducible deploys; data durability handled by managed services.
- **Negative:** Managed services cost more than self-hosted; provider lock-in limited by standard PostgreSQL/Redis/S3 interfaces.
