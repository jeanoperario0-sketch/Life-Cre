# ADR-0025: Android test build that loads the hosted web app

- **Status:** **Superseded by ADR-0027 for member data and runtime** (owner, 2026-12-10). Was: Accepted for sideloaded test builds (owner asked for a downloadable phone app, 2026-12-02). Not a store release; ADR-0015 items 4–5 (native token sign-in, app lock) still govern R3.
- **Date:** 2026-12-02
- **Deciders:** Owner (wants an APK); Architect
- **Related:** ADR-0003, ADR-0015, ADR-0024, PL-06, OQ-06, OQ-28, `docs/operations/mobile.md`

## Context

The owner wants an Android app file (APK) to install on phones. The Capacitor shell bundles the web build and
serves it from `https://localhost`, where the API's same-site session cookie does not work (PL-06); native token
sign-in (ADR-0003 §2) is R3 work and not built. Nothing is hosted yet (OQ-06).

## Decision

1. When `LIFEOS_APP_URL` (an `https` origin) is set at `cap sync` time, the Android app loads that deployed
   environment (`server.url`) instead of the bundled files. The page origin is the site, so the existing cookie
   sign-in, CSRF protection and CSP apply unchanged. No API change.
2. CI builds a debug-signed APK on every run and offers it as a download (artifact, kept 14 days). With the
   repository variable `LIFEOS_APP_URL` set, the APK points at that environment; without it, the artifact is
   named `...-no-server` and cannot sign in.
3. *Added 2026-12-02:* the "Android app" workflow signs a release APK with a fixed sideload key (repository
   secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`; the key file stays git-ignored on the owner's
   PC) and publishes it as `life-os.apk` on the `android-latest` pre-release, so one link always serves the
   newest build and `versionCode` (the run number) lets it install over the previous one.
4. For testers only, installed by sideloading. Not uploaded to Google Play: a store build needs a release
   signing key, the final app ID (OQ-28), and the R3 items (native sign-in, app lock, privacy screen).
5. The hosted origin is the owner's home server (ADR-0026) or staging; never point a test build at production
   without the owner's decision.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Build R3 native token sign-in now | Large phase; the owner asked for a phone app soon, and hosting is still the blocker |
| APK with bundled files only | Cannot sign in (PL-06) |
| PWA install only | Already built; the owner asked for an APK file as well |

## Consequences

- **Positive:** A real installable Android app with the same features and security as the web app; one change
  to the Capacitor config; updates arrive with each web deploy, without reinstalling.
- **Negative:** Online only (as the web app). Debug-signed APKs need "install unknown apps" and show Play
  Protect warnings. No app lock or privacy screen until R3. iPhone still needs the PWA or R3 (Mac and Apple
  developer account).
