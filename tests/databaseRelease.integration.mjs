// La base de CI ya contiene el modelo vigente, creado por Prisma db push. Se consulta su catálogo.
// El ensayo de despliegue crea y retira dos bases propias.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { promisify } from 'node:util';
import pg from 'pg';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));

function controlUrl() {
  const url = new URL(process.env.TEST_DATABASE_URL);
  if (!['postgresql:', 'postgres:'].includes(url.protocol)
      || url.hostname !== '127.0.0.1' || url.port !== '55448'
      || url.username !== 'recognition_test' || !/^\/(recognition_test|intelligence_model_test_[a-f0-9]+)$/.test(url.pathname)) {
    throw new Error('Se requiere la base local de referencia del CI (127.0.0.1:55448, usuario recognition_test).');
  }
  return url;
}

async function release(url, ...args) {
  return run('npm', ['run', '--silent', 'db:release', '--', ...args], {
    cwd: root,
    env: { ...process.env, DATABASE_URL: url.href, DOTENV_CONFIG_PATH: '/dev/null' },
    maxBuffer: 4 * 1024 * 1024
  });
}

async function withDatabase(admin, url, verify) {
  const name = 'intelligence_release_test_' + randomBytes(8).toString('hex');
  await admin.query(`CREATE DATABASE "${name}" TEMPLATE template0`);
  const databaseUrl = new URL('/' + name, url);
  const db = new pg.Client({ connectionString: databaseUrl.href });
  try {
    await db.connect();
    return await verify(db, databaseUrl);
  } finally {
    await db.end();
    await admin.query(`DROP DATABASE "${name}"`);
  }
}

// OID y tiempos de creación difieren entre instalaciones. Comparamos las definiciones por nombre.
async function schema(db) {
  const { rows } = await db.query(`
    WITH objects AS (
      SELECT n.nspname AS ns, r.relname AS parent, 'column' AS kind, a.attname AS name,
        jsonb_build_object('type', format_type(a.atttypid,a.atttypmod), 'required', a.attnotnull,
          'default', pg_get_expr(d.adbin, d.adrelid), 'identity', a.attidentity,
          'generated', a.attgenerated, 'collation', a.attcollation::regcollation::text)::text AS definition
        FROM pg_attribute a JOIN pg_class r ON r.oid=a.attrelid JOIN pg_namespace n ON n.oid=r.relnamespace
        LEFT JOIN pg_attrdef d ON d.adrelid=r.oid AND d.adnum=a.attnum
        WHERE r.relkind IN ('r','p') AND a.attnum>0 AND NOT a.attisdropped
      UNION ALL SELECT n.nspname, r.relname, 'constraint', c.conname, pg_get_constraintdef(c.oid)
        FROM pg_constraint c JOIN pg_class r ON r.oid=c.conrelid JOIN pg_namespace n ON n.oid=r.relnamespace
        WHERE c.convalidated
      UNION ALL SELECT n.nspname, r.relname, 'index', i.relname,
        x.indisunique::text || substring(pg_get_indexdef(i.oid) FROM ' USING .*')
        FROM pg_index x JOIN pg_class r ON r.oid=x.indrelid JOIN pg_class i ON i.oid=x.indexrelid
        JOIN pg_namespace n ON n.oid=r.relnamespace WHERE x.indisvalid AND x.indisready
      UNION ALL SELECT n.nspname, r.relname, 'trigger', t.tgname, pg_get_triggerdef(t.oid)
        FROM pg_trigger t JOIN pg_class r ON r.oid=t.tgrelid JOIN pg_namespace n ON n.oid=r.relnamespace
        WHERE NOT t.tgisinternal
      UNION ALL SELECT n.nspname, t.typname, 'enum', e.enumlabel, e.enumsortorder::text
        FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid JOIN pg_namespace n ON n.oid=t.typnamespace
    )
    SELECT * FROM objects WHERE ns IN ('public','vault','bria_memory') ORDER BY ns, parent, kind, name
  `);
  return rows;
}

