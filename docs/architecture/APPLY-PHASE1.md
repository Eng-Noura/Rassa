# Applying Phase 1 (development only, do not deploy)

1. Use this copy as a **whole new folder** (on a new git branch). Do not unzip it over the old one: the old migrations
   would stay in `prisma/migrations/`. Copy your `.env` across.
2. `npm ci`
3. `npx prisma generate && npx prisma validate`
4. Development database with disposable data: `npm run db:reset-dev -- --confirm=<database name>`
5. Tests: `TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/steelflow_test npx vitest run`
6. `npx tsc --noEmit` still reports errors until Phase 2 (see `phase1-breakage-inventory.md`).

See `phase1-migration-workflow.md` and `phase1-grain-direction.md`.
