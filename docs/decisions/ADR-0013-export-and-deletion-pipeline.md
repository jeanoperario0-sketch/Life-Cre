# ADR-0013: Data export and account deletion pipeline with deletion ledger

- **Status:** Accepted for mechanism; timing parameters **Proposed — owner approval required (OQ-12, P-16, P-17)**
- **Date:** 2026-12-01
- **Deciders:** Architect (Phase 02); owner for OQ-12
- **Related:** FR-CORE-013, FR-CORE-014, NFR-BAK-007, NFR-PRV-006, DATA-001..013, W-08, W-09, T-24

## Context

Export and deletion must reach every domain, including files, without the `Privacy` module depending on every domain. Backups must not resurrect deleted accounts.

## Decision

1. `Shared` defines `UserDataExporter` (returns named JSON and CSV streams) and `UserDataEraser` (deletes owner data, idempotent). Every domain that stores member data implements both and registers them with a container tag. A test fails if a domain with owned tables lacks either.
2. **Export:** `data_exports` row → `BuildExport` job on `exports` queue → zip streamed to `exports/{owner}/{id}.zip` → state `ready`, `expires_at = now + P-15` → in-app and email notice with no content → owner-checked download.
3. **Deletion:** re-authentication + typed phrase → state `pending_deletion`, revoke sessions and tokens, cancel running exports (EC-15) → after the cancellation window P-17 → `DeleteAccount` job on `maintenance` queue runs erasers (files first), deletes the `users` row (cascades as safety net), strips email from `security_events`, inserts `deletion_ledger(account_uuid, deleted_at)`, sends completion email to the address captured before erase.
4. Deletion must complete within P-16.
5. **Restore safety:** restore runbook runs `privacy:reapply-deletions` before traffic is allowed.
6. **Proposed timing:** P-17 = 7-day cancellation window, P-16 = 30 days maximum. **Owner approval required (OQ-12).**

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Rely only on database cascades | Misses object storage and any non-FK data |
| Soft delete forever | Violates deletion requirement |
| Purge backups on each deletion | Impractical with provider backups; ledger + bounded retention achieves the same result |

## Consequences

- **Positive:** Complete, testable export and deletion; restore cannot revive deleted data.
- **Negative:** Every new domain must implement two contracts; enforced by test.
