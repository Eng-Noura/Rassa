// npm run db:reset-dev -- --confirm=<database name>
//
// Rebuilds a DEVELOPMENT database from nothing: drops the schema, recreates it empty, and runs `prisma migrate deploy`
// (which applies the baseline). ALL DATA IN THE DATABASE IS LOST — which is what it is for.
//   1. the development-database guard must accept DATABASE_URL (local host, dev/test-looking name, not production)
//   2. --confirm=<database name> must match
// Nothing here can run against a database the guard does not accept.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assessDatabaseUrl, maskDatabaseUrl } from "./guard-dev-database.mjs";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export function runPrismaCli(args) {
  const r = spawnSync(`${process.env.SF_PRISMA ?? "npx prisma"} ${args.join(" ")}`, { cwd: root, shell: true, stdio: "inherit", env: { ...process.env, DIRECT_URL: process.env.DATABASE_URL } });
  return r.status ?? 1;
}

export async function resetDevDatabase({ client, schema = "public", runPrisma = runPrismaCli }) {
  await client.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await client.query(`CREATE SCHEMA "${schema}"`);
  if (runPrisma(["migrate", "deploy"]) !== 0) throw new Error("prisma migrate deploy failed");
}

async function main() {
  const url = process.env.DATABASE_URL;
  const verdict = assessDatabaseUrl(url);
  console.log(`target: ${url ? maskDatabaseUrl(url) : "(none)"}`);
  if (!verdict.ok) { console.error("REFUSED — this does not look like a development database:\n  - " + verdict.reasons.join("\n  - ")); process.exit(1); }
  const confirm = process.argv.find((a) => a.startsWith("--confirm="))?.slice("--confirm=".length);
  if (confirm !== verdict.database) { console.error(`REFUSED — add --confirm=${verdict.database} to confirm that ALL data in that database is deleted.`); process.exit(1); }
  const { Client } = require("pg");
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await resetDevDatabase({ client, schema: new URL(url).searchParams.get("schema") ?? "public" });
    console.log("done");
  } finally { await client.end(); }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
