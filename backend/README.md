# Life OS — Backend (Laravel 13, PHP 8.5, PostgreSQL 17)

Run everything through Docker from the repository root; PHP is not installed on the host.

```sh
docker compose up -d db                                  # PostgreSQL (+ lifeos_test database)
docker compose run --rm php composer install
docker compose run --rm php php artisan migrate          # local database only
docker compose run --rm php ./vendor/bin/pest            # tests (PostgreSQL lifeos_test)
docker compose run --rm php ./vendor/bin/pint --test     # formatting
docker compose --profile serve up -d api                 # API on http://localhost:8000
```

Production and staging: images, roles, environment and runbooks are in `docs/operations/` (ADR-0024). Readiness: `GET /health/ready`. First account in invite-only mode: `php artisan lifeos:invite you@example.com`.

Reminders, weekly summaries, security emails, exports and deletions need the scheduler and a queue worker: `php artisan schedule:work` and `php artisan queue:work --queue=reminders,mail,exports,maintenance,default`. Tests use the `sync` queue.

The PHP image is `infrastructure/docker/php/Dockerfile` (Composer image + `pdo_pgsql`, `intl`, `bcmath`, `pcntl`, `gd` with JPEG/WebP, `exif`). Rebuild it after pulling Phase 09: `docker compose build php`.
Local note: `php artisan serve` over a Windows bind mount answers in about 5 s per request; use it for manual checks, not for timing.

## Layout

| Path | What |
|---|---|
| `app/Domain/*` | Domain code: `Shared` (ownership, versioning, errors, local dates, export/erase contracts), `Identity`, `Audit`, `Notifications` (inbox, reminder rules, dispatcher, delivery job), `Privacy`, `PhysicalCare` (water, sleep, activity, meals, care routines), `MentalCare` (focus sessions), `EmotionalCare`, `Journal` (entries, drafts, tags, decrypting search, notes, reflection templates, attachments, export), `Files` (private image storage), `PersonalDevelopment` (skills, courses, library, learning sessions), `Habits` (habits, schedules, completions, skips, streaks), `Planner` (tasks, routine blocks, events, occurrences, day and calendar views), `Goals` (goals, milestones, links), `Dashboard` |
| `app/Http` | Thin controllers under `Controllers/Api/V1`, Form Requests, Resources, middleware, error envelope |
| `database/migrations` | Raw SQL implementing `docs/database/ERD.md` exactly |
| `routes/api.php` | `/api/v1` routes; contract in `docs/api/openapi.yaml` |
| `routes/console.php` | `reminders:dispatch` (every minute), `privacy:process-deletions`, `privacy:reapply-deletions`, `lifeos:purge` (also stale journal drafts), `lifeos:reencrypt` (journal key rotation) + schedule |
| `config/lifeos.php` | SRS parameters (P-01…P-40) |

Security implementation and the tests that prove it: `docs/architecture/07-security-implementation.md`. Journal privacy behavior (encryption, search, attachments, export, deletion): `docs/architecture/09-journal-and-growth.md`. Finance rules (exact amounts, currency lock, months, budgets, reconciliation): `docs/architecture/10-finance-rules.md`. Notifications, retries, weekly summary, reports and data retention: `docs/architecture/11-notifications-and-reports.md`.

Journal text is encrypted with `LIFEOS_DATA_KEYS` (ADR-0008). Production needs it set; local and CI derive a development key from `APP_KEY`. Losing the key makes journal text unreadable, so back it up with the database backups' keys, never next to them.

## Rules

- Never run `migrate:rollback`, `migrate:fresh` or any `down()` against a shared or production database.
- Tests and seeds use fictional data only (`@example.test`).
- Every owned record goes through `OwnedModel`; never query owned tables without an owner context.
