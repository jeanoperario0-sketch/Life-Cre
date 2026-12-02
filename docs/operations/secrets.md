# Environments and secrets

## Environments

| Environment | Purpose | Data | Credentials |
|---|---|---|---|
| Local | Development (`docker-compose.yml`) and release rehearsal | Fictional only | Generated locally, git-ignored |
| CI | Pull-request checks | Ephemeral, fictional | None; the backend uses a throwaway `.env` copied from `.env.example` |
| Staging | Acceptance and smoke tests before production | Synthetic only, never copies of production | Staging-only set |
| Production | Members | Real | Production-only set |

Staging and production never share a credential, database, bucket, Redis instance, SMTP account, encryption key
or deploy key. Staging never receives production data, including restored backups ([runbooks/restore.md](runbooks/restore.md)).

## Secret inventory

Values marked `SECRET` in `infrastructure/deployment/env/*.env.example`:

| Secret | Generate with | Notes |
|---|---|---|
| `APP_KEY` | `php artisan key:generate --show` | Signs cookies, sessions, signed URLs. Rotating it signs every member out and voids emailed links |
| `LIFEOS_DATA_KEYS` | `id:base64(32 random bytes)` key ring, newest first | Journal encryption (ADR-0008). **Losing it loses every journal entry.** Keep an offline copy apart from database backups. Rotate with `lifeos:reencrypt` |
| `DB_PASSWORD` | Provider or `openssl rand -base64 24` | Application role only; the admin role is never in the app environment |
| `REDIS_PASSWORD` | Provider | TLS required (`REDIS_SCHEME=tls`) |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Provider | Scoped to the one bucket: get, put, delete, list. No bucket admin |
| `MAIL_PASSWORD` | Provider | SMTP credential for the sending domain |

CI and deploy secrets live in GitHub **environment** secrets, one set per environment:

| Secret / variable | Where | Notes |
|---|---|---|
| `DEPLOY_SSH_KEY` | environment secret | Deploy key for that environment's host only; restricted to running `deploy-host.sh` (forced command recommended) |
| `DEPLOY_SSH_KNOWN_HOSTS` | environment secret | Pinned host key; host key checking stays strict |
| `DEPLOY_TARGET` | environment secret | `user@host` |
| `SMOKE_EMAIL`, `SMOKE_PASSWORD` | environment secret | Synthetic account per environment, created with `lifeos:invite`; holds no real data |
| `LIFEOS_URL` | environment variable | Public origin |
| `LIFEOS_DEPLOY_ENABLED` | repository variable | `true` turns the release workflow on |

## Rules

- Never commit `.env`, keys, certificates, keystores, dumps or provisioning profiles. `.gitignore` blocks the
  common names; the CI secret scan (gitleaks) fails a pull request that adds one.
- Never print a secret. Workflows pass secrets through `env:` (masked by GitHub), never on a command line that
  is echoed, and never with `set -x`. Scripts in `scripts/` print counts and statuses, not values.
- The environment file on the host is mode `0600`, owned by root, and read by Docker only. Prefer the provider's
  secret manager rendering it at boot over a long-lived file.
- Images contain no secrets; configuration arrives at run time.
- The production guard (`App\Support\ProductionConfig`) refuses to boot production or staging without
  `APP_KEY`, `LIFEOS_DATA_KEYS`, HTTPS URLs, secure cookies, `APP_DEBUG=false`, a shared cache and queue, and S3 disks.

## Rotation

| Secret | When | How |
|---|---|---|
| Database, Redis, S3, SMTP passwords | Yearly, on staff change, or on suspected exposure | Create the new credential, update the environment file, `docker compose up -d`, then revoke the old one |
| `LIFEOS_DATA_KEYS` | Yearly or on suspected exposure | Prepend a new key, deploy, run `php artisan lifeos:reencrypt`, confirm, then drop the old key (ADR-0008) |
| `APP_KEY` | Only on suspected exposure | Signs everyone out; announce it. Laravel's `APP_PREVIOUS_KEYS` can keep old cookies valid during a planned change |
| Deploy SSH key | Yearly or on staff change | Add the new public key on the host, update the environment secret, remove the old key |
