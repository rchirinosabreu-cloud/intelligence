import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { monitorAvailability } from '../scripts/watch-uptime.mjs';

const exec = promisify(execFile);
const image = process.env.STAGING_TEST_IMAGE;
const installer = fileURLToPath(new URL('../scripts/create-agency-instance.mjs', import.meta.url));

async function loopbackPort() {
  const socket = createServer();
  await new Promise((resolve, reject) => socket.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

test('staging conserva su cliente ficticio tras una caída y registra una sola apertura y recuperación', {
  skip: !image && 'Indica STAGING_TEST_IMAGE con una imagen de agencia presente en el host.',
  timeout: 12 * 60 * 1000
}, async t => {
  // El instalador rechaza rutas existentes. Las órdenes de parada y retirada afectan solo al proyecto recién creado.
  const context = await exec('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']);
  for (const endpoint of [context.stdout.trim(), process.env.DOCKER_HOST].filter(Boolean)) {
    assert.match(endpoint, /^(unix:\/\/\/|npipe:\/\/\/\/\.\/pipe\/)/, 'El ensayo requiere un socket Docker local.');
  }
  const root = await mkdtemp(join(tmpdir(), 'intelligence-staging-'));
  const instance = join(root, 'instancia');
  const port = await loopbackPort();
  const origin = 'http://127.0.0.1:' + port;
  const name = 'Estudio Ladera · staging';
  // Las variables del shell tienen precedencia sobre .env. El identificador, puerto e imagen deben ser los del ensayo.
  const composeEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !key.startsWith('COMPOSE_') && !['AGENCY_PORT', 'AGENCY_IMAGE'].includes(key)));
  const compose = async (...args) => (await exec('docker', [
    'compose', '--project-directory', instance, '--file', join(instance, 'compose.yaml'), ...args
  ], { env: composeEnv, maxBuffer: 8 * 1024 * 1024 })).stdout;
  let installed = false;
  t.after(async () => {
    if (installed) await compose('down', '--volumes');
    await rm(root, { recursive: true, force: true });
  });
  await exec(process.execPath, [installer, '--dir', instance, '--port', String(port), '--image', image,
    '--name', name, '--timezone', 'America/Lima', '--modules', 'equipo,clientes']);
  installed = true;
  t.diagnostic('Proyecto temporal para este ensayo: ' + instance);
  await compose('config', '--quiet');
  await compose('up', '--pull', 'never', '-d', '--wait', '--wait-timeout', '360', 'app');
  const response = await fetch(origin + '/api/agency-config', { signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, 200);
  const profile = await response.json();
  assert.equal(profile.name, name);
  assert.equal(profile.timeZone, 'America/Lima');
  assert.deepEqual(profile.modules, ['equipo', 'clientes']);
  const sql = query => compose('exec', '-T', 'db', 'psql', '-XAt', '-v', 'ON_ERROR_STOP=1', '-U', 'agency', '-d', 'agency', '-c', query);
  assert.equal((await sql('SELECT count(*) FROM "Client"')).trim(), '0');
  await sql('INSERT INTO "Client" (id,name,slug) VALUES (\'staging-marker\',\'Cliente ficticio Ladera\',\'staging-marker\')');

  const events = [];
  let open;
  const tracker = {
    findOpen: async () => open,
    open: async () => { assert.equal(open, undefined); open = 1; events.push('caída'); },
    close: async issue => { assert.equal(issue, 1); open = undefined; events.push('recuperación'); }
  };
  const url = origin + '/api/health';
  const check = () => monitorAvailability(url, tracker, { retryMs: 100, timeoutMs: 2000 });
  assert.equal(await check(), true);
  assert.deepEqual(events, []);
  await compose('stop', 'app');
  assert.equal(await check(), false);
  assert.equal(await check(), false);
  assert.deepEqual(events, ['caída']);
  await compose('start', 'app');
  // Compose 2.30 admite --wait en up. start conserva exactamente el contenedor y release existentes.
  const deadline = Date.now() + 120000;
  while (true) {
    try {
      const result = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (result.ok && (await result.json()).status === 'ok') break;
    } catch { /* El arranque todavía está aceptando conexiones. */ }
    assert.ok(Date.now() < deadline, 'La API de staging no recuperó su salud en dos minutos.');
    await delay(500);
  }
  assert.equal(await check(), true);
  assert.equal(await check(), true);
  assert.deepEqual(events, ['caída', 'recuperación']);
  assert.equal((await sql('SELECT name FROM "Client" WHERE id=\'staging-marker\'')).trim(), 'Cliente ficticio Ladera');
  t.diagnostic('Dos sondeos fallidos, un aviso local de caída, un aviso local de recuperación y el cliente ficticio conservado.');
});
