# Phase 2 status

Phase 1 approved by the project owner on 24 December 2026.

Order: 1) Projects + duplicate  2) Part List  3) 1D nest  4) 2D nest  5) Pricing.
A part is closed only when its tests pass.

## Part 1: Projects + duplicate (written, NOT closed)

- `duplicateProject` rewritten for the new schema (`src/server/calc/project-copy.ts`).
- Copies Part List (typed properties, geometry), source files, import batches, nests with finished results.
- DXF: the copy shares the stored blob. Part 2 must delete blobs only through `deleteBlobIfUnreferenced`.
- Not copied, as before: estimate, trash, undo, locks, presence.
- Removed: `remap-part-ids.ts` and its test (links are foreign keys now, not JSON).

Run so far: `project-copy.test.ts` 4/4 with a node:test stand-in for Vitest; `project-copy.ts` type-checks on its own.
Not run: Vitest, `source-file.service.test.ts`, `project.duplicate.db.test.ts` (needs PostgreSQL), project type-check.
