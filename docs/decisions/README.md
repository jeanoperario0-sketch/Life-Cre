# Architecture Decision Records

Each ADR records one decision: context, decision, alternatives, consequences.

**Status values**

| Status | Meaning |
|---|---|
| Accepted | Decided by the architect within the approved SRS and baseline. Code may depend on it. |
| Proposed — owner approval required | Depends on an open owner decision. Code must not depend on it until approved. |
| Superseded by ADR-NNNN | Replaced; kept for history. |
| Amended by ADR-NNNN | Still in force except where the later ADR changes it. |

To change a decision, write a new ADR that supersedes the old one. Do not rewrite accepted ADRs except for typo fixes.

## Index

| ADR | Title | Status | Owner question |
|---|---|---|---|
| [0001](ADR-0001-modular-monolith-and-monorepo.md) | Modular monolith in a monorepo | Accepted | — |
| [0002](ADR-0002-module-boundaries-and-dependency-rules.md) | Module boundaries, dependency rules, cycle checks | Accepted | — |
| [0003](ADR-0003-authentication.md) | Authentication: Fortify + Sanctum, cookies for web, tokens for native | Accepted; session lifetime **Proposed**; amended by ADR-0027 (no sign-in) | OQ-21, OQ-22 |
| [0004](ADR-0004-ownership-and-authorization.md) | Ownership: fail-closed owner scope, policies, 404 | Accepted; operator path **Proposed**; amended by ADR-0027 (no server authorization) | OQ-08 |
| [0005](ADR-0005-record-identity-concurrency-idempotency.md) | UUIDv7, optimistic concurrency, idempotent creates | Accepted | — |
| [0006](ADR-0006-time-and-local-date-model.md) | Time and local-date model | Accepted | — |
| [0007](ADR-0007-api-conventions-and-error-envelope.md) | API conventions and error envelope | Accepted | — |
| [0008](ADR-0008-application-level-encryption-journal.md) | Application-level encryption for journal and notes | Accepted (owner, 2026-12-02); amended by ADR-0027 (key kept on the device, unwrapped by the PIN) | OQ-11 |
| [0009](ADR-0009-queues-scheduler-reminders.md) | Queues, scheduler, reminders | Accepted; channels **Proposed** | OQ-04 |
| [0010](ADR-0010-redis-usage-and-cache-policy.md) | Redis usage: no sensitive data | Accepted | — |
| [0011](ADR-0011-logging-audit-monitoring.md) | Logging, audit, monitoring with redaction | Accepted | — |
| [0012](ADR-0012-object-storage-and-files.md) | Object storage and files | Accepted; §3 amended by ADR-0024 | — |
| [0013](ADR-0013-export-and-deletion-pipeline.md) | Export and deletion pipeline, deletion ledger | Accepted; timing **Proposed** | OQ-12 |
| [0014](ADR-0014-frontend-architecture.md) | Frontend architecture | Accepted | UX-D3 (visual tokens) |
| [0015](ADR-0015-pwa-and-capacitor-strategy.md) | One codebase for web, PWA, Capacitor; online-first | Accepted; OS versions decided 2026-12-02; push timing **Proposed**; amended by ADR-0027 (offline-first, no Capacitor release) | OQ-04 |
| [0016](ADR-0016-deployment-topology.md) | Deployment topology | Layout accepted; provider and targets **Proposed** | OQ-06 |
| [0017](ADR-0017-auth-implementation-without-fortify.md) | Auth flows with Laravel primitives; hashed sessions and recovery codes; no remember-me | Accepted (supersedes ADR-0003 item 3) | OQ-22 |
| [0018](ADR-0018-habit-skips-streak-visibility-one-time-reminders.md) | Neutral habit skips, member-controlled streak visibility, one-time reminders | Accepted | — |
| [0019](ADR-0019-planning-defaults-and-plan-navigation.md) | Planning defaults (monthly clamping, event scopes, goal completion, block archive) and the "Plan" label | Accepted | UX-D4 |
| [0020](ADR-0020-reflection-templates-attachments-and-growth-scope.md) | Member-made reflection templates, image attachment limits, growth without learning goals | Accepted (owner, 2026-12-02) | OQ-13, CR-03 |
| [0021](ADR-0021-finance-money-handling.md) | Money as exact minor units with ISO 4217 decimal places, no rounding, carried-forward monthly budgets, currency lock and erase | Accepted (two items are assumptions for owner confirmation) | OQ-19, CR-04 |
| [0022](ADR-0022-notification-delivery-and-reports.md) | In-app and transactional email only; weekly summary off by default and deduplicated; queued security email; weekly and calendar-month reports computed on request; no analytics or integrations | Accepted (assumptions for owner confirmation) | OQ-04, OQ-18, OQ-26, UX-D2 |
| [0023](ADR-0023-optional-ai-assistant.md) | Optional AI assistant: three member-started features, goals/habits/routines only, review every send, untrusted output, one guard over swappable providers, limits and budget, content-free audit | **Proposed** — owner approval required | OQ-07 |
| [0024](ADR-0024-production-runtime.md) | Production runtime: images and roles, failover cache and queue (replaces the ADR-0009 outbox), readiness, edge headers, streamed attachments, Predis, staging guard, invitations, service worker, native minimum OS | Superseded by ADR-0027 for member data and runtime | OQ-06, OQ-08 |
| [0025](ADR-0025-hosted-android-test-build.md) | Android test build (APK) that loads the hosted web app; CI download; sideload only | Superseded by ADR-0027 for member data and runtime | OQ-06, OQ-28 |
| [0026](ADR-0026-home-server-over-tailscale.md) | Free home server on the owner's PC, private over Tailscale, separate `home` profile, owner-run backups | Superseded by ADR-0027 for member data and runtime | OQ-06 |
| [0027](ADR-0027-offline-single-device.md) | Offline on one device: on-device SQLite, PIN lock with the journal encrypted under it, PIN-only backups (accepted brute-force risk), installable web app on GitHub Pages, updates when online on Reload | Accepted (owner, 2026-12-10) | OQ-01, OQ-03 (closed) |
