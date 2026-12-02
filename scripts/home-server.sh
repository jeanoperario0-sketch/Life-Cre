#!/usr/bin/env bash
# Life OS home server (ADR-0026): the production images on this PC, reachable only from the owner's own
# devices through Tailscale at https://<pc-name>.<tailnet>.ts.net with a trusted certificate. Free.
# Works while this PC and Docker Desktop are running. Holds real personal data: run `backup` regularly.
#
#   scripts/home-server.sh start            start (builds images the first time), then publish on the tailnet
#   scripts/home-server.sh invite <email>   print the sign-up link for your account (open it on any device)
#   scripts/home-server.sh status           address, readiness, containers
#   scripts/home-server.sh backup-key <dir> create the backup key pair; keep <dir>/lifeos-backup.key OFF this PC
#   scripts/home-server.sh backup <dir>     encrypted database backup into <dir>
#   scripts/home-server.sh stop             stop publishing and stop the containers (data kept)
set -euo pipefail
cd "$(dirname "$0")/.."
LOCAL=infrastructure/deployment/local

ts() {
  if command -v tailscale >/dev/null 2>&1; then tailscale "$@"
  elif [ -x "/c/Program Files/Tailscale/tailscale.exe" ]; then "/c/Program Files/Tailscale/tailscale.exe" "$@"
  else echo "Tailscale is not installed. Install it from https://tailscale.com/download and sign in." >&2; exit 1
  fi
}

host() {
  local name
  name=$(ts status --json | grep -o '"DNSName": *"[^"]*"' | head -1 | sed 's/.*"\([^"]*\)"$/\1/; s/\.$//')
  [ -n "$name" ] || { echo "Tailscale is not signed in, or MagicDNS is off (admin console, DNS)." >&2; exit 1; }
  echo "$name"
}

export LIFEOS_PROFILE=home
rehearsal() { scripts/release-rehearsal.sh "$@"; }

case "${1:-}" in
  start)
    LIFEOS_HOME_HOST=$(host); export LIFEOS_HOME_HOST
    if docker image inspect lifeos/api:local lifeos/web:local >/dev/null 2>&1; then export SKIP_BUILD=${SKIP_BUILD:-1}; fi
    rehearsal up
    # Tailscale terminates TLS with a certificate for the .ts.net name and forwards to the local edge.
    ts serve --bg --https=443 https+insecure://127.0.0.1:9443 >/dev/null
    echo "Life OS is at https://$LIFEOS_HOME_HOST (only on devices signed in to your Tailscale)."
    ;;
  invite)
    LIFEOS_HOME_HOST=$(host); export LIFEOS_HOME_HOST
    rehearsal invite "${2:?usage: $0 invite <email>}"
    ;;
  status)
    LIFEOS_HOME_HOST=$(host); export LIFEOS_HOME_HOST
    echo "Address:   https://$LIFEOS_HOME_HOST"
    echo "Readiness: $(env -u MSYS_NO_PATHCONV curl -s --max-time 10 "https://$LIFEOS_HOME_HOST/health/ready" || echo unreachable)"
    rehearsal compose ps --format '{{.Service}}: {{.Status}}'
    ;;
  backup-key)
    dir=${2:?usage: $0 backup-key <directory for the private key, for example a USB drive>}
    mkdir -p "$dir"
    [ ! -f "$dir/lifeos-backup.key" ] || { echo "$dir/lifeos-backup.key already exists" >&2; exit 1; }
    win=$(cd "$dir" && (pwd -W 2>/dev/null || pwd))
    MSYS_NO_PATHCONV=1 docker run --rm -v "$win:/out" alpine:3.22 sh -c \
      'apk add -q age && age-keygen -o /out/lifeos-backup.key 2>/dev/null && age-keygen -y /out/lifeos-backup.key > /out/lifeos-backup.pub'
    cp "$dir/lifeos-backup.pub" "$LOCAL/home-backup.pub"
    echo "Private key: $dir/lifeos-backup.key. Keep it off this PC; without it no backup can be restored."
    ;;
  backup)
    out=${2:?usage: $0 backup <directory>}
    [ -f "$LOCAL/home-backup.pub" ] || { echo "Run: $0 backup-key <dir> first" >&2; exit 1; }
    set -a; . "$LOCAL/home.secrets"; set +a
    PGHOST=postgres PGPORT=5432 PGUSER=lifeos_app PGPASSWORD="$LIFEOS_LOCAL_DB_PASSWORD" PGDATABASE=lifeos \
      PGSSLMODE=disable BACKUP_AGE_RECIPIENT=$(cat "$LOCAL/home-backup.pub") BACKUP_DOCKER_NETWORK=lifeos-home_app \
      scripts/db-backup.sh "$out"
    echo "Also keep a copy of $LOCAL/home.secrets off this PC: journal entries cannot be read without it."
    ;;
  stop)
    ts serve --https=443 off >/dev/null 2>&1 || true
    LIFEOS_HOME_HOST=${LIFEOS_HOME_HOST:-stopped.invalid} rehearsal down
    ;;
  *) echo "usage: $0 start|invite <email>|status|backup-key <dir>|backup <dir>|stop" >&2; exit 2 ;;
esac
