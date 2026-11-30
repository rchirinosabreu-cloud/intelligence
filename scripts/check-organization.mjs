// Desde la raíz del checkout: node scripts/check-organization.mjs <revisión-base>
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { AGENTS_CHAR_LIMIT, LINE_LIMIT, collectFacts, scanSource } from './health-score.mjs';

const baselinePath = 'scripts/health-score-baseline.json';
const rulesDir = 'docs/reglas';
const root = process.cwd();
const failures = [];
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });

function checkRulesIndex() {
  const index = fs.readFileSync('AGENTS.md', 'utf8');
  if (index.length > AGENTS_CHAR_LIMIT) {
    failures.push(`AGENTS.md tiene ${index.length} caracteres. El límite es ${AGENTS_CHAR_LIMIT}.`);
  }
  const linked = new Set();
  // El índice usa enlaces Markdown en línea. Los enlaces web no requieren acceso a red en CI.
  const destinations = /\[[^\]\n]*\]\(\s*(?:<([^>]+)>|([^\s)]+))(?:\s+["'][^\n]*?["'])?\s*\)/g;
  for (const match of index.matchAll(destinations)) {
    const destination = match[1] ?? match[2];
    if (/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(destination)) continue;
    const file = path.resolve(root, decodeURIComponent(destination.split(/[?#]/, 1)[0]));
    const relative = path.relative(root, file);
    if (relative.startsWith('..' + path.sep) || relative === '..' || !fs.statSync(file, { throwIfNoEntry: false })?.isFile()) {
      failures.push(`AGENTS.md contiene un enlace local sin archivo válido: ${destination}.`);
    } else {
      linked.add(relative);
    }
  }
  const guides = fs.readdirSync(rulesDir, { recursive: true }).filter(name => name.endsWith('.md'));
  if (!guides.length) failures.push(`Se requiere al menos una guía en ${rulesDir}.`);
  for (const guide of guides) {
    const file = path.join(rulesDir, guide);
    if (!linked.has(file)) failures.push(`Falta el enlace a ${file} en AGENTS.md.`);
  }
}

function readBaseline(json) {
  const baseline = JSON.parse(json);
  if (!baseline.oversized || Array.isArray(baseline.oversized) || typeof baseline.oversized !== 'object'
      || !Object.values(baseline.oversized).every(n => Number.isSafeInteger(n) && n > LINE_LIMIT)
      || ![baseline.brand, baseline.timezone].every(arr => Array.isArray(arr) && arr.every(x => typeof x === 'string'))) {
    throw new Error(`Estructura inválida en ${baselinePath}.`);
  }
  return baseline;
}

function checkExceptions(base, current) {
  for (const [file, ceiling] of Object.entries(current.oversized)) {
    if (!Object.hasOwn(base.oversized, file) || ceiling > base.oversized[file]) {
      failures.push(`La excepción de tamaño para ${file} se añadió o amplió a ${ceiling} líneas.`);
    }
  }
  for (const field of ['brand', 'timezone']) {
    for (const file of current[field]) {
      if (!base[field].includes(file)) failures.push(`La lista ${field} incorpora una excepción para ${file}.`);
    }
  }
}

// Compara los tokens del esquema. Conserva los literales completos (incluidos espacios y URLs)
// y omite comentarios y bloques generator, que solo afectan al cliente generado.
function dataModel(schema) {
  const tokens = schema.match(/"(?:\\.|[^"\\])*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|[\w]+|[^\s]/g) || [];
  const result = [];
  let depth = 0;
  let generator = false;
  for (const token of tokens) {
    if (token.startsWith('//') || token.startsWith('/*')) continue;
    if (depth === 0 && token === 'generator') generator = true;
    if (!generator) result.push(token);
    if (token === '{') depth++;
    if (token === '}') {
      depth--;
      if (depth === 0) generator = false;
    }
  }
  return JSON.stringify(result);
}

function readReceipts(directory) {
  const output = execFileSync(process.execPath, ['scripts/db-release.mjs', '--receipts'], {
    cwd: directory, encoding: 'utf8', env: { PATH: process.env.PATH }
  });
  const receipts = JSON.parse(output);
  if (!Array.isArray(receipts) || !receipts.length || !receipts.every(r => typeof r.id === 'string' && /^[a-f0-9]{64}$/.test(r.checksum))) {
    throw new Error('El comando db-release --receipts devolvió un historial inválido.');
  }
  return receipts;
}

function checkPublishedReceipts(base) {
  const historical = fs.mkdtempSync(path.join(os.tmpdir(), 'intelligence-db-receipts-'));
  try {
    // Estos directorios contienen el ejecutor histórico y sus insumos. Solo se comparan los recibos
    // que devuelve ese ejecutor, por lo que las herramientas y los módulos ajenos pueden cambiar.
    const roots = ['scripts', 'prisma/releases', 'src/lib'];
    const directories = new Set(git('ls-tree', '-r', '-d', '--name-only', '-z', base, '--', ...roots).split('\0'));
    const archive = path.join(historical, 'base.tar');
    git('archive', '--format=tar', '--output=' + archive, base, '--', ...roots.filter(dir => directories.has(dir)));
    execFileSync('tar', ['-xf', archive, '-C', historical]);
    const published = readReceipts(historical);
    const current = readReceipts(root);
    for (const [index, receipt] of published.entries()) {
      const step = current[index];
      // Only the catalog verifiers have a versioned acceptance policy. SQL and the legacy
      // migrations must retain their single original checksum.
      const checkpoint = receipt.id === '0001-baseline' || receipt.id === '0003-verify-baseline';
      const previousChecksums = checkpoint ? (step?.previousChecksums ?? []) : [];
      const accepted = new Set([step?.checksum, ...previousChecksums]);
      const publishedChecksums = [receipt.checksum, ...(receipt.previousChecksums ?? [])];
      if (receipt.id !== step?.id || !publishedChecksums.every(hash => accepted.has(hash))) {
        failures.push(`Cambió el recibo publicado ${receipt.id}. Conserva el paso original, sus insumos y su orden. Añade la corrección en otra migración.`);
        break;
      }
    }
  } finally {
    fs.rmSync(historical, { recursive: true, force: true });
  }
}

function checkDatabaseReleases(base, files) {
  const directory = 'prisma/releases';
  // Un repositorio nuevo puede establecer su línea inicial en el primer cambio.
  if (![...files].some(file => file.startsWith(directory + '/'))) return;
  if (files.has('scripts/db-release.mjs')) checkPublishedReceipts(base);
  const published = [...files].filter(file => file.startsWith(directory + '/') && file.endsWith('.sql'));
  for (const file of published) {
    if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
      failures.push(`Una migración publicada no se puede eliminar ni sustituir: ${file}.`);
    } else if (fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== git('show', `${base}:${file}`).replace(/\r\n/g, '\n')) {
      failures.push(`Una migración publicada no se puede modificar: ${file}. Añade otra para corregirla.`);
    }
  }
  // Los pasos 0001 a 0003 corresponden a la adopción inicial en db-release.mjs.
  let latest = Math.max(3, ...published.map(file => Number(path.basename(file).slice(0, 4))));
  let newRelease = false;
  const entries = fs.existsSync(directory) ? fs.readdirSync(directory, { recursive: true }) : [];
  for (const name of entries.filter(entry => entry.endsWith('.sql')).sort()) {
    const file = path.posix.join(directory, name);
    if (files.has(file)) continue;
    const match = /^(\d{4})-[a-z][a-z0-9-]*\.sql$/.exec(name);
    if (!match || Number(match[1]) <= latest || !fs.lstatSync(file).isFile()) {
      failures.push(`Usa un archivo SQL con número creciente y único, por ejemplo 0004-cambio.sql. Revisa ${file}.`);
      continue;
    }
    latest = Number(match[1]);
    if (!fs.readFileSync(file, 'utf8').replace(/--[^\r\n]*|\/\*[\s\S]*?\*\//g, '').trim()) {
      failures.push(`Falta SQL en la migración ${file}.`);
      continue;
    }
    newRelease = true;
  }
  const schema = 'prisma/schema.prisma';
  if (!newRelease) {
    const previous = files.has(schema) ? git('show', `${base}:${schema}`) : '';
    if (dataModel(previous) !== dataModel(fs.readFileSync(schema, 'utf8'))) {
      failures.push('Cambió el modelo de datos en prisma/schema.prisma. Añade la migración numerada correspondiente en prisma/releases.');
    }
  }
}

function checkAgainstRevision(revision) {
  // GitHub representa el lado anterior de una rama nueva con cuarenta ceros.
  const base = /^0{40}$/.test(revision) ? null : git('rev-parse', '--verify', '--end-of-options', revision + '^{commit}').trim();
  const files = new Set(base ? git('ls-tree', '-r', '--name-only', '-z', base, '--', 'src', 'server.js', baselinePath, 'prisma/schema.prisma', 'prisma/releases', 'scripts/db-release.mjs').split('\0') : []);
  const previous = files.has(baselinePath) ? readBaseline(git('show', `${base}:${baselinePath}`)) : { oversized: {}, brand: [], timezone: [] };
  checkDatabaseReleases(base, files);
  checkExceptions(previous, readBaseline(fs.readFileSync(baselinePath, 'utf8')));

  for (const [file, count] of Object.entries(collectFacts(root).oversized)) {
    const previousLines = files.has(file) ? scanSource(git('show', `${base}:${file}`)).lines : 0;
    if (count > previousLines) {
      failures.push(`${file} pasó de ${previousLines} a ${count} líneas y supera el límite de ${LINE_LIMIT}.`);
    }
  }
}

try {
  if (!process.argv[2]) throw new Error('Indica la revisión base. Para revisar los cambios locales utiliza HEAD.');
  checkRulesIndex();
  checkAgainstRevision(process.argv[2]);
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('Organización verificada contra la revisión base.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
