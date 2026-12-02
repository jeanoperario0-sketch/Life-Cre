# Go/no-go checklist: R1 (web and PWA)

Decision owner: the product owner. Release only when every **Gate** row is ✅. Status as of 2026-12-02.
Legend: ✅ done and verified · ⏳ owner action or decision · ❌ not done.

## Owner decisions (block R1)

| # | Item | Status |
|---|---|---|
| G1 | Hosting provider, region, budget and backup targets (OQ-06, ADR-0016) | ⏳ |
| G2 | Single-person or multi-user (OQ-01); registration stays invite-only (OQ-02) and who sends invitations | ⏳ |
| G3 | Applicable law, privacy notice and terms written and reviewed (OQ-10); minimum age (OQ-09) | ⏳ |
| G4 | Deletion window (OQ-12), session lifetime (OQ-22), numeric parameters P-01..P-40 (OQ-27) | ⏳ |
| G5 | Notification channels for R1: in-app and transactional email only (OQ-04, ADR-0022) | ⏳ |
| G6 | Operator role (OQ-08); wellness and support content (OQ-13); R1 scope confirmed (OQ-16) | ⏳ |
| G7 | Product name and domain (OQ-28) | ⏳ |
| G8 | Error monitoring processor approved or explicitly deferred (D-31) | ⏳ |

## Build and quality

| # | Item | Status |
|---|---|---|
| Q1 | Backend: Pint and full Pest suite green | See the Phase 14 results in `docs/architecture/13-release-qa-report.md` |
| Q2 | Frontend: tsc, lint (0 errors), Vitest, production build green | Same |
| Q3 | Playwright mocked suite green; real-stack suite green | Same |
| Q4 | High-severity defects from Phase 13 fixed (D-01, D-02, D-03, D-35) | ✅ |
| Q5 | Remaining medium defects accepted or fixed (D-15, D-16 performance; D-04..D-10 fixed in Phase 13) | ⏳ owner accepts D-15, D-16 |
| Q6 | CI green on GitHub for the release commit, including secret scan | ⏳ repository on GitHub since 2026-12-02 |
| Q7 | Dependency audits clean (`composer audit`, `npm audit --omit=dev`) | ✅ local, 2026-12-02 |

## Infrastructure (on the chosen provider)

| # | Item | Status |
|---|---|---|
| I1 | Managed PostgreSQL 17 with PITR, encryption, TLS, `btree_gist`, app role ([database.md](database.md)) | ⏳ |
| I2 | Managed Redis with TLS and password; S3 bucket private, encrypted, versioned; SMTP with SPF, DKIM, DMARC | ⏳ |
| I3 | Separate staging and production accounts and secrets ([secrets.md](secrets.md)) | ⏳ |
| I4 | `LIFEOS_DATA_KEYS` generated and stored offline in two places, apart from backups | ⏳ |
| I5 | TLS certificate from a public CA; HTTP → HTTPS; HSTS | ⏳ (✅ in rehearsal, self-signed) |
| I6 | `TRUSTED_PROXIES` / `LIFEOS_REAL_IP_FROM` match the real proxy | ⏳ |
| I7 | Branch protection, `production` environment with required reviewer, tag rules ([ci-cd.md](ci-cd.md)) | ⏳ environments and deploy branch/tag policies set; protection and reviewer need GitHub Pro (owner stays on Free for now) |
| I8 | Uptime monitor and alert routes ([monitoring-and-alerts.md](monitoring-and-alerts.md)) | ⏳ |

## Release rehearsal (local, done)

| # | Item | Status |
|---|---|---|
| R1 | Production images build; API image non-root, no dev dependencies, no secrets | ✅ |
| R2 | Production configuration guard boots with safe settings and refuses unsafe ones | ✅ |
| R3 | Migrations as a release job; `/health/ready` all `ok` (database, cache, Redis, scheduler, queues) | ✅ |
| R4 | Security headers on app and API; no query strings in access logs; request IDs match logs | ✅ |
| R5 | Invite, registration and emailed verification end to end | ✅ |
| R6 | Smoke suite: 13 passed, 1 skipped by design, twice in a row | ✅ |
| R7 | Encrypted backup and restore drill; counts match | ✅ (rehearsal data) |
| R8 | Edge recovers after the API container is replaced | ✅ |

## Gate: before the first production release

| # | Item | Status |
|---|---|---|
| Gate 1 | G1–G7 decided; G8 decided or deferred in writing | ⏳ |
| Gate 2 | I1–I8 done on staging and production | ⏳ |
| Gate 3 | Staging deploy from the release workflow; smoke suite green on staging | ⏳ |
| Gate 4 | Restore drill on staging from a real provider backup and a secondary dump (NFR-BAK-005) | ⏳ |
| Gate 5 | Q1–Q7 green for the release commit | ⏳ (Q6) |
| Gate 6 | Accessibility spot check with a screen reader on the staging build | ⏳ |
| Gate 7 | Release notes final; rollback tag known; on-call owner available for 24 hours after release | ⏳ |

**Current decision: NO-GO.** The software and the release process are ready for a staging deployment; the owner
decisions and the provider setup above are not done.

## Not part of R1

Native store apps (scaffold only, see [mobile.md](mobile.md)); push and reminder email; AI assistant (ADR-0023,
Proposed); CR-01..CR-04.
