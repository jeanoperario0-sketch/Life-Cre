# 01 — System Architecture

| Field | Value |
|---|---|
| Phase | 02 — Architecture and UX |
| Version | 1.0 (draft for owner review) |
| Date | 2026-12-01 |
| Baseline | `docs/requirements/01-SRS.md` v1.0 |

This document gives the system context, containers, backend and frontend components, deployment view, responsibilities, and domain boundaries. Decisions are recorded in `docs/decisions/`. Items that need owner approval are marked **[OWNER]**.

---

## 1. System context

```mermaid
flowchart LR
    member(["Member<br/>(account owner)"])
    guest(["Guest<br/>(not signed in)"])
    operator(["Operator<br/>[OWNER: OQ-08]"])

    subgraph lifeos["Life OS (one deployable system)"]
        sys["Life OS<br/>Web app, PWA, Android, iOS<br/>+ Laravel API"]
    end

    email["Transactional email provider<br/>[OWNER: OQ-06]"]
    push["Push services<br/>Web Push (VAPID), APNs, FCM<br/>[OWNER: OQ-04]"]
    storage["S3-compatible object storage"]
    sentry["Error monitoring<br/>(Sentry or equivalent)"]
    hibp["Breached-password check<br/>(optional, k-anonymity)"]
    ai["AI provider<br/>(Later, OQ-07)"]

    guest -->|"register, sign in, reset password"| sys
    member -->|"track, plan, write, export, delete"| sys
    operator -->|"scripted, audited commands only"| sys
    sys -->|"verification, reset, security notices"| email
    sys -->|"generic reminder text only"| push
    sys -->|"exports, attachments (R2)"| storage
    sys -->|"scrubbed error events"| sentry
    sys -->|"5-char hash prefix"| hibp
    sys -.->|"only after opt-in"| ai
```

**Trust rule:** no external system receives C3 (sensitive) content, except the AI provider after explicit member opt-in (FR-AI-001..003). Push and email providers receive generic text only (FR-NOT-006).

---

## 2. Containers

```mermaid
flowchart TB
    subgraph client["Client devices"]
        spa["Web SPA / PWA<br/>React + TypeScript + Vite<br/>Service worker: app shell only"]
        cap["Android / iOS shells (R3)<br/>Capacitor wrapping the same SPA build"]
    end

    subgraph edge["Edge"]
        nginx["Nginx<br/>TLS termination, HSTS, security headers<br/>serves SPA static files<br/>proxies /api and /sanctum to PHP-FPM"]
    end

    subgraph app["Application (one Laravel codebase, several processes)"]
        api["API process<br/>PHP-FPM, Laravel<br/>/api/v1 REST"]
        worker["Queue workers<br/>php artisan queue:work<br/>queues: critical, default, reminders, exports, maintenance"]
        sched["Scheduler<br/>php artisan schedule:work<br/>one instance"]
    end

    subgraph data["Data services"]
        pg[("PostgreSQL<br/>source of truth<br/>sessions, jobs failures, idempotency keys")]
        redis[("Redis<br/>queues, rate-limit counters,<br/>scheduler locks, C0/C1 cache")]
        s3[("S3-compatible storage<br/>private buckets<br/>exports, attachments")]
    end

    spa -->|"HTTPS, same origin, session cookie + CSRF"| nginx
    cap -->|"HTTPS, bearer token"| nginx
    nginx --> api
    api --> pg
    api --> redis
    api --> s3
    worker --> pg
    worker --> redis
    worker --> s3
    sched -->|"dispatch jobs"| redis
    sched --> pg
```

| Container | Technology | Responsibility | Scales by |
|---|---|---|---|
| Web SPA / PWA | React, TypeScript, Vite, Tailwind, shadcn/ui, TanStack Query, React Router, React Hook Form, Zod | All user interface; client validation for usability; server-state caching in memory; offline detection | CDN or Nginx static files |
| Capacitor shells (R3) | Capacitor | Package the SPA; native push, secure token storage, biometrics, privacy screen | App stores |
| Nginx | Nginx | TLS, headers, static files, reverse proxy, request size limits | Horizontal |
| API process | Laravel on PHP-FPM | Authentication, authorization, validation, business rules, persistence, API resources | Horizontal (stateless) |
| Queue workers | Laravel queues | Emails, reminders, exports, deletions, purges | Horizontal per queue |
| Scheduler | Laravel scheduler | Time-based dispatch (reminders every minute, purges daily) | One active instance (`onOneServer`) |
| PostgreSQL | Managed PostgreSQL with PITR | All durable data, including web sessions and idempotency keys | Vertical first; read replica later if needed |
| Redis | Managed Redis | Queue transport, rate limiter, locks, non-sensitive cache | Vertical |
| Object storage | S3-compatible | Export archives, attachments (R2) | Provider-managed |

Same-origin hosting for the web app (`https://<app-domain>/` for the SPA and `https://<app-domain>/api/v1` for the API) removes CORS for web and keeps Sanctum cookie auth simple (ADR-0003). Domain names are pending OQ-06 and OQ-28.

---

## 3. Backend components (inside the Laravel application)

