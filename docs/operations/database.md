# Database: PostgreSQL

PostgreSQL is the source of truth. Use a managed PostgreSQL 17 service with automated backups, point-in-time
recovery (PITR), encryption at rest and TLS. Self-managed PostgreSQL is not recommended (ADR-0016).

## Provisioning checklist

1. PostgreSQL 17, private network only, no public address. TLS required; the app uses `DB_SSLMODE=verify-full`
   with the provider's CA.
2. Database `lifeos` (staging: `lifeos_staging`), UTF-8, owned by an admin role the app never uses.
3. Extension `btree_gist` (exclusion constraints for overlapping records). Create it as the admin role:
   `CREATE EXTENSION IF NOT EXISTS btree_gist;`
4. Application role `lifeos_app`: `LOGIN`, not superuser, `CREATE` on schema `public` only (migrations run as
   this role), no other databases.
5. Automated daily backups and continuous WAL archiving with PITR window ≥ P-23 (35 days); RPO ≤ P-24 (1 hour).
6. Backups copied to a separate account or region (NFR-BAK-002), encrypted, deleted after P-23 (NFR-BAK-003).
7. Connection limit sized for: FPM children per `api` container + 1 per worker + scheduler + headroom.

## Backups

| Layer | What | Where | Retention |
|---|---|---|---|
| Primary | Provider snapshots and WAL archive (PITR) | Provider, copied to a second region or account | 35 days (P-23) |
| Secondary | `scripts/db-backup.sh`: `pg_dump --format=custom` piped through `age` to a public key | Offsite storage under a different account | 35 days |
| Object storage | Bucket versioning with a 35-day noncurrent-version expiry | Provider | 35 days (NFR-BAK-006, R2) |
| Keys | `LIFEOS_DATA_KEYS` and the age private key | Offline, owner-held, two places | Life of the data |

A database backup without `LIFEOS_DATA_KEYS` restores accounts, plans and money records, but journal entries
stay unreadable. Keys and dumps are never stored together.

Run the secondary dump daily from a trusted host (not from CI):

```bash
PGHOST=... PGUSER=lifeos_app PGPASSWORD=... PGDATABASE=lifeos PGSSLMODE=verify-full \
BACKUP_AGE_RECIPIENT=age1... scripts/db-backup.sh /var/backups/lifeos
```

The script writes `lifeos-<db>-<UTC time>.dump.age` and a `.sha256` file, fails on an empty dump and prints no secret.

## Restore and drills

Restores follow [runbooks/restore.md](runbooks/restore.md). Test a full restore quarterly (P-38, NFR-BAK-005)
with `scripts/db-restore-drill.sh`, which decrypts a dump into a throwaway container with no published ports,
prints table, migration and account counts, and removes the container.

Drill on the rehearsal database, 2026-12-02: 226 KB encrypted dump, restored in 7 s, 67 tables, 18 migrations,
1 account, matching the source. This is not the production drill required by the go/no-go checklist.

## Migrations

- Every schema change is a migration. Never edit a production database by hand.
- Migrations run in the `migrate` release job before new containers start, so the previous release still runs
  against the new schema. Every migration must be **expand-only and backward compatible for one release**
  (NFR-REL-008): add nullable columns or columns with defaults, add tables, add indexes concurrently where large.
- Destructive changes (drop or rename a column or table, tighten a constraint) are a **contract** step shipped
  one release after the code stopped using the old shape.
- Never run `migrate:rollback`, `migrate:fresh`, `migrate:reset`, `db:wipe` or a `down()` method against
  production. Roll back code, not schema ([runbooks/rollback.md](runbooks/rollback.md)). A bad migration is
  fixed by a new forward migration.
- Take a provider snapshot before a release that contains migrations, and note its ID in the release record.
