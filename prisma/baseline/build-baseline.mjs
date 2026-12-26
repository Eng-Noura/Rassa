// Builds prisma/migrations/<BASELINE>/migration.sql :
//
//   1. the DDL Prisma ITSELF renders for the complete schema   (prisma migrate diff --from-empty --to-schema-datamodel)
//   2. prisma/baseline/constraints.sql                         (hand-written CHECK constraints and constraint triggers)
//
// so the structure comes from Prisma's own engine, never from a hand-written copy of the schema.
//
//   node prisma/baseline/build-baseline.mjs           write the baseline
//   node prisma/baseline/build-baseline.mjs --check   exit 1 if the committed baseline is not what the current schema produces
//
// Needs a working Prisma CLI (the normal `npx prisma`). SF_PRISMA overrides the command (used when the native engine
// cannot be downloaded).
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const BASELINE = "20261221090000_baseline";
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");
export const baselinePath = join(root, "prisma", "migrations", BASELINE, "migration.sql");

const HEADER = `-- SteelFlow baseline migration — the complete schema of prisma/schema.prisma, for a database that does not exist yet.
--
--   • Part 1 (up to "CHECK constraints"): DDL rendered by Prisma itself (prisma migrate diff --from-empty --to-schema-datamodel).
--   • Part 2: CHECK constraints and constraint triggers from prisma/baseline/constraints.sql (Prisma cannot express them).
--
-- It contains NO destructive statement (no DROP, TRUNCATE or DELETE). Run against a database that already has tables it
-- fails on the first CREATE and changes nothing (the whole file is one transaction); Prisma itself also refuses to deploy
-- to a non-empty database that has no migration history (P3005). The history that existed before this baseline is kept,
-- byte for byte, in prisma/migrations-archive/ (see docs/architecture/phase1-migration-workflow.md).
--
-- Regenerate: node prisma/baseline/build-baseline.mjs     Verify: node prisma/baseline/build-baseline.mjs --check
`;

export function renderPrismaDdl(cmd = process.env.SF_PRISMA ?? "npx prisma") {
  const r = spawnSync(`${cmd} migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script`, { cwd: root, shell: true, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error(`prisma migrate diff failed (exit ${r.status}):\n${r.stderr || r.stdout}`);
  return normalizePrismaDdl(r.stdout);
}

/**
 * Prisma 6 starts the script with "-- CreateSchema / CREATE SCHEMA IF NOT EXISTS "public";", Prisma 5 does not. The
 * preamble is not part of the structure (the schema always exists), so it is removed: the baseline is then identical
 * whichever Prisma version rendered it. Nothing else is touched — any other difference still fails `--check`.
 */
export function normalizePrismaDdl(ddl) {
  return ddl.replace(/^-- CreateSchema\nCREATE SCHEMA IF NOT EXISTS "[^"]+";\n+/, "");
}

export function buildBaseline(ddl = renderPrismaDdl()) {
  const constraints = readFileSync(join(here, "constraints.sql"), "utf8");
  return `${HEADER}\n${ddl.trimEnd()}\n\n${constraints.trimEnd()}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const sql = buildBaseline();
  if (process.argv.includes("--check")) {
    if (!existsSync(baselinePath) || readFileSync(baselinePath, "utf8") !== sql) {
      console.error("baseline is out of date — run: node prisma/baseline/build-baseline.mjs");
      process.exit(1);
    }
    console.log("baseline is up to date with prisma/schema.prisma");
  } else if (readdirSync(join(root, "prisma", "migrations")).some((n) => /^\d{14}_/.test(n) && n !== BASELINE)) {
    console.error("REFUSED — the baseline is frozen: there are migrations after it. Add a new migration instead.");
    process.exit(1);
  } else {
    writeFileSync(baselinePath, sql);
    console.log(`wrote ${baselinePath}`);
  }
}
