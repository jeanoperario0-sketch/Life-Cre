#!/usr/bin/env bash
# Runs on the staging or production host (docs/operations/deployment.md). Deploys one image tag:
#   1. pull images  2. run migrations (expand-only, backward compatible)  3. replace containers
#   4. wait for readiness, or stop and report so the operator can roll back (runbooks/rollback.md).
# Host prerequisites: /opt/lifeos/host.env (LIFEOS_ENV_FILE, LIFEOS_TLS_DIR, LIFEOS_SERVER_NAME,
# LIFEOS_REGISTRY, LIFEOS_HEALTH_URL), Docker with compose, and a registry login for pulls.
set -euo pipefail
TAG="${1:?usage: deploy-host.sh <image-tag>}"
cd /opt/lifeos
set -a; . ./host.env; set +a
export LIFEOS_TAG="$TAG"

previous=$(cat current-tag 2>/dev/null || echo none)
echo "Deploying $TAG (previous: $previous)"

docker compose -f compose.yml pull --quiet
docker compose -f compose.yml --profile release run --rm migrate
docker compose -f compose.yml up -d --remove-orphans --wait

for i in $(seq 1 30); do
  if curl -fsS -o /dev/null "$LIFEOS_HEALTH_URL"; then
    echo "$TAG" > current-tag
    echo "$previous" > previous-tag
    echo "Ready: $TAG"
    exit 0
  fi
  sleep 10
done
echo "Not ready after 5 minutes. Roll back with: deploy-host.sh $previous (see runbooks/rollback.md)" >&2
exit 1
