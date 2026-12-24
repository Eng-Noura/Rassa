// A complete, schema-name-independent fingerprint of a database structure, in plain SQL against the PostgreSQL catalog.
// It sees what `prisma migrate diff` cannot: CHECK constraints, constraint triggers and functions. Two databases (or a
// database and a scratch copy built from the baseline) are structurally identical when their fingerprints are equal.
// Table DATA is never read.

/** @param {import("pg").Client} client  @param {string} schema */
export async function fingerprintSchema(client, schema) {
  const rows = async (sql) => (await client.query(sql, [schema])).rows;
  const norm = (s) => (s == null ? "" : String(s).split(`"${schema}".`).join("").split(`${schema}.`).join("")).replace(/\s+/g, " ").trim();
  const lines = [];

  for (const r of await rows(`
    SELECT c.table_name, c.column_name, c.udt_name, c.data_type, c.numeric_precision, c.numeric_scale, c.datetime_precision, c.is_nullable, c.column_default
      FROM information_schema.columns c
      JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
     WHERE c.table_schema = $1 AND c.table_name NOT LIKE '\\_prisma\\_migrations%'`)) {
    lines.push(`column ${r.table_name}.${r.column_name} ${r.udt_name}/${r.data_type} p=${r.numeric_precision} s=${r.numeric_scale} dt=${r.datetime_precision} nullable=${r.is_nullable} default=${norm(r.column_default)}`);
  }
  for (const r of await rows(`
    SELECT rel.relname AS tbl, c.conname, c.contype, pg_get_constraintdef(c.oid) AS def, c.condeferrable, c.condeferred
      FROM pg_constraint c JOIN pg_class rel ON rel.oid = c.conrelid JOIN pg_namespace n ON n.oid = rel.relnamespace
     WHERE n.nspname = $1 AND rel.relname NOT LIKE '\\_prisma\\_migrations%'`)) {
    lines.push(`constraint ${r.tbl}.${r.conname} [${r.contype}] ${norm(r.def)} deferrable=${r.condeferrable}/${r.condeferred}`);
  }
  for (const r of await rows(`SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = $1 AND tablename NOT LIKE '\\_prisma\\_migrations%'`)) {
    lines.push(`index ${r.tablename}.${r.indexname} ${norm(r.indexdef)}`);
  }
  for (const r of await rows(`
    SELECT t.typname, string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) AS labels
      FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid JOIN pg_namespace n ON n.oid = t.typnamespace
     WHERE n.nspname = $1 GROUP BY t.typname`)) {
    lines.push(`enum ${r.typname} (${r.labels})`);
  }
  for (const r of await rows(`
    SELECT c.relname AS tbl, t.tgname, pg_get_triggerdef(t.oid) AS def
      FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = $1 AND NOT t.tgisinternal`)) {
    lines.push(`trigger ${r.tbl}.${r.tgname} ${norm(r.def)}`);
  }
  for (const r of await rows(`
    SELECT p.proname, pg_get_functiondef(p.oid) AS def
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = $1`)) {
    lines.push(`function ${r.proname} ${norm(r.def)}`);
  }
  return lines.sort();
}

/** @returns {{ onlyInA: string[], onlyInB: string[] }} */
export function diffFingerprints(a, b) {
  const sa = new Set(a);
  const sb = new Set(b);
  return { onlyInA: a.filter((x) => !sb.has(x)), onlyInB: b.filter((x) => !sa.has(x)) };
}

/**
 * Builds a scratch schema from `baselineSql` inside the SAME database (so the same server version and settings apply),
 * fingerprints it, and drops it again. The live schema is never touched.
 * @param {import("pg").Client} client @param {string} baselineSql
 */
export async function fingerprintOfBaseline(client, baselineSql) {
  const scratch = `sf_baseline_ref_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const savedPath = (await client.query(`SELECT current_setting('search_path') AS p`)).rows[0].p;
  await client.query(`CREATE SCHEMA "${scratch}"`);
  try {
    await client.query(`SET search_path TO "${scratch}"`);
    await client.query(baselineSql);
    return await fingerprintSchema(client, scratch);
  } finally {
    await client.query(`SET search_path TO ${savedPath}`);
    await client.query(`DROP SCHEMA "${scratch}" CASCADE`);
  }
}
