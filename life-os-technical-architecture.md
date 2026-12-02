# Life OS --- Technical Architecture & Technology Stack

**Document type:** Technical architecture baseline\
**Status:** Proposed --- subject to confirmation during requirements
discovery\
**Version:** 1.0\
**Date:** 2026-12-01

------------------------------------------------------------------------

## 1. Project overview

**Life OS** is a cross-platform personal life-management application. It
brings self-care, health routines, mental and emotional well-being,
habits, goals, planning, journaling, personal development, and finance
tracking into one application.

### Product objectives

-   Provide one organized place to manage personal routines and goals.
-   Support desktop, tablet, and mobile experiences.
-   Keep personal data private, secure, and accessible across devices.
-   Use a modular architecture that can evolve without premature
    complexity.
-   Provide a foundation for future integrations and optional AI
    assistance.

### Target platforms

-   Responsive web application
-   Installable Progressive Web App (PWA)
-   Android application
-   iOS application

------------------------------------------------------------------------

## 2. Recommended technology stack

The baseline recommendation is a **modular monolith** with a shared API
and a cross-platform frontend.

  -----------------------------------------------------------------------
  Layer                   Recommended technology  Responsibility
  ----------------------- ----------------------- -----------------------
  Frontend framework      React                   User interface

  Language                TypeScript              Type-safe application
                                                  code

  Build tooling           Vite                    Development server and
                                                  production builds

  Styling                 Tailwind CSS            Responsive styling

  UI components           shadcn/ui               Accessible, reusable
                                                  interface components

  Icons                   Lucide React            Consistent iconography

  Routing                 React Router            Client-side navigation

  Server-state management TanStack Query          API fetching, caching,
                                                  and mutations

  Forms                   React Hook Form         Form state and
                                                  submission

  Validation              Zod                     Client-side schema
                                                  validation

  Backend framework       Laravel                 API, business rules,
                                                  and application
                                                  services

  Backend language        PHP                     Server-side
                                                  implementation

  API style               REST, versioned under   Frontend/backend
                          `/api/v1`               contract

  Authentication          Laravel Sanctum         Session or token-based
                                                  API authentication

  Primary database        PostgreSQL              Durable relational data

  Cache and queues        Redis                   Caching and queue
                                                  infrastructure

  Background processing   Laravel Queues and      Reminders and
                          Scheduler               asynchronous jobs

  File storage            S3-compatible object    User uploads and
                          storage                 generated files

  Mobile packaging        Capacitor               Android and iOS
                                                  application shells

  Web installation        PWA / Service Worker    Installable web
                                                  experience

  Backend tests           Pest / PHPUnit          Backend unit and
                                                  feature tests

  Frontend tests          Vitest                  Frontend unit and
                                                  component tests

  End-to-end tests        Playwright              Browser workflow tests

  API documentation       OpenAPI / Swagger       API contract
                                                  documentation

  Version control         Git and GitHub          Source control and
                                                  collaboration

  CI/CD                   GitHub Actions          Automated checks and
                                                  deployment

  Containers              Docker                  Reproducible
                                                  development and
                                                  deployment

  Web server / reverse    Nginx                   HTTP routing and static
  proxy                                           asset serving

  Error monitoring        Sentry                  Runtime error reporting
  -----------------------------------------------------------------------

### Stack selection notes

-   Start with a modular monolith. Do not introduce microservices until
    real scaling or team boundaries justify them.
-   Use PostgreSQL as the source of truth. Redis is an auxiliary
    cache/queue service, not the primary database.
-   Capacitor packages the web frontend for mobile. Native plugins may
    be added for platform capabilities such as push notifications and
    secure device storage.
-   A PWA improves installability and offline capabilities, but browser
    support and background execution limits must be considered.
-   Confirm supported versions and compatibility when creating the
    project; use maintained stable releases rather than hard-coding
    versions in this baseline.

------------------------------------------------------------------------

## 3. High-level system architecture

