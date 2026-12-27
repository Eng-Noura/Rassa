/**
 * Helpers for the database tests. They run against a REAL PostgreSQL and are skipped unless TEST_DATABASE_URL is set:
 *     TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/steelflow_test npx vitest run src/server/db-model
 * Every test file creates a private schema, applies the BASELINE migration in it (exactly the file `prisma migrate deploy`
 * applies to an empty database), and drops the schema afterwards. The URL must pass the development-database guard.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { assessDatabaseUrl } from "../../../prisma/baseline/guard-dev-database.mjs";
import { BASELINE, baselinePath } from "../../../prisma/baseline/build-baseline.mjs";

export const repoRoot = join(__dirname, "..", "..", "..");
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const hasTestDatabase = Boolean(TEST_DATABASE_URL);
export const baselineName: string = BASELINE;
export const baselineSql = (): string => readFileSync(baselinePath as string, "utf8");

/** The migrations that come after the baseline, in the order `prisma migrate deploy` applies them. */
export const laterMigrationsSql = (): string[] =>
  readdirSync(join(repoRoot, "prisma", "migrations")).filter((n) => /^\d{14}_/.test(n) && n !== BASELINE).sort()
    .map((n) => readFileSync(join(repoRoot, "prisma", "migrations", n, "migration.sql"), "utf8"));

export interface TestSchema { client: Client; schema: string; drop: () => Promise<void> }

/** Opens a private schema, optionally applies the baseline into it, and points the connection's search_path at it. */
export async function openTestSchema(opts: { applyBaseline?: boolean; applyAll?: boolean } = {}): Promise<TestSchema> {
  const verdict = assessDatabaseUrl(TEST_DATABASE_URL, process.env);
  if (!verdict.ok) throw new Error(`TEST_DATABASE_URL refused by the development-database guard: ${verdict.reasons.join("; ")}`);
  const client = new Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  const schema = `sf_t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  await client.query(`CREATE SCHEMA "${schema}"`);
  await client.query(`SET search_path TO "${schema}"`);
  if (opts.applyBaseline !== false) await client.query(baselineSql());
  if (opts.applyAll) for (const sql of laterMigrationsSql()) await client.query(sql);
  return {
    client,
    schema,
    drop: async () => {
      await client.query("RESET search_path");
      await client.query(`DROP SCHEMA "${schema}" CASCADE`);
      await client.end();
    },
  };
}

export interface PgError extends Error { code?: string; constraint?: string; detail?: string }

/** Runs `sql` inside a savepoint and returns the PostgreSQL error (or throws if the statement unexpectedly succeeded). */
export async function expectDbError(client: Client, sql: string, params: unknown[] = []): Promise<PgError> {
  await client.query("SAVEPOINT expect_error");
  try {
    await client.query(sql, params);
  } catch (e) {
    await client.query("ROLLBACK TO SAVEPOINT expect_error");
    return e as PgError;
  }
  await client.query("ROLLBACK TO SAVEPOINT expect_error");
  throw new Error(`expected the database to reject: ${sql.slice(0, 120)}`);
}
