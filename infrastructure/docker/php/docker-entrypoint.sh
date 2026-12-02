#!/bin/sh
# Entrypoint for every backend role. Caches config, routes and events from the environment the container
# was started with, then runs the role's command. Never prints environment values.
set -eu
cd /var/www/html

: "${PHP_FPM_MAX_CHILDREN:=10}"
export PHP_FPM_MAX_CHILDREN

if [ "${LIFEOS_SKIP_OPTIMIZE:-0}" != "1" ]; then
  php artisan config:cache --no-interaction --quiet
  php artisan route:cache --no-interaction --quiet
  php artisan event:cache --no-interaction --quiet
fi

exec "$@"
