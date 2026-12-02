# Backend

Follow the root `../CLAUDE.md`. Run PHP, Composer and tests only through Docker:

```sh
docker compose run --rm php composer <args>
docker compose run --rm php php artisan test
```

Do not install PHP on the host.
