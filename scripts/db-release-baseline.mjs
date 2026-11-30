import { readFile } from 'node:fs/promises';

export const baselineFiles = ['prisma/releases/0001-public-baseline.sql', 'scripts/db-release-baseline.mjs'];
const baselineUrl = new URL('../prisma/releases/0001-public-baseline.sql', import.meta.url);

// Both inventories are read on the same PostgreSQL server. Its deparser resolves
// enum names, default expressions, FK actions and partial-index predicates alike.
async function inventory(client, namespace) {
  const params = [namespace];
  const columns = await client.query(`
    SELECT c.relname AS tab, a.attname AS col, format_type(a.atttypid, a.atttypmod) AS type,
           a.attnotnull AS required, pg_get_expr(d.adbin, d.adrelid) AS fallback,
           a.attidentity AS identity, a.attgenerated AS generated,
           CASE WHEN a.attcollation = 0 THEN NULL ELSE a.attcollation::regcollation::text END AS collation
    FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
    LEFT JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
    WHERE c.relnamespace = $1::regnamespace AND c.relkind IN ('r','p')
      AND a.attnum > 0 AND NOT a.attisdropped ORDER BY c.relname, a.attnum`, params);
  const enums = await client.query(`
    SELECT t.typname, array_agg(e.enumlabel::text ORDER BY e.enumsortorder) AS labels
    FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
    WHERE t.typnamespace = $1::regnamespace GROUP BY t.typname`, params);
  const constraints = await client.query(`
    SELECT c.relname AS tab, k.conname AS name, pg_get_constraintdef(k.oid) AS definition
    FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid
    WHERE c.relnamespace = $1::regnamespace AND k.contype IN ('p','u','f') AND k.convalidated`, params);
  const indexes = await client.query(`
    SELECT c.relname AS tab, i.relname AS name, x.indisunique::text ||
           substring(pg_get_indexdef(i.oid) FROM ' USING .*') AS definition
    FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid JOIN pg_class c ON c.oid = x.indrelid
    WHERE c.relnamespace = $1::regnamespace AND x.indisvalid AND x.indisready`, params);
  return {
    columns: new Map(columns.rows.map(row => [row.tab + '.' + row.col, row])),
    enums: new Map(enums.rows.map(row => [row.typname, row.labels])),
    constraints: constraints.rows,
    indexes: indexes.rows
  };
}

// The caller supplies a transaction. pg_temp allows an independent copy of
// all baseline objects, including enums and vector columns. ROLLBACK TO drops
// that copy and restores search_path. No user rows are read.
async function expectedInventory(client, sql) {
  await client.query('SAVEPOINT expected_public_contract');
  try {
    await client.query('SET LOCAL search_path TO pg_temp, public');
    await client.query(sql);
    const { rows } = await client.query('SELECT pg_my_temp_schema()::regnamespace::text AS name');
    return await inventory(client, rows[0].name);
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT expected_public_contract');
    await client.query('RELEASE SAVEPOINT expected_public_contract');
  }
}

function fail(issues) {
  throw new Error(`Esquema público incompatible con la versión 0001 (${issues.length} diferencias). `
    + issues.slice(0, 20).join('; ')
    + '. Revise la base de destino y prepare una migración versionada para las diferencias pendientes.');
}

function normalizedDefault(expr) {
  return expr === 'now()' ? 'CURRENT_TIMESTAMP' : expr;
}

