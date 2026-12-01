import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { publicAgencyConfig } from '../src/config/agencyProfile.js';
import { configuredAgencyModules } from '../src/config/agencyModules.js';
import { availableAgencyModules, readPublicAgency } from '../src/lib/publicAgency.js';
import { hasBriaAccess, hasModuleAccess, MODULE_KEYS } from '../src/lib/platformModules.js';

const partial = { AGENCY_NAME: 'Agencia Faro', AGENCY_MODULES: 'clientes,parrillas,equipo' };
const demo = { ...partial, DEMO_MODE: 'true', DATABASE_URL: 'postgresql://localhost/faro_demo', AGENCY_DEMO_PROFILE: 'faro' };

test('el perfil Faro abre el catálogo canónico en el servidor y el navegador, manteniendo los permisos personales', () => {
  const profile = readPublicAgency(publicAgencyConfig(demo));
  assert.deepEqual(configuredAgencyModules(demo), MODULE_KEYS);
  assert.deepEqual(profile.modules, MODULE_KEYS);
  const standalone = { ...demo, AGENCY_DISTRIBUTION: 'true', AGENCY_TIMEZONE: 'UTC', AGENCY_MODULES: undefined };
  assert.deepEqual(publicAgencyConfig(standalone).modules, MODULE_KEYS);
  const admin = { role: 'ADMIN', modulePermissions: {} };
  assert.deepEqual(availableAgencyModules(profile, admin).map(m => m.key), MODULE_KEYS);
  const viewer = { role: 'VIEWER', modulePermissions: { clientes: true } };
  assert.ok(availableAgencyModules(profile, viewer).some(m => m.key === 'clientes'));
  assert.ok(!availableAgencyModules(profile, viewer).some(m => m.key === 'manager'));
  assert.equal(hasBriaAccess(admin), false);
  assert.equal(hasModuleAccess(admin, 'liga'), false);
});

test('el titular, las otras agencias y las demos sin perfil explícito conservan el plan', () => {
  assert.equal(configuredAgencyModules({}), null);
  for (const env of [partial, { ...partial, AGENCY_NAME: 'Agencia Sur' }, { ...demo, AGENCY_DEMO_PROFILE: undefined }]) {
    assert.deepEqual(configuredAgencyModules(env), ['clientes', 'parrillas', 'equipo']);
  }
});

test('la selección explícita exige la identidad Faro y los dos candados antes de ampliar el plan', () => {
  for (const overrides of [
    { AGENCY_NAME: 'Otra' }, { DEMO_MODE: 'false' }, { DATABASE_URL: 'postgresql://localhost/agency' },
    { DATABASE_URL: undefined }, { AGENCY_DEMO_PROFILE: 'desconocido' },
  ]) {
    assert.throws(() => publicAgencyConfig({ ...demo, ...overrides }), /AGENCY_DEMO_PROFILE/);
  }
});

test('el valor para una agencia aislada se obtiene del catálogo que interpreta el servidor', () => {
  const script = fileURLToPath(new URL('../scripts/demo-module-list.mjs', import.meta.url));
  const csv = execFileSync(process.execPath, [script], { encoding: 'utf8' }).trim();
  assert.deepEqual(configuredAgencyModules({ ...partial, AGENCY_MODULES: csv }), MODULE_KEYS);
});
