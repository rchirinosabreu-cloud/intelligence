import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardAccess } from '../src/lib/dashboardAccess.js';
import { MODULE_KEYS } from '../src/lib/platformModules.js';

test('el dashboard combina el contrato de la agencia y los permisos personales', () => {
  const user = { role: 'EDITOR', modulePermissions: { gestion: true, clientes: true, equipo: true } };
  assert.deepEqual(dashboardAccess(['gestion', 'actividad', 'equipo'], user), {
    full: false, tasks: true, activity: false, clients: false, team: true, plans: false
  });
  assert.equal(dashboardAccess(['clientes', 'parrillas'], { role: 'ADMIN' }).tasks, false);
  assert.equal(dashboardAccess(['clientes', 'parrillas'], { role: 'ADMIN' }).plans, true);
});

test('el operador y la agencia con catálogo completo conservan el dashboard general', () => {
  for (const modules of [null, MODULE_KEYS]) {
    assert.equal(dashboardAccess(modules, { role: 'ADMIN' }).full, true);
  }
});
