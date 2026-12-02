# Runbook: release and post-release verification

## Before tagging

1. `main` is green in CI (all five jobs).
2. Staging runs the same commit, and the staging smoke run passed.
3. Release notes drafted in `docs/operations/release-notes/`.
4. Migrations in this release are expand-only ([database.md](../database.md#migrations)). If any, note that a
   provider snapshot will be taken.
5. The [go/no-go checklist](../go-no-go.md) is complete for a first release.

## Release

1. Take a provider snapshot of the production database if the release has migrations; record its ID.
2. `git tag -a v1.2.3 -m "Life OS 1.2.3" && git push origin v1.2.3`.
3. The release workflow builds images, deploys to staging, runs smoke tests, then waits for approval on the
   `production` environment. Approve only after reading the staging results.
4. The production job runs `deploy-host.sh 1.2.3`: pull, migrate, replace containers, wait for readiness.

## Post-release verification (within 15 minutes)

The workflow runs the read-only smoke suite against production. Then check by hand:

| Check | How | Expect |
|---|---|---|
| Version | `docker compose exec api printenv LIFEOS_VERSION` on the host | The new tag |
| Readiness | `curl -s https://<domain>/health/ready` | `"status":"ok"`, every check `ok` |
| Headers | `curl -sI https://<domain>/` | CSP, HSTS, `nosniff`, `X-Frame-Options: DENY` |
| Errors | Logs for 5xx since the deploy | None new |
| Workers | `docker compose ps` | All roles running; scheduler single |
| Failed jobs | `docker compose exec api php artisan queue:failed` | None new |
| Member path | Sign in with the synthetic account; open Today; sign out | Works; no console errors |
| PWA | Open the site in a tab that had the old version | Update bar appears; Reload loads the new version |

If any check fails and the cause is not obvious within 15 minutes, roll back ([rollback.md](rollback.md)).

Record: tag, time, approver, snapshot ID, smoke result, checks, and any follow-ups.
