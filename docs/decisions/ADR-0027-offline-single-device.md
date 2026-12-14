# ADR-0027: Life OS runs offline on one device: on-device SQLite, PIN lock, PIN-protected backups, GitHub Pages

- **Status:** Accepted (owner decision, 2026-12-10). Closes OQ-01 and OQ-03.
- **Date:** 2026-12-10
- **Deciders:** Owner (every item marked *owner*); Architect (how each is built)
- **Supersedes:** ADR-0024, ADR-0025 and ADR-0026 for member data and runtime
- **Amends:** ADR-0003, ADR-0004, ADR-0008, ADR-0015
- **Related:** ADR-0005, ADR-0006, ADR-0018, ADR-0021, OQ-01, OQ-03, OQ-06, `docs/superpowers/specs/2026-12-10-offline-local-first-design.md`
  (§1, §5.4), `docs/architecture/14-offline-local-first.md`

## Context

The Android test app showed "This app isn't connected to Life OS yet": it had no server to talk to, and no server
runs anywhere (no hosting was chosen, OQ-06; the home server of ADR-0026 needs the PC, Docker and Tailscale running).
Rather than host a server, the owner wants Life OS to work like the owner's Neja App: an installable web app whose
data lives on the phone, that works with no internet, and that uses the internet only to receive new versions
published by the developer. The design was approved on 2026-12-10
(`docs/superpowers/specs/2026-12-10-offline-local-first-design.md`).

## Decision

1. **One device, one member, no sync (owner).** Life OS keeps all member data on the device it is used on. There are
   no accounts, sign-in, registration, invitations, two-factor or email. Nothing is synced or shared between devices;
   a second person uses their own device. This closes OQ-01 and OQ-03: every feature works offline, and with one
   copy of the data there are no sync conflicts.
2. **All data on the device, in SQLite (owner).** The official SQLite WebAssembly build (`@sqlite.org/sqlite-wasm`)
   with the `opfs-sahpool` storage runs in a dedicated Web Worker; screens talk to it by message. The existing
   TanStack Query hooks keep calling `apiRequest`, which dispatches to local handlers in the worker that return the
   same response shapes and error envelope (ADR-0007). Schema changes are numbered SQL migrations run at start
   inside a transaction, after a copy of the database is saved; a failed migration puts the copy back. Money stays
   integer minor units (ADR-0021). Local dates follow ADR-0006 in the device time zone.
3. **An installable web app only (owner).** Life OS is installed from the browser. The Android APK is retired
   (ADR-0025 superseded); the Capacitor projects stay in the repository but nothing is released from them.
4. **No member data leaves the device (owner).** The only network traffic is the app's own files under its base path. The
   page's Content Security Policy allows connections to its own origin only.
5. **A PIN lock, with the journal encrypted under it (owner).** The PIN is 6 to 12 digits. PBKDF2-HMAC-SHA-256 with
   600,000 iterations and a 16-byte random salt derives a key-wrapping key, which wraps a random AES-GCM 256-bit
   data key (12-byte random IV per encryption). Only the wrapped key, salt and iteration count are stored. Every
   module sits behind the lock: while locked, every local route except the lock screens and erase answers
   `423 locked`. Wrong PINs: no delay for the first 5, then 30 s doubling per further failure, capped at 15 minutes;
   the data is never wiped. The app locks after it has been hidden for the auto-lock time (1, 5, 15 or 30 minutes;
   default 5). The set ADR-0008 encrypts (journal entry titles and bodies, drafts, notes, reflection template text,
   attachment bytes) is encrypted with the data key when the Journal module moves to the device (Plan 4).
   **A forgotten PIN cannot be recovered by anyone**; the member can erase all data and start again.
6. **Backups are one file protected by the PIN only (owner, 2026-12-10).** Settings → Backup and data exports the whole
   database (and, later, attachment files) encrypted with the data key; the file header carries the salt, iteration
   count and wrapped key, so restoring needs the PIN that was set when the backup was made. There is no separate
   backup password. Import replaces all data on the device after a confirmation and runs migrations for an older
   backup. Erase all data (Settings → Backup and data, or the unlock screen for a forgotten PIN) replaces account
   deletion. The app asks for persistent storage and reminds the
   member to back up when the last backup is older than 14 days, or when data exists and no backup does.
7. **Hosting on GitHub Pages (owner).** The built files are published to a separate public repository,
   `jeanoperario0-sketch/life-os-app`, served at `https://jeanoperario0-sketch.github.io/life-os-app/` (base path
   `/life-os-app/`). The source stays private. The owner publishes with `npm run publish:site`
   (`frontend/scripts/publish-site.mjs`), which builds, checks the build, and pushes one commit without force; it
   pushes nothing when the build is unchanged. No member data is ever stored on or fetched from GitHub. Not yet
   published: creating the public repository and turning on Pages need the owner's go-ahead.
