#!/usr/bin/env bash
# Runs the production images locally with stand-ins for PostgreSQL, Redis, S3 and mail (Phase 14).
# Free and local: nothing is pushed, published or deployed.
#
# Profiles (LIFEOS_PROFILE):
#   rehearsal (default)  release rehearsal, synthetic data only, https://lifeos.localhost:8443
#   home                 the owner's own server on this PC, reached from their devices over Tailscale
#                        (ADR-0026; use scripts/home-server.sh). Holds real personal data: back it up.
# Each profile has its own compose project, volumes, ports, secrets and environment file (all git-ignored).
#
#   scripts/release-rehearsal.sh up              build (unless SKIP_BUILD=1), start, migrate, check
#   scripts/release-rehearsal.sh smoke-account   synthetic account via invite, registration and emailed link
#   scripts/release-rehearsal.sh invite <email>  print an invitation link for a new account
#   scripts/release-rehearsal.sh down            stop (keeps data volumes)
#   scripts/release-rehearsal.sh destroy         stop and DELETE the profile's data volumes
#   scripts/release-rehearsal.sh compose <args>  any docker compose command for the profile
set -euo pipefail
cd "$(dirname "$0")/.."

DEPLOY=infrastructure/deployment
LOCAL=$DEPLOY/local
export MSYS_NO_PATHCONV=1               # Git Bash on Windows: keep container paths as written

PROFILE=${LIFEOS_PROFILE:-rehearsal}
case "$PROFILE" in
  rehearsal)
    PROJECT=lifeos-rehearsal; NAME=local; HOST=lifeos.localhost; ORIGIN=https://lifeos.localhost:8443
    HTTP_BIND=127.0.0.1:8088; HTTPS_BIND=127.0.0.1:8443; MAIL_BIND=127.0.0.1:8025
    SECRETS=$LOCAL/rehearsal.secrets; CERTS_DIR=certs ;;
  home)
    HOST=${LIFEOS_HOME_HOST:?set LIFEOS_HOME_HOST to the Tailscale name, for example my-pc.tail1234.ts.net}
    PROJECT=lifeos-home; NAME=home; ORIGIN=https://$HOST
    HTTP_BIND=127.0.0.1:9088; HTTPS_BIND=127.0.0.1:9443; MAIL_BIND=127.0.0.1:9025
    SECRETS=$LOCAL/home.secrets; CERTS_DIR=home-certs ;;
  *) echo "unknown LIFEOS_PROFILE: $PROFILE" >&2; exit 2 ;;
esac
CERTS=$LOCAL/$CERTS_DIR
MAIL_UI=http://$MAIL_BIND
# The edge is reached directly on this PC; in the home profile the public name is served by Tailscale.
LOCAL_ORIGIN=https://localhost:${HTTPS_BIND##*:}

compose() {
  LIFEOS_REGISTRY=lifeos LIFEOS_TAG=local LIFEOS_ENV_FILE=./local/$NAME.env LIFEOS_TLS_DIR=./local/$CERTS_DIR \
  LIFEOS_SERVER_NAME=$HOST LIFEOS_HTTP_BIND=$HTTP_BIND LIFEOS_HTTPS_BIND=$HTTPS_BIND \
  LIFEOS_S3_CONFIG=./local/$NAME-s3.json LIFEOS_MAIL_UI_BIND=$MAIL_BIND \
  docker compose -p "$PROJECT" -f "$DEPLOY/compose.yml" -f "$LOCAL/compose.local.yml" "$@"
}

random() { head -c "$1" /dev/urandom | base64 | tr -d '\n'; }
# Host curl keeps Git Bash path conversion (it writes /dev/null and cookie files on Windows).
hcurl() { env -u MSYS_NO_PATHCONV curl "$@"; }

