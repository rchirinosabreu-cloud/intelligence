import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const installer = new URL('../scripts/create-agency-instance.mjs', import.meta.url);
const generate = (dir, name, zone, modules, port) => execFileSync(process.execPath, [
  installer.pathname, '--dir', dir, '--name', name, '--timezone', zone, '--modules', modules,
  '--port', String(port), '--image', 'intelligence-agency:prueba'
], { encoding: 'utf8', stdio: 'pipe' });
const env = async (dir, file) => Object.fromEntries((await readFile(path.join(dir, file), 'utf8'))
  .trimEnd().split('\n').map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));

test('dos instalaciones aíslan base, sesiones, cifrado, red y módulos y protegen los archivos existentes', async t => {
  const tmp = await mkdtemp(path.join(tmpdir(), 'agency-instance-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const one = path.join(tmp, 'uno'), two = path.join(tmp, 'dos');
  const first = generate(one, 'Equipo de prueba', 'America/Lima', 'clientes,gestion', 3301);
  generate(two, 'Estudio de prueba', 'Europe/Lisbon', 'crm', 3302);
  const a = await env(one, 'agency.env'), b = await env(two, 'agency.env');
  assert.equal(a.AGENCY_MODULES, 'clientes,gestion');
  assert.equal(b.AGENCY_TIMEZONE, 'Europe/Lisbon');
  assert.equal(a.AGENCY_NAME, 'Equipo de prueba');
  assert.equal(a.APP_URL, 'http://127.0.0.1:3301');
  assert.equal(new URL(a.DATABASE_URL).hostname, 'db');
  assert.equal(new URL(a.DATABASE_URL).username, 'agency_runtime');
  for (const key of ['DATABASE_URL', 'JWT_SECRET', 'ENCRYPTION_KEY']) {
    assert.ok(a[key] && b[key] && a[key] !== b[key]);
    assert.ok(!first.includes(a[key]));
  }
  assert.notEqual((await env(one, '.env')).COMPOSE_PROJECT_NAME, (await env(two, '.env')).COMPOSE_PROJECT_NAME);
  assert.notEqual(new URL((await env(one, 'release.env')).DATABASE_URL).password, new URL(a.DATABASE_URL).password);
  assert.equal((await stat(path.join(one, 'agency.env'))).mode & 0o777, 0o600);
  assert.throws(() => generate(one, 'Otra', 'UTC', 'crm', 3302), /ya existe/);
  assert.equal((await env(one, 'agency.env')).DATABASE_URL, a.DATABASE_URL);
  assert.throws(() => generate(path.join(tmp, 'bad'), 'Otra', 'UTC', 'desconocido', 3302), /Módulo desconocido/);
  assert.throws(() => generate(path.join(tmp, 'bad'), 'Otra', 'inventado', 'crm', 3302));
});
