#!/usr/bin/env bash
# Encrypted logical backup of the Life OS database (docs/operations/database.md §Backups).
# The managed provider's automated backups and point-in-time recovery are the primary protection;
# this dump is the second, provider-independent copy, kept offsite.
#
#   PGHOST=... PGPORT=5432 PGUSER=... PGPASSWORD=... PGDATABASE=lifeos PGSSLMODE=verify-full \
#   BACKUP_AGE_RECIPIENT=age1... scripts/db-backup.sh /secure/backups
#
# The dump is encrypted to an age public key before it touches disk; the private key stays offline with
# the owner. LIFEOS_DATA_KEYS (journal encryption, ADR-0008) is never stored with a dump: back it up
# separately, or restored journal entries cannot be read. Nothing secret is printed.
# Optional: BACKUP_DOCKER_NETWORK to reach a database that is only on a Docker network (rehearsal).
set -euo pipefail
OUT_DIR="${1:?usage: db-backup.sh <output-directory>}"
: "${PGHOST:?}" "${PGUSER:?}" "${PGPASSWORD:?}" "${PGDATABASE:?}" "${BACKUP_AGE_RECIPIENT:?age public key}"
mkdir -p "$OUT_DIR"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
file="$OUT_DIR/lifeos-$PGDATABASE-$stamp.dump.age"
network=()
[ -n "${BACKUP_DOCKER_NETWORK:-}" ] && network=(--network "$BACKUP_DOCKER_NETWORK")

umask 077
MSYS_NO_PATHCONV=1 docker run --rm -i "${network[@]}" \
  -e PGHOST -e PGPORT -e PGUSER -e PGPASSWORD -e PGDATABASE -e PGSSLMODE -e BACKUP_AGE_RECIPIENT \
  postgres:17-alpine sh -euc 'apk add -q age >/dev/null && pg_dump --format=custom --no-owner --no-privileges | age -r "$BACKUP_AGE_RECIPIENT"' \
  > "$file"

size=$(wc -c < "$file")
[ "$size" -gt 1024 ] || { echo "Backup looks empty ($size bytes): $file" >&2; exit 1; }
sha256sum "$file" | sed 's#  .*/#  #' > "$file.sha256"
echo "Backup written: $file ($size bytes), checksum in $file.sha256"