// El modelo Prisma describe el contrato público. Los índices o restricciones equivalentes
// pueden tener nombres históricos distintos. Las tablas laterales y triggers son adicionales.
function modelKey(row) {
  const byDefinition = row.kind === 'index' || row.kind === 'constraint';
  return JSON.stringify([row.parent, row.kind, byDefinition ? row.definition : row.name]);
}

function verifyCurrentModel(reference, installed) {
  const model = reference.filter(row => row.ns === 'public');
  assert.ok(model.some(row => row.kind === 'column' && row.parent === 'User' && row.name === 'id'),
    'Antes del ensayo, la base de referencia debe contener el modelo Prisma vigente.');
  const actual = new Map(installed.filter(row => row.ns === 'public').map(row => [modelKey(row), row]));
  for (const want of model) {
    const got = actual.get(modelKey(want));
    assert.ok(got, `Falta ${want.kind} ${want.parent}.${want.name} del modelo Prisma vigente`);
    if (want.kind !== 'column') continue;
    const expected = JSON.parse(want.definition);
    const found = JSON.parse(got.definition);
    // Algunas tablas históricas ya tienen defaults de servidor para valores que Prisma aporta.
    // Si el modelo sí exige un default, debe ser equivalente en la instalación comercial.
    for (const column of [expected, found]) {
      if (column.default === 'now()') column.default = 'CURRENT_TIMESTAMP';
    }
    if (expected.default === null) found.default = null;
    assert.deepEqual(found, expected, `Columna incompatible: ${want.parent}.${want.name}`);
  }
  const modelTables = new Set(model.filter(row => row.kind === 'column').map(row => row.parent));
  const declared = new Set(model.map(modelKey));
  for (const [key, row] of actual) {
    if (row.kind !== 'column' || declared.has(key) || !modelTables.has(row.parent)) continue;
    const { required, default: fallback, generated, identity } = JSON.parse(row.definition);
    assert.ok(!required || fallback !== null || generated || identity,
      `La columna extra ${row.parent}.${row.name} impediría insertar desde Prisma`);
  }
}

const receipts = async db => (await db.query(
  'SELECT id, checksum, applied_at::text AS applied FROM public."_IntelligenceRelease" ORDER BY id'
)).rows;

async function populatePreviousSchema(db, url) {
  // Estado previo al registro de versiones: esquema público de esta versión, datos y tablas laterales.
  await db.query(await readFile(new URL('../prisma/releases/0001-public-baseline.sql', import.meta.url), 'utf8'));
  await db.query(await readFile(new URL('../scripts/sql/vault.sql', import.meta.url), 'utf8'));
  // main ya podía registrar entregas con el script independiente antes de adoptar el ledger.
  await run(process.execPath, ['scripts/ensure-project-operations-schema.js'], {
    cwd: root, env: { ...process.env, DATABASE_URL: url.href }
  });
  await db.query(`
    INSERT INTO "Client"(id, name, slug) VALUES ('agency-client', 'Cliente piloto', 'cliente-piloto');
    INSERT INTO "ProjectFormalization"(id, "quotationId", "clientId")
      VALUES ('form', 'quote-pilot', 'agency-client');
    INSERT INTO "ProjectOperation"(id, "formalizationId", "clientId", title, "sourceSnapshot", "deliveredAt", "deliveredById", "deliveredByName")
      VALUES ('operation', 'form', 'agency-client', 'Proyecto piloto', '{}', '2026-11-30T10:00:00Z', 'pilot', 'Persona piloto');
    DROP INDEX content_plan_active_unique_period;
    ALTER TABLE "User" DROP COLUMN "mfaLockedUntil";
    INSERT INTO vault.credentials (id,platform,secret_enc,created_by_ref,created_by_name,updated_by_ref,updated_by_name)
      VALUES ('00000000-0000-4000-8000-000000000001','Prueba','fixture-ciphertext','pilot','Piloto','pilot','Piloto');
    INSERT INTO "User"(id,name,email,password,"updatedAt")
      VALUES ('pilot','Agencia piloto','pilot@example.test','fixture',now());
    INSERT INTO "AiGovernanceEvent"(id,"entityType","entityId","actorId",action,reason,after)
      VALUES ('history','test','demo','pilot','UPDATE','historial ficticio','{}');
    INSERT INTO "ServiceCatalog"(id,category,name,description,valor_neto,valor_neto_actual)
      VALUES ('service','BRANDING','Auditoría De Marca','muestra',10,10)
  `);
}

