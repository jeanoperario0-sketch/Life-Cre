# Life OS — Architecture (Phase 02)

| Field | Value |
|---|---|
| Phase | 02 — Architecture and UX |
| Version | 1.0 (draft for owner review) |
| Date | 2026-12-01 |
| Baseline | `docs/requirements/01-SRS.md` v1.0 (approved) |

## Documents

| # | Document | Contents |
|---|---|---|
| 01 | [System architecture](01-system-architecture.md) | System context, containers, backend and frontend components, deployment view, frontend/backend responsibilities, domain boundaries |
| 02 | [Module dependencies](02-module-dependencies.md) | Layers, dependency map, allowed edges, inversion points, cycle enforcement |
| 03 | [Cross-cutting design](03-cross-cutting-design.md) | Authentication, authorization and ownership, API, errors, logging, queues, scheduler, cache, storage, encryption, time |
| 04 | [Sensitive data flows](04-sensitive-data-flows.md) | Journal, wellness, finance flows; export and deletion; data inventory by store |
| 05 | [PWA and Capacitor](05-pwa-and-capacitor.md) | Build targets, caching, offline states, native design, platform limitations |
| 06 | [Threat model and privacy](06-threat-model-and-privacy.md) | Assets, actors, trust boundaries, STRIDE register, privacy-by-design checklist |
| UX 01 | [Navigation and journeys](../ux/01-navigation-and-journeys.md) | Navigation map, routes, guards, key journeys |
| UX 02 | [Wireframes](../ux/02-wireframes.md) | Onboarding, Today, planner, self-care, journal, finance |
| 07 | [Security implementation](07-security-implementation.md) | Controls as built, with their tests |
| 08 | [Planning rules](08-planning-rules.md) | Phase 08 habits, tasks, events, goals |
| 09 | [Journal, notes and growth](09-journal-and-growth.md) | Phase 09 privacy behavior: encryption, search, attachments, export, deletion |
| 10 | [Finance rules](10-finance-rules.md) | Phase 10 money: exact amounts, currency lock, months, budgets, reconciliation, export, deletion |
| 11 | [Notifications, reports and data use](11-notifications-and-reports.md) | Phase 11: preferences, quiet hours, retries and duplicate prevention, weekly summary, weekly and monthly reports, retention, no analytics or integrations |
| 12 | [Optional AI assistant: proposal and privacy review](12-ai-assistant-proposal.md) | Phase 12 proposal, not built: data flow, consent UX, threat model, provider abstraction, test plan, cost estimate, owner decisions |
| 13 | [Release QA report](13-release-qa-report.md) | Phase 13: test results, security, privacy, performance, accessibility, browsers, migrations, backup; severity-ranked defects; residual risks. Not a certification. Phase 14 status of the release defects in §7 |
| — | [Operations](../operations/README.md) | Phase 14: production images, deployment definition, secrets, database backups and restore, runtime services, CI/CD, monitoring, PWA, mobile scaffold, runbooks, release notes, go/no-go (ADR-0024) |
| 14 | [Offline, on one device](14-offline-local-first.md) | ADR-0027: on-device SQLite in a worker, lock rules, backup file format, cache-first updates, publishing to GitHub Pages, retired server and APK pieces still in the repository |
| ADR | [Decision index](../decisions/README.md) | ADR-0001 to ADR-0027 |

## Architecture at a glance

> **Since 2026-12-10 (ADR-0027) Life OS runs offline on one device:** data in on-device SQLite, a PIN lock, encrypted
> backups, an installable web app served from GitHub Pages, no server. The server-based design below and in 01–13 is
> kept for history and as the source of the business rules being moved to the device. Start at
> [14 — Offline, on one device](14-offline-local-first.md).

- **Style:** modular monolith, one Laravel API + one React SPA, monorepo (ADR-0001).
- **Boundaries:** 18 domains in 5 layers, downward-only dependencies, enforced by deptrac and dependency-cruiser in CI (ADR-0002).
- **Security core:** owner scope that fails closed + policies + 404 for other accounts (ADR-0004); cookie auth for web, tokens for native (ADR-0003).
- **Data:** PostgreSQL is the only source of truth, including sessions and idempotency keys; Redis holds no member data (ADR-0010).
- **Reliability:** UUIDv7 + version + idempotency keys (ADR-0005); reminders driven from PostgreSQL with Redis outbox (ADR-0009).
- **Privacy:** no C3 in logs, monitoring, queues, cache, notifications, or device storage (ADR-0011, ADR-0015); export/deletion through domain contracts with a deletion ledger (ADR-0013).

## Owner approval register

Nothing below blocks writing the Phase 03 foundation (repository, Docker, CI), except OQ-06 for staging and production hosting. Items marked "Blocks R1" must be closed before the affected feature is built.

| ID | Decision needed | Proposed answer | Where | Blocks R1 |
|---|---|---|---|---|
| OQ-04 | Reminder channels and defaults | In-app always; optional email reminders off by default in R1; web push R2; native push R3 | ADR-0009, ADR-0015 | Yes |
| OQ-06 | Hosting provider, region, targets | Managed PostgreSQL with PITR; RPO 1 h, RTO 4 h, 99.5 %, 35-day backups | ADR-0016 | Yes |
| OQ-08 | Operator access | No admin UI in R1; audited artisan commands; operator MFA | ADR-0004 | Yes |
| OQ-11 | Journal encryption | App-level AES-256-GCM, server-managed keys | ADR-0008 | Yes |
| OQ-12 | Deletion timing | 7-day cancellation window, complete within 30 days | ADR-0013 | Yes |
| OQ-21 | MFA optional or required | Optional for members, required for operators | ADR-0003 | No |
| OQ-22 | Session lifetime | Web 2 h idle + optional 30-day remember me; native long-lived with app lock | ADR-0003 | Yes |
| OQ-25 | Mobile OS minimums | Decide at R3 planning | ADR-0015 | No |
| UX-D1 | Day dial on Today in R1 | Defer to R2 (needs routine blocks) | UX 01 §5 | No |
| UX-D2 | Mobile nav with Insights (R2) | Five tabs; Insights via Today card and menu | UX 01 §5 | No |
| UX-D3 | Visual direction | Adopt prototype tokens and type as baseline | UX 01 §5, ADR-0014 | No |
| UX-D4 | "Habits" label becomes "Plan" in R2 | Yes | UX 01 §5 | No |

Open questions not repeated here (OQ-01, 02, 09, 10, 13, 16, 27, …) remain in `docs/requirements/OPEN-QUESTIONS.md`; this architecture works for every listed option of those questions.

## Requirements coverage of Phase 02 deliverables

| Deliverable (Phase 02 brief) | Where |
|---|---|
| 1. System context and component/container diagrams | 01 §1–§5 |
| 2. Module dependency map, allowed dependencies, cycle prevention | 02 |
| 3. Frontend/backend responsibilities and domain boundaries | 01 §6–§7 |
| 4. Auth, authorization, ownership, API, error, logging, queue, cache, scheduler, storage | 03; ADR-0003..0012 |
| 5. Sensitive-data flow diagrams | 04 |
| 6. PWA and Capacitor, platform limitations | 05; ADR-0015 |
| 7. Navigation map and key journeys | UX 01 |
| 8. Low-fidelity wireframes | UX 02 |
| 9. Threat model and privacy checklist | 06 |
| 10. ADRs | `docs/decisions/` |

## Not in this phase

ERD, data dictionary, and full OpenAPI specification (ARCH §14 items 4–5) are follow-up deliverables. The conceptual table list in 01 §7 is their starting point. No application code was written.
