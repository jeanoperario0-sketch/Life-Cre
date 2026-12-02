# Runbook: incident response

## Severity

| Level | Examples | Response |
|---|---|---|
| SEV-1 | Site down; data exposed to the wrong member; secrets leaked; data loss | Immediately, until resolved |
| SEV-2 | Scheduler or queue stopped (reminders, email, exports, deletions late); error rate high; backups failing | Within 1 hour |
| SEV-3 | Redis down with failover working; slow API; certificate expiring | Next working day |

## Every incident

1. **Acknowledge** the alert and note the start time.
2. **Stabilize** first: roll back a bad release ([rollback.md](rollback.md)), restart a stopped role
   (`docker compose up -d <role>`), or put the app in maintenance mode (`php artisan down`).
3. **Diagnose** with logs by `request_id`, `docker compose ps`, `/health/ready`, provider status pages. Never copy
   member content into tickets, chat or notes.
4. **Recover** and verify with the post-release checks ([release.md](release.md)).
5. **Write up** within 5 working days: timeline, cause, impact (counts, not content), fixes, follow-ups.

## Suspected data exposure or breach (SEV-1)

1. Contain: maintenance mode, or block the affected endpoint at nginx; revoke exposed credentials.
2. Preserve evidence: copy logs for the window; do not delete anything.
3. Rotate what may be exposed ([secrets.md](../secrets.md#rotation)): database, Redis, S3, SMTP, deploy keys,
   `APP_KEY` (signs everyone out), and `LIFEOS_DATA_KEYS` with `lifeos:reencrypt` if the key ring may be exposed.
4. Determine scope from `security_events` and access logs: which accounts, which data types, which window.
5. Notify affected members and the regulator as the applicable law requires (OQ-10 sets the jurisdiction; get
   legal advice). Record decisions and times.
6. Fix the cause, add a regression test, release, and write up.

## Common situations

| Symptom | Likely cause | Action |
|---|---|---|
| `scheduler: fail` | Container stopped or two schedulers fighting a lock | `docker compose ps scheduler`; `docker compose up -d scheduler` |
| `queue:default: fail` | Worker crashed or Redis unreachable | Worker logs; if Redis is down, `worker-fallback` handles new jobs |
| 502 from nginx | API container restarting | `docker compose logs api`; nginx re-resolves the API address every 10 s |
| 429 for one member | Rate limit P-36 (120 per minute) or sign-in limit P-05 | Expected; check for a client loop |
| Export stuck | Worker restarted mid-job | It retries; check `queue:failed` and the export's status |
| Mail not arriving | SMTP credentials or DNS (SPF, DKIM) | Logs for mail job failures; provider dashboard |