test('instala, adopta una agencia con datos y reanuda una entrega interrumpida', async () => {
  const control = controlUrl();
  const admin = new pg.Client({ connectionString: control.href });
  await admin.connect();
  try {
    const reference = await schema(admin);
    const expected = await withDatabase(admin, control, async (db, url) => {
      await assert.rejects(release(url, '--check'));
      assert.equal((await db.query("SELECT to_regclass('public.\"_IntelligenceRelease\"') AS ledger")).rows[0].ledger, null);
      await release(url);
      await release(url, '--check');
      const installed = await schema(db);
      verifyCurrentModel(reference, installed);
      assert.ok(installed.some(row => row.ns === 'vault' && row.parent === 'credentials'));
      assert.ok(installed.some(row => row.ns === 'bria_memory' && row.parent === 'decision_events'));
      assert.ok(installed.some(row => row.parent === 'AiGovernanceEvent' && row.kind === 'trigger'));
      return installed;
    });
    await withDatabase(admin, control, async (db, url) => {
      await populatePreviousSchema(db, url);
      // Fallo controlado en la corrección de datos, después de los pasos de esquema ya aplicados.
      await db.query(`
        CREATE FUNCTION release_test_stop() RETURNS trigger LANGUAGE plpgsql AS
          $$ BEGIN RAISE EXCEPTION 'release-test-stop'; END $$;
        CREATE TRIGGER test_stop BEFORE UPDATE ON "ServiceCatalog"
          FOR EACH ROW EXECUTE FUNCTION release_test_stop()
      `);
      await assert.rejects(release(url), error => (error.stderr + error.stdout).includes('release-test-stop'));
      const beforeRetry = await receipts(db);
      assert.ok(beforeRetry.length > 1);
      assert.ok(!beforeRetry.some(row => row.id.endsWith('restore-catalog-name-spelling')));
      await db.query('DROP TRIGGER test_stop ON "ServiceCatalog"; DROP FUNCTION release_test_stop()');
      // Dos despliegues simultáneos deben completar una sola historia de migraciones.
      await Promise.all([release(url), release(url)]);
      const complete = await receipts(db);
      assert.deepEqual(complete.slice(0, beforeRetry.length), beforeRetry);
      assert.ok(complete.length > beforeRetry.length);
      await release(url);
      await release(url, '--check');
      assert.deepEqual(await receipts(db), complete);
      assert.deepEqual(await schema(db), expected);
      assert.equal((await db.query('SELECT name FROM "ServiceCatalog" WHERE id=$1', ['service'])).rows[0].name, 'Auditoría de marca');
      assert.equal((await db.query('SELECT secret_enc FROM vault.credentials WHERE platform=$1', ['Prueba'])).rows[0].secret_enc, 'fixture-ciphertext');
      assert.equal((await db.query('SELECT email FROM "User" WHERE id=$1', ['pilot'])).rows[0].email, 'pilot@example.test');
      const delivered = (await db.query('SELECT "deliveredAt","deliveredById","deliveredByName" FROM "ProjectOperation" WHERE id=$1', ['operation'])).rows[0];
      assert.equal(delivered.deliveredAt.toISOString(), '2026-11-30T10:00:00.000Z');
      assert.equal(delivered.deliveredById, 'pilot');
      assert.equal(delivered.deliveredByName, 'Persona piloto');
      assert.equal((await db.query('SELECT reason FROM "AiGovernanceEvent" WHERE id=$1', ['history'])).rows[0].reason, 'historial ficticio');
      await assert.rejects(db.query('UPDATE "AiGovernanceEvent" SET reason=$1 WHERE id=$2', ['edición','history']), /no se puede modificar/);
    });
  } finally {
    await admin.end();
  }
});
