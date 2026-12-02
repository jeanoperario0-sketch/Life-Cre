# ADR-0001: Modular monolith in a monorepo

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 02)
- **Related:** CTX principle 1, ARCH §2, §7, CON-02, NFR-MNT-001

## Context

Life OS has 13 functional areas, one small team, sensitive data, and no evidence of scale or team boundaries that would justify separate services. The architecture baseline and project principles require a modular monolith and forbid microservices without evidence.

## Decision

1. Build one Laravel application and one React application, deployed as one system.
2. The Laravel application runs as several processes from one image (API, queue workers, scheduler); these are process roles, not services.
3. Organize code into domain modules with enforced boundaries (ADR-0002).
4. Keep frontend, backend, infrastructure, and docs in one Git repository (`frontend/`, `backend/`, `infrastructure/`, `docs/`).
5. One PostgreSQL database; each domain owns its tables.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Microservices per domain | Distributed transactions for export/deletion, more attack surface, operational cost; forbidden by CTX principle 1 |
| Unstructured monolith | Domains would couple freely; later extraction or reasoning about data access becomes hard |
| Separate repositories for frontend and backend | Harder to keep API contract, docs, and CI in step for one team |

## Consequences

- **Positive:** Simple deployment and local setup; one transaction scope for account deletion; one place for authorization rules.
- **Negative:** One deploy for all modules; a slow module can affect others unless queues isolate heavy work.
- **Follow-up:** Revisit only if measured load or team structure requires it; any extraction needs a new ADR.