``` mermaid
flowchart TB
    subgraph Clients["Client / Presentation Layer"]
        WEB["Responsive Web App<br/>React + TypeScript"]
        PWA["Installable PWA<br/>Service Worker"]
        AND["Android App<br/>Capacitor"]
        IOS["iOS App<br/>Capacitor"]
    end

    EDGE["HTTPS / Nginx / TLS"]
    API["Laravel REST API<br/>/api/v1"]
    AUTH["Authentication & Authorization<br/>Laravel Sanctum"]
    APP["Application Services<br/>Validation • Use Cases • Business Rules"]

    subgraph Data["Infrastructure & Data Layer"]
        DB[("PostgreSQL<br/>Primary database")]
        REDIS[("Redis<br/>Cache and queues")]
        FILES[("S3-compatible storage<br/>Files and images")]
        QUEUE["Queue Workers"]
        SCHED["Laravel Scheduler"]
    end

    WEB --> EDGE
    PWA --> EDGE
    AND --> EDGE
    IOS --> EDGE
    EDGE --> API
    API --> AUTH
    AUTH --> APP
    APP --> DB
    APP --> REDIS
    APP --> FILES
    APP --> QUEUE
    SCHED --> REDIS
    REDIS --> QUEUE
    QUEUE --> DB
    QUEUE --> FILES
```

### Request flow

1.  A user interacts with the web or mobile client.
2.  The client sends an HTTPS request to the versioned Laravel API.
3.  Authentication and authorization middleware verifies the request.
4.  Application services validate input and execute business rules.
5.  Data is read from or written to PostgreSQL; Redis and object storage
    are used where appropriate.
6.  Long-running work is dispatched to background queues.
7.  The API returns a consistent response to the client.

------------------------------------------------------------------------

## 4. Functional module map

The following is the proposed product module structure. The detailed
scope of each module will be finalized in the Software Requirements
Specification (SRS).

``` mermaid
flowchart TB
    LIFE["Life OS"]

    LIFE --> CORE["Core Platform"]
    LIFE --> CARE["Self-Care"]
    LIFE --> PLAN["Planning & Productivity"]
    LIFE --> PERSONAL["Personal Development"]
    LIFE --> FINANCE["Finance"]
    LIFE --> INSIGHT["Insights & Assistance"]

    CORE --> AUTH["Authentication & Profile"]
    CORE --> PREF["Preferences & Settings"]
    CORE --> NOTIFY["Notifications"]
    CORE --> FILE["File Management"]

    CARE --> PHYS["Physical Care"]
    CARE --> MENTAL["Mental Care"]
    CARE --> EMO["Emotional Care"]

    PHYS --> SKIN["Skincare & Hygiene"]
    PHYS --> NUTR["Nutrition & Water"]
    PHYS --> MOVE["Exercise & Activity"]
    PHYS --> SLEEP["Sleep & Health Records"]

    MENTAL --> LEARN["Learning & Reading"]
    MENTAL --> FOCUS["Focus & Reflection"]

    EMO --> MOOD["Mood & Emotion Tracking"]
    EMO --> GRAT["Gratitude & Journaling"]
    EMO --> COPING["Well-being Activities"]

    PLAN --> HABIT["Habit Tracker"]
    PLAN --> GOAL["Goals"]
    PLAN --> TASK["Tasks & Daily Planner"]
    PLAN --> CAL["Calendar & Routines"]

    PERSONAL --> JOURNAL["Journal & Notes"]
    PERSONAL --> SKILL["Skills & Courses"]
    PERSONAL --> LIBRARY["Personal Library"]

    FINANCE --> INCOME["Income"]
    FINANCE --> EXPENSE["Expenses"]
    FINANCE --> BUDGET["Budgets & Savings"]

    INSIGHT --> REPORT["Reports & Analytics"]
    INSIGHT --> AI["Optional AI Assistant"]
```

------------------------------------------------------------------------

## 5. Frontend architecture

Use a feature-oriented structure. Each feature should own its pages,
components, API functions, hooks, schemas, and types where practical.

``` text
frontend/
├── public/
├── src/
│   ├── app/
│   │   ├── router/
│   │   ├── providers/
│   │   └── config/
│   ├── components/
│   │   ├── ui/
│   │   └── shared/
│   ├── modules/
│   │   ├── dashboard/
│   │   ├── physical-care/
│   │   ├── mental-care/
│   │   ├── emotional-care/
│   │   ├── habits/
│   │   ├── goals/
│   │   ├── planner/
│   │   ├── calendar/
│   │   ├── journal/
│   │   ├── personal-development/
│   │   ├── finance/
│   │   ├── notifications/
│   │   └── reports/
│   ├── hooks/
│   ├── lib/
│   ├── services/
│   │   ├── api-client.ts
│   │   └── query-client.ts
│   ├── styles/
│   ├── types/
│   └── main.tsx
├── tests/
├── package.json
└── vite.config.ts
```

### Frontend conventions

