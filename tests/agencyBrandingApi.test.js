import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import sharp from 'sharp';
import { publicAgencyConfig } from '../src/config/agencyProfile.js';

const installer = new URL('../scripts/create-agency-instance.mjs', import.meta.url);
const make = (dir, ...extra) => execFileSync(process.execPath, [installer.pathname, '--dir', dir,
  '--name', 'Agencia Local', '--timezone', 'UTC', '--modules', 'crm', '--port', '3391',
  '--image', 'intelligence-agency:test', ...extra], { encoding: 'utf8', stdio: 'pipe' });
async function folder(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'agency-brand-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
const png = () => sharp({ create: { width: 45, height: 18, channels: 4, background: '#834b8d' } }).withMetadata().png().toBuffer();

test('el contrato de marca expone solo las propiedades configuradas', () => {
  assert.equal(publicAgencyConfig({}).branding, undefined);
  assert.deepEqual(publicAgencyConfig({ AGENCY_ACCENT_COLOR: '#8a00ef' }).branding, { accentColor: '#8A00EF' });
  assert.deepEqual(publicAgencyConfig({ AGENCY_LOGO_ENABLED: 'true' }).branding, { logoUrl: '/api/agency-logo' });
  assert.equal(publicAgencyConfig({ AGENCY_LOGO_ENABLED: 'false' }).branding, undefined);
  assert.throws(() => publicAgencyConfig({ AGENCY_ACCENT_COLOR: 'red' }), /AGENCY_ACCENT_COLOR/);
  assert.throws(() => publicAgencyConfig({ AGENCY_LOGO_ENABLED: '1' }), /AGENCY_LOGO_ENABLED/);
});

test('el instalador copia el PNG en su carpeta, admite una instalación sin logo y rechaza entradas inválidas antes de crearla', async t => {
  const dir = await folder(t);
  const image = path.join(dir, 'privado.png');
  await writeFile(image, await png());
  const one = path.join(dir, 'azul'), two = path.join(dir, 'otra');
  const oldMask = process.umask(0o077);
  try {
    make(one, '--accent-color', '#8a00ef', '--logo', image);
    make(two);
  } finally {
    process.umask(oldMask);
  }
  const config = await readFile(path.join(one, 'agency.env'), 'utf8');
  assert.match(config, /^AGENCY_ACCENT_COLOR=#8A00EF$/m);
  assert.match(config, /^AGENCY_LOGO_ENABLED=true$/m);
  assert.ok(!config.includes(image));
  const installed = path.join(one, 'branding', 'logo.png');
  const metadata = await sharp(installed).metadata();
  assert.equal(metadata.width, 45);
  assert.equal(metadata.exif, undefined);
  assert.equal((await stat(one)).mode & 0o777, 0o700);
  assert.equal((await stat(path.join(one, 'branding'))).mode & 0o777, 0o755);
  assert.equal((await stat(installed)).mode & 0o777, 0o644);
  assert.ok((await stat(path.join(two, 'branding'))).isDirectory());
  assert.doesNotMatch(await readFile(path.join(two, 'agency.env'), 'utf8'), /AGENCY_LOGO_ENABLED|AGENCY_ACCENT_COLOR/);
  const bad = path.join(dir, 'inválida');
  assert.throws(() => make(bad, '--accent-color', '#123'), /AGENCY_ACCENT_COLOR/);
  for (const invalid of [Buffer.from('<svg/>'), (await png()).subarray(0, 24), Buffer.alloc(1024 * 1024 + 1),
    await sharp({ create: { width: 2049, height: 1, channels: 3, background: '#eee' } }).png().toBuffer()]) {
    await writeFile(image, invalid);
    assert.throws(() => make(bad, '--logo', image), /PNG|logotipo/);
    await assert.rejects(stat(bad), { code: 'ENOENT' });
  }
});

test('la ruta pública entrega el PNG normalizado al inicio y nunca una ruta recibida en la petición', async t => {
  const { getAgencyLogo, loadAgencyLogo, serveAgencyLogo } = await import('../src/config/agencyLogo.js');
  const dir = await folder(t), file = path.join(dir, 'origen.png');
  await writeFile(file, await png());
  const app = express();
  const profile = publicAgencyConfig({ AGENCY_LOGO_ENABLED: 'true' });
  await loadAgencyLogo(profile, file);
  app.get('/api/agency-logo', serveAgencyLogo);
  const expected = getAgencyLogo();
  getAgencyLogo().fill(0);
  await writeFile(file, 'ya no es imagen');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const response = await fetch(origin + '/api/agency-logo?path=/etc/passwd');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), expected);
  await assert.rejects(loadAgencyLogo(profile, file), /PNG|logotipo/);
  const legacy = express();
  await loadAgencyLogo(publicAgencyConfig({}), file);
  legacy.get('/api/agency-logo', serveAgencyLogo);
  assert.equal(getAgencyLogo(), null);
  const second = legacy.listen(0, '127.0.0.1');
  await new Promise(resolve => second.once('listening', resolve));
  t.after(() => new Promise(resolve => second.close(resolve)));
  assert.equal((await fetch('http://127.0.0.1:' + second.address().port + '/api/agency-logo')).status, 404);
});
