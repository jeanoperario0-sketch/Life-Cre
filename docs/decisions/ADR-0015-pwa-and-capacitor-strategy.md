# ADR-0015: One web codebase for browser, PWA, and Capacitor; online-first

- **Status:** Accepted, except push timing (**OQ-04**), which needs owner approval. Minimum OS versions decided 2026-12-02 (item 8). **Amended by ADR-0027** (owner, 2026-12-10): offline-first with data on the device; no Capacitor release.
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 02); owner for OQ-04, OQ-25
- **Related:** ARCH §1, §2, OFF-001..006, FR-NOT-005, FR-JRN-009, NFR-CMP-001..004, `docs/architecture/05-pwa-and-capacitor.md`

## Context

Life OS targets web, installable PWA, Android, and iOS. Offline data rules are undecided (OQ-03). Web platforms limit push and background work, especially on iOS.

## Decision

1. One Vite build feeds web/PWA (R1) and Capacitor shells (R3).
2. Service worker precaches the app shell only; `/api/*` is network-only; offline fallback screen.
3. Online-first: no member data stored on device until OQ-03 is decided.
4. Platform adapter interface (`auth transport`, `push`, `app lock`) chooses web or native implementation at startup.
5. Native: token auth in secure storage, native push, biometric app lock, privacy screen, universal/app links for email flows.
6. Reminders are always server-driven; no local notification scheduling in the baseline.
7. Platform limitations PL-01..PL-10 are documented and re-verified at R1 and R3 planning.
8. **Minimum OS versions (owner, 2026-12-02; closes OQ-25):** Capacitor 9 defaults: Android 8.0 (API 26, target SDK 37) and iOS 16.0. Revisit when Capacitor raises them. Implementation: ADR-0024 §10–11, `docs/operations/pwa.md`, `docs/operations/mobile.md`.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| React Native or native apps | Second codebase; baseline chose Capacitor |
| Offline-first with local database now | Undecided product rules (OQ-03); higher data-loss and privacy risk |
| PWA only, no store apps | Weak push and app lock on iOS; baseline includes store apps |

## Consequences

- **Positive:** One UI codebase; consistent behavior; minimal device exposure.
- **Negative:** No offline entry in R1; iOS web push limited until native apps ship.