8. **Updates only when online, applied on Reload (owner).** The service worker serves the app cache-first from the
   precache of the installed version. A new version is fetched only when the device is online (the browser's
   service-worker update, an hourly check in long-lived tabs, or Settings → App → Check for updates, which reads
   `version.json`). It waits until the member chooses **Reload**, or until every Life OS window is closed (the
   browser then activates it at the next start). Data written by a newer version is never opened by an older one ("This copy of Life OS is older than your data. Reload to update.").

### Accepted risk: PIN brute force on a copied backup or device storage

The owner accepted this limit on 2026-12-10, knowing the trade-off. An attacker who has a backup file (or a copy of
the device's storage) can try PINs offline, on their own hardware, without the app's wrong-PIN delay. A 6-digit PIN
has one million possibilities; at 600,000 PBKDF2 iterations, trying them all is within reach of a determined
attacker with ordinary graphics hardware. The lock protects against someone picking up an unlocked or locked phone
and against casual reading of a backup file. It is not protection against a forensic or determined attacker. The
mitigation is the member's choice: each extra digit multiplies the work by ten, so a 10- to 12-digit PIN is far
stronger. The backup screen says the file is protected only by the PIN and must be kept private. Data outside the
ADR-0008 set (for example mood, gratitude and money records) is stored unencrypted in the browser's storage on the
device; the lock gates the app, not that storage.

### Effect on earlier ADRs

| ADR | Effect |
|---|---|
| ADR-0024 Production runtime | Superseded for member data and runtime. No server, image, queue or readiness check serves the app. The Docker files and deployment scripts stay in the repository until a later plan removes them |
| ADR-0025 Hosted Android test build | Superseded. The APK is retired; install from the browser. The `android-apk.yml` workflow is removed in Plan 7 |
| ADR-0026 Home server over Tailscale | Superseded. No home server is needed |
| ADR-0003 Authentication | Amended: no sign-in, sessions, tokens or two-factor. The PIN lock (item 5) replaces them |
| ADR-0004 Ownership and authorization | Amended: no server authorization. One member per device; the lock (`423 locked`) is the only gate |
| ADR-0008 Journal encryption | Amended: the same fields are encrypted, but with a key made and kept on the device and unwrapped by the PIN, not a server key ring (`LIFEOS_DATA_KEYS`) |
| ADR-0015 PWA and Capacitor | Amended: offline-first instead of online-first; member data is stored on the device; no Capacitor release |

## Alternatives considered

| Option | Why not chosen |
|---|---|
| Keep the server: paid hosting (ADR-0016) or the home server (ADR-0026) | Costs money or needs the PC running; the phone app is useless without it. The owner wants no server |
| A. SQLite WebAssembly in the web app and inside the APK | Owner chose C: the APK adds a second install path and a manual update step for no gain on one device |
| B. Native SQLite in the APK plus WebAssembly SQLite on the web | Two storage backends to keep in step, twice the testing, little gain on one device |
| IndexedDB as the store | The owner asked for SQLite; SQL gives real queries for reports and money totals |
| Running the PHP backend on the phone | Not workable |
| A separate backup password | Owner chose PIN only (2026-12-10) for simplicity, accepting the brute-force risk above |
| Sync between devices | Out of scope: one device only (owner) |

## Consequences

- **Positive:** Life OS works in airplane mode, costs nothing to host, and sends no member data anywhere. One install
  path; updates arrive by themselves when online and keep the data. No server to run, patch or back up.
- **Negative:** Losing or resetting the phone without a recent backup loses the data. The browser may clear site
  storage (persistent storage is requested, not guaranteed). Nothing fires while the app is closed: reminders and
  the weekly summary are computed when the app is open. A forgotten PIN makes encrypted journal content
  unrecoverable. A backup file or device copy is open to offline PIN guessing (accepted risk above). Safari on
  iPhone is not tested.
- **Risk: shared origin.** A github.io Pages site shares one origin, `https://jeanoperario0-sketch.github.io`, with
  every other app published from the same account (the owner's Neja App is already at `/neja-app/`). Storage and
  caches are per origin, so another app's scripts on that origin can read, change or delete Life OS's OPFS data and
  caches. Mitigations in this plan: every Life OS OPFS file lives in one `life-os/` folder and erase removes only
  that folder; the service worker refills its precache if another app deletes the caches, and takes `SKIP_WAITING`
  only from Life OS pages (`docs/architecture/14-offline-local-first.md` §1.1). They do not stop a script that sets
  out to read the data. A dedicated origin (a Pages site of its own account or organisation, or a custom domain)
  isolates Life OS fully; choosing one is an owner decision before the first publish. `publish-site.mjs` keeps a
  `CNAME` file so a custom domain would survive publishing.
- **Follow-up:** Plans 2–7 move each module's rules from `backend/app/Domain/*` to local handlers (self-care, Plan,
  Journal and growth with encryption on, Money, notifications and Insights), then retire the APK path and the server
  workflows. `docs/api/openapi.yaml` stops being a server contract and stays as the shape reference for the local
  handlers. Details of the lock, backup format and update behaviour: `docs/architecture/14-offline-local-first.md`.
