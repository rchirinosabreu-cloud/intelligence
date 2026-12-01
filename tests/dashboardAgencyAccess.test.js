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

test('un recordatorio evita sugerir módulos fuera del plan aunque la cuenta admin pueda usarlos', async () => {
  const { listDashboardReminders } = await import('../src/lib/dashboardTips.js');
  const dashboard = { stats: { overdue: 4, returned: 1 } };
  const options = { dashboard, user: { id: 'demo', role: 'ADMIN' }, now: new Date('2026-12-02T15:00:00Z') };
  assert.equal(listDashboardReminders({ ...options, modules: ['parrillas'] }).length, 0);
  assert.ok(listDashboardReminders({ ...options, modules: ['gestion'] }).some(tip => tip.moduleKey === 'gestion'));
});
