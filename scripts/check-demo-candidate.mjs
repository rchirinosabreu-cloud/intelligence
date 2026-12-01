// Verificación de solo lectura para una base de demostración nueva e independiente.
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { demoDatabaseProblem } from '../src/lib/demoMode.js';

class CandidateError extends Error {}

export function validateTarget(env, previous, expected) {
  if (demoDatabaseProblem(env)) throw new CandidateError('Se requieren DEMO_MODE=true y la conexión explícita a una base PostgreSQL de demo.');
  if (!previous?.trim() || !expected?.trim() || previous === expected) {
    throw new CandidateError('Indica los nombres diferentes de la base anterior y de la candidata.');
  }
  if (decodeURIComponent(new URL(env.DATABASE_URL).pathname.slice(1)) !== expected) {
    throw new CandidateError('La dirección de la candidata no apunta al nombre de base esperado.');
  }
}

export async function verifyNew(db) {
  const objects = await db.query(`
    SELECT 1 FROM pg_class r JOIN pg_namespace n ON n.oid = r.relnamespace
    WHERE n.nspname NOT IN ('information_schema', 'pg_catalog') AND n.nspname !~ '^pg_'
      AND r.relkind IN ('r', 'p', 'S', 'v', 'm', 'f')
      AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass
        AND d.objid = r.oid AND d.deptype = 'e') LIMIT 1
  `);
  if (objects.rowCount) throw new CandidateError('La base candidata ya contiene objetos de aplicación. Comprueba el destino antes de migrar.');
}

export async function verifyEmpty(db) {
  // The normal release writes receipts, a General channel and a league start marker.
  const { rows } = await db.query(`
    SELECT format('%I.%I', schemaname, tablename) AS relation FROM pg_tables
    WHERE schemaname IN ('public', 'bria_memory', 'vault')
      AND (schemaname, tablename) NOT IN (
        ('public','_IntelligenceRelease'), ('public','TeamChatChannel'), ('bria_memory','league_runs'))
  `);
  for (const { relation } of rows) {
    if ((await db.query(`SELECT 1 FROM ${relation} LIMIT 1`)).rowCount) {
      throw new CandidateError('La candidata ya contiene datos en ' + relation + '.');
    }
  }
  const seeds = await db.query(`
    SELECT EXISTS (SELECT 1 FROM public."_IntelligenceRelease") AND
      (SELECT count(*) = 1 AND bool_and(id = 'general' AND name = 'General' AND "createdById" IS NULL)
       FROM public."TeamChatChannel") AND
      (SELECT count(*) = 1 AND bool_and(id = 'fresh-start-2026-11') FROM bria_memory.league_runs) AS ready
  `);
  if (!seeds.rows[0].ready) throw new CandidateError('La candidata debe tener una migración completada y los registros técnicos iniciales.');
}

export async function verifySeeded(db) {
  const { rows } = await db.query(`
    SELECT
      EXISTS (SELECT 1 FROM public."User" WHERE role = 'ADMIN' AND email LIKE '%@agenciafaro.test'
        AND "modulePermissions"->>'liga' = 'true' AND "modulePermissions"->>'bria' = 'true') AS administracion,
      EXISTS (SELECT 1 FROM public."OperationalEvent") AS calendario,
      EXISTS (SELECT 1 FROM public."BoardItem") AND EXISTS (SELECT 1 FROM public."MetricReport") AS contenido,
      EXISTS (SELECT 1 FROM public."Quotation") AND EXISTS (SELECT 1 FROM public."CrmRequest") AS comercial,
      EXISTS (SELECT 1 FROM public."MeetingMinute" WHERE source = 'DEMO' AND "externalId" = 'faro-cafe-lanzamiento')
        AND EXISTS (SELECT 1 FROM public."DriveFile" WHERE "storageProvider" = 'DEMO' AND "deletedAt" IS NULL) AS documentos
  `);
  const missing = Object.entries(rows[0]).filter(([, present]) => !present).map(([name]) => name);
  if (missing.length) throw new CandidateError('Faltan datos de la demostración en ' + missing.join(', ') + '.');
}

async function main() {
  const { positionals: [phase], values } = parseArgs({
    allowPositionals: true, options: { anterior: { type: 'string' }, candidata: { type: 'string' } }
  });
  if (!['nueva', 'vacia', 'sembrada'].includes(phase)) {
    throw new CandidateError('Uso: node scripts/check-demo-candidate.mjs nueva|vacia|sembrada --anterior NOMBRE --candidata NOMBRE');
  }
  validateTarget(process.env, values.anterior, values.candidata);
  const { default: pg } = await import('pg');
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
  try {
    await db.connect();
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows } = await db.query('SELECT current_database() AS name');
    if (rows[0].name !== values.candidata) throw new CandidateError('PostgreSQL respondió desde otra base.');
    const checks = { nueva: verifyNew, vacia: verifyEmpty, sembrada: verifySeeded };
    await checks[phase](db);
    await db.query('COMMIT');
    console.log(`Verificación de candidata completada (${phase}).`);
  } finally {
    await db.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(error instanceof CandidateError ? error.message : 'No se pudo verificar la base candidata. Revisa sus migraciones, conectividad y permisos de lectura.');
    process.exitCode = 1;
  });
}
