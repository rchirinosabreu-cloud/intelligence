// La base de CI ya contiene el modelo vigente, creado por Prisma db push. Se consulta su catálogo.
// Cada escenario crea y retira sus propias bases.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { promisify } from 'node:util';
import pg from 'pg';
import {
  createThirdRehearsal, thirdRehearsalDefinitions, thirdRehearsalRejections,
  verifyThirdRehearsalData, verifyThirdRehearsalRules
} from './support/agencyThirdRehearsal.mjs';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));

function controlUrl() {
  const url = new URL(process.env.TEST_DATABASE_URL);
  const pg15 = url.port === '55448' && url.username === 'recognition_test'
    && /^\/(recognition_test|intelligence_model_test_[a-f0-9]+)$/.test(url.pathname);
  const pg17 = url.port === '55449' && url.username === 'governance_test' && url.pathname === '/intelligence_model_test_17';
  if (!['postgresql:', 'postgres:'].includes(url.protocol) || url.hostname !== '127.0.0.1'
      || url.search || url.hash || !(pg15 || pg17)) {
    throw new Error('Se requiere una base local de referencia del CI (PostgreSQL 15 o 17).');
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
      // A prior installation signed the original catalog verifier. Rechecking it keeps
      // both receipts and dates intact, and never accepts that hash for a different step.
      const v1 = 'cac93b3a852306f0ed596101617d0ea8bb182b5a1e6c4b391d9b59f00aafc2ff';
      const checkpoints = ['0001-baseline', '0003-verify-baseline'];
      const current = await receipts(db);
      assert.equal(current.filter(r => checkpoints.includes(r.id) && r.checksum !== v1).length, 2);
      await db.query('UPDATE public."_IntelligenceRelease" SET checksum=$1 WHERE id=ANY($2)', [v1, checkpoints]);
      const prior = await receipts(db);
      await release(url, '--check');
      assert.match((await release(url)).stdout, /0 aplicados/);
      assert.deepEqual(await receipts(db), prior);
      for (const [id, invalid] of [['0001-baseline', '0'.repeat(64)], [current[1].id, v1]]) {
        await db.query('UPDATE public."_IntelligenceRelease" SET checksum=$1 WHERE id=$2', [invalid, id]);
        await assert.rejects(release(url, '--check'), error => error.stderr.includes('Historial de releases incompatible en ' + id));
        await db.query('UPDATE public."_IntelligenceRelease" SET checksum=$1 WHERE id=$2', [prior.find(r => r.id === id).checksum, id]);
      }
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

const historicalColumns = [
  ['AgencyContext', 'vector(768)', ['vectorEmbeddings']],
  ['AiGovernanceAuthorization', 'timestamptz', ['createdAt', 'updatedAt']],
  ['AiGovernanceClientPolicy', 'timestamptz', ['updatedAt']],
  ['AiGovernanceEvent', 'timestamptz', ['createdAt']],
  ['AiGovernanceIncident', 'timestamptz', ['notificationDueAt', 'createdAt', 'updatedAt']],
  ['AiGovernanceRisk', 'timestamptz', ['createdAt', 'updatedAt']],
  ['AiGovernanceSystem', 'timestamptz', ['createdAt', 'updatedAt']],
  ['DriveFolderUnlock', 'timestamptz', ['expiresAt']],
  ['BriaObserverDetectorState', 'timestamptz', ['activatedAt', 'baselineArchivedAt', 'lastScannedAt', 'createdAt', 'updatedAt']],
  ['BriaObserverSignal', 'timestamptz', ['archivedAt']],
  ['ServiceCatalog', 'numeric', ['precio_comercial_sugerido']],
  ['SocialPublication', 'timestamptz(3)', ['scheduledAt', 'nextAttemptAt', 'leaseAt', 'publishRequestedAt']],
  ['TaskAttachment', 'timestamptz', ['purgedAt']]
];

const historicalGenerators = [
  ['CrmLead', 'consecutive', 'BY DEFAULT', 73],
  ['TeamChatEvent', 'seq', 'ALWAYS', 4000000001]
];

async function createHistoricalColumns(db) {
  // These tables are empty here. The release under test only sees the resulting populated installation.
  await db.query("SET TIME ZONE 'UTC'");
  for (const [table, type, columns] of historicalColumns) {
    for (const column of columns) {
      await db.query(`ALTER TABLE "${table}" ALTER COLUMN "${column}" TYPE ${type}`);
    }
  }
  for (const [table, column, mode, start] of historicalGenerators) {
    await db.query(`
      ALTER TABLE "${table}" ALTER COLUMN "${column}" DROP DEFAULT;
      DROP SEQUENCE "${table}_${column}_seq";
      ALTER TABLE "${table}" ALTER COLUMN "${column}" ADD GENERATED ${mode} AS IDENTITY (START WITH ${start})
    `);
  }
}

async function historicalDefinitions(db) {
  const names = historicalColumns.flatMap(([table, , columns]) => columns.map(column => table + '.' + column));
  names.push(...historicalGenerators.map(([table, column]) => table + '.' + column));
  const definitions = (await schema(db)).filter(row => row.ns === 'public' && row.kind === 'column'
    && names.includes(row.parent + '.' + row.name));
  assert.equal(definitions.length, 27);
  return definitions;
}

async function seedHistoricalValues(db) {
  await db.query(`
    INSERT INTO "AgencyContext"(id, content, "vectorEmbeddings") VALUES ('example','texto',
      ARRAY(SELECT dimension::real / 768 FROM generate_series(1,768) dimension)::vector);
    INSERT INTO "ServiceCatalog"(id,category,name,description,valor_neto,valor_neto_actual,precio_comercial_sugerido)
      VALUES ('service','BRANDING','Diseño','muestra',10,10,1234.123456789012345678901234567890123456789);
    INSERT INTO "TeamChatChannel"(id,name) VALUES ('pilot','Piloto');
    INSERT INTO "TeamChatEvent"("channelId",type) VALUES ('pilot','antes');
    INSERT INTO "CrmLead"(id) VALUES ('antes');
    INSERT INTO "Task"(id,title,"clientId","updatedAt") VALUES ('task','Tarea','client',now());
    INSERT INTO "TaskAttachment"(id,"taskId",url,"updatedAt","purgedAt")
      VALUES ('file','task','example.test',now(),'2026-06-01 23:59:59.123456-05:00');
    INSERT INTO "BriaObserverDetectorState"("detectorKey","activatedAt","updatedAt")
      VALUES ('pilot','2026-06-01 23:59:59.654321+05:30',now());
    INSERT INTO "AiGovernanceEvent"(id,"entityType","entityId",action,reason,after,"createdAt")
      VALUES ('audit','demo','example','ADD','muestra','{}','2026-06-01 23:59:59.000001-03:30');
    INSERT INTO "ContentPlan"(id,"clientId",month,year,"updatedAt") VALUES ('plan','client',6,2026,now());
    INSERT INTO "ContentItem"(id,"planId",objective,format,"copyText","captionText","publishDate","updatedAt")
      VALUES ('item','plan','','','','',now(),now());
    INSERT INTO "ClientSocialAccount"(id,"clientId",platform,"externalId","displayName","encryptedToken","updatedAt")
      VALUES ('account','client','instagram','example','Ejemplo','fixture',now());
    INSERT INTO "SocialPublication"(id,"contentItemId","socialAccountId",platform,"scheduledAt","updatedAt")
      VALUES ('post','item','account','instagram','2026-06-01 23:59:59.789-05:00',now())
  `);
}

async function historicalValues(db) {
  // Read fractional seconds in SQL because a JavaScript Date would discard microseconds.
  const { rows: [values] } = await db.query(`
    SELECT (SELECT vector_dims("vectorEmbeddings") FROM "AgencyContext" WHERE id='example') AS dimensions,
      (SELECT md5("vectorEmbeddings"::text) FROM "AgencyContext" WHERE id='example') AS embedding,
      (SELECT precio_comercial_sugerido::text FROM "ServiceCatalog" WHERE id='service') AS price,
      (SELECT ("purgedAt" AT TIME ZONE 'UTC')::text FROM "TaskAttachment" WHERE id='file') AS purged,
      (SELECT ("activatedAt" AT TIME ZONE 'UTC')::text FROM "BriaObserverDetectorState" WHERE "detectorKey"='pilot') AS activated,
      (SELECT ("createdAt" AT TIME ZONE 'UTC')::text FROM "AiGovernanceEvent" WHERE id='audit') AS audited,
      (SELECT ("scheduledAt" AT TIME ZONE 'UTC')::text FROM "SocialPublication" WHERE id='post') AS scheduled,
      (SELECT consecutive FROM "CrmLead" WHERE id='antes') AS lead,
      (SELECT seq FROM "TeamChatEvent" WHERE "channelId"='pilot' AND type='antes') AS event
  `);
  return values;
}

test('adopta las 27 variantes históricas conservando los tipos, los instantes y los datos', async () => {
  const control = controlUrl();
  const admin = new pg.Client({ connectionString: control.href });
  await admin.connect();
  try {
    await withDatabase(admin, control, async (db, url) => {
      await db.query(await readFile(new URL('../prisma/releases/0001-public-baseline.sql', import.meta.url), 'utf8'));
      await db.query(`
        INSERT INTO "Client"(id,name,slug) VALUES ('client','Cliente piloto','piloto');
        ALTER TABLE "AgencyContext" ALTER COLUMN "vectorEmbeddings" TYPE vector(512);
        ALTER TABLE "CrmLead" ALTER COLUMN consecutive DROP DEFAULT;
        ALTER TABLE "CrmLead" ALTER COLUMN consecutive ADD GENERATED ALWAYS AS IDENTITY;
        ALTER TABLE "SocialPublication" ALTER COLUMN "scheduledAt" TYPE timestamp(3) without time zone;
        ALTER TABLE "ServiceCatalog" ALTER COLUMN precio_comercial_sugerido TYPE numeric(8,2)
      `);
      const rejected = await historicalDefinitions(db);
      for (let attempt = 0; attempt < 2; attempt++) {
        await assert.rejects(release(url), error => {
          const output = error.stderr + error.stdout;
          for (const column of ['AgencyContext.vectorEmbeddings', 'CrmLead.consecutive',
            'SocialPublication.scheduledAt', 'ServiceCatalog.precio_comercial_sugerido']) {
            assert.ok(output.includes(column), `La adopción debe rechazar ${column}: ${output}`);
          }
          return true;
        });
        assert.deepEqual(await historicalDefinitions(db), rejected);
        assert.equal((await db.query(`SELECT to_regclass('public."_IntelligenceRelease"') AS ledger`)).rows[0].ledger, null);
        assert.equal((await db.query('SELECT name FROM "Client" WHERE id=$1', ['client'])).rows[0].name, 'Cliente piloto');
      }
      await db.query('ALTER TABLE "CrmLead" ALTER COLUMN consecutive DROP IDENTITY');
      await createHistoricalColumns(db);
      await seedHistoricalValues(db);
      const previous = await historicalValues(db);
      assert.ok(previous.embedding);
      assert.deepEqual(previous, {
        dimensions: 768, embedding: previous.embedding, price: '1234.123456789012345678901234567890123456789',
        purged: '2026-06-02 04:59:59.123456', activated: '2026-06-01 18:29:59.654321',
        audited: '2026-06-02 03:29:59.000001', scheduled: '2026-06-02 04:59:59.789',
        lead: 73, event: '4000000001'
      });
      const columns = await historicalDefinitions(db);
      // A historical date type is allowed; its mandatory default is independently checked
      // at the final checkpoint, after the actual legacy scripts have run.
      await db.query('ALTER TABLE "AiGovernanceAuthorization" ALTER COLUMN "createdAt" DROP DEFAULT');
      await assert.rejects(release(url), error =>
        error.stderr.includes('valor predeterminado incompatible en AiGovernanceAuthorization.createdAt'));
      const partial = await receipts(db);
      assert.ok(partial.some(row => row.id === '0001-baseline'));
      assert.ok(!partial.some(row => row.id === '0003-verify-baseline'));
      assert.deepEqual(await historicalValues(db), previous);
      await db.query('ALTER TABLE "AiGovernanceAuthorization" ALTER COLUMN "createdAt" SET DEFAULT CURRENT_TIMESTAMP');
      await release(url);
      await release(url, '--check');
      const complete = await receipts(db);
      assert.deepEqual(complete.slice(0, partial.length), partial);
      assert.ok(complete.some(row => row.id === '0003-verify-baseline'));
      await release(url);
      assert.deepEqual(await receipts(db), complete);
      assert.deepEqual(await historicalDefinitions(db), columns);
      assert.deepEqual(await historicalValues(db), previous);
      const lead = await db.query('INSERT INTO "CrmLead"(id) VALUES ($1) RETURNING consecutive', ['después']);
      const event = await db.query('INSERT INTO "TeamChatEvent"("channelId",type) VALUES ($1,$2) RETURNING seq', ['pilot','después']);
      assert.equal(lead.rows[0].consecutive, 74);
      assert.equal(event.rows[0].seq, '4000000002');
    });
  } finally {
    await admin.end();
  }
});

test('tercer ensayo: conserva los 59 vínculos, 12 columnas, índice único y datos de la agencia', async () => {
  const control = controlUrl();
  const admin = new pg.Client({ connectionString: control.href });
  await admin.connect();
  try {
    await withDatabase(admin, control, async (db, url) => {
      await createThirdRehearsal(db);
      await createHistoricalColumns(db);
      const definitions = thirdRehearsalDefinitions(await schema(db));
      await verifyThirdRehearsalData(db);
      await verifyThirdRehearsalRules(db);
      await release(url);
      await release(url, '--check');
      const complete = await receipts(db);
      assert.ok(complete.some(row => row.id === '0003-verify-baseline'));
      await release(url);
      assert.deepEqual(await receipts(db), complete);
      assert.deepEqual(thirdRehearsalDefinitions(await schema(db)), definitions);
      await verifyThirdRehearsalData(db);
      await verifyThirdRehearsalRules(db);
    });
  } finally {
    await admin.end();
  }
});

test('tercer ensayo: detiene relaciones, permisos, arreglos e índices incompatibles', async () => {
  const control = controlUrl();
  const admin = new pg.Client({ connectionString: control.href });
  await admin.connect();
  try {
    await withDatabase(admin, control, async (db, url) => {
      await createThirdRehearsal(db);
      await db.query('CREATE SCHEMA rehearsal_other; CREATE TABLE rehearsal_other."GeneralChatMessage"(id text PRIMARY KEY)');
      let thirdTrialReceipts;
      for (const { label, change, restore, diagnostic } of thirdRehearsalRejections) {
        await db.query(change);
        await assert.rejects(release(url), error => {
          assert.match(error.stderr, diagnostic, label);
          return true;
        }, label);
        if (!thirdTrialReceipts) {
          // Recreate the receipt signed by the previous candidate when it stopped at 0003.
          await db.query('UPDATE public."_IntelligenceRelease" SET checksum=$1 WHERE id=$2',
            ['b0d758bc47ebaf223e0f9d250efd3af4e973e452c6f132ecb1e16112babc8010', '0001-baseline']);
          thirdTrialReceipts = await receipts(db);
          assert.equal(thirdTrialReceipts.length, 74);
        }
        assert.deepEqual(await receipts(db), thirdTrialReceipts);
        await verifyThirdRehearsalData(db);
        await assert.rejects(release(url, '--check'), undefined, label);
        await db.query(restore);
      }
      const resumed = await release(url);
      const complete = await receipts(db);
      const added = complete.slice(thirdTrialReceipts.length);
      assert.deepEqual(complete.slice(0, thirdTrialReceipts.length), thirdTrialReceipts);
      assert.deepEqual(added.slice(0, 2).map(row => row.id), ['0003-verify-baseline', '0004-project-delivery']);
      assert.ok(resumed.stdout.includes(added.length + ' aplicados'));
      await release(url, '--check');
      assert.match((await release(url)).stdout, /0 aplicados/);
      assert.deepEqual(await receipts(db), complete);
      await verifyThirdRehearsalData(db);
    });
  } finally {
    await admin.end();
  }
});
