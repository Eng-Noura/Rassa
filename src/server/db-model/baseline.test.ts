/**
 * Migration baseline — archive integrity, the baseline's safety, drift detection and the two guarded scripts.
 * The first group needs no database; the rest run against a real PostgreSQL (see test-db.ts) in private schemas.
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import type { Client } from "pg";
import { hasTestDatabase, openTestSchema, repoRoot, baselineName, baselineSql } from "./test-db";
// @ts-expect-error plain ES module without type declarations
import { normalizePrismaDdl } from "../../../prisma/baseline/build-baseline.mjs";
// @ts-expect-error plain ES module without type declarations
import { diffFingerprints, fingerprintSchema } from "../../../prisma/baseline/structure-fingerprint.mjs";
// @ts-expect-error plain ES module without type declarations
import { baselineExistingDatabase } from "../../../prisma/baseline/baseline-existing-db.mjs";
// @ts-expect-error plain ES module without type declarations
import { resetDevDatabase } from "../../../prisma/baseline/reset-dev-db.mjs";

const archive = join(repoRoot, "prisma", "migrations-archive");
const migrations = join(repoRoot, "prisma", "migrations");
const sha256 = (buf: Buffer | string) => createHash("sha256").update(buf).digest("hex");
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const oldMigrations = () => readdirSync(join(archive, "2026-pre-baseline")).filter((n) => n !== "migration_lock.toml").sort();
const d = describe.skipIf(!hasTestDatabase);

describe("migration archive and baseline (no database needed)", () => {
  it("every archived file has the SHA-256 recorded in MANIFEST.sha256, and no archived file is unlisted", () => {
    const lines = readFileSync(join(archive, "MANIFEST.sha256"), "utf8").trim().split("\n");
    const listed = new Set<string>();
    for (const line of lines) {
      const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(line);
      expect(m, line).not.toBeNull();
      const file = join(archive, m![2]!);
      expect(existsSync(file), m![2]).toBe(true);
      expect(sha256(readFileSync(file)), m![2]).toBe(m![1]);
      listed.add(file);
    }
    const onDisk = walk(archive).filter((f) => !/MANIFEST\.sha256$|README\.md$/.test(f));
    expect(onDisk.filter((f) => !listed.has(f)).map((f) => relative(archive, f))).toEqual([]);
    expect(lines.length).toBe(48); // 45 migrations + migration_lock.toml + the superseded unreleased one + the one found outside migrations/
  });

  it("the manifest lists all 45 old migrations under the checksum Prisma would have stored for them", () => {
    expect(oldMigrations().length).toBe(45);
    const manifest = readFileSync(join(archive, "MANIFEST.sha256"), "utf8");
    for (const dir of oldMigrations()) {
      const sum = sha256(readFileSync(join(archive, "2026-pre-baseline", dir, "migration.sql")));
      expect(manifest, dir).toContain(`${sum}  ./2026-pre-baseline/${dir}/migration.sql`);
    }
  });

  it("prisma/migrations contains the baseline and the migrations after it, none of the old ones", () => {
    expect(readdirSync(migrations).sort()).toEqual([baselineName, "20261226090000_stage2_segmentation", "20261227090000_subscriptions", "20261230090000_project_inbox", "20261231090000_assistant_answers", "20270101000000_cone_entry", "20270102000000_cone_cut2", "20270103000000_cone_offset", "20270104000000_payment_review", "migration_lock.toml"]);
    expect(readFileSync(join(migrations, "migration_lock.toml"), "utf8")).toMatch(/provider\s*=\s*"postgresql"/);
    for (const name of oldMigrations()) expect(existsSync(join(migrations, name)), name).toBe(false);
    expect(oldMigrations().every((n) => n < baselineName)).toBe(true);
  });

  it("the baseline contains no destructive statement", () => {
    const sql = readFileSync(join(migrations, baselineName, "migration.sql"), "utf8").replace(/--[^\n]*/g, "");
    expect(sql).not.toMatch(/^\s*(DROP|TRUNCATE|DELETE\s+FROM|UPDATE)\b/im);
    expect(sql).not.toMatch(/ALTER\s+TABLE[^;]*\bDROP\b/i);
    expect(sql).not.toMatch(/IF\s+NOT\s+EXISTS|IF\s+EXISTS/i); // a clash must fail loudly
  });

  it("normalizePrismaDdl removes Prisma 6's leading CREATE SCHEMA preamble and nothing else", () => {
    const body = '-- CreateEnum\nCREATE TYPE "Role" AS ENUM (\'A\');\n';
    expect(normalizePrismaDdl(`-- CreateSchema\nCREATE SCHEMA IF NOT EXISTS "public";\n\n${body}`)).toBe(body);
    expect(normalizePrismaDdl(body)).toBe(body);
    const odd = `-- CreateSchema\nCREATE SCHEMA IF NOT EXISTS "public";\n\n${body}-- later\nCREATE SCHEMA IF NOT EXISTS "other";\n`;
    expect(normalizePrismaDdl(odd)).toContain('CREATE SCHEMA IF NOT EXISTS "other"');
  });

  describe("the scripts refuse before touching anything", () => {
    const run = (script: string, env: Record<string, string>, args: string[] = []) =>
      spawnSync(process.execPath, [join(repoRoot, "prisma", "baseline", script), ...args], { env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv, encoding: "utf8", cwd: repoRoot });
    for (const script of ["reset-dev-db.mjs", "baseline-existing-db.mjs"]) {
      it(`${script}: refuses a remote / production-looking database`, () => {
        const r = run(script, { DATABASE_URL: "postgresql://u:s3cretpw@db.example.com:5432/steelflow_prod" }, ["--confirm=steelflow_prod"]);
        expect(r.status).toBe(1);
        expect(r.stderr).toMatch(/REFUSED/);
        expect(r.stderr).toMatch(/not a local development host/);
        expect(r.stdout + r.stderr).not.toContain("s3cretpw");
      });
      it(`${script}: refuses a development database without the matching --confirm`, () => {
        const url = { DATABASE_URL: "postgresql://u:p@localhost:5432/steelflow_dev" };
        expect(run(script, url).stderr).toMatch(/REFUSED — add --confirm=steelflow_dev/);
        expect(run(script, url, ["--confirm=something_else"]).status).toBe(1);
      });
      it(`${script}: refuses when DATABASE_URL is missing or NODE_ENV is production`, () => {
        expect(run(script, {}).stderr).toMatch(/DATABASE_URL is not set/);
        expect(run(script, { DATABASE_URL: "postgresql://u:p@localhost:5432/steelflow_dev", NODE_ENV: "production" }, ["--confirm=steelflow_dev"]).stderr).toMatch(/NODE_ENV is production/);
      });
    }
  });
});

