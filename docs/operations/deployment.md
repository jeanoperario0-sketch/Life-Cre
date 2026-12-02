# Deployment

Provider-neutral definition (ADR-0016, ADR-0024). It needs one Linux host (or VM) with Docker and the compose
plugin, plus managed PostgreSQL 17, managed Redis 7 with TLS and a password, S3-compatible object storage with
server-side encryption, and an SMTP provider. Staging and production are separate hosts with separate accounts
for every managed service.

## Images

Both images are built from the repository root and hold no secrets. Tags are immutable: `sha-<12 chars>` for
builds from `main`, and `1.0.0` for a `v1.0.0` tag.

| Image | Dockerfile | Contents |
|---|---|---|
| `api` | `infrastructure/docker/php/Dockerfile.prod` | PHP 8.5 FPM (Alpine), Laravel app with production dependencies only, runs as `www-data`, `tini` as init, FPM ping health check |
| `web` | `infrastructure/docker/nginx/Dockerfile.prod` | Unprivileged nginx with the Vite build, PWA files, TLS on 8443, HTTP on 8080 (redirect only), security headers |

The `api` image runs in several roles, chosen by the container command in `infrastructure/deployment/compose.yml`:

| Role | Command | Count |
|---|---|---|
| `api` | `php-fpm` | 1 or more |
| `worker` | `queue:work redis` on `critical,mail,reminders,default,maintenance`, 60 s timeout | 1 or more |
| `worker-exports` | `queue:work redis --queue=exports`, 600 s timeout | 1 |
| `worker-fallback` | `queue:work database` on every queue (jobs stored while Redis was down) | 1 |
| `scheduler` | `schedule:work` | exactly 1 |
| `migrate` | `migrate --force` (profile `release`) | one-off per release |

The entrypoint caches configuration, routes and events at start. Set `LIFEOS_SKIP_OPTIMIZE=1` only to debug.

## Host layout

```text
/opt/lifeos/
├── compose.yml          # copied from infrastructure/deployment/compose.yml by the release workflow
├── deploy-host.sh       # copied from scripts/deploy-host.sh
├── host.env             # LIFEOS_ENV_FILE, LIFEOS_TLS_DIR, LIFEOS_SERVER_NAME, LIFEOS_REGISTRY, LIFEOS_HEALTH_URL
├── current-tag, previous-tag
/etc/lifeos/production.env   # from env/production.env.example; mode 0600, owned by root (see secrets.md)
/etc/lifeos/tls/tls.crt, tls.key
```

`LIFEOS_REAL_IP_FROM` must be the address range of the load balancer or TLS proxy in front of the host, if any;
the app's `TRUSTED_PROXIES` must match it. Otherwise every member shares the proxy's IP for rate limits.

## First deploy (owner approval required: this uses paid services)

1. Provision the managed services ([database.md](database.md), [runtime-services.md](runtime-services.md)).
2. Create the host, install Docker, open only 80 and 443, and log in to the image registry with a read-only token.
3. Get a TLS certificate for the domain (for example with an ACME client on the host) into `/etc/lifeos/tls`.
4. Fill `/etc/lifeos/production.env` from `infrastructure/deployment/env/production.env.example` using the secret
   manager. Generate `APP_KEY` and `LIFEOS_DATA_KEYS` fresh for this environment ([secrets.md](secrets.md)).
5. Run `deploy-host.sh <tag>`. It pulls, migrates, starts every role and waits for `/health/ready`.
6. Create the first account with `docker compose exec api php artisan lifeos:invite you@example.com`
   (registration is invite-only, OQ-02). Send the printed link yourself.
7. Follow [runbooks/release.md](runbooks/release.md) for post-release verification.

## Routine deploys

The release workflow ([ci-cd.md](ci-cd.md)) deploys `main` to staging and a version tag to staging and then,
after approval, to production. By hand on the host: `sudo /opt/lifeos/deploy-host.sh <tag>`.

Order on every deploy: pull images, run `migrate` with the new image, replace containers, wait for readiness.
Migrations run while the previous version still serves traffic, so every migration must be backward compatible
for one release (NFR-REL-008, [database.md](database.md#migrations)).

**Expect a short outage on one host.** Compose replaces the single `api` container, so requests fail with 502
until the new container passes its health check and nginx re-resolves its address. The rehearsal measured about
30 seconds. Release in quiet hours; the PWA shows its offline or error state meanwhile and nothing is lost,
because a failed save is reported, not dropped silently. Zero-downtime deploys need two hosts behind a load
balancer or a platform with rolling updates (revisit with OQ-06).

## Release rehearsal (local, free)

`scripts/release-rehearsal.sh` runs the production images and `compose.yml` with local stand-ins: PostgreSQL 17,
Redis 7 with a password, SeaweedFS for S3, and Mailpit. `APP_ENV` stays `production`, so the configuration guard
runs. Secrets are generated into git-ignored files under `infrastructure/deployment/local/`.

```bash
scripts/release-rehearsal.sh up              # build images, start, migrate, check health
scripts/release-rehearsal.sh smoke-account   # synthetic account via invite, registration, emailed link
cd frontend && SMOKE_BASE_URL=https://lifeos.localhost:8443 SMOKE_INSECURE_TLS=1 \
  SMOKE_EMAIL=smoke@lifeos.localhost SMOKE_PASSWORD=... npm run test:smoke
scripts/release-rehearsal.sh down            # stop, keep data;  destroy: stop and delete volumes
```

The app is at https://lifeos.localhost:8443 (self-signed certificate) and mail at http://127.0.0.1:8025.
