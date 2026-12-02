#!/usr/bin/env bash
# Called by .github/workflows/release.yml. Copies the compose file and host script to the target host over
# SSH and runs a deploy of the given image tag there. Prints no secret: the key and host come from
# environment variables that GitHub masks, and the host keeps its own environment file.
set -euo pipefail
TAG="${1:?usage: ci-deploy.sh <image-tag>}"
: "${SSH_KEY:?}" "${SSH_KNOWN_HOSTS:?}" "${DEPLOY_TARGET:?user@host}"

dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
umask 077
printf '%s\n' "$SSH_KEY" > "$dir/key"
printf '%s\n' "$SSH_KNOWN_HOSTS" > "$dir/known_hosts"
ssh_opts=(-i "$dir/key" -o UserKnownHostsFile="$dir/known_hosts" -o StrictHostKeyChecking=yes -o BatchMode=yes)

scp "${ssh_opts[@]}" infrastructure/deployment/compose.yml scripts/deploy-host.sh "$DEPLOY_TARGET:/opt/lifeos/"
ssh "${ssh_opts[@]}" "$DEPLOY_TARGET" "sudo /opt/lifeos/deploy-host.sh '$TAG'"
