# Cleanup notes
- Removed: every module except Projects, Part List, 2D/1D Nesting, Pricing & Estimation, login and Users. Full file list: CLEANUP-CHANGES.txt
- Database schema, migrations and seeds were NOT changed.
- Removed "Create Offer" (it saved into the removed Quotations module). "Download Quotation" stays.
- Company settings and customer screens are removed; new projects use the "unassigned" client.
- Fixed: duplicated nests now point at the copy's parts; shared DXF files are no longer deleted while another part uses them.
- TypeScript errors: 299 before, 223 after (the code does not yet match the Phase 1 schema). One new line in dxf.service.ts has the same cause.
- Tests: the same 4 tests fail before and after.
- ESLint (src): 99 problems before, 54 after.
- Not run: production build, real database, browser check.

## Schema trim (step 1) - supersedes the schema and company-settings lines above
- 69 -> 39 models; 13 unused enums removed; stockItemId removed from NestingSheet and NestingBar.
- Pricing now reads material needs from the Part List only (no Planning, purchase or stock prices). "Commercial" stage is done when the sheet is approved.
- Baseline SQL: Prisma-rendered DDL with the removed objects filtered out (not re-rendered by Prisma). Please run `npm run db:check-baseline`; if it differs only in form, run `npm run db:build-baseline`.
- Checked on PostgreSQL 16: baseline applies to an empty database; schema parity test passes. Database tests 124 -> 114 (cases for removed tables deleted).
- TypeScript errors: 192. All tests with a test database: 1226 passed, 4 failed (the same 4 as before).
- Use a NEW empty database. Seeds were edited but not run. Pricing material sync has no automated test.
