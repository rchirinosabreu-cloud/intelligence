import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const command = fileURLToPath(new URL('../scripts/check-organization.mjs', import.meta.url));
const baselinePath = 'scripts/health-score-baseline.json';

function checkout(t, { released = false, sealed = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'organization-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const folder of ['src', 'scripts', 'docs/reglas']) {
    fs.mkdirSync(path.join(root, folder), { recursive: true });
  }
  const write = (file, contents) => fs.writeFileSync(path.join(root, file), contents);
  const source = lines => '// módulo\n'.repeat(lines);
  const index = '[Reglas de módulos](docs/reglas/modulo.md)\n';
  const baseline = { oversized: { 'src/large.js': 850 }, brand: ['src/brand.js'], timezone: [] };
  write('AGENTS.md', index);
  write('docs/reglas/modulo.md', '# Módulo');
  write('src/large.js', source(810));
  write(baselinePath, JSON.stringify(baseline));
  const schema = 'generator client { provider = "prisma-client-js" }\nmodel Profile {\n id Int @id\n name String @default("New Person")\n}\n';
  fs.mkdirSync(path.join(root, 'prisma/releases'), { recursive: true });
  write('prisma/schema.prisma', schema);
  if (released) write('prisma/releases/0001-public-baseline.sql', 'SELECT 1;\n');
  if (sealed) {
    for (const dir of ['scripts/db-releases', 'scripts/sql']) fs.mkdirSync(path.join(root, dir));
    for (const file of ['scripts/db-release.mjs', 'scripts/db-release-baseline.mjs', 'scripts/db-releases/catalog-spelling-v1.mjs']) {
      fs.copyFileSync(new URL('../' + file, import.meta.url), path.join(root, file));
    }
    write('scripts/db-releases/0001-legacy.json', JSON.stringify(['ensure-uno.js', 'ensure-dos.js']));
    write('scripts/ensure-uno.js', "const sql = new URL('./sql/uno.sql', import.meta.url);\n");
    write('scripts/sql/uno.sql', 'SELECT 1;\n');
    write('scripts/ensure-dos.js', '// segundo paso\n');
  }
  const remove = file => fs.unlinkSync(path.join(root, file));
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=tests@example.invalid', 'commit', '-qm', 'base');
  const base = git('rev-parse', 'HEAD');
  const check = (revision = base) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [command, revision], { cwd: root, encoding: 'utf8' });
    return { status, output: stdout + stderr };
  };
  return { write, source, index, baseline, check, schema, remove };
}

test('admite archivos heredados estables, reducciones y eliminación de excepciones', t => {
  const { check, write, source, baseline } = checkout(t);
  assert.equal(check().status, 0);
  write('src/large.js', source(805));
  write(baselinePath, JSON.stringify({ ...baseline, oversized: { 'src/large.js': 805 }, brand: [] }));
  assert.equal(check().status, 0);
});

test('un archivo heredado no puede crecer aunque quepa en una excepción antigua', t => {
  const { check, write, source } = checkout(t);
  write('src/large.js', source(811));
  const result = check();
  assert.equal(result.status, 1);
  assert.match(result.output, /src\/large\.js.*810.*811/);
});

test('el límite admite 800 líneas y bloquea un archivo nuevo de 801', t => {
  const { check, write, source } = checkout(t);
  write('src/new.js', source(800));
  assert.equal(check().status, 0);
  write('src/new.js', source(801));
  assert.match(check().output, /src\/new\.js.*801/);
});

test('rechaza agrandar una excepción o añadir rutas aunque el código no las use', t => {
  const { check, write, baseline } = checkout(t);
  write(baselinePath, JSON.stringify({ oversized: { 'src/large.js': 851, 'src/other.js': 810 },
    brand: [...baseline.brand, 'src/personal.js'], timezone: ['src/local.js'] }));
  const result = check();
  assert.equal(result.status, 1);
  for (const file of ['large.js', 'other.js', 'personal.js', 'local.js']) assert.ok(result.output.includes(file));
});

