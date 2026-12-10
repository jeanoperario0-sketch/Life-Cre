# CLAUDE.md — Life OS

Guidance for Claude Code when working in this repository.
Source of truth: `life-os-technical-architecture.md` (v1.0, 2026-12-01). If this file and the architecture document disagree, the architecture document wins; flag the conflict.

## Role

Act as senior software architect, full-stack engineer, database designer, security-minded technical lead, and QA engineer for Life OS.

## Working agreement (every task)

1. **Work only on the requested phase.** If no phase or task is named, ask before building.
2. **Inspect before editing.** Read the relevant files and docs first.
3. **State assumptions** explicitly. Never invent requirements or silently expand scope; raise gaps as questions or open decisions.
4. **Propose a plan** before non-trivial changes.
5. **Make small changes**, one concern at a time.
6. **Add tests** with every behavior change.
7. **Run checks** (lint, type check, tests, build) and **report exact results**, including failures. Never claim tests passed unless they were actually run.
8. **Update docs and ADRs** (`docs/decisions/`) when behavior or architecture changes.

## Architecture principles

1. Modular monolith first. No microservices without evidence of need.
2. Clear domain boundaries. No cyclic dependencies between domains or frontend modules.
3. PostgreSQL is the source of truth. Redis is auxiliary (cache, queues) only. (Superseded by ADR-0027 for member data: on-device SQLite in the browser is the only store.)
4. Enforce authorization and record ownership on the server for every protected operation. (Superseded by ADR-0027 for member data: one member per device, no server; the PIN lock, `423 locked`, is the gate.)
5. Validate all input server-side.
6. Use migrations, transactions, API Resources, and documented error responses.
7. Thin controllers. Business rules live in focused services or domain actions.
8. Responsive and accessible interfaces from the start.
9. Do not invent requirements or silently expand scope.
10. Never expose journal, wellness, or finance data, or secrets, in logs.

## What this project is

Life OS is a cross-platform personal life-management app. One place for self-care (physical, mental, emotional), habits, goals, planning, journaling, personal development, and personal finance.

Targets: responsive web app, installable PWA, Android and iOS (Capacitor shells around the same web frontend). (Superseded by ADR-0027: an installable web app only; the Capacitor projects stay but nothing is released from them.)

## Current state

