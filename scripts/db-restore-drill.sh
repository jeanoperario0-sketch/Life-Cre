#!/usr/bin/env bash
# Restore drill (docs/operations/runbooks/restore.md). Restores an encrypted dump into a throwaway
# PostgreSQL container with no published ports, checks it, and removes the container. Never touches
# a live database. Prints counts only, never row contents.
#
#   BACKUP_AGE_IDENTITY=/offline/lifeos-backup.key scripts/db-restore-drill.sh lifeos-....dump.age
set -euo pipefail
DUMP="${1:?usage: db-restore-drill.sh <file.dump.age>}"
: "${BACKUP_AGE_IDENTITY:?path to the age private key}"
[ -f "$DUMP" ] && [ -f "$BACKUP_AGE_IDENTITY" ] || { echo "Dump or key file not found" >&2; exit 1; }
if [ -f "$DUMP.sha256" ]; then
  (cd "$(dirname "$DUMP")" && sha256sum -c "$(basename "$DUMP").sha256" >/dev/null) || { echo "Checksum mismatch" >&2; exit 1; }
  echo "Checksum: ok"
fi

winpath() { (cd "$(dirname "$1")" && echo "$(pwd -W 2>/dev/null || pwd)/$(basename "$1")"); }
name="lifeos-restore-drill-$$"
password=$(head -c 18 /dev/urandom | base64 | tr -d '/+=')
export MSYS_NO_PATHCONV=1
docker run -d --rm --name "$name" -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB=lifeos_restore postgres:17-alpine >/dev/null
trap 'docker stop "$name" >/dev/null 2>&1 || true' EXIT
for _ in $(seq 1 30); do docker exec "$name" pg_isready -q -U postgres -d lifeos_restore && break; sleep 1; done
docker exec "$name" psql -q -U postgres -d lifeos_restore -c 'CREATE EXTENSION IF NOT EXISTS btree_gist;'

started=$(date +%s)
docker run --rm -i --network "container:$name" -e PGPASSWORD="$password" \
  -v "$(winpath "$BACKUP_AGE_IDENTITY"):/key:ro" -v "$(winpath "$DUMP"):/dump.age:ro" \
  postgres:17-alpine sh -euc 'apk add -q age >/dev/null && age -d -i /key /dump.age | pg_restore --no-owner --no-privileges --exit-on-error -h 127.0.0.1 -U postgres -d lifeos_restore'
echo "Restore: ok in $(( $(date +%s) - started ))s"

q() { docker exec "$name" psql -U postgres -d lifeos_restore -At -c "$1"; }
echo "Tables: $(q "select count(*) from information_schema.tables where table_schema='public'")"
echo "Migrations recorded: $(q 'select count(*) from migrations')"
echo "Accounts: $(q 'select count(*) from users')"
echo "Journal entries (encrypted at rest): $(q 'select count(*) from journal_entries')"
echo "Drill complete. Record the result in the restore log (runbooks/restore.md)."
