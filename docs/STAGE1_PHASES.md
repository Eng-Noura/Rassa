# Stage 1 (stabilise), split into 5 phases

| Phase | Scope | TypeScript errors | Failing tests | Status |
| --- | --- | --- | --- | --- |
| 1 | Nest sync is one way (Part List -> nest) | 19 | 9 | Done |
| 2 | 1D import: remove old columns, no implicit part creation | 6 | 3 | Done |
| 3 | Nesting history removed (owner decision) | 16 | 0 | Done |
| 4 | Seed scripts, nest DXF round-trip test, lint | 8 | 1 | Done; 26 lint errors left |
| 5 | Shaped-plate saving (question 9), check on a disposable PostgreSQL and in a browser | 0 | 0 | In progress: saving done, database and browser checks not run |

## Phase 1 result

Changed: `nest-sync.service.ts` (rewritten), `nest-link.ts` (`nestRowStates`), `nest-link.service.ts` (export `loadSpecs`),
`nesting-workspace.service.ts` (removed unused `pushQuantitiesToNest`), `api/takeoff/nest-sync/route.ts` (comment),
`estimation-snapshot.service.test.ts` (removed the mock of the deleted guard).
Deleted: `nest-sync-guard.ts` (no callers).
Removed functions: `importMissingNestParts`, `syncBeforeUse`, `autoSyncAfterBoqChange`.

`nest-sync.1d.test.ts`: the 9 old tests expected the nest to write into the Part List. They are replaced by 9 tests of the
one-way rule. This is a change of expected behaviour (master prompt 3.1 and 6), for the owner to accept.

API change: the nest-sync report now has `linked / outdated / orphan / unlinked` and `pushed`; `applied` and `conflict`
are gone. No screen in `src/features` calls this route.

| Check | Before | After |
| --- | --- | --- |
| TypeScript errors | 49 | 30 |
| Tests passed / failed / skipped | 1155 / 13 / 92 | 1164 / 4 / 92 |
| ESLint errors / warnings | 37 / 31 | 37 / 31 |

Prisma client generated with `--no-engine`. Not run: real database, browser, `next build`, the 92 skipped tests.

## Phase 2 result

Changed: `nest-1d-import.service.ts`, `api/takeoff/nest-1d-import/route.ts`, `dxf-import.service.ts`,
`calc/dxf-import.ts`, `api/takeoff/drawings/[id]/import/route.ts`, `nest-1d-import.service.test.ts`.
Removed: `importMissingNestPieces` (the automatic import), `nestPartId` in the DXF import.

A picked piece is linked by writing `partId` and `partRev` on the saved 1D nest row and adding the part to
`importedIds`. No database column or migration.

API change: `POST /api/takeoff/nest-1d-import` now requires `drawingId` and `items`, and always takes the project lock.
A result may carry `warning` (part saved, link failed). A `nestPartId` that is not in the saved nest is refused.
No screen in `src/features` calls this route.

Test changes, for the owner to accept: the tests of the automatic import are removed with it; the unknown-weight tests
use a profile that is really unknown (HEB200 is now in the table); the file has 10 tests (was 13).

| Check | Before | After |
| --- | --- | --- |
| TypeScript errors | 30 | 24 |
| Tests passed / failed / skipped | 1164 / 4 / 92 | 1164 / 1 / 92 |
| ESLint errors / warnings | 37 / 31 | 37 / 31 |

Prisma client generated with `--no-engine`. Not run: real database, browser, `next build`, the 92 skipped tests.

## Phase 3 result

Owner decision: the nesting history is removed. A project must be selected before using nesting or importing.
No database column or migration.

Removed: `api/nesting/history/**`, `nesting-history.service.ts`, `ensure-history-entry.ts`, the History window and the
standalone-nest bar (`workspace-bar.tsx`), `historyId` in `api/nesting/workspace`. The 2D / 1D Nesting tabs are now behind
`ProjectGate`. "Save nest" and "Saved nests" are not changed.

Repair: the uploaded copy had 19 files holding another file's content (route files, `app/page.tsx`,
`takeoff/page.tsx`). 17 were restored from `restore-src.cjs` (2 belonged to the removed history), which is older than the rest of the code, so compare
them with your own copy if you have one. Re-applied on top: no `nestPartId` in the DXF drawing import (phase 2);
`parts/[id]/dxf` GET reads the file from `geometry.sourceFile`. Deleted again: `nest-sync-guard.ts`.

| Check | Before (after phase 2) | After |
| --- | --- | --- |
| TypeScript errors | 24 | 8 |
| Tests passed / failed / skipped | 1164 / 1 / 92 | 1164 / 1 / 92 |
| ESLint errors / warnings | 37 / 31 | 37 / 31 |

Not run: real database, browser, `next build`, the 92 skipped tests.

## Phase 4 result

- Nest DXF import: parts of a nest are now ordered largest first, equal shapes by position. Before, rounding noise in the
  area decided which copy became the 0° one. The test is unchanged and passes.
- `reset-nest-data.ts`: rewritten for the new schema (deletes saved nests; `--parts` also deletes drawings).
- Removed `backfill-shape-kind.ts`: the columns it filled do not exist.
- Lint: fixed `any` / `prefer-const`; `restore-src.cjs` is ignored.
- Removed `seed-takeoff.ts` (owner decision): its data does not fit the new schema. `takeoff-data.json` is kept.
- Open: 25 `react-hooks/set-state-in-effect` and 1 `react-hooks/immutability`. Fixing them changes screen behaviour and
  needs a browser check.

| Check | Before | After |
| --- | --- | --- |
| TypeScript errors | 8 | 0 |
| Tests passed / failed / skipped | 1164 / 1 / 92 | 1165 / 0 / 92 |
| ESLint errors / warnings | 37 / 31 | 26 / 31 |

Not run: the seed scripts, real database, browser, `next build`, the 92 skipped tests.

## Left for later phases

- Unused now, not removed: `reconcileNestParts` and `applyQuantityChanges` in `server/calc/nest-sync.ts`.
- `nestKind` / `nestPartId` remain as always-null fields in `part-store.ts`, `nest-link.ts`, the takeoff types and the
  code that reads them.
- Two requests importing the same piece at the same moment can still create two parts (as before).
- The import draft takes HEB200 as 61.3 kg/m (`calc/steel-sections.ts`) while the section table data says 61.294.

## Phase 5 (in progress)

Shaped plates (circle, triangle, trapezoid, arc) are saved without a migration: the typed shape is kept in
`PartGeometry.shapeParams`, with its outline (`source = SHAPE`). New: `calc/plate-shape.ts` and its test.
Changed: `part-input-map.ts`, `part-store.ts`, `takeoff.service.ts`, `dxf.service.ts`, `part-input-map.test.ts`.
Removed again: `seed-takeoff.ts`.

Checked without a database: calculation, validators and read-back for the four shapes (stubbed Prisma, zod v4 API
from zod 3.25). Not run here (no network): TypeScript, vitest, ESLint, PostgreSQL, browser, `next build`.

Known limit: the edit dialog opens a shaped plate as "Custom". To change its size, pick the shape again.

# Stage 2 (shared foundation)

Part 2 (geometry) done: `lib/geometry/exact-geometry.ts` (+ test), `server/calc/source-signature.ts`. Not wired into any
screen or service yet. Run here with a small vitest stand-in and zod 3.25's v4 API; `npm test` and the full `tsc` not run.

