# Health checks, logs, monitoring and alerts

## Health endpoints

| Endpoint | Meaning | Checks | Use |
|---|---|---|---|
| `GET /up` | Liveness: the app boots | Laravel boots | Container restart decisions, load balancer |
| `GET /health/ready` | Readiness: the app can serve members and do background work | `database` (query), `cache` (write and read), `redis` (ping, when `LIFEOS_HEALTH_CHECK_REDIS=true`), `scheduler` heartbeat ≤ 180 s old, `queue:default` and `queue:exports` heartbeats ≤ 300 s old (when `LIFEOS_HEALTH_REQUIRE_WORKERS=true`) | Uptime monitor, deploy gate |

`/health/ready` returns `{"status":"ok"|"fail","checks":{...}}` with 200 or 503 and `Cache-Control: no-store`. It
never includes error text, host names or versions, sets no cookie and creates no session. Heartbeats are written
by the scheduler every minute and by a tiny job on each watched queue, so a stopped worker or scheduler shows as
`fail` within 5 minutes (NFR-REL-005). Container health checks: FPM ping (`api`), `https://127.0.0.1:8443/up` (`web`).

## Logs

| Source | Format | Contains | Never contains |
|---|---|---|---|
| nginx access log | JSON, one line per request | time, `request_id`, client address, method, path **without query string**, status, bytes, durations | query strings (reset tokens, signed-URL signatures, email addresses), cookies, bodies |
| Laravel | JSON to stderr (`LOG_CHANNEL=stderr`) | level, message, `request_id`, route, account UUID, job name | request or response bodies, SQL bindings, email addresses, journal, mood or money content (ADR-0011) |
| PHP-FPM | stderr | worker errors | access log (off) |

Docker keeps 5 × 20 MB per container (`json-file`). Ship logs to the provider's log service with 30-day retention
and access limited to operators. `request_id` from nginx (`X-Request-Id`) appears in the API error envelope
(`meta.request_id`), so a member's support request can be matched to log lines without asking for content.

## Uptime monitoring

An external monitor (any provider; owner choice, OQ-06) checks every minute from two regions:

| Check | Expect | Alert after |
|---|---|---|
| `GET https://<domain>/health/ready` | 200 and body contains `"status":"ok"` | 5 minutes failing (NFR-REL-005) |
| `GET https://<domain>/` | 200, `Content-Security-Policy` header present | 5 minutes |
| TLS certificate | Valid for > 14 days | 14 days before expiry |

## Error monitoring

Not installed (D-31). Sentry or an equivalent needs owner approval as a data processor. When added (ADR-0011 §3):
PII off, request bodies off, `before_send` removes cookies, `Authorization`, `X-XSRF-TOKEN`, query strings and local
variables; frontend SDK the same, with no session replay; add its origin to the CSP `connect-src`.

## Alert rules

| Alert | Condition | Severity | First step |
|---|---|---|---|
| Site down | `/health/ready` fails 5 minutes | SEV-1 | [incident-response.md](runbooks/incident-response.md) |
| Scheduler stopped | `checks.scheduler = fail` | SEV-2 (reminders and deletions stop) | `docker compose ps scheduler`, logs, restart |
| Queue stalled | `checks.queue:* = fail` | SEV-2 (email and exports stop) | Worker logs; `queue:failed` |
| Redis down | `checks.redis = fail` | SEV-3 (fails over to PostgreSQL) | Provider status; `worker-fallback` keeps jobs moving |
| Error rate | 5xx > 2 % of requests for 10 minutes (from access logs) | SEV-2 | Logs by `request_id`; consider rollback |
| Slow API | p95 > P-27/P-28 (300/500 ms) for 30 minutes | SEV-3 | Database load, slow queries |
| Failed jobs | > 10 new failed jobs in an hour | SEV-3 | `queue:failed`, fix cause, retry |
| Backups | Provider backup failed, or no secondary dump in 26 hours | SEV-2 | [restore.md](runbooks/restore.md) |
| Certificate | Expires in < 14 days | SEV-3 | Renew |
| Disk | Host disk > 80 % | SEV-3 | Log rotation, images (`docker image prune`) |

Alerts go to the owner by email and one push channel. No alert text includes member content.
