// Fotografía de la base para comparar antes y después: por cada tabla, número de filas y una
// huella de su contenido. Solo imprime nombres de tablas, conteos y veredictos.
import { readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';

const [out, beforePath] = process.argv.slice(2);
const before = beforePath ? JSON.parse(await readFile(beforePath, 'utf8')) : null;
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const q = async (sql, params) => (await client.query(sql, params)).rows;
const ident = (name) => '"' + name.replaceAll('"', '""') + '"';

const tables = await q(`
  SELECT n.nspname AS schema, c.relname AS name,
         array_agg(a.attname::text ORDER BY a.attnum) FILTER (WHERE a.attnum > 0 AND NOT a.attisdropped) AS columns
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  LEFT JOIN pg_attribute a ON a.attrelid = c.oid
  WHERE c.relkind IN ('r','p') AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
  GROUP BY 1, 2 ORDER BY 1, 2`);

const snapshot = {};
for (const table of tables) {
  const key = `${table.schema}.${table.name}`;
  const columns = table.columns ?? [];
  // Después de migrar se huellan las mismas columnas que existían antes, en el mismo orden:
  // así una columna nueva no se confunde con un dato alterado.
  const tracked = before?.snapshot[key] ? before.snapshot[key].columns.filter(c => columns.includes(c)) : columns;
  const from = `${ident(table.schema)}.${ident(table.name)}`;
  const row = tracked.length ? `ROW(${tracked.map(ident).join(',')})::text` : `''`;
  const [{ rows, hash }] = await q(`SELECT count(*)::int AS rows, md5(coalesce(string_agg(h, '' ORDER BY h), '')) AS hash
                                    FROM (SELECT md5(${row}) AS h FROM ${from}) s`);
  snapshot[key] = { columns, tracked, rows, hash };
}

const has = async (table, column) => (await q(
  `SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 AND column_name=$2`, [table, column])).length > 0;
const count = async (sql) => (await q(sql))[0].n;
const business = {
  clientes: await count('SELECT count(*)::int AS n FROM public."Client"'),
  proyectos: snapshot['public.ProjectOperation'] ? await count('SELECT count(*)::int AS n FROM public."ProjectOperation"') : null,
  proyectosEntregados: await has('ProjectOperation', 'deliveredAt')
    ? await count('SELECT count(*)::int AS n FROM public."ProjectOperation" WHERE "deliveredAt" IS NOT NULL') : 'sin columna deliveredAt'
};
const financial = Object.keys(snapshot).filter(k => /Bank|Receivable|Payable|Payroll|Financial|Loan|Barter|Quotation|Invoice|Retention|Settlement/i.test(k));
await writeFile(out, JSON.stringify({ snapshot, business }));
await client.end();

const label = before ? 'DESPUÉS' : 'ANTES';
console.log(`[foto ${label}] tablas: ${tables.length}, filas en total: ${Object.values(snapshot).reduce((n, t) => n + t.rows, 0)}`);
console.log(`[foto ${label}] negocio: ${JSON.stringify(business)}`);
console.log(`[foto ${label}] tablas financieras (${financial.length}): ${financial.map(k => `${k.replace('public.', '')}=${snapshot[k].rows}`).join(', ')}`);

if (before) {
  const prior = before.snapshot;
  const gone = Object.keys(prior).filter(k => !snapshot[k]);
  const added = Object.keys(snapshot).filter(k => !prior[k]);
  const rowsChanged = [], contentChanged = [], columnsAdded = [], columnsGone = [];
  for (const [key, was] of Object.entries(prior)) {
    const now = snapshot[key];
    if (!now) continue;
    if (now.rows !== was.rows) rowsChanged.push(`${key}: ${was.rows} -> ${now.rows}`);
    else if (now.hash !== was.hash) contentChanged.push(`${key} (${now.rows} filas)`);
    const extra = now.columns.filter(c => !was.columns.includes(c));
    const lost = was.columns.filter(c => !now.columns.includes(c));
    if (extra.length) columnsAdded.push(`${key}: ${extra.join(', ')}`);
    if (lost.length) columnsGone.push(`${key}: ${lost.join(', ')}`);
  }
  const same = JSON.stringify(before.business) === JSON.stringify(business);
  console.log(`[comparación] negocio idéntico: ${same ? 'SÍ' : 'NO'} (antes ${JSON.stringify(before.business)})`);
  console.log(`[comparación] tablas comparadas: ${Object.keys(prior).length}; financieras con cambios: ${financial.filter(k => prior[k] && (prior[k].rows !== snapshot[k].rows || prior[k].hash !== snapshot[k].hash)).length}`);
  console.log(`[comparación] tablas desaparecidas (${gone.length}): ${gone.join(', ') || 'ninguna'}`);
  console.log(`[comparación] tablas nuevas (${added.length}): ${added.map(k => `${k}=${snapshot[k].rows}`).join(', ') || 'ninguna'}`);
  console.log(`[comparación] tablas con distinto número de filas (${rowsChanged.length}): ${rowsChanged.join('; ') || 'ninguna'}`);
  console.log(`[comparación] tablas con contenido alterado (${contentChanged.length}): ${contentChanged.join('; ') || 'ninguna'}`);
  console.log(`[comparación] columnas nuevas (${columnsAdded.length}): ${columnsAdded.join('; ') || 'ninguna'}`);
  console.log(`[comparación] columnas desaparecidas (${columnsGone.length}): ${columnsGone.join('; ') || 'ninguna'}`);
}
