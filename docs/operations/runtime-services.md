# Runtime services: Redis, workers, scheduler, object storage, mail

## Redis (auxiliary only)

Managed Redis 7, private network, TLS (`REDIS_SCHEME=tls`) and a password. Redis holds cache entries, queued
jobs, rate-limit counters and scheduler locks; it never holds the only copy of member data (ADR-0010). The PHP
client is Predis (a Composer package), so there is no compiled extension to patch.

When Redis is down (ADR-0024):

- The cache fails over to the PostgreSQL `cache` table (`CACHE_STORE=failover`, `CACHE_FAILOVER_STORES=redis,database`).
- New jobs fail over to the PostgreSQL `jobs` table (`QUEUE_CONNECTION=failover`); `worker-fallback` runs them.
- `/health/ready` reports `redis: fail` and returns 503, so monitoring alerts while members keep working.

Eviction policy `noeviction`; size for the queue backlog, not the cache.

## Queue workers

| Queue | Jobs | Worker |
|---|---|---|
| `critical` | Security emails (password changed, new sign-in) | `worker` |
| `mail` | Verification, reset and other transactional email | `worker` |
| `reminders` | In-app reminder delivery | `worker` |
| `default` | General work, queue heartbeat | `worker` |
| `maintenance` | Purges and clean-up | `worker` |
| `exports` | Account export archives (up to 600 s) | `worker-exports` |

Rules: `REDIS_QUEUE_RETRY_AFTER` and `DB_QUEUE_RETRY_AFTER` (660 s) exceed the longest worker timeout (600 s), so
a running export is never handed to a second worker. Jobs retry at most P-40 = 5 times; failed jobs are kept for
7 days (`queue:prune-failed`) and contain identifiers only, never journal, mood or money content. Workers restart
hourly (`--max-time=3600`) to release memory; `stop_grace_period` lets a job finish during a deploy.

Inspect: `docker compose exec api php artisan queue:failed`; retry one with `queue:retry <id>` after fixing the cause.

## Scheduler

Exactly one `scheduler` container per environment. Tasks also take a lock (`onOneServer`), so a second
scheduler started by mistake does not double-send.

| Task | Frequency |
|---|---|
| `reminders:dispatch` | every minute |
| `summaries:dispatch` (weekly summary, deduplicated per week) | every 15 minutes |
| `privacy:process-deletions` | every 15 minutes |
| `lifeos:purge` (retention) | hourly |
| `queue:prune-failed --hours=168` | daily |
| Scheduler and queue heartbeats (`heartbeat:*`) | every minute |

## Object storage

S3-compatible bucket, private, with server-side encryption (`AWS_SSE=AES256` or the provider's KMS option),
versioning on, public access blocked, and a lifecycle rule that expires noncurrent versions after 35 days.
Two prefixes: `files/` (journal image attachments) and `exports/` (account export archives, deleted after
`export_link_hours`). Downloads go through the API, which checks ownership; the bucket is never public and
there are no presigned public links (ADR-0012). The credential is scoped to this bucket only.

Locally the rehearsal uses SeaweedFS; any S3-compatible service works (`AWS_ENDPOINT`, `AWS_USE_PATH_STYLE_ENDPOINT`).

## Mail

Transactional SMTP with SPF, DKIM and DMARC on the sending domain. Only transactional and security mail is
sent (ADR-0022); no marketing mail. Mail bodies contain no journal, mood or money content. Security emails are
queued on `critical` with retries.
