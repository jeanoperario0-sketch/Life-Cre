# ADR-0002: Module boundaries, layered dependency rules, and automated cycle checks

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 02)
- **Related:** CTX principle 2, NFR-MNT-001, `docs/architecture/02-module-dependencies.md`

## Context

Several areas reference each other: goals link habits and tasks, journal entries link moods, reminders depend on habit state, export and deletion touch every area. Without rules these become cycles.

## Decision

1. Arrange modules in five layers (L0 Kernel, L1 Platform, L2 Feature core, L3 Feature composite, L4 Read and orchestration). Dependencies point down only.
2. Same-layer dependencies are forbidden except the listed exceptions: `Journal → EmotionalCare`, `Goals → Planner`, `Assistant → Reports` (Later).
3. Each domain exposes only `Contracts`, `Queries`, `Data`, `Events`, and one `Services` facade. Models, actions, and policies are private.
4. Use dependency inversion where a lower module needs behavior from a higher one: `ReminderSource` (Notifications), `UserDataExporter` and `UserDataEraser` (Shared).
5. Learning sessions belong to `PersonalDevelopment`; gratitude and reflections belong to `Journal`.
6. Enforce in CI: deptrac for backend layers and private namespaces; Pest architecture tests for invariants; dependency-cruiser for frontend cycles and deep imports.
7. Cross-domain foreign keys only along allowed edges or to `users`.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Convention only, no tooling | Boundaries erode silently; NFR-MNT-001 requires an automated check |
| Event-only integration between all modules | Adds eventual consistency where a direct read is simpler and safe |
| Separate Composer/npm packages per module | Heavier tooling for one team; same rules achievable with static analysis |
| PostgreSQL schema per domain | Adds migration and permission complexity; table ownership plus review gives most of the benefit |

## Consequences

- **Positive:** Cycles fail CI; module responsibilities are clear; export and deletion stay complete because every domain must implement the contracts.
- **Negative:** Some indirection (contracts, registries); deptrac configuration must be kept current when modules are added.
- **Follow-up:** Phase 03 scaffolds the tool configuration from the normative list in `02-module-dependencies.md` §3. Changes to that list require updating this ADR.
