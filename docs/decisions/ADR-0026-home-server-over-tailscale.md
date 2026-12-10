# ADR-0026: Home server on the owner's PC, reached over Tailscale

- **Status:** **Superseded by ADR-0027 for member data and runtime** (owner, 2026-12-10). Was: Accepted (owner, 2026-12-02: "server on my PC", free). Interim until hosting is chosen (OQ-06).
- **Date:** 2026-12-02
- **Deciders:** Owner; Architect
- **Related:** ADR-0016, ADR-0024, ADR-0025, OQ-01, OQ-06, NFR-BAK-001..005, `docs/operations/home-server.md`

## Context

The owner wants Life OS on their phone without paying for hosting. Life OS is client-server: all data lives in
PostgreSQL behind the Laravel API, and the phone app (PWA or APK) is a screen for it. A phone needs to reach that
server over `https` with a certificate it trusts, or cookies, the service worker and the APK's `https`-only rule
fail. The production images and the local release rehearsal already run on this PC.

## Decision

1. Run the production images on the owner's PC as a separate compose profile, `home` (project `lifeos-home`,
   its own volumes, secrets, ports 9088/9443/9025), next to the rehearsal and never sharing data with it.
2. Publish it only on the owner's private Tailscale network with `tailscale serve`, which terminates TLS with a
   trusted certificate for `<pc>.<tailnet>.ts.net` and forwards to the local edge. Nothing is exposed to the
   public internet; no port is opened on the router. Devices must be signed in to the owner's Tailscale.
3. `APP_ENV=production` with the production guard, as in the rehearsal. Mail goes to the local Mailpit, read on
   the PC; registration stays invite-only (`home-server.sh invite`).
4. The APK (ADR-0025) and the PWA point at `https://<pc>.<tailnet>.ts.net`.
5. Backups are the owner's job: `home-server.sh backup` writes an encrypted dump; the age private key and
   `home.secrets` (which holds `LIFEOS_DATA_KEYS`) are kept off the PC.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Paid hosting | Owner chose free for now; remains the path for always-on use (ADR-0016) |
| Expose the PC to the internet (port forwarding, dynamic DNS) | Puts a personal-data server on the public internet; needs certificate handling |
| Plain HTTP on the home Wi-Fi | Session cookies are `Secure`, the APK requires `https`, browsers block service workers on HTTP |
| Rebuild as an on-device offline app | A new architecture (local database, no sync); not chosen |

## Consequences

- **Positive:** Free; real `https`; private to the owner's devices; same images and checks as production.
- **Negative:** Works only while the PC, Docker Desktop and Tailscale are running. Single copy of the data on one
  PC disk: losing the PC without a backup loses everything, and losing `home.secrets` makes journal entries
  unreadable. Tailscale (a third party) sees connection metadata, not content (traffic is end-to-end encrypted).
  No 99.5 % availability target (P-26) applies.
