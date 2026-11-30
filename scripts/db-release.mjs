import { Worker } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { baselineFiles, prepareBaseline, verifyBaseline } from './db-release-baseline.mjs';
import { restoreCatalogSpelling } from './db-releases/catalog-spelling-v1.mjs';

const root = new URL('../', import.meta.url);
const ledger = 'public."_IntelligenceRelease"';
// The original receipt hashes the logical path as well as its bytes. Keep its archived
// implementation for replay; direct callers of the standalone script use today's version.
const historicalAssets = new Map([
  ['scripts/ensure-project-operations-schema.js', 'scripts/db-releases/0001-project-operations.js']
]);
const asset = (relative) => new URL(historicalAssets.get(relative) ?? relative, root);
const read = (relative) => readFile(asset(relative), 'utf8');

// Hash each input independently. Normalizing CRLF allows the same release on Windows and Linux.
async function checksum(files, archivedDigests = {}) {
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(file).update('\0');
    const digest = archivedDigests[file]
      ? Buffer.from(archivedDigests[file], 'hex')
      : createHash('sha256').update((await read(file)).replace(/\r\n/g, '\n')).digest();
    hash.update(digest);
  }
  return hash.digest('hex');
}

async function runLegacy(file, { url, signal }) {
  // A worker uses the script's normal entry point and shares the lifetime of the process
  // holding the release lock. An interrupted deploy cannot leave a detached migrator.
  signal.throwIfAborted();
  const worker = new Worker(asset(file), {
    argv: ['--release'], env: { ...process.env, DATABASE_URL: url }
  });
  const stop = () => { void worker.terminate(); };
  signal.addEventListener('abort', stop, { once: true });
  try {
    await new Promise((resolve, reject) => {
      worker.on('error', reject);
      worker.on('exit', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`${file} terminó con código ${code}.`));
      });
    });
  } finally {
    signal.removeEventListener('abort', stop);
  }
}