test('falla ante índice sobredimensionado, vínculo local roto y guía fuera del índice', t => {
  const { check, write } = checkout(t);
  write('AGENTS.md', 'x'.repeat(40001) + '\n[Ausente](docs/ausente.md)\n');
  const result = check();
  assert.equal(result.status, 1);
  for (const evidence of ['40000', 'docs/ausente.md', 'docs/reglas/modulo.md']) assert.ok(result.output.includes(evidence));
});

test('rechaza una base inexistente y trata el primer push como árbol vacío', t => {
  const { check } = checkout(t);
  assert.notEqual(check('abcdef').status, 0);
  const initial = check('0'.repeat(40));
  assert.equal(initial.status, 1);
  assert.match(initial.output, /src\/large\.js/);
});

test('conserva el SQL publicado y obliga a añadir otro archivo para corregirlo', t => {
  const { check, write, remove } = checkout(t, { released: true });
  const original = 'prisma/releases/0001-public-baseline.sql';
  write(original, 'SELECT 2;\n');
  write('prisma/releases/0004-cambio.sql', 'SELECT 3;\n');
  assert.match(check().output, /no se puede modificar.*0001-public-baseline/);
  remove(original);
  assert.match(check().output, /no se puede eliminar.*0001-public-baseline/);
});

test('un cambio de modelo necesita SQL nuevo con un número creciente y único', t => {
  const { check, write, schema } = checkout(t, { released: true });
  write('prisma/schema.prisma', schema.replace('New Person', 'New  Person'));
  assert.match(check().output, /modelo de datos.*migración/);
  write('prisma/releases/0004-nombre.sql', '-- Se documentará más adelante.');
  assert.match(check().output, /Falta SQL/);
  write('prisma/releases/0004-nombre.sql', 'ALTER TABLE "Profile" ALTER COLUMN name SET DEFAULT \'New  Person\';\n');
  assert.equal(check().status, 0);
  write('prisma/releases/0004-duplicada.sql', 'SELECT 1;');
  assert.match(check().output, /número creciente y único/);
});

test('comentarios, formato y configuración del generador conservan el modelo', t => {
  const { check, write, schema } = checkout(t, { released: true });
  write('prisma/schema.prisma', schema.replace('prisma-client-js', 'prisma-client')
    .replace('model Profile', '/// Nota de documentación\nmodel  Profile')
    .replace('id Int @id', 'id   Int @id // Un identificador'));
  assert.equal(check().status, 0);
});

test('la transición inicial puede introducir el historial sin una migración adicional', t => {
  const { check, write, schema } = checkout(t);
  write('prisma/releases/0001-public-baseline.sql', 'SELECT 1;');
  write('prisma/schema.prisma', schema.replace('New Person', 'Otra persona'));
  assert.equal(check().status, 0);
});

test('un cliente instalado conserva todos los recibos aunque cambien herramientas ajenas al release', t => {
  const { check, write } = checkout(t, { released: true, sealed: true });
  write('scripts/otro.js', '// herramienta de mantenimiento independiente');
  write('prisma/releases/0004-cambio.sql', 'SELECT 1;');
  assert.equal(check().status, 0);
  write('scripts/ensure-dos.js', '// ejecución alterada');
  assert.match(check().output, /recibo publicado 0002-002-ensure-dos/);
});

test('la firma del release protege el SQL auxiliar y el orden de los pasos históricos', t => {
  const { check, write } = checkout(t, { released: true, sealed: true });
  write('scripts/sql/uno.sql', 'SELECT 2;\n');
  assert.match(check().output, /recibo publicado 0002-001-ensure-uno/);
  write('scripts/sql/uno.sql', 'SELECT 1;\n');
  write('scripts/db-releases/0001-legacy.json', JSON.stringify(['ensure-dos.js', 'ensure-uno.js']));
  assert.match(check().output, /recibo publicado 0002-001-ensure-uno/);
});
