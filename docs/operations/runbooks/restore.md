# Runbook: restore

Targets: RPO ≤ 1 hour (P-24), RTO ≤ 4 hours (P-25). Test quarterly (P-38) and record the result below.

## Which restore

| Situation | Restore |
|---|---|
| Primary database lost or corrupted | Provider point-in-time recovery to a new instance, then point the app at it |
| Rows damaged by a bug | PITR to a **separate** instance just before the damage; copy back only the affected rows |
| Provider account lost | Latest secondary dump (`*.dump.age`) into a new database |
| Files lost | Object storage versioning: restore noncurrent versions |

Never restore production data into staging or a developer machine.

## Database: point-in-time recovery

1. Note the target time (UTC) just before the incident.
2. In the provider console, restore to a new instance at that time. Same version, private network, TLS.
3. Create `btree_gist` if the provider does not copy extensions, and check the `lifeos_app` role exists.
4. Maintenance mode: `docker compose exec api php artisan down --retry=60`.
5. Update `DB_HOST` (and password, if new) in the environment file; `docker compose up -d`.
6. `docker compose --profile release run --rm migrate` (should report nothing to migrate).
7. `php artisan up`; run the post-release checks ([release.md](release.md)).
8. Keep the old instance until the incident is closed, then delete it.

## Database: from a secondary dump

```bash
# Verify first, in a throwaway container:
BACKUP_AGE_IDENTITY=/offline/lifeos-backup.key scripts/db-restore-drill.sh lifeos-lifeos-<time>.dump.age
# Then into the new, empty database (extension created first), from a trusted host:
age -d -i /offline/lifeos-backup.key lifeos-lifeos-<time>.dump.age \
  | pg_restore --no-owner --no-privileges --exit-on-error -h <new-host> -U lifeos_app -d lifeos
```

Journal entries need the same `LIFEOS_DATA_KEYS` that were active when the dump was taken.

## Restore drill (quarterly)

1. Take the latest secondary dump and the offline age key.
2. Run `scripts/db-restore-drill.sh`; compare counts with production (`select count(*)` on `users`,
   `migrations`); note the time taken.
3. Once a year, also do a full PITR into a new instance and boot a staging copy of the app against it, on an
   isolated network, then delete it.

| Date | Kind | Source | Duration | Result | By |
|---|---|---|---|---|---|
| 2026-12-02 | Dump drill (rehearsal database, not production) | `db-backup.sh` on the local rehearsal | 7 s restore | 67 tables, 18 migrations, 1 account; matches source | Claude (Phase 14) |