- Offline on one device (ADR-0027, accepted 2026-12-10; `docs/architecture/14-offline-local-first.md`): Life OS now runs offline as an installable web app for one member on one device, with no accounts and no sync. Data lives in on-device SQLite (WebAssembly, `opfs-sahpool`, in a Web Worker, `frontend/src/local/`); a PIN lock (6–12 digits) guards everything and holds the data key the journal is encrypted with once Journal moves to the device (Plan 4); backups are one encrypted file protected by the PIN only; the app installs from GitHub Pages under `/life-os-app/` (`npm run publish:site`; not yet published). The Laravel backend and server deployment are retired in practice and kept in the repository until a later plan removes them. Module screens are being ported to local storage in Plans 2–7. Offline Playwright suite: `npm run test:offline` (`frontend/e2e-offline`).
- Implementation started: Laravel backend (`backend/`) and React frontend (`frontend/`), run through Docker (`docker-compose.yml`). Built so far: Phase 05 account foundation and Phase 07 self-care: water, sleep, mood + emotions, gratitude with mood links, activity (custom types), meal notes (no photos, DB-02), focus sessions, care routines with daily checks, and in-app routine reminders (dispatcher `reminders:dispatch`, quiet hours, DST). Phase 08 planning: habits (schedules, neutral skips, member-controlled streaks, ADR-0018), tasks (repeats, one-time reminders), routine blocks, events with this/following edits, day planner, week/month calendar, goals with milestones and links; rules in `docs/architecture/08-planning-rules.md`. Navigation shows "Plan" (UX-D4). Phase 09 journal and growth: journal entries (free, gratitude, reflection) encrypted at the application level (ADR-0008 accepted, key ring `LIFEOS_DATA_KEYS`, rotation `lifeos:reencrypt`), autosaved drafts, tags, decrypt-and-match search, notes, member-made reflection templates (ADR-0020), private image attachments, skills, courses, library and learning sessions; privacy behavior in `docs/architecture/09-journal-and-growth.md`. Phase 10 finance (Money): expenses, income, categories with move-and-delete, carried-forward monthly budgets, savings goals and contributions, monthly summary, Today spend, export and an erase path; exact `bigint` minor units with ISO 4217 decimal places, decimal-string input never rounded, one currency per account locked while records exist (ADR-0021); rules in `docs/architecture/10-finance-rules.md`. Phase 11 notifications and reports: one preference model (weekly summary and journal prompt off by default, security and export notices locked on), Settings → Notifications with quiet hours, weekly summary notification (`summaries:dispatch`, deduplicated per week), queued security emails with retries, weekly and calendar-month reports on Insights (ADR-0022); rules in `docs/architecture/11-notifications-and-reports.md`. Phase 12 AI assistant is a proposal only (`docs/architecture/12-ai-assistant-proposal.md`, ADR-0023 Proposed): no provider, no SDK, no data sent; guard tests fail if an AI SDK is added before the owner approves AI-D1..AI-D11. Phase 13 release QA: `docs/architecture/13-release-qa-report.md` (severity-ranked defects, fixes with regression tests; §7 has the Phase 14 status; a test fails if any API route is missing from the contract). Phase 14 deployment (ADR-0024, `docs/operations/`): provider-neutral, nothing deployed or paid for, no DNS, no app published (OQ-06 open). Production images (`infrastructure/docker/*/Dockerfile.prod`), compose definition and env templates (`infrastructure/deployment/`), local release rehearsal (`scripts/release-rehearsal.sh`), `/health/ready` with scheduler and queue heartbeats, failover cache and queue to PostgreSQL (replaces the ADR-0009 outbox), Predis, invite-only first account via `php artisan lifeos:invite`, attachments streamed through the API from every disk, encrypted backup and restore-drill scripts, CI and release workflows (local git repository only, no remote, never run on GitHub), runbooks, R1 release notes draft and go/no-go checklist (currently no-go). PWA: manifest, icons, generated service worker (shell only, never `/api`), update banner, install menu item; offline Playwright suite `frontend/e2e-offline` (`npm run test:offline`; the server smoke suite `e2e-smoke` is retired). Capacitor 9 Android and iOS projects are a scaffold (no native sign-in; min Android 8.0 / iOS 16.0, OQ-25 decided); Android test APK loads the hosted app via `LIFEOS_APP_URL` and CI offers it as a download (ADR-0025, sideload only) (superseded by ADR-0027: APK retired, install from the browser). Free home server: `scripts/home-server.sh` runs the production images on the owner's PC as profile `home`, private over Tailscale (ADR-0026, `docs/operations/home-server.md`); `scripts/release-rehearsal.sh` takes `LIFEOS_PROFILE=rehearsal|home` (superseded by ADR-0027: no server or home server serves the app). Production and staging boot refuses unsafe settings (`App\Support\ProductionConfig`); `TRUSTED_PROXIES` for the TLS proxy. Not built: reminder email and push (OQ-04), product analytics (OQ-18), integrations (OQ-26), trend charts (FR-RPT-002), other Settings sections; shipped prompts, reflection and coping content (OQ-13), learning goals and CR-01..03, bills and bill reminders (CR-04), CSV import, multi-currency (OQ-19), bank or payment connections, any AI or external processing of journal content. See `backend/README.md`, `frontend/README.md`, `docs/architecture/07-security-implementation.md`.
- Phase 01 requirements (v1.0, approved 2026-12-01; open questions still open): `docs/requirements/01-SRS.md`, `USER-STORIES.md`, `OPEN-QUESTIONS.md`. Requirement IDs (FR-*, NFR-*, OFF-*, DATA-*), story IDs (US-*), and parameters (P-*) defined there are the reference for later phases. Do not treat an analyst recommendation in `OPEN-QUESTIONS.md` as a decision.
- `prototype/index.html` is a throwaway, single-file UI demo for investors. It is not the frontend codebase. Do not grow it into the real app.
- `docs/pitch/` holds investor pitch material.
- Phase 02 architecture: `docs/architecture/` (start at `README.md`), UX in `docs/ux/`, decisions in `docs/decisions/`. ADRs with status *Proposed* need owner approval before code depends on them.
- Phase 03 data design: `docs/database/ERD.md` (conventions, ownership strategy, ERDs, DDL specification, migration order) and `DATA-DICTIONARY.md`. Migrations must implement that DDL; money is `bigint` minor units, never floating point; no soft deletes; never run `down()` or destructive migrations against production.
- Phase 06 UI foundation: `frontend/` (React app; tokens, shadcn/ui components, layouts, navigation, read-only Today, notifications, auth pages). Design system doc: `docs/ux/03-design-system.md`. API contract: `docs/api/openapi.yaml`, implemented by the backend. Frontend tests parse its examples and backend tests check required, non-null fields against it; update the contract with every API change.
- Change requests CR-01..04 (health appointments, stress self-ratings, learning goals, bills and bill reminders) are NOT approved; do not build them (`OPEN-QUESTIONS.md`).
- The stack and example endpoints are **proposed**, not final. Do not treat them as immutable.

## Stack (baseline)

| Layer | Choice |
|---|---|
| Architecture | Modular monolith, monorepo |
| Frontend | React + TypeScript + Vite |
| UI | Tailwind CSS + shadcn/ui, Lucide React icons |
| Routing / data | React Router, TanStack Query |
| Forms / validation | React Hook Form + Zod |
| Backend | Laravel (PHP), REST under `/api/v1` |
| Auth | Laravel Sanctum |
| Database | PostgreSQL (source of truth) |
| Cache / queues | Redis, Laravel Queues + Scheduler |
| Files | S3-compatible object storage |
| Mobile / install | Capacitor, PWA service worker |
| Tests | Pest / PHPUnit, Vitest, Playwright |
| API docs | OpenAPI / Swagger |
| CI/CD | GitHub Actions |
| Runtime | Docker + Nginx |
| Scheduling | Laravel Scheduler |
| Monitoring | Sentry or equivalent |

