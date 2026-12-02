#!/usr/bin/env bash
# Local release rehearsal (Phase 14). Builds the production images, starts them with local stand-ins for
# PostgreSQL, Redis, S3 and mail, runs migrations as a release would, and checks health.
# Free and local: nothing is pushed, published or deployed. Synthetic data only.
#
#   scripts/release-rehearsal.sh up        build, start, migrate, check
#   scripts/release-rehearsal.sh down      stop (keeps data volumes)
#   scripts/release-rehearsal.sh destroy   stop and delete the rehearsal volumes
set -euo pipefail
cd "$(dirname "$0")/.."

DEPLOY=infrastructure/deployment
LOCAL=$DEPLOY/local
SECRETS=$LOCAL/rehearsal.secrets        # git-ignored; generated once
export MSYS_NO_PATHCONV=1               # Git Bash on Windows: keep container paths as written

compose() {
  LIFEOS_REGISTRY=lifeos LIFEOS_TAG=local LIFEOS_ENV_FILE=./local/local.env LIFEOS_TLS_DIR=./local/certs \
  LIFEOS_SERVER_NAME=lifeos.localhost LIFEOS_HTTP_BIND=127.0.0.1:8088 LIFEOS_HTTPS_BIND=127.0.0.1:8443 \
  docker compose -p lifeos-rehearsal -f "$DEPLOY/compose.yml" -f "$LOCAL/compose.local.yml" "$@"
}

random() { head -c "$1" /dev/urandom | base64 | tr -d '\n'; }
# Host curl keeps Git Bash path conversion (it writes /dev/null and cookie files on Windows).
hcurl() { env -u MSYS_NO_PATHCONV curl "$@"; }

prepare() {
  mkdir -p "$LOCAL/certs"
  if [ ! -f "$LOCAL/certs/tls.crt" ]; then
    local dir; dir=$(cd "$LOCAL/certs" && (pwd -W 2>/dev/null || pwd))
    docker run --rm -v "$dir:/out" alpine:3.22 sh -c \
      'apk add -q openssl && openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=lifeos.localhost" \
       -addext "subjectAltName=DNS:lifeos.localhost" -keyout /out/tls.key -out /out/tls.crt 2>/dev/null && chmod 644 /out/tls.key'
  fi
  if [ ! -f "$SECRETS" ]; then
    umask 077
    {
      echo "LIFEOS_LOCAL_DB_PASSWORD=$(random 24 | tr -d '/+=')"
      echo "LIFEOS_LOCAL_REDIS_PASSWORD=$(random 24 | tr -d '/+=')"
      echo "LIFEOS_LOCAL_S3_SECRET=$(random 24 | tr -d '/+=')"
      echo "APP_KEY=base64:$(random 32)"
      echo "LIFEOS_DATA_KEYS=r1:$(random 32)"
    } > "$SECRETS"
  fi
  set -a; . "$SECRETS"; set +a
  printf '{"identities":[{"name":"lifeos","credentials":[{"accessKey":"lifeos-local","secretKey":"%s"}],"actions":["Admin","Read","Write","List","Tagging"]}]}
'     "$LIFEOS_LOCAL_S3_SECRET" > "$LOCAL/s3.json"
  umask 077
  sed -e "s#^APP_URL=.*#APP_URL=https://lifeos.localhost:8443#" \
      -e "s#^FRONTEND_URL=.*#FRONTEND_URL=https://lifeos.localhost:8443#" \
      -e "s#^SANCTUM_STATEFUL_DOMAINS=.*#SANCTUM_STATEFUL_DOMAINS=lifeos.localhost:8443#" \
      -e "s#^APP_KEY=.*#APP_KEY=$APP_KEY#" \
      -e "s#^LIFEOS_DATA_KEYS=.*#LIFEOS_DATA_KEYS=$LIFEOS_DATA_KEYS#" \
      -e "s#^DB_HOST=.*#DB_HOST=postgres#" \
      -e "s#^DB_PASSWORD=.*#DB_PASSWORD=$LIFEOS_LOCAL_DB_PASSWORD#" \
      -e "s#^DB_SSLMODE=.*#DB_SSLMODE=disable#" \
      -e "s#^REDIS_HOST=.*#REDIS_HOST=redis#" \
      -e "s#^REDIS_PASSWORD=.*#REDIS_PASSWORD=$LIFEOS_LOCAL_REDIS_PASSWORD#" \
      -e "s#^REDIS_SCHEME=.*#REDIS_SCHEME=tcp#" \
      -e "s#^AWS_ACCESS_KEY_ID=.*#AWS_ACCESS_KEY_ID=lifeos-local#" \
      -e "s#^AWS_SECRET_ACCESS_KEY=.*#AWS_SECRET_ACCESS_KEY=$LIFEOS_LOCAL_S3_SECRET#" \
      -e "s#^AWS_DEFAULT_REGION=.*#AWS_DEFAULT_REGION=us-east-1#" \
      -e "s#^AWS_BUCKET=.*#AWS_BUCKET=lifeos-private#" \
      -e "s#^AWS_ENDPOINT=.*#AWS_ENDPOINT=http://s3:8333#" \
      -e "s#^AWS_USE_PATH_STYLE_ENDPOINT=.*#AWS_USE_PATH_STYLE_ENDPOINT=true#" \
      -e "s#^AWS_SSE=.*#AWS_SSE=#" \
      -e "s#^MAIL_HOST=.*#MAIL_HOST=mailpit#" \
      -e "s#^MAIL_PORT=.*#MAIL_PORT=1025#" \
      -e "s#^MAIL_FROM_ADDRESS=.*#MAIL_FROM_ADDRESS=no-reply@lifeos.localhost#" \
      "$DEPLOY/env/production.env.example" > "$LOCAL/local.env"
}

