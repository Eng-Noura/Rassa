# Migration archive

Nothing in this folder is read by Prisma (Prisma only reads `prisma/migrations/`). It exists so that the history that led to
the current schema is never lost and can always be audited.

| Folder | What it is |
|---|---|
| `2026-pre-baseline/` | The 45 migrations (plus `migration_lock.toml`) that were in `prisma/migrations/` before the baseline, copied **byte for byte** from the repository as it was before Phase 1. |
| `superseded-unreleased/20260910090000_phase1_core_data_architecture/` | The first Phase 1 migration (a destructive "replace these tables" migration). It was never released; the baseline replaced it. Only a development database that someone applied it to has it in its history. |
| `outside-migrations/20260826090000_assisted_nesting_origin_and_mode/` | A migration that sat directly under `prisma/`, outside `migrations/`, so `prisma migrate deploy` never applied it. Whether someone ran it by hand on a database is **unknown**. It added `nesting_runs.mode` (`AUTO` / `ASSISTED`, obsolete) and `nesting_placements.origin` / `isLocked`. |
| `MANIFEST.sha256` | SHA-256 of every archived file. Prisma's checksum of a migration **is** the SHA-256 of its `migration.sql`, so these are also the checksums stored in the `_prisma_migrations` table of every database that applied the old history. |

These checksums are of the LF files (`.gitattributes` keeps them LF). A database that was migrated from a CRLF (Windows) checkout
would have stored different checksums for the same SQL.

Verify the archive is unchanged:

```
cd prisma/migrations-archive && sha256sum -c MANIFEST.sha256
```

(`src/server/db-model/baseline.test.ts` runs the same check.) **Do not edit, rename or delete archived files.**

**Why the old history was archived:** it cannot be replayed on an empty database. Migration `20260821104450_init` renames an
index (`nesting_placements_nestingRunId_takeoffPartId_instanceNumber_ke`) that is only created by a later migration,
`20260822100000_nesting_run_model`. `prisma migrate deploy` on an empty database applies 11 migrations and fails on it.
Databases that already went past it were unaffected, which is why it stayed unnoticed.