```mermaid
flowchart TB
    subgraph http["HTTP layer (app/Http)"]
        mw["Middleware<br/>auth:sanctum, verified, throttle,<br/>request id, security headers, idempotency"]
        ctrl["Controllers/Api/V1<br/>thin: authorize, validate, call action, return resource"]
        req["Form Requests<br/>server-side validation"]
        res["API Resources<br/>response shape"]
    end

    subgraph domain["Domain modules (app/Domain/*)"]
        actions["Actions / Services<br/>business rules, transactions"]
        models["Eloquent models<br/>owner scope, version, UUID"]
        policies["Policies<br/>ownership + state checks"]
        events["Domain events"]
        contracts["Public contracts<br/>(Contracts/*, Queries/*)"]
    end

    subgraph support["Platform support"]
        shared["Shared kernel<br/>Ownership, LocalDate, Money, Ids, Errors"]
        jobs["Jobs (queued)"]
        notif["Notification channels<br/>mail, database, push"]
        audit["Security audit writer"]
        logctx["Logging context + redaction"]
    end

    mw --> ctrl
    ctrl --> req
    ctrl --> policies
    ctrl --> actions
    ctrl --> res
    actions --> models
    actions --> events
    actions --> jobs
    actions --> audit
    models --> shared
    jobs --> actions
    jobs --> notif
```

Request path for every protected call (SRS §3, NFR-SEC-005):

1. Nginx adds no application logic; it forwards with a request ID header.
2. Middleware authenticates (session or token), checks `active` account state and email verification, applies rate limits, sets owner context and log context, and checks the `Idempotency-Key` on create requests.
3. Route model binding resolves records through the owner scope, so another account's record is "not found" (HTTP 404).
4. The controller calls `authorize()` (policy) and a Form Request validates input.
5. One action performs the use case inside a database transaction when it writes more than one row.
6. An API Resource shapes the response inside the standard envelope (ADR-0007).

---

## 4. Frontend components

```mermaid
flowchart TB
    subgraph app["src/app"]
        router["Router<br/>route guards: signed in, verified, module visible"]
        providers["Providers<br/>QueryClient, theme, auth session, online status"]
        config["Config<br/>API base URL, feature flags"]
    end
    subgraph shared["src/components, src/lib, src/services"]
        ui["components/ui<br/>shadcn/ui primitives"]
        sharedc["components/shared<br/>AppShell, PageHeader, EmptyState,<br/>OfflineBanner, ConflictDialog, ConfirmDialog"]
        apiclient["services/api-client.ts<br/>fetch wrapper, CSRF, idempotency keys,<br/>error envelope parsing"]
        qc["services/query-client.ts<br/>TanStack Query defaults"]
        lib["lib<br/>dates (time zone), money formatting, a11y helpers"]
    end
    subgraph modules["src/modules/*"]
        feat["Feature module<br/>pages, components, api.ts, hooks.ts,<br/>schemas.ts (Zod), types.ts, index.ts (public API)"]
    end

    router --> feat
    feat --> sharedc
    feat --> ui
    feat --> apiclient
    feat --> lib
    providers --> qc
    apiclient --> qc
```

Frontend rules (ADR-0014): server data lives only in TanStack Query; no global store duplicates it. Feature modules import other modules only through their `index.ts`. C3 data is never written to `localStorage`, `IndexedDB`, or Cache Storage (OFF-002).

---

## 5. Deployment view **[OWNER: OQ-06]**

```mermaid
flowchart LR
    subgraph prod["Production (provider and region: OQ-06)"]
        lb["Load balancer / TLS"]
        n1["nginx container"]
        a1["api container (php-fpm)"]
        w1["worker container"]
        s1["scheduler container"]
        mpg[("Managed PostgreSQL<br/>PITR, encrypted")]
        mredis[("Managed Redis<br/>private network")]
        bucket[("Private S3 buckets<br/>SSE, lifecycle rules")]
    end
    backup[("Backups in separate<br/>account or region")]
    lb --> n1 --> a1
    a1 --> mpg
    a1 --> mredis
    a1 --> bucket
    w1 --> mpg
    w1 --> mredis
    w1 --> bucket
    s1 --> mredis
    s1 --> mpg
    mpg -->|"daily full + WAL"| backup
```

All application containers come from one Docker image with different commands (ADR-0016). Environments: local (Docker Compose), CI, staging, production (ARCH §10). Staging uses synthetic data only (NFR-PRV-008).

---

## 6. Frontend and backend responsibilities