-   Keep feature-specific code inside its module.
-   Put genuinely reusable components in `components/shared` or
    `components/ui`.
-   Centralize API configuration and error handling.
-   Use TanStack Query for remote server state; avoid duplicating API
    data in global UI state.
-   Validate user input on both client and server. Client validation is
    for usability, not a security boundary.
-   Keep responsive layouts and accessibility in the design system from
    the beginning.

------------------------------------------------------------------------

## 6. Backend architecture

Organize Laravel around business domains and application
responsibilities. Laravel's conventional directories can remain in place
while domain-specific code is grouped consistently.

``` text
backend/
├── app/
│   ├── Domain/
│   │   ├── Identity/
│   │   ├── PhysicalCare/
│   │   ├── MentalCare/
│   │   ├── EmotionalCare/
│   │   ├── Habits/
│   │   ├── Goals/
│   │   ├── Planner/
│   │   ├── Journal/
│   │   └── Finance/
│   ├── Http/
│   │   ├── Controllers/Api/V1/
│   │   ├── Middleware/
│   │   ├── Requests/
│   │   └── Resources/
│   ├── Jobs/
│   ├── Notifications/
│   ├── Policies/
│   └── Providers/
├── bootstrap/
├── config/
├── database/
│   ├── factories/
│   ├── migrations/
│   └── seeders/
├── routes/
│   ├── api.php
│   └── web.php
├── storage/
├── tests/
│   ├── Feature/
│   └── Unit/
└── composer.json
```

### Backend conventions

-   Controllers should remain thin: validate/authorize, call application
    services, and return API resources.
-   Put business rules in focused services or domain actions rather than
    controllers.
-   Use Form Requests for request validation and Policies for
    authorization.
-   Use API Resources to control response shape.
-   Use database transactions for multi-step writes that must succeed or
    fail together.
-   Use queues for slow or retryable tasks.
-   Use migrations for every schema change.
-   Keep domain modules separated logically without creating unnecessary
    abstraction layers.

------------------------------------------------------------------------

## 7. Repository structure

A monorepo is recommended initially because one team can coordinate
frontend, backend, documentation, and deployment in one place.

``` text
life-os/
├── frontend/
├── backend/
├── infrastructure/
│   ├── docker/
│   ├── nginx/
│   └── deployment/
├── docs/
│   ├── requirements/
│   ├── architecture/
│   ├── database/
│   ├── api/
│   ├── ux/
│   └── decisions/
├── scripts/
├── .github/
│   └── workflows/
├── .gitignore
├── README.md
└── docker-compose.yml
```

------------------------------------------------------------------------

## 8. Security and privacy baseline

Life OS may contain sensitive personal journal, wellness, and financial
information. Treat privacy and security as foundational requirements.

-   Enforce HTTPS in all deployed environments.
-   Use secure authentication and server-side authorization checks.
-   Ensure users can access only their own records unless an explicitly
    authorized sharing feature is designed.
-   Validate and normalize all incoming data on the server.
-   Protect against mass assignment, injection, cross-site scripting,
    and cross-site request forgery where applicable.
-   Store secrets in environment/secret management systems, never in
    source control.
-   Apply rate limits to authentication and sensitive endpoints.
-   Encrypt backups and storage; define retention and deletion policies.
-   Log security-relevant events without logging passwords, tokens, or
    private journal content.
-   Provide account export and deletion workflows as product
    requirements.
-   Establish backup schedules and regularly test restoration.
-   Collect only data needed for defined product features.

**Important:** Wellness features should be presented as personal
tracking and informational tools, not as a diagnosis or substitute for
professional medical or mental-health care.

------------------------------------------------------------------------

## 9. API conventions

-   Base path: `/api/v1`
-   Use resource-oriented endpoints and appropriate HTTP methods.
-   Use consistent JSON response structures.
-   Use pagination for potentially large collections.
-   Apply authorization policies to every protected resource.
-   Document request and response schemas with OpenAPI.
-   Use stable error codes and validation response formats.

Example endpoint groups:

  Resource          Example endpoint
  ----------------- -------------------------------
  Authentication    `POST /api/v1/auth/login`
  Current profile   `GET /api/v1/me`
  Habits            `GET /api/v1/habits`
  Habit entries     `POST /api/v1/habit-entries`
  Goals             `GET /api/v1/goals`
  Journal entries   `GET /api/v1/journal-entries`
  Mood entries      `POST /api/v1/mood-entries`
  Expenses          `GET /api/v1/expenses`