function compare(expected, actual, { beforeLegacy = false } = {}) {
  const issues = [];
  for (const [key, want] of expected.columns) {
    const got = actual.columns.get(key);
    if (!got) {
      if (!beforeLegacy) issues.push(`falta ${key}`);
      continue;
    }
    if (want.type !== got.type || want.collation !== got.collation ||
        want.identity !== got.identity || want.generated !== got.generated) {
      issues.push(`tipo o generación incompatible en ${key} (tipo esperado ${want.type}, actual ${got.type})`);
    } else if (!beforeLegacy && (want.required !== got.required ||
        (want.fallback !== null && normalizedDefault(want.fallback) !== normalizedDefault(got.fallback)))) {
      issues.push(`nulabilidad o valor predeterminado incompatible en ${key}`);
    }
  }
  const expectedTables = new Set([...expected.columns.values()].map(column => column.tab));
  for (const [key, column] of actual.columns) {
    if (expectedTables.has(column.tab) && !expected.columns.has(key) && column.required
        && column.fallback === null && !column.identity && !column.generated) {
      issues.push(`columna adicional obligatoria sin valor predeterminado en ${key}`);
    }
  }
  // Legacy releases append enum labels over time. Preserve their order and all
  // existing rows; required labels must be present at the final checkpoint.
  if (beforeLegacy) return issues;
  for (const [name, labels] of expected.enums) {
    if (!labels.every(label => actual.enums.get(name)?.includes(label))) issues.push(`enum incompleto ${name}`);
  }
  for (const [kind, label] of [['constraints', 'restricción'], ['indexes', 'índice']]) {
    const actualDefs = new Set(actual[kind].map(row => row.tab + ':' + row.definition));
    for (const row of expected[kind]) {
      if (!actualDefs.has(row.tab + ':' + row.definition)) issues.push(`falta ${label} equivalente a ${row.name} en ${row.tab}`);
    }
  }
  return issues;
}

const identityColumns = [
  'User.id', 'User.email', 'User.role', 'Client.id', 'Client.slug',
  'Task.id', 'Task.status', 'Task.clientId', 'ContentPlan.clientId', 'ContentPlan.month', 'ContentPlan.year'
];

export async function prepareBaseline({ client, fresh }) {
  const sql = await readFile(baselineUrl, 'utf8');
  await client.query('SET LOCAL search_path TO public, pg_temp');
  if (fresh) {
    await client.query(sql);
    return;
  }
  const actual = await inventory(client, 'public');
  const missing = identityColumns.filter(key => !actual.columns.has(key));
  if (missing.length) fail(missing.map(key => `falta la columna de identificación ${key}`));

  // Some historical releases added nullable columns, enum values and entire
  // tables. Run the recorded upgrades before requiring those objects. A column
  // already present with the wrong type is incompatible before any backfill.
  await client.query('CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public');
  const expected = await expectedInventory(client, sql);
  const issues = compare(expected, actual, { beforeLegacy: true });
  if (issues.length) fail(issues);
}

export async function verifyBaseline({ client }) {
  await client.query('SET LOCAL search_path TO public, pg_temp');
  const sql = await readFile(baselineUrl, 'utf8');
  const expected = await expectedInventory(client, sql);
  const actual = await inventory(client, 'public');

  // This partial uniqueness rule is in the historical SQL migration, outside
  // Prisma's datamodel. A db-push installation may not have applied it.
  const indexName = 'content_plan_active_unique_period';
  const expectedIndex = expected.indexes.find(index => index.name === indexName);
  const hasEquivalent = actual.indexes.some(index =>
    index.tab === expectedIndex.tab && index.definition === expectedIndex.definition);
  if (!hasEquivalent) {
    const result = await client.query("SELECT to_regclass('public.content_plan_active_unique_period') AS name");
    if (!result.rows[0].name && actual.columns.has('ContentPlan.deletedAt')) {
      try {
        await client.query('CREATE UNIQUE INDEX content_plan_active_unique_period ON public."ContentPlan" ("clientId", "month", "year") WHERE "deletedAt" IS NULL');
      } catch (error) {
        if (error.code === '23505') throw new Error('Hay más de una parrilla activa para el mismo cliente y período. Revise los datos antes de adoptar la versión 0001.', { cause: error });
        throw error;
      }
      actual.indexes.push(expectedIndex);
    }
  }
  const issues = compare(expected, actual);
  if (issues.length) fail(issues);
}
