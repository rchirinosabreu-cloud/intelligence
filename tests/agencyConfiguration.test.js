import test from 'node:test';
import assert from 'node:assert/strict';
import { publicAgencyConfig, isAgencyInstallation } from '../src/config/agencyProfile.js';
import { isAllowedOrigin } from '../src/config/security.js';
import { wallTimeToIso } from '../src/lib/agencyTime.js';
import { publishAtIso } from '../src/lib/socialPublishing.js';

test('el perfil de cada instalación expone solo la marca, la zona y los módulos', () => {
  assert.equal(isAgencyInstallation({}), false);
  assert.throws(() => publicAgencyConfig({ AGENCY_DISTRIBUTION: 'true' }), /AGENCY_NAME/);
  const pilot = { AGENCY_NAME: ' Agencia Faro ', AGENCY_TIMEZONE: 'Europe/Madrid', AGENCY_MODULES: 'clientes,parrillas', JWT_SECRET: 'fixture' };
  assert.equal(isAgencyInstallation(pilot), true);
  const { modules, ...brand } = publicAgencyConfig(pilot);
  assert.deepEqual(brand, { name: 'Agencia Faro', timeZone: 'Europe/Madrid' });
  assert.deepEqual([...modules].sort(), ['clientes', 'parrillas']);
  assert.deepEqual(publicAgencyConfig({}), { name: 'Brainstudio', timeZone: 'America/Bogota', modules: null });
  assert.throws(() => publicAgencyConfig({ ...pilot, AGENCY_TIMEZONE: 'Planeta/Faro' }), /AGENCY_TIMEZONE/);
  assert.throws(() => publicAgencyConfig({ ...pilot, AGENCY_NAME: '  ' }), /AGENCY_NAME/);
});

test('la agencia externa solo admite sus orígenes configurados', () => {
  const env = { AGENCY_NAME: 'Faro', CORS_ORIGINS: 'https://faro.example' };
  assert.equal(isAllowedOrigin('https://faro.example', env), true);
  assert.equal(isAllowedOrigin('https://labs.brainstudioagencia.com', env), false);
  assert.equal(isAllowedOrigin('https://faro.example.extra.test', env), false);
  assert.equal(isAllowedOrigin(undefined, env), true);
  assert.equal(isAllowedOrigin('https://labs.brainstudioagencia.com', {}), true);
});

test('la hora de publicación usa la zona de la agencia y contempla cambios de hora', () => {
  assert.equal(publishAtIso('2026-06-02', '12:00', 'Europe/Madrid'), '2026-06-02T10:00:00.000Z');
  assert.equal(wallTimeToIso('2026-01-01', '00:00', 'Asia/Kathmandu'), '2025-12-31T18:15:00.000Z');
  assert.equal(publishAtIso('2026-03-08', '02:15', 'America/New_York'), null);
  assert.equal(publishAtIso('2026-11-01', '01:30', 'America/New_York'), '2026-11-01T05:30:00.000Z');
  assert.equal(publishAtIso('2026-11-01', '01:30', 'America/Bogota'), '2026-11-01T06:30:00.000Z');
});