These are illustrative routes, not a finalized API contract.

------------------------------------------------------------------------

## 10. Environments and delivery pipeline

Recommended environments:

-   **Local:** developer machines using Docker Compose where useful.
-   **Test/CI:** automated linting, static checks, and test execution.
-   **Staging:** production-like environment for acceptance testing.
-   **Production:** secured deployment with monitoring, backups, and
    rollback procedures.

``` mermaid
flowchart LR
    DEV["Developer changes"] --> PR["GitHub Pull Request"]
    PR --> CI["GitHub Actions"]
    CI --> LINT["Lint & Type Checks"]
    CI --> TEST["Automated Tests"]
    CI --> BUILD["Build Artifacts"]
    LINT --> GATE{"All checks pass?"}
    TEST --> GATE
    BUILD --> GATE
    GATE -->|No| FIX["Resolve Issues"]
    FIX --> PR
    GATE -->|Yes| STAGE["Deploy to Staging"]
    STAGE --> QA["Acceptance & Smoke Tests"]
    QA --> APPROVE{"Release approved?"}
    APPROVE -->|No| FIX
    APPROVE -->|Yes| PROD["Deploy to Production"]
    PROD --> MON["Monitor & Back Up"]
```

------------------------------------------------------------------------

## 11. Development roadmap

  -----------------------------------------------------------------------
  Phase                   Scope                   Main deliverables
  ----------------------- ----------------------- -----------------------
  01                      Discovery and           SRS, user stories,
                          requirements            acceptance criteria

  02                      Architecture and UX     Architecture diagrams,
                                                  ADRs, wireframes, ERD

  03                      Project foundation      Repository, Docker, CI,
                                                  coding standards

  04                      Core platform           Authentication,
                                                  profile, settings, API
                                                  foundation

  05                      Self-care               Physical, mental,
                                                  emotional tracking

  06                      Planning                Habits, goals, tasks,
                                                  routines, calendar

  07                      Personal records        Journal, notes,
                                                  personal development

  08                      Finance                 Income, expenses,
                                                  budgets, savings

  09                      Insights                Reports, analytics,
                                                  notifications

  10                      Advanced capabilities   Optional AI and
                                                  integrations

  11                      Quality and release     Security review,
                                                  accessibility,
                                                  performance, deployment

  12                      Mobile rollout          Capacitor builds,
                                                  device testing, store
                                                  preparation
  -----------------------------------------------------------------------

------------------------------------------------------------------------

## 12. Architecture decision summary

  Decision             Baseline
  -------------------- ------------------------------
  Architecture style   Modular monolith
  Repository           Monorepo
  Frontend             React + TypeScript + Vite
  UI system            Tailwind CSS + shadcn/ui
  Backend              Laravel
  API                  Versioned REST
  Authentication       Laravel Sanctum
  Database             PostgreSQL
  Cache / queues       Redis
  File storage         S3-compatible object storage
  Mobile               Capacitor
  Web installability   PWA
  Testing              Pest, Vitest, Playwright
  CI/CD                GitHub Actions
  Deployment           Docker + Nginx
  Monitoring           Sentry

------------------------------------------------------------------------

## 13. Open decisions before implementation

The following items require confirmation during discovery:

1.  Single-user personal app or multi-user platform?
2.  Is account registration required, or should the first release be
    private/invitation-only?
3.  Which data should work offline, and how should synchronization
    conflicts be handled?
4.  Which notification channels are required: in-app, email, or push?
5.  Are finance and health-related records strictly private, or will
    export/sharing be supported?
6.  Which hosting provider, region, budget, and data-retention
    requirements apply?
7.  Is AI in the first release or a later optional module?

Do not treat the proposed stack or example endpoints as immutable.
Record material changes as Architecture Decision Records (ADRs).

------------------------------------------------------------------------

## 14. Immediate next deliverables

Before feature implementation, prepare:

1.  Software Requirements Specification (SRS)
2.  User roles and permission matrix
3.  Use-case and workflow diagrams
4.  Database ERD and data dictionary
5.  API contract and OpenAPI specification
6.  UI navigation map and responsive wireframes
7.  Security, privacy, backup, and retention requirements
8.  Initial backlog with acceptance criteria

**Architecture principle:** establish the platform foundation once, then
deliver product modules incrementally. Prefer the simplest design that
meets validated requirements, and introduce additional infrastructure
only when there is a clear need.