d("the baseline against a real PostgreSQL", () => {
  const withSchema = async <T>(fn: (c: Client, schema: string) => Promise<T>, opts: { applyBaseline?: boolean } = {}) => {
    const t = await openTestSchema(opts);
    try { return await fn(t.client, t.schema); } finally { await t.drop(); }
  };
  const same = { onlyInA: [], onlyInB: [] };

  it("initialises an empty database reproducibly, and the fingerprint covers every kind of object", async () => {
    const a: string[] = await withSchema((c, s) => fingerprintSchema(c, s));
    const b = await withSchema((c, s) => fingerprintSchema(c, s));
    for (const needle of ["column plate_props.grainDirection ", "constraint plate_props.plate_props_length_ge_width_ck [c]", "index takeoff_parts.takeoff_parts_drawingId_itemNo_key", "enum GrainDirection (ALONG_LENGTH,ALONG_WIDTH)", "trigger plate_props.plate_props_geometry_extents_trg", "function steelflow_plate_geometry_check"]) {
      expect(a.some((l) => l.startsWith(needle)), needle).toBe(true);
    }
    expect(diffFingerprints(a, b)).toEqual(same);
  });

  it("applied a second time it fails and changes nothing", async () => {
    await withSchema(async (c, s) => {
      const before = await fingerprintSchema(c, s);
      const err = await c.query(baselineSql()).then(() => null, (e: Error & { code?: string }) => e);
      expect(err?.code).toMatch(/^42(710|P07)$/);
      expect(diffFingerprints(before, await fingerprintSchema(c, s))).toEqual(same);
    });
  });

  it("applied over a table of the old structure it fails and leaves no half-built schema", async () => {
    await withSchema(async (c, s) => {
      await c.query(`CREATE TABLE takeoff_parts (id integer)`);
      expect(await c.query(baselineSql()).then(() => "applied", () => "failed")).toBe("failed");
      const tables = (await c.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = $1`, [s])).rows.map((r) => r.table_name);
      expect(tables).toEqual(["takeoff_parts"]);
    }, { applyBaseline: false });
  });

  it("the structure fingerprint notices every kind of drift; the untouched structure shows none", async () => {
    const mutations: [string, string][] = [
      ["an extra column", `ALTER TABLE plate_props ADD COLUMN rogue integer`],
      ["a dropped column", `ALTER TABLE plate_props DROP COLUMN "grainDirection"`],
      ["a changed column type", `ALTER TABLE plate_props ALTER COLUMN "thicknessMm" TYPE double precision`],
      ["a changed precision", `ALTER TABLE plate_props ALTER COLUMN "lengthMm" TYPE numeric(12,2)`],
      ["a changed nullability", `ALTER TABLE takeoff_parts ALTER COLUMN "remark" SET NOT NULL`],
      ["a changed default", `ALTER TABLE takeoff_parts ALTER COLUMN "paintSides" SET DEFAULT 1`],
      ["a dropped index", `DROP INDEX "plate_props_thicknessMm_idx"`],
      ["a dropped unique index", `DROP INDEX "takeoff_parts_drawingId_itemNo_key"`],
      ["a dropped foreign key", `ALTER TABLE nesting_items DROP CONSTRAINT "nesting_items_partId_partType_fkey"`],
      ["a changed delete rule", `ALTER TABLE nesting_items DROP CONSTRAINT "nesting_items_partId_partType_fkey", ADD CONSTRAINT "nesting_items_partId_partType_fkey" FOREIGN KEY ("partId","partType") REFERENCES takeoff_parts(id,"partType") ON DELETE CASCADE ON UPDATE CASCADE`],
      ["a dropped CHECK constraint", `ALTER TABLE plate_props DROP CONSTRAINT "plate_props_length_ge_width_ck"`],
      ["a weakened CHECK constraint", `ALTER TABLE plate_props DROP CONSTRAINT "plate_props_dims_ck", ADD CONSTRAINT "plate_props_dims_ck" CHECK (true)`],
      ["a dropped constraint trigger", `DROP TRIGGER "plate_props_geometry_extents_trg" ON plate_props`],
      ["an altered trigger function", `CREATE OR REPLACE FUNCTION "steelflow_plate_geometry_check"() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$`],
      ["an extra table", `CREATE TABLE rogue_table (id integer)`],
      ["a changed enum", `ALTER TYPE "GrainDirection" ADD VALUE 'NONE'`],
    ];
    await withSchema(async (c, s) => {
      const clean = await fingerprintSchema(c, s);
      const missed: string[] = [];
      for (const [name, sql] of mutations) {
        await c.query("BEGIN");
        try {
          await c.query(sql);
          const diff = diffFingerprints(clean, await fingerprintSchema(c, s));
          if (diff.onlyInA.length + diff.onlyInB.length === 0) missed.push(name);
        } finally { await c.query("ROLLBACK"); }
      }
      expect(missed).toEqual([]);
      expect(diffFingerprints(clean, await fingerprintSchema(c, s))).toEqual(same);
    });
  }, 30_000);

  it("why a baseline is needed: the archived history cannot be replayed on an empty database", async () => {
    await withSchema(async (c) => {
      let applied = 0, failedAt = "", message = "";
      for (const name of oldMigrations()) {
        try { await c.query(readFileSync(join(archive, "2026-pre-baseline", name, "migration.sql"), "utf8")); applied++; }
        catch (e) { failedAt = name; message = (e as Error).message; break; }
      }
      expect(failedAt).toBe("20260821104450_init");
      expect(applied).toBe(11);
      expect(message).toMatch(/nesting_placements_nestingRunId_takeoffPartId_instanceNumber_ke/);
    }, { applyBaseline: false });
  });

  describe("switching an existing development database to the baseline (baseline-existing-db)", () => {
    const createHistory = (c: Client, schema: string) => c.query(`CREATE TABLE "${schema}"."_prisma_migrations" (id varchar(36) PRIMARY KEY, checksum varchar(64) NOT NULL, finished_at timestamptz, migration_name varchar(255) NOT NULL, logs text, rolled_back_at timestamptz, started_at timestamptz NOT NULL DEFAULT now(), applied_steps_count integer NOT NULL DEFAULT 0)`);
    const insert = (c: Client, schema: string, id: string, checksum: string, name: string) =>
      c.query(`INSERT INTO "${schema}"."_prisma_migrations"(id,checksum,migration_name,finished_at,applied_steps_count) VALUES($1,$2,$3,now(),1)`, [id, checksum, name]);
    const seedHistory = async (c: Client, schema: string) => {
      await createHistory(c, schema);
      const rows = oldMigrations().map((name, i) => ({ id: `old-${i}`, name, checksum: sha256(readFileSync(join(archive, "2026-pre-baseline", name, "migration.sql"))) }));
      for (const r of rows) await insert(c, schema, r.id, r.checksum, r.name);
      // one migration "edited after it was applied": the database remembers a checksum the file no longer has
      await c.query(`UPDATE "${schema}"."_prisma_migrations" SET checksum = $1 WHERE id = 'old-3'`, ["f".repeat(64)]);
      return rows;
    };
    const live = async (c: Client, schema: string) => (await c.query(`SELECT migration_name, checksum FROM "${schema}"."_prisma_migrations" ORDER BY migration_name`)).rows;
    /** Stand-in for the Prisma CLI: `migrate resolve --applied` inserts the baseline row. */
    const fakePrisma = (c: Client, schema: string, calls: string[][], failOn?: string) => {
      const pending: Promise<unknown>[] = [];
      const run = (args: string[]) => {
        calls.push(args);
        if (failOn && args[1] === failOn) return 1;
        if (args[1] === "resolve") pending.push(insert(c, schema, "base", sha256(baselineSql()), args[3]!));
        return 0;
      };
      return { run, settled: () => Promise.all(pending) };
    };

    it("keeps every table, archives the old history rows unmodified and records the baseline", async () => {
      await withSchema(async (c, schema) => {
        const rows = await seedHistory(c, schema);
        const before = await fingerprintSchema(c, schema);
        const calls: string[][] = [];
        const p = fakePrisma(c, schema, calls);
        const result = await baselineExistingDatabase({ client: c, schema, runPrisma: p.run, now: new Date("2026-12-22T10:00:00Z") });
        await p.settled();
        expect(result).toEqual({ archive: "_prisma_migrations_archive_20261222100000", archived: rows.length });
        expect(calls).toEqual([["migrate", "resolve", "--applied", baselineName], ["migrate", "status"]]);
        const archived = (await c.query(`SELECT migration_name, checksum FROM "${schema}"."${result.archive}"`)).rows;
        expect(archived.length).toBe(45);
        for (const r of rows) expect(archived.find((a) => a.migration_name === r.name)!.checksum).toBe(r.id === "old-3" ? "f".repeat(64) : r.checksum);
        expect(await live(c, schema)).toEqual([{ migration_name: baselineName, checksum: sha256(baselineSql()) }]);
        expect(diffFingerprints(before, await fingerprintSchema(c, schema))).toEqual(same);
      });
    });

    it("REFUSES a database whose structure differs from the baseline and changes nothing", async () => {
      await withSchema(async (c, schema) => {
        await seedHistory(c, schema);
        await c.query(`ALTER TABLE "${schema}"."plate_props" DROP COLUMN "grainDirection"`);
        const calls: string[][] = [];
        const err = await baselineExistingDatabase({ client: c, schema, runPrisma: fakePrisma(c, schema, calls).run }).then(() => null, (e: Error) => e);
        expect(err?.message).toMatch(/REFUSED — the structure of .* is not identical to the baseline/);
        expect(err?.message).toMatch(/grainDirection/);
        expect(calls).toEqual([]);
        expect((await live(c, schema)).length).toBe(45);
        expect((await c.query(`SELECT 1 FROM information_schema.tables WHERE table_schema = $1 AND table_name LIKE '\\_prisma\\_migrations\\_archive%'`, [schema])).rows).toEqual([]);
      });
    });

    it("REFUSES a database that still has the old structure", async () => {
      await withSchema(async (c, schema) => {
        await createHistory(c, schema);
        await c.query(`CREATE TABLE "${schema}".takeoff_parts (id text PRIMARY KEY, qty integer)`);
        const err = await baselineExistingDatabase({ client: c, schema, runPrisma: () => 0 }).then(() => null, (e: Error) => e);
        expect(err?.message).toMatch(/REFUSED/);
      }, { applyBaseline: false });
    });

    for (const failOn of ["resolve", "status"]) {
      it(`restores the previous history if "prisma migrate ${failOn}" fails`, async () => {
        await withSchema(async (c, schema) => {
          await seedHistory(c, schema);
          const before = await live(c, schema);
          const p = fakePrisma(c, schema, [], failOn);
          const err = await baselineExistingDatabase({ client: c, schema, runPrisma: p.run, now: new Date("2026-12-22T11:00:00Z") }).then(() => null, (e: Error) => e);
          await p.settled();
          expect(err?.message).toMatch(/previous history was restored from _prisma_migrations_archive_20261222110000/);
          expect(await live(c, schema)).toEqual(before);
        });
      });
    }

    it("points a database without _prisma_migrations to `prisma migrate deploy`", async () => {
      await withSchema(async (c, schema) => {
        const err = await baselineExistingDatabase({ client: c, schema, runPrisma: () => 0 }).then(() => null, (e: Error) => e);
        expect(err?.message).toMatch(/no _prisma_migrations table.*prisma migrate deploy/);
      });
    });
  });

  it("reset-dev-db empties the schema and asks Prisma to deploy; a Prisma failure is reported", async () => {
    await withSchema(async (c, schema) => {
      const calls: string[][] = [];
      await resetDevDatabase({ client: c, schema, runPrisma: (a: string[]) => { calls.push(a); return 0; } });
      expect(calls).toEqual([["migrate", "deploy"]]);
      expect((await c.query(`SELECT count(*) FROM information_schema.tables WHERE table_schema = $1`, [schema])).rows[0].count).toBe("0");
      await expect(resetDevDatabase({ client: c, schema, runPrisma: () => 1 })).rejects.toThrow(/prisma migrate deploy failed/);
    });
  });
});