async function releases() {
  // Both previous verifiers used the same SQL. Keep hashing the SQL on disk when
  // validating receipts, including the 74-step prefix produced by the third rehearsal.
  const verifierDigests = [
    '83a64f98a9ce801bb2c7602a3676df88a34ce7f325c286d1a2413fd6e5d9f183', // 45a77504
    '78c23ea5ebadc24cd83629861b1c23b9533fda011fde37315c8b5518f2fb19dc'  // 68f2c35e
  ];
  const baseline = {
    files: baselineFiles,
    previousChecksums: await Promise.all(verifierDigests.map(digest =>
      checksum(baselineFiles, { 'scripts/db-release-baseline.mjs': digest })))
  };
  const steps = [{ id: '0001-baseline', ...baseline, apply: prepareBaseline }];
  const scripts = JSON.parse(await read('scripts/db-releases/0001-legacy.json'));
  for (const [index, script] of scripts.entries()) {
    const number = String(index + 1).padStart(3, '0');
    const id = `0002-${number}-${script.slice(0, -3)}`;
    if (script === 'restore-catalog-name-spelling.js') {
      steps.push({
        id, files: ['scripts/db-releases/catalog-spelling-v1.mjs', 'scripts/db-releases/catalog-names-v1.json'],
        apply: ({ client }) => restoreCatalogSpelling(client)
      });
      continue;
    }
    const file = `scripts/${script}`;
    const files = [file];
    // The historical scripts read local SQL through new URL('./sql/…', import.meta.url).
    for (const [, name] of (await read(file)).matchAll(/new URL\('\.(\/sql\/[\w-]+\.sql)'/g)) files.push(`scripts${name}`);
    if (script === 'ensure-audit-immutability.js') files.push('src/lib/auditImmutabilityV1.js');
    steps.push({ id, files, apply: (context) => runLegacy(file, context) });
  }
  steps.push({ id: '0003-verify-baseline', ...baseline, apply: verifyBaseline });

  // Append a new transactional SQL file for each future release. Published steps are immutable.
  for (const name of (await readdir(asset('prisma/releases/'))).sort()) {
    if (!name.endsWith('.sql') || name === '0001-public-baseline.sql') continue;
    if (!/^\d{4}-[a-z][a-z0-9-]*\.sql$/.test(name) || name.slice(0, 4) <= steps.at(-1).id.slice(0, 4)) {
      throw new Error(`La migración SQL requiere número creciente y único, a partir de 0004: ${name}`);
    }
    const file = `prisma/releases/${name}`;
    steps.push({ id: name.slice(0, -4), files: [file], apply: async ({ client }) => client.query(await read(file)) });
  }
  for (const step of steps) step.checksum = await checksum(step.files);
  return steps;
}

function validateHistory(steps, applied) {
  for (const [index, receipt] of applied.entries()) {
    const step = steps[index];
    if (!step || receipt.id !== step.id ||
        (receipt.checksum !== step.checksum && !step.previousChecksums?.includes(receipt.checksum))) {
      throw new Error(`Historial de releases incompatible en ${receipt.id}. Comprueba la versión desplegada y el contenido de la migración.`);
    }
  }
}

export async function release({ url, check = false }) {
  if (!url) throw new Error('Indica DATABASE_URL para comprobar el esquema de esta instalación.');
  const schema = new URL(url).searchParams.get('schema');
  if (schema && schema !== 'public') throw new Error('El esquema de aplicación debe ser public.');
  const steps = await releases();
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString: url, application_name: 'intelligence-db-release' });
  const controller = new AbortController();
  // The historical scripts use the original DATABASE_URL and their own PostgreSQL sessions.
  const abort = () => controller.abort();
  client.on('error', abort);
  process.once('SIGTERM', abort);
  process.once('SIGINT', abort);
  try {
    await client.connect();
    if (!check) await client.query('SELECT pg_advisory_lock(20261130, 61501)');
    const { rows: [state] } = await client.query(`SELECT current_schema() AS schema, to_regclass('${ledger}') IS NOT NULL AS has_ledger`);
    if (state.schema !== 'public') throw new Error('El esquema activo de la conexión debe ser public.');
    const applied = state.has_ledger ? (await client.query(`SELECT id, checksum FROM ${ledger} ORDER BY id COLLATE "C"`)).rows : [];
    validateHistory(steps, applied);
    if (check) {
      if (applied.length !== steps.length) {
        throw new Error(`Falta aplicar ${steps[applied.length].id}. Ejecuta npm run db:release antes del arranque.`);
      }
      console.log(`Esquema al día (${applied.length} pasos).`);
      return;
    }
    for (const step of steps.slice(applied.length)) {
      controller.signal.throwIfAborted();
      console.log(`[release] ${step.id}`);
      await client.query('BEGIN');
      try {
        let fresh = false;
        if (step.id === '0001-baseline') {
          const { rows: [inventory] } = await client.query(`
            SELECT NOT EXISTS (
              SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
                AND c.relkind IN ('r','p','v','m','S','f')
                AND c.oid IS DISTINCT FROM to_regclass('${ledger}')
                AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_class'::regclass
                                AND d.objid = c.oid AND d.deptype = 'e')
            ) AS fresh`);
          fresh = inventory.fresh;
          await client.query(`CREATE TABLE IF NOT EXISTS ${ledger} (
            id text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
          )`);
        }
        await step.apply({ client, url, fresh, signal: controller.signal });
        controller.signal.throwIfAborted();
        await client.query(`INSERT INTO ${ledger} (id, checksum) VALUES ($1, $2)`, [step.id, step.checksum]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
      }
    }
    console.log(`Release completo (${steps.length} pasos, ${steps.length - applied.length} aplicados).`);
  } finally {
    await client.end().catch(() => {});
    process.off('SIGTERM', abort);
    process.off('SIGINT', abort);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length && !['--check', '--receipts'].includes(args[0]))) {
      throw new Error('Uso: node scripts/db-release.mjs [--check | --receipts]');
    }
    if (args[0] === '--receipts') {
      const steps = await releases();
      console.log(JSON.stringify(steps.map(({ id, checksum, previousChecksums }) => ({ id, checksum, previousChecksums }))));
    } else {
      await release({ url: process.env.DATABASE_URL, check: args[0] === '--check' });
    }
  } catch (error) {
    console.error('[release]', error.message);
    process.exitCode = 1;
  }
}
