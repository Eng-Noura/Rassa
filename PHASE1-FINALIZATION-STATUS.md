# Phase 1 finalization: status (23 December 2026)

**Approved by the owner, 24 December 2026.** See PHASE2-STATUS.md. **Do not deploy this branch.**

Results: `docs/architecture/phase1-data-architecture.md` §18. Grain: `phase1-grain-direction.md`.
Migrations: `phase1-migration-workflow.md`.

Done: baseline; `AUTO`/`ASSISTED` recorded as obsolete; stray migration archived; tests for all CHECK constraints.

Before approval:
- Run the checks with the official Prisma 5.22 engines.
- Confirm each database's identity and whether its data is disposable.
- Explicit approval.

Known and accepted until Phase 2 or later:
- Nesting persistence must be redesigned, keeping the 2D `manual` behaviour.
- TypeScript errors until the application moves to the new schema.
- 4 failing tests that also fail on `main` without Phase 1.
- No data-preserving upgrade from the old database structure.
- A comment in `constraints.sql` (copied into the baseline) names a report file that does not exist. Fixing it changes
  the baseline checksum, so it was left.
