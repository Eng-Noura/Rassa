// npm run db:baseline-existing -- --confirm=<database name>
//
// For a DEVELOPMENT database that ALREADY has the baseline structure but a different migration history (for example one
// built with `prisma db push`, or by the unreleased Phase 1 migration that was archived). It switches the history over to
// the new baseline without touching a single table:
//   1. the development-database guard must accept DATABASE_URL, and --confirm must name the database
//   2. the live structure must be IDENTICAL to what the baseline creates (tables, columns, constraints incl. CHECKs,
//      indexes, enums, triggers, functions) — otherwise it refuses and lists the differences
//   3. the existing rows of _prisma_migrations are COPIED to _prisma_migrations_archive_<timestamp> (checksums preserved),
//      then removed from the live history — nothing is edited in place
//   4. `prisma migrate resolve --applied <baseline>` records the baseline with Prisma's own checksum, and
//      `prisma migrate status` must report the database up to date; if anything fails the old rows are restored
// A database whose structure is the OLD (pre-Phase-1) one is refused at step 2: moving data between the two structures is
// a designed data migration, not a baseline.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assessDatabaseUrl, maskDatabaseUrl } from "./guard-dev-database.mjs";
import { BASELINE, baselinePath } from "./build-baseline.mjs";
import { diffFingerprints, fingerprintOfBaseline, fingerprintSchema } from "./structure-fingerprint.mjs";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Runs the Prisma CLI; returns the exit status. SF_PRISMA overrides the command. */
export function runPrismaCli(args) {
  const r = spawnSync(`${process.env.SF_PRISMA ?? "npx prisma"} ${args.join(" ")}`, { cwd: root, shell: true, stdio: "inherit", env: { ...process.env, DIRECT_URL: process.env.DATABASE_URL } });
  return r.status ?? 1;
}

export async function baselineExistingDatabase({ client, schema = "public", baselineName = BASELINE, baselineSql = readFileSync(baselinePath, "utf8"), runPrisma = runPrismaCli, now = new Date() }) {
  const hasHistory = (await client.query(`SELECT to_regclass(format('%I.%I', $1::text, '_prisma_migrations')) AS t`, [schema])).rows[0].t;
  if (!hasHistory) throw new Error(`no _prisma_migrations table in schema "${schema}": this database has no history to switch. For an empty database use "prisma migrate deploy".`);

  const live = await fingerprintSchema(client, schema);
  const wanted = await fingerprintOfBaseline(client, baselineSql);
  const d = diffFingerprints(live, wanted);
  if (d.onlyInA.length || d.onlyInB.length) {
    const show = (xs) => xs.slice(0, 15).map((x) => `    ${x.slice(0, 200)}`).join("\n") + (xs.length > 15 ? `\n    … and ${xs.length - 15} more` : "");
    throw new Error(`REFUSED — the structure of "${schema}" is not identical to the baseline.\n  only in the database (${d.onlyInA.length}):\n${show(d.onlyInA)}\n  only in the baseline (${d.onlyInB.length}):\n${show(d.onlyInB)}`);
  }

  const stamp = now.toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const archive = `_prisma_migrations_archive_${stamp}`;
  const q = (s) => `"${schema}"."${s}"`;
  await client.query(`CREATE TABLE ${q(archive)} AS TABLE ${q("_prisma_migrations")}`);
  const archived = Number((await client.query(`SELECT count(*) FROM ${q(archive)}`)).rows[0].count);
  const restore = async () => {
    await client.query(`DELETE FROM ${q("_prisma_migrations")}`);
    await client.query(`INSERT INTO ${q("_prisma_migrations")} SELECT * FROM ${q(archive)}`);
  };
  try {
    await client.query(`DELETE FROM ${q("_prisma_migrations")}`);
    if (runPrisma(["migrate", "resolve", "--applied", baselineName]) !== 0) throw new Error("prisma migrate resolve failed");
    if (runPrisma(["migrate", "status"]) !== 0) throw new Error("prisma migrate status does not report the database as up to date");
  } catch (e) {
    await restore();
    throw new Error(`${e.message} — the previous history was restored from ${archive}`);
  }
  return { archive, archived };
}

async function main() {
  const url = process.env.DATABASE_URL;
  const verdict = assessDatabaseUrl(url);
  console.log(`target: ${url ? maskDatabaseUrl(url) : "(none)"}`);
  if (!verdict.ok) { console.error("REFUSED — this does not look like a development database:\n  - " + verdict.reasons.join("\n  - ")); process.exit(1); }
  const confirm = process.argv.find((a) => a.startsWith("--confirm="))?.slice("--confirm=".length);
  if (confirm !== verdict.database) { console.error(`REFUSED — add --confirm=${verdict.database}`); process.exit(1); }
  const { Client } = require("pg");
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const schema = new URL(url).searchParams.get("schema") ?? "public";
    const r = await baselineExistingDatabase({ client, schema });
    console.log(`done: ${r.archived} history row(s) archived in ${r.archive}; the baseline is recorded as applied`);
  } finally { await client.end(); }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