prepare() {
  mkdir -p "$CERTS"
  if [ ! -f "$CERTS/tls.crt" ]; then
    # Self-signed: the rehearsal accepts it explicitly; in the home profile Tailscale terminates the trusted TLS.
    local dir; dir=$(cd "$CERTS" && (pwd -W 2>/dev/null || pwd))
    docker run --rm -v "$dir:/out" alpine:3.22 sh -c \
      'apk add -q openssl && openssl req -x509 -newkey rsa:2048 -nodes -days 825 -subj "/CN=localhost" \
       -addext "subjectAltName=DNS:lifeos.localhost,DNS:localhost" -keyout /out/tls.key -out /out/tls.crt 2>/dev/null && chmod 644 /out/tls.key'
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
  printf '{"identities":[{"name":"lifeos","credentials":[{"accessKey":"lifeos-local","secretKey":"%s"}],"actions":["Admin","Read","Write","List","Tagging"]}]}\n' \
    "$LIFEOS_LOCAL_S3_SECRET" > "$LOCAL/$NAME-s3.json"
  umask 077
  sed -e "s#^APP_URL=.*#APP_URL=$ORIGIN#" \
      -e "s#^FRONTEND_URL=.*#FRONTEND_URL=$ORIGIN#" \
      -e "s#^SANCTUM_STATEFUL_DOMAINS=.*#SANCTUM_STATEFUL_DOMAINS=${ORIGIN#https://}#" \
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
      "$DEPLOY/env/production.env.example" > "$LOCAL/$NAME.env"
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
    echo "Liveness:  $(hcurl -sk -o /dev/null -w '%{http_code}' "$LOCAL_ORIGIN/up")"
    echo "Readiness: $(hcurl -sk "$LOCAL_ORIGIN/health/ready") (workers report within about a minute)"
    echo "Open $ORIGIN. Mail: $MAIL_UI"
    ;;
  invite)
    prepare
    compose exec -T api php artisan lifeos:invite "${2:?usage: $0 invite <email>}"
    echo "Verification emails for this server arrive at $MAIL_UI (on this PC)."
    ;;
  smoke-account)
    # Synthetic account through the real flow: operator invite, registration, emailed verification link.
    [ "$PROFILE" = rehearsal ] || { echo "smoke-account is for the rehearsal profile only" >&2; exit 2; }
    prepare
    origin=$ORIGIN
    email=smoke@lifeos.localhost
    grep -q '^SMOKE_PASSWORD=' "$SECRETS" || echo "SMOKE_PASSWORD=$(random 18 | tr -d '/+=')" >> "$SECRETS"
    set -a; . "$SECRETS"; set +a
    invite=$(compose exec -T api php artisan lifeos:invite "$email" | head -1 | sed 's/.*invite=//')
    # Clear earlier rehearsal mail for this address so only the new verification email can match.
    hcurl -s -o /dev/null -X DELETE "$MAIL_UI/api/v1/search?query=to:$email"
    jar=$(mktemp); trap 'rm -f "$jar"' EXIT
    hcurl -sk -c "$jar" -b "$jar" -o /dev/null "$origin/sanctum/csrf-cookie"
    xsrf=$(awk '$6=="XSRF-TOKEN"{print $7}' "$jar" | sed 's/%3D/=/g')
    code=$(hcurl -sk -c "$jar" -b "$jar" -o /dev/null -w '%{http_code}' -X POST "$origin/api/v1/auth/register" \
      -H 'Accept: application/json' -H 'Content-Type: application/json' -H "Origin: $origin" -H "Referer: $origin/register" \
      -H "X-XSRF-TOKEN: $xsrf" \
      --data "{\"display_name\":\"Smoke\",\"email\":\"$email\",\"password\":\"$SMOKE_PASSWORD\",\"password_confirmation\":\"$SMOKE_PASSWORD\",\"invitation_token\":\"$invite\",\"accepted_terms_version\":\"2026-12-01\",\"accepted_privacy_version\":\"2026-12-01\",\"time_zone\":\"Asia/Manila\",\"locale\":\"en-PH\"}")
    echo "Registration: HTTP $code"
    for _ in $(seq 1 30); do
      id=$(hcurl -s "$MAIL_UI/api/v1/search?query=to:$email" | grep -o '"ID":"[^"]*"' | head -1 | cut -d'"' -f4 || true)
      # Mailpit returns JSON: "&" arrives escaped as backslash-u0026; the link ends at a backslash, quote or bracket.
      [ -n "$id" ] && link=$(hcurl -s "$MAIL_UI/api/v1/message/$id" | sed 's/[\\]u0026/\&/g' \
        | grep -o "$origin"'/api/v1/auth/email/verify/[^"\ <>)]*' | head -1 || true)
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
  *) echo "usage: $0 up|invite <email>|smoke-account|down|destroy|compose <args>" >&2; exit 2 ;;
esac
