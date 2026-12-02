# Runbook: rollback

Roll back **code, never schema**. Every migration is backward compatible for one release, so the previous image
runs against the new schema.

## When

- Readiness fails after a deploy and does not recover in 5 minutes.
- A new 5xx error pattern, a broken member path, or a security or privacy regression.
- Decide within 15 minutes of detection; roll back first, investigate after.

## Steps

1. On the host: `cat /opt/lifeos/previous-tag` (the last good tag; also in the release record).
2. `sudo /opt/lifeos/deploy-host.sh <previous-tag>`. It pulls the old images, runs `migrate` (nothing to run: the
   old image does not know the new migrations), replaces the containers and waits for readiness.
3. Verify with the post-release checks in [release.md](release.md).
4. Tell members only if they noticed (status page or email), without technical detail.
5. Open an issue with the bad tag, symptoms and `request_id`s. Fix forward in a new release.

## Never

- `php artisan migrate:rollback`, `migrate:reset`, `migrate:fresh` or `db:wipe` in production.
- Restoring a backup to undo a release: that loses every member change since the backup. A restore is only for
  data loss or corruption ([restore.md](restore.md)).

## When the schema itself is wrong

If a migration damaged data or blocks the old code (a broken expand-only rule):

1. Put the app in maintenance mode: `docker compose exec api php artisan down --retry=60`.
2. Write a forward migration that repairs it, ship it as a patch release through staging.
3. If data was lost, use point-in-time recovery to a separate instance and copy back only the affected rows,
   per [restore.md](restore.md). Then `php artisan up`.