case "${1:-up}" in
  up)
    prepare
    if [ "${SKIP_BUILD:-0}" != "1" ]; then
      docker build -f infrastructure/docker/php/Dockerfile.prod --build-arg LIFEOS_VERSION=local -t lifeos/api:local .
      docker build -f infrastructure/docker/nginx/Dockerfile.prod --build-arg LIFEOS_VERSION=local -t lifeos/web:local .
    fi
    compose up -d --wait postgres redis s3 mailpit
    compose up s3-init
    compose --profile release run --rm migrate
    compose up -d --wait api worker worker-exports worker-fallback scheduler web
    echo "Liveness:  $(hcurl -sk -o /dev/null -w '%{http_code}' https://lifeos.localhost:8443/up)"
    echo "Readiness: $(hcurl -sk https://lifeos.localhost:8443/health/ready) (workers report within about a minute)"
    echo "Open https://lifeos.localhost:8443 (self-signed certificate). Mail: http://127.0.0.1:8025"
    ;;
  smoke-account)
    # Synthetic account through the real flow: operator invite, registration, emailed verification link.
    prepare
    origin=https://lifeos.localhost:8443
    email=smoke@lifeos.localhost
    grep -q '^SMOKE_PASSWORD=' "$SECRETS" || echo "SMOKE_PASSWORD=$(random 18 | tr -d '/+=')" >> "$SECRETS"
    set -a; . "$SECRETS"; set +a
    invite=$(compose exec -T api php artisan lifeos:invite "$email" | head -1 | sed 's/.*invite=//')
    # Clear earlier rehearsal mail for this address so only the new verification email can match.
    hcurl -s -o /dev/null -X DELETE "http://127.0.0.1:8025/api/v1/search?query=to:$email"
    jar=$(mktemp); trap 'rm -f "$jar"' EXIT
    hcurl -sk -c "$jar" -b "$jar" -o /dev/null "$origin/sanctum/csrf-cookie"
    xsrf=$(awk '$6=="XSRF-TOKEN"{print $7}' "$jar" | sed 's/%3D/=/g')
    code=$(hcurl -sk -c "$jar" -b "$jar" -o /dev/null -w '%{http_code}' -X POST "$origin/api/v1/auth/register"       -H 'Accept: application/json' -H 'Content-Type: application/json' -H "Origin: $origin" -H "Referer: $origin/register"       -H "X-XSRF-TOKEN: $xsrf"       --data "{\"display_name\":\"Smoke\",\"email\":\"$email\",\"password\":\"$SMOKE_PASSWORD\",\"password_confirmation\":\"$SMOKE_PASSWORD\",\"invitation_token\":\"$invite\",\"accepted_terms_version\":\"2026-12-01\",\"accepted_privacy_version\":\"2026-12-01\",\"time_zone\":\"Asia/Manila\",\"locale\":\"en-PH\"}")
    echo "Registration: HTTP $code"
    for _ in $(seq 1 30); do
      id=$(hcurl -s "http://127.0.0.1:8025/api/v1/search?query=to:$email" | grep -o '"ID":"[^"]*"' | head -1 | cut -d'"' -f4 || true)
      # Mailpit returns JSON: "&" arrives as \u0026, and the link ends at the first backslash, quote or bracket.
      [ -n "$id" ] && link=$(hcurl -s "http://127.0.0.1:8025/api/v1/message/$id" | sed 's/\\u0026/\&/g' \
        | grep -o 'https://lifeos.localhost:8443/api/v1/auth/email/verify/[^"\ <>)]*' | head -1 || true)
      [ -n "${link:-}" ] && break; sleep 2
    done
    [ -n "${link:-}" ] || { echo "No verification email arrived" >&2; exit 1; }
    landed=$(hcurl -sk -o /dev/null -w '%{redirect_url}' "$link" | sed 's#^https://[^/]*##')
    echo "Verification: $landed"
    case "$landed" in /today*) ;; *) echo "Verification failed" >&2; exit 1 ;; esac
    echo "Smoke account ready: $email (password in $SECRETS)"
    ;;
  down) prepare; compose --profile release down ;;
  destroy) prepare; compose --profile release down -v ;;
  compose) prepare; shift; compose "$@" ;;
  *) echo "usage: $0 up|smoke-account|down|destroy|compose <args>" >&2; exit 2 ;;
esac
