# Home server (free): Life OS on your PC, on your phone over Tailscale

ADR-0026. Your PC runs Life OS. Your phone reaches it through Tailscale, a free private network for your own
devices, at an address like `https://my-pc.tail1234.ts.net`. Nothing is public. It works while the PC is on.

## One-time setup

1. **Tailscale on the PC:** install from https://tailscale.com/download, sign in.
2. **Tailscale admin console** (https://login.tailscale.com/admin/dns): turn on **MagicDNS** and **HTTPS
   Certificates**.
3. **Tailscale on the phone:** install the Tailscale app, sign in with the same account, switch it on.
4. **Docker Desktop:** Settings → General → "Start Docker Desktop when you sign in", so Life OS comes back
   after a restart (containers restart by themselves).
5. **Start Life OS** (Git Bash, in the project folder):

   ```bash
   scripts/home-server.sh start
   ```

   The first start builds the images (several minutes). It prints your address.
6. **Your account:**

   ```bash
   scripts/home-server.sh invite you@example.com
   ```

   Open the printed link on the phone or PC and register. The verification email arrives in the local mail
   viewer at http://127.0.0.1:9025 on the PC; open its link.
7. **Backups:**

   ```bash
   scripts/home-server.sh backup-key /e/lifeos-keys      # for example a USB drive; keep it off the PC
   scripts/home-server.sh backup /d/lifeos-backups       # run weekly or after big changes
   ```

   Also copy `infrastructure/deployment/local/home.secrets` to the same safe place. **Without it, journal
   entries in any backup cannot be read. Without the backup key, no backup can be restored.**

## Getting it on the phone

- **Any phone (Android or iPhone):** open `https://<your address>` in the browser.
  - Android Chrome: menu → **Install app**.
  - iPhone Safari: Share → **Add to Home Screen**.
- **Android APK** (ADR-0025): set the address once, and CI builds an APK for it:

  ```bash
  gh variable set LIFEOS_APP_URL -R jeanoperario0-sketch/Life-Cre --body https://<your address>
  ```

  Then GitHub → Actions → CI → newest run → Artifacts → `life-os-android-debug`. Unzip, open `app-debug.apk`
  on the phone, allow "Install unknown apps". Tailscale must be on for the app to connect.

## Everyday

| Task | Command |
|---|---|
| Check | `scripts/home-server.sh status` |
| Stop | `scripts/home-server.sh stop` (data kept) |
| Start again | `scripts/home-server.sh start` |
| Update after pulling new code | `SKIP_BUILD=0 scripts/home-server.sh start` |

## Limits

- Off when the PC sleeps or shuts down. Set Windows power options so the PC does not sleep while you need it.
- One copy of your data on one disk until you back it up.
- Reminder emails and security emails go to the local mail viewer, not your inbox.
- For always-on use from anywhere without Tailscale, move to hosting ([deployment.md](deployment.md)); restore
  your latest backup there ([runbooks/restore.md](runbooks/restore.md)).