Use maintained stable releases. Confirm versions when scaffolding; do not hard-code versions from memory.

## Target repository layout

```text
life-os/
├── frontend/          # React app (feature modules under src/modules/)
├── backend/           # Laravel app (domain code under app/Domain/)
├── infrastructure/    # docker/, nginx/, deployment/
├── docs/              # requirements/, architecture/, database/, api/, ux/, decisions/
├── scripts/
├── .github/workflows/
└── docker-compose.yml
```

### Frontend (`frontend/src/`)

- `app/` — router, providers, config.
- `components/ui/` and `components/shared/` — only genuinely reusable components.
- `modules/<feature>/` — each feature owns its pages, components, API functions, hooks, Zod schemas, and types. Modules: `dashboard`, `physical-care`, `mental-care`, `emotional-care`, `habits`, `goals`, `planner`, `calendar`, `journal`, `personal-development`, `finance`, `notifications`, `reports`.
- `services/api-client.ts` and `services/query-client.ts` — central API config and error handling.

### Backend (`backend/app/`)

- `Domain/<Name>/` — `Identity`, `PhysicalCare`, `MentalCare`, `EmotionalCare`, `Habits`, `Goals`, `Planner`, `Journal`, `Finance`.
- `Http/Controllers/Api/V1/`, `Http/Requests/` (Form Requests), `Http/Resources/` (API Resources), `Policies/`, `Jobs/`, `Notifications/`.

## Conventions

### Frontend

- Keep feature code inside its module. Promote to `components/shared` only when a second module needs it.
- Server state lives in TanStack Query. Do not copy API data into global UI state.
- Validate input on client (usability) and server (security). Client validation is never a security boundary.
- Build responsive and accessible from the start: keyboard focus, labels, contrast, reduced motion.

### Backend

- Thin controllers: authorize, validate, call a service or action, return an API Resource.
- Business rules go in focused domain services or actions, not controllers or models.
- Form Requests for validation. Policies for authorization on every protected resource.
- Wrap multi-step writes in database transactions.
- Push slow or retryable work (reminders, exports, emails) to queues.
- Every schema change is a migration. No manual DB edits.
- No extra abstraction layers (repositories, interfaces) without a concrete need.

### API

- Base path `/api/v1`. Resource-oriented routes, correct HTTP verbs.
- One consistent JSON envelope for success and error. Stable error codes. Standard validation error format.
- Paginate any collection that can grow (entries, expenses, journal).
- Document every endpoint in OpenAPI.
- Illustrative routes: `POST /auth/login`, `GET /me`, `GET /habits`, `POST /habit-entries`, `GET /goals`, `GET /journal-entries`, `POST /mood-entries`, `GET /expenses`.

## Security and privacy (non-negotiable)

Life OS stores journal, wellness, and financial data. Treat every change as touching sensitive data.

- Users access only their own records. Enforce with Policies server-side, not by hiding UI. (Superseded by ADR-0027 for member data: one member per device; the PIN lock gates every local route.)
- HTTPS everywhere outside local dev.
- Guard against mass assignment, SQL injection, XSS, CSRF.
- Secrets live in environment or secret management. Never commit `.env` or keys.
- Rate-limit auth and sensitive endpoints.
- Never log passwords, tokens, or journal/mood/finance content.
- Account export and account deletion are product requirements, not extras. Define export and deletion behavior for every sensitive data type.
- Collect only data a defined feature needs (data minimization).
- Encrypt and protect backups; test restores.
- Wellness features are personal tracking tools. Copy must never claim diagnosis or replace professional medical or mental-health care.

## Testing and delivery

- Backend: Pest feature tests for each endpoint, including an authorization test that proves user A cannot read user B's record.
- Frontend: Vitest for units and components. Playwright for critical flows (sign in, log habit, write journal entry, add expense).
- CI on every PR: lint, type check, tests, build. Merge only when green.
- Environments: local (Docker Compose), CI, staging, production. Staging runs acceptance and smoke tests before production.

## Roadmap order

1. Discovery (SRS, user stories) → 2. Architecture and UX (ADRs, wireframes, ERD) → 3. Foundation (repo, Docker, CI) → 4. Core platform (auth, profile, settings, API base) → 5. Self-care → 6. Planning → 7. Journal and personal development → 8. Finance → 9. Insights and notifications → 10. Optional AI and integrations → 11. Quality and release → 12. Mobile rollout.

Do not build a later phase's feature before the phase it depends on is in place.

## Open decisions — ask, do not assume

1. Single-user app or multi-user platform? (Decided by ADR-0027: one member per device, no accounts.)
2. Open registration or invite-only first release?
3. What works offline, and how are sync conflicts resolved? (Decided by ADR-0027: everything works offline on one device; no sync, so no conflicts.)
4. Notification channels: in-app, email, push?
5. Can finance and health records be exported or shared?
6. Hosting provider, region, budget, data retention?
7. AI in first release or later?

When a decision changes the baseline, record it as an ADR in `docs/decisions/`.

## Principle

Build the platform foundation once, then ship modules incrementally. Prefer the simplest design that meets validated requirements. Add infrastructure only when a clear need exists.