| Concern | Frontend (SPA / Capacitor) | Backend (Laravel API) |
|---|---|---|
| Authentication | Shows forms; holds no password; web relies on HttpOnly cookie; native stores token in Keychain/Keystore (R3) | Verifies credentials, MFA, sessions, tokens; rate limits; audit events |
| Authorization | Hides actions the member cannot take (usability only) | **Authoritative.** Owner scope + policies on every request |
| Validation | Zod schemas for instant feedback | **Authoritative.** Form Requests; same limits (P-09, P-10) |
| Local date | Sends `local_date` for day-bound actions using the profile time zone | Validates `local_date` is within ±1 day of server "today" in that zone; computes streaks, reports |
| Business rules | None beyond display formatting | Streaks, progress, budgets, deletion rules, reminder timing |
| Money | Formats for display; parses input to minor units | Stores integer minor units + currency; rejects invalid precision |
| Concurrency | Sends `version`; shows conflict dialog on 409 | Optimistic lock; returns current record on 409 |
| Idempotency | Generates one `Idempotency-Key` per user action; reuses it on retry | Stores key + response for P-35; replays response |
| Offline | Detects, shows banner, keeps input in memory, refetches on reconnect | None (online-first R1) |
| Notifications | Inbox UI, preferences UI, push permission flow | Scheduling, delivery, preferences enforcement, generic text |
| Export and deletion | Request and confirm flows | Jobs, archive building, erasure, ledger |
| Accessibility | WCAG 2.2 AA in all components | Error messages written for display; no HTML in API text |
| Logging | No analytics in R1 (OQ-18); errors to monitoring with scrubbing | Structured logs with redaction; audit table |

---

## 7. Domain boundaries

Backend domains live in `app/Domain/<Name>/`. Each frontend feature module in `src/modules/<name>/` maps to one or more domains. Data ownership is exclusive: only the owning domain writes its tables.

| Domain (backend) | Owns (tables, conceptual) | Frontend module(s) | SRS | Release |
|---|---|---|---|---|
| `Shared` (kernel) | none | `lib`, `components/shared` | — | R1 |
| `Identity` | users, profiles, preferences, sessions, personal access tokens, MFA secrets, recovery codes, invitations, consents, module visibility | `auth`, `onboarding`, `settings` | FR-CORE-001..011, 017, 018 | R1 |
| `Audit` | security_events | `settings` (own events, SHOULD) | NFR-SEC-012 | R1 |
| `Notifications` | notifications (inbox), notification_preferences, quiet_hours, reminder_rules, reminder_deliveries, push_devices | `notifications`, `settings` | FR-NOT-* | R1 |
| `Files` | file_objects (metadata) | used by `journal` | FR-CORE-015 | R2 |
| `PhysicalCare` | water_entries, water_goals, sleep_logs, activities, activity_types, care_routines, care_routine_steps, care_routine_checks, meals | `physical-care` | FR-PHY-* | R1/R2 |
| `MentalCare` | focus_sessions | `mental-care` | FR-MEN-001 | R2 |
| `EmotionalCare` | mood_checkins, emotion_tags, wellbeing_activities, wellbeing_completions | `emotional-care` | FR-EMO-001, 003 | R1/R2 |
| `Habits` | habits, habit_schedules (versioned), habit_completions | `habits` | FR-HAB-* | R1 |
| `Journal` | journal_entries (types: free, gratitude, reflection), journal_drafts, journal_tags, notes, prompts (C0) | `journal` | FR-JRN-*, FR-EMO-002, FR-MEN-002 | R1/R2 |
| `PersonalDevelopment` | skills, courses, library_items, learning_sessions | `personal-development` | FR-DEV-*, FR-MEN-003 | R3 |
| `Planner` | tasks, routine_blocks, events, event_exceptions | `planner`, `calendar` | FR-PLAN-* | R2 |
| `Goals` | goals, milestones, goal_links | `goals` | FR-GOAL-* | R2 |
| `Finance` | expense_categories, expenses, incomes, budgets, savings_goals, savings_contributions | `finance` | FR-FIN-* | R1/R2 |
| `Dashboard` | none (read model) | `dashboard` | FR-CORE-012 | R1 |
| `Reports` | none in R2 (read model) | `reports` | FR-RPT-* | R2 |
| `Privacy` | data_exports, account_deletions, deletion_ledger | `settings` | FR-CORE-013, 014, NFR-BAK-007 | R1 |
| `Assistant` | ai_consents, ai_conversations | `assistant` | FR-AI-* | Later |

Boundary decisions that differ from the ARCH folder list:

1. **Learning sessions live in `PersonalDevelopment`, not `MentalCare`.** Skills, courses, and library items own their learning time; putting sessions in `MentalCare` would create a two-way dependency (SRS A-08). The mental-care screen reads them through `PersonalDevelopment` queries.
2. **Gratitude and reflections live in `Journal`** (SRS A-09). The emotional-care and mental-care screens create them through journal endpoints.
3. **`Dashboard`, `Reports`, `Privacy`, and `Assistant` own no member content.** They read other domains through published query contracts (see `02-module-dependencies.md`).
4. **`Audit`, `Privacy`, `Files` are added** as platform domains. ARCH did not list them; they keep security, export/deletion, and file concerns out of feature domains.

The conceptual entity list above is input for the Phase 02 follow-up deliverables named in ARCH §14 (ERD, data dictionary, OpenAPI). Those are not part of this document.

---

## 8. Owner approvals referenced here

| Item | Question | Where decided |
|---|---|---|
| Operator access path | OQ-08 | ADR-0004, §1 |
| Hosting, region, providers | OQ-06 | ADR-0016 |
| Push channel timing | OQ-04 | ADR-0009, ADR-0015 |
| Domain names | OQ-06, OQ-28 | §2 |
