# ADR-0014: Frontend architecture — feature modules, server state in TanStack Query

- **Status:** Accepted
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 02)
- **Related:** ARCH §5, NFR-A11Y-*, NFR-PERF-002, NFR-PERF-003, OFF-001..004

## Context

The frontend must stay modular, accessible, fast on mid-range phones, and must not store sensitive data on the device.

## Decision

1. Structure: `src/app` (router, providers, config), `src/components/ui` (shadcn/ui), `src/components/shared`, `src/lib`, `src/services`, `src/modules/<feature>` with `index.ts` as the only public entry.
2. **Server state only in TanStack Query** (in-memory). No persistence plugin for the query cache. No global store duplicates server data; local UI state stays in components.
3. Forms with React Hook Form + Zod; schemas mirror server limits; server errors (`fields`) map onto form fields.
4. `services/api-client.ts` handles CSRF bootstrap, `Idempotency-Key` per action, `version` on updates, the error envelope, 401 redirect, and 409 conflict hand-off.
5. Mutations use `networkMode: 'online'`; queries refetch on reconnect.
6. Route-level code splitting; initial route budget P-30; fonts self-hosted.
7. Accessibility: shadcn/ui (Radix) primitives, axe checks in CI, reduced-motion support, visible focus.
8. Platform adapters in `src/lib/platform` isolate Capacitor (ADR-0015).
9. Visual tokens are CSS variables (light and dark); baseline from the prototype pending UX-D3.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Redux or Zustand for server data | Duplicates TanStack Query, risks stale copies |
| Persisted query cache (IndexedDB) | Would put C3 on device (OFF-002) |
| Next.js / SSR | Not in baseline; SPA fits Capacitor packaging |

## Consequences

- **Positive:** Clear module ownership; no sensitive device storage; small initial bundle.
- **Negative:** Cold starts fetch data each time; acceptable for online-first R1.
