import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import express from 'express';
import { configuredAgencyModules } from '../src/config/agencyModules.js';
import { hasFullAgencyCatalog, installationHasModule } from '../src/lib/agencyModules.js';
import { listApiRoutes } from '../src/lib/platformRoutes.js';
import { MODULE_KEYS } from '../src/lib/platformModules.js';
import { hasModulePermission } from '../src/config/security.js';
import { registerAgencyDirectories, registerAgencyRoutes } from '../src/routes/agencyModuleRoutes.js';

test('lee un contrato explícito sin conceder permisos por errores de configuración', () => {
  assert.equal(configuredAgencyModules({}), null);
  assert.deepEqual(configuredAgencyModules({ AGENCY_MODULES: ' ' }), []);
  assert.deepEqual(configuredAgencyModules({ AGENCY_MODULES: ' CRM,gestion,crm ' }), ['crm', 'gestion']);
  assert.throws(() => configuredAgencyModules({ AGENCY_MODULES: 'crm,errata' }), /AGENCY_MODULES/);
  assert.throws(() => configuredAgencyModules({ AGENCY_MODULES: 'crm,,gestion' }), /AGENCY_MODULES/);
  assert.ok(hasFullAgencyCatalog(MODULE_KEYS));
  assert.ok(installationHasModule(['gestion'], 'tareas'));
  assert.ok(installationHasModule(['pautas'], 'pautas_editar'));
  assert.equal(installationHasModule(['manager'], 'bria'), false);
  assert.ok(installationHasModule([], 'dashboard'));
});

test('el servidor aplica el contrato antes del rol y preserva los permisos personales', async (t) => {
  const old = process.env.AGENCY_MODULES;
  const secret = process.env.JWT_SECRET;
  process.env.JWT_SECRET ||= 'clave-local-para-las-pruebas-del-contrato';
  t.after(() => {
    if (old === undefined) delete process.env.AGENCY_MODULES; else process.env.AGENCY_MODULES = old;
    if (secret === undefined) delete process.env.JWT_SECRET; else process.env.JWT_SECRET = secret;
  });
  const { requireModulePermission, requireFinancialAccess } = await import('../src/middlewares/authMiddleware.js');
  const router = express.Router();
  registerAgencyRoutes(router);
  const ok = (_req, res) => res.json({ ok: true });
  const inventory = express.Router();
  registerAgencyRoutes(inventory);
  registerAgencyDirectories(inventory, {});
  assert.deepEqual(listApiRoutes(inventory), [], 'Las puertas de instalación no añaden rutas sintéticas al catálogo');
  router.post('/public/commercial-request', ok);
  router.get('/quotations/public/sample', ok);
  router.post('/activity/google-calendar/webhook', ok);
  router.use((req, _res, next) => {
    req.user = req.get('test-role') === 'editor' ? { role: 'EDITOR', modulePermissions: { gestion: true } } : { role: 'ADMIN' };
    next();
  });
  const calls = [];
  const selector = { findMany: async args => { calls.push(args); return [{ name: 'Agencia piloto' }]; } };
  registerAgencyDirectories(router, { client: selector, teamMember: selector });
  router.get('/crm/leads', requireModulePermission('crm'), ok);
  router.get('/tasks', requireModulePermission('gestion'), ok);
  router.get('/internal-financial', requireFinancialAccess, ok);
  router.get(['/team', '/clients', '/db/clients', '/db/clients/:id', '/bria', '/league', '/dashboard/personal', '/user/profile', '/auth/me'], ok);
  router.put(['/clients/:id', '/user/password'], ok);
  const app = express();
  app.use('/api', router);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const get = async (path, method = 'GET', role = 'admin') => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, { method, headers: { 'test-role': role } });
    return { status: r.status, body: await r.json() };
  };

  delete process.env.AGENCY_MODULES;
  assert.equal((await get('/crm/leads')).status, 200);
  assert.equal((await get('/dashboard/personal')).status, 200);
  assert.equal((await get('/quotations/public/sample')).status, 200);

  process.env.AGENCY_MODULES = 'gestion';
  for (const [path, method] of [
    ['/crm/leads'], ['/internal-financial'], ['/bria'], ['/league'], ['/dashboard/operational-health'], ['/dashboard/announcements'],
    ['/global-announcements'], ['/announcement-files/archivo'],
    ['/quotations/public/sample'], ['/db/clients/x'], ['/clients/x', 'PUT'],
    ['/public/commercial-request', 'POST'], ['/activity/google-calendar/webhook', 'POST']
  ]) {
    const result = await get(path, method);
    assert.equal(result.status, 403, path);
    assert.equal(result.body.code, 'AGENCY_MODULE_DISABLED', path);
  }
  assert.equal((await get('/dashboard/personal')).status, 200);
  assert.equal(hasModulePermission({ role: 'ADMIN' }, 'crm'), false);
  assert.equal((await get('/tasks', 'GET', 'editor')).status, 200);
  for (const path of ['/team', '/clients', '/db/clients']) {
    assert.equal((await get(path, 'GET', 'editor')).status, 200);
    assert.ok(calls.at(-1).select.name);
    assert.equal(calls.at(-1).include, undefined);
    assert.equal(calls.at(-1).select.email, undefined);
    assert.equal(calls.at(-1).select.user, undefined);
  }

  process.env.AGENCY_MODULES = 'crm';
  assert.equal((await get('/crm/leads')).status, 200);
  assert.equal((await get('/crm/leads', 'GET', 'editor')).status, 403);
  assert.equal((await get('/public/commercial-request', 'POST')).status, 200);

  process.env.AGENCY_MODULES = 'gestion,clientes';
  assert.equal((await get('/db/clients/x', 'GET', 'editor')).status, 403);
  assert.equal((await get('/clients', 'GET', 'editor')).status, 200, 'El selector sigue disponible sin el permiso personal de Clientes');

  process.env.AGENCY_MODULES = '';
  assert.equal((await get('/clients')).status, 403);
  assert.equal((await get('/auth/me')).status, 200);
  assert.equal((await get('/user/profile')).status, 200);
  assert.equal((await get('/user/password', 'PUT')).status, 200);
});
