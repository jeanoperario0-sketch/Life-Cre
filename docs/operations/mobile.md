# Mobile: Capacitor Android and iOS

**Status: scaffold only, not releasable.** The Android and iOS projects exist and build from the same Vite
output, but members cannot sign in from them yet. The web app signs in with a same-origin session cookie, and
WebView origins (`capacitor://localhost`, `https://localhost`) are cross-site to the API (PL-06). Native release
belongs to R3 and needs the items under "Before a store release". No store account exists and nothing is published.

## Android test app (APK) for phones

ADR-0025. The APK loads a hosted Life OS environment, so sign-in and every feature work as in the browser.
It needs a deployed environment first (nothing is hosted yet, OQ-06).

1. Have a running environment: the free home server ([home-server.md](home-server.md), address like
   `https://my-pc.tail1234.ts.net`, phone needs Tailscale on) or a deployed staging ([deployment.md](deployment.md)).
2. Set the repository variable once: `gh variable set LIFEOS_APP_URL --body https://staging.example.com`.
3. Download from https://github.com/jeanoperario0-sketch/Life-Cre/releases/download/android-latest/life-os.apk
   (signed, published by the "Android app" workflow; setup in [home-server.md](home-server.md)). CI also builds a debug APK on every run. On GitHub: **Actions → CI → the latest run → Artifacts →
   `life-os-android-debug`**, download and unzip `app-debug.apk`. Or: `gh run download --name life-os-android-debug`.
4. On the phone: open the APK, allow "Install unknown apps" for the browser or file manager, and install.
   Play Protect may warn because the build is debug-signed; that is expected for test builds.

Until step 2, the artifact is named `life-os-android-debug-no-server`: it installs and opens but cannot sign in.
An app built without `LIFEOS_APP_URL` opens its bundled copy and shows "This app isn't connected to Life OS yet"
instead of trying to sign in; install a build made after the address is set.

The web app links to the same file. On an Android phone's browser (not the installed app or its home-screen
copy), the welcome page and the account menu show **Get the Android app**. A build can point the link elsewhere
with `VITE_LIFEOS_APK_URL`, or hide it with an empty value.
Local build: `LIFEOS_APP_URL=https://staging.example.com npm run cap:sync`, then build in Android Studio.

## What is in the repository

| Item | Value |
|---|---|
| Capacitor | 9.0.0 (`@capacitor/core`, `android`, `ios`, `cli`), pinned exactly |
| Config | `frontend/capacitor.config.ts`: `webDir: dist`, Android WebView debugging off, mixed content off, iOS limited to app-bound domains |
| App ID | `com.example.lifeos`, a **placeholder** until the product name and a domain are decided (OQ-28). It cannot change after the first store upload |
| Android | `frontend/android/`, min SDK 26 (Android 8.0), target and compile SDK 37 (Capacitor 9 template defaults) |
| iOS | `frontend/ios/`, deployment target iOS 16.0, Swift Package Manager (Capacitor 9 template default) |
| Icons and splash | Rendered from the brand mark by `npm run icons`: Android legacy, round and adaptive icons (background `#0F1714`), iOS 1024 px app icon, splash screens |
| Service worker | Never registered inside the shells |

Minimum OS versions follow Capacitor 9's defaults; the owner chose this on 2026-12-02 (closes OQ-25, ADR-0015).

## Permissions

| Platform | Declared | Why |
|---|---|---|
| Android | `INTERNET` only | API calls. No location, contacts, camera, storage or notification permission. Image attachments use the system picker |
| Android | `allowBackup="false"`, `fullBackupContent="false"`, data extraction rules excluding everything | WebView cookies and any future tokens never go to cloud backup or device transfer |
| iOS | `NSCameraUsageDescription`, `NSPhotoLibraryUsageDescription` | Shown only if a member chooses to take or pick a photo for a journal entry |
| iOS | `ITSAppUsesNonExemptEncryption = false` | The app uses only HTTPS provided by the OS (export compliance) |

Add a permission only with the feature that needs it, and update this table and the store privacy answers.

## Builds

```bash
cd frontend
npm run cap:sync          # production web build, then copy into both native projects
npm run cap:android       # open Android Studio (needs JDK 21 and the Android SDK)
npm run cap:ios           # open Xcode (macOS only; this Windows workstation cannot build iOS)
```

CI builds an unsigned Android debug APK on every pull request as a scaffold check. Release builds need signing
keys that never enter the repository: an Android upload keystore and iOS distribution certificate and profile,
held by the owner and supplied to CI as environment secrets when R3 starts.

## Before a store release (R3)

1. Native sign-in: token transport in secure storage (ADR-0003 §2), with the platform adapter (ADR-0015 §4).
2. App lock with biometrics and the privacy screen in the app switcher (FR-JRN-009, PL-09).
3. Universal links (iOS) and App Links (Android) for email verification and password reset.
4. Push notifications, if approved (OQ-04).
5. Final name and app ID (OQ-28); store accounts (Google Play Console, Apple Developer Program: paid, owner approval).

## Device test plan

Run on real devices before each store submission; record device, OS, build and result.

| Device class | Minimum | Also test |
|---|---|---|
| Android phone | Android 8.0 (API 26), low-memory device | Current Android on a Pixel; a Samsung with One UI |
| Android tablet | One current tablet | Landscape |
| iPhone | Oldest iPhone on iOS 16 | Current iOS; small screen (SE) |
| iPad | One current iPad | Split View |

Cases: install and first launch; sign in, sign out, session expiry; two-factor; Today, Self-care, Plan, Journal,
Money, Insights, Settings render and save; journal photo from camera and library (permission prompts appear only
then); offline launch shows the offline state and saves nothing; airplane mode mid-save shows an error, no data
loss; app switcher hides journal content; background and resume; dark mode; largest system font size and
screen reader (TalkBack, VoiceOver) on Today and a form; rotate; deep links from email; delete account in the app;
uninstall and reinstall leaves no member data behind.

## Store checklist

| Item | Google Play | App Store |
|---|---|---|
| Developer account | Play Console (paid, owner) | Apple Developer Program (paid, owner) |
| App ID / bundle ID | Final, matches OQ-28 | Same |
| Signing | Play App Signing; upload key held offline | Distribution certificate and profile; never committed |
| Privacy policy URL | Required | Required |
| Data safety / privacy labels | Account info, user content (journal, wellness, finance), not shared, not sold, encrypted in transit, deletion available | Same, "Data linked to you", no tracking |
| Account deletion | In app and on the web (Play policy) | In app (App Store guideline 5.1.1(v)) |
| Health and finance wording | Non-clinical: personal tracking only, no diagnosis (PL-10) | Same; not a medical device |
| Age rating | Questionnaire; minimum age per OQ-09 | Same |
| Screenshots | Phone and 7"/10" tablet | 6.9" and 13" iPad |
| Review account | Synthetic test account for reviewers | Same |
| Export compliance | — | Uses exempt encryption only |
| Target API level | Meets Play's current requirement | Built with the current Xcode SDK |
