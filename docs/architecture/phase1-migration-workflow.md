# Migration workflow

## Layout
- `prisma/migrations/20261221090000_baseline/`: the complete schema (Prisma DDL + `prisma/baseline/constraints.sql`).
- `prisma/migrations-archive/`: the old history, byte for byte, with `MANIFEST.sha256`. Prisma does not read it. It also holds
  one never-activated file under `outside-migrations/`.
- `.gitattributes` keeps migration files LF, so checksums are the same on Windows and Linux.
- Verification with the **official** Prisma 5.22 engines is still pending.

## New (empty) database
    npx prisma migrate deploy
    npx prisma migrate status

## Local development database with disposable data (recommended for switching)
    npm run db:reset-dev -- --confirm=<database name>
**Deletes all data.** Refuses non-local hosts and database names that do not look like development ones. The guard judges
only the URL: a tunnel to a remote server through localhost would pass, so check the target yourself.

## Development database that already has the baseline structure but another history
    npm run db:baseline-existing -- --confirm=<database name>
Refuses unless the structure is identical to the baseline; copies `_prisma_migrations` to an archive table, then runs
`prisma migrate resolve --applied`.

## Databases with the OLD structure (including any deployed one)
There is **no data-preserving upgrade path**. `migrate deploy` fails with P3018 (`type "Role" already exists`) and later
deploys fail with P3009. `package.json`'s `build` script runs `migrate deploy`, so **do not deploy this branch** to such a
database. To clear the failed record after an accidental attempt, run against that database with the old code:
`npx prisma migrate resolve --rolled-back 20261221090000_baseline` (the record then remains as rolled back).

## Changing the schema from now on
1. Edit `schema.prisma`, then `npx prisma migrate dev --name <change>` against a development database.
2. Put CHECK constraints and triggers in that migration's SQL by hand; `migrate diff` does not see them.
3. Never edit an applied migration. Deploy with `npx prisma migrate deploy` only.

**Before the first release only:** the baseline may be regenerated (`npm run db:build-baseline`), after which development
databases are reset. Once any shared database has applied it, it is frozen. After the first additional migration,
`db:build-baseline` / `db:check-baseline`, the structure fingerprint and the tests that apply "the baseline" must be
reworked to apply the whole `migrations/` folder.

## Drift checks
    npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code
    npx prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url <url> --exit-code
CHECK constraints and triggers are covered only by the structure fingerprint (`src/server/db-model/baseline.test.ts`).
