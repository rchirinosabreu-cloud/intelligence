import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import express from 'express';
import { once } from 'node:events';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('the CRM router is mounted behind authentication and the crm module permission', async () => {
  const routes = await read('src/routes/index.js');
  const protectedBlock = routes.slice(routes.indexOf('// --- Protected Routes'));
  assert.match(protectedBlock, /router\.use\('\/crm',\s*requireModulePermission\('crm'\),\s*crmRouter\)/);
  const app = await read('src/App.jsx');
  assert.match(app, /path="\/crm"[\s\S]{0,180}<ModuleGuard module="crm">/);
  assert.match(app, /path="\/crm\/oportunidades\/:leadId"[\s\S]{0,180}<ModuleGuard module="crm">/);
});

test('the CRM router exposes the phase-1 endpoints and maps validation errors to 400', async () => {
  const { createCrmRouter } = await import('../src/routes/api/crm.js');
  const { CrmValidationError } = await import('../src/services/crmService.js');
  const calls = [];
  const service = {
    listLeads: async (_db, query) => { calls.push(['list', query]); return { items: [], total: 0 }; },
    createLead: async (_db, payload) => { if (!payload.company) throw new CrmValidationError('Indica la empresa'); return { id: 'new', ...payload }; },
    getLead: async (_db, id) => (id === 'L1' ? { id: 'L1' } : null),
    updateLead: async (_db, id, payload) => ({ id, ...payload }),
    changeStage: async (_db, id, payload) => ({ id, stage: payload.stage }),
    addActivity: async (_db, id, payload) => ({ lead: { id }, activity: { id: 'a1', ...payload } }),
    updateActivity: async () => ({ id: 'a1' }),
    setTrafficLight: async (_db, id, payload) => ({ id, trafficLight: { value: payload.value, mode: 'MANUAL' } }),
    archiveLead: async (_db, id) => ({ id, archivedAt: new Date() }),
    unarchiveLead: async (_db, id) => ({ id, archivedAt: null }),
    archiveLeads: async (_db, ids) => { calls.push(['archive', ids]); return { archived: ids.length, skipped: 0, ids }; },
    followUps: async () => ({ buckets: {}, counts: {} }),
    metricsFor: async (_db, query) => { calls.push(['metrics', query]); return { total: 0 }; },
    catalogs: () => ({ stages: [] })
  };
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = { userId: 'u1', role: 'EDITOR' }; next(); });
  const drafts = {
    createQuotationDraftForLead: async (_db, id, actor) => {
      if (id === 'nope') throw Object.assign(new Error('Oportunidad no encontrada.'), { statusCode: 404 });
      calls.push(['draft', id, actor.userId]);
      return { created: true, quotation: { id: 'q1', code: 'COT-0001' } };
    }
  };
  app.use('/api/crm', createCrmRouter({ service, drafts, db: {} }));
  const server = app.listen(0);
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/crm`;
  const json = async (path, init) => {
    const response = await fetch(`${base}${path}`, { headers: { 'content-type': 'application/json' }, ...init });
    return { status: response.status, body: await response.json() };
  };
  try {
    assert.equal((await json('/leads?stage=CONTACTADO')).status, 200);
    assert.equal(calls.find(([name]) => name === 'list')[1].stage, 'CONTACTADO');
    assert.equal((await json('/leads', { method: 'POST', body: JSON.stringify({}) })).status, 400);
    assert.equal((await json('/leads', { method: 'POST', body: JSON.stringify({ company: 'ACME' }) })).status, 201);
    assert.equal((await json('/leads/L1')).status, 200);
    assert.equal((await json('/leads/nope')).status, 404);
    assert.equal((await json('/leads/L1', { method: 'PATCH', body: JSON.stringify({ company: 'X' }) })).status, 200);
    assert.equal((await json('/leads/L1/stage', { method: 'POST', body: JSON.stringify({ stage: 'GANADO' }) })).body.stage, 'GANADO');
    assert.equal((await json('/leads/L1/activities', { method: 'POST', body: JSON.stringify({ type: 'LLAMADA' }) })).status, 201);
    assert.equal((await json('/leads/L1/activities/a1', { method: 'PATCH', body: JSON.stringify({ note: 'x' }) })).status, 200);
    assert.equal((await json('/leads/L1/traffic-light', { method: 'POST', body: JSON.stringify({ value: 'VERDE', reason: 'ok' }) })).body.trafficLight.mode, 'MANUAL');
    assert.equal((await json('/leads/L1/archive', { method: 'POST' })).status, 200);
    assert.equal((await json('/leads/L1/unarchive', { method: 'POST' })).body.archivedAt, null);
    assert.equal((await json('/leads/archive', { method: 'POST', body: JSON.stringify({ ids: ['L1', 'L2'] }) })).body.archived, 2);
    assert.deepEqual(calls.find(([name]) => name === 'archive')[1], ['L1', 'L2']);
    const draft = await json('/leads/L1/quotations', { method: 'POST' });
    assert.equal(draft.status, 201);
    assert.equal(draft.body.quotation.code, 'COT-0001');
    assert.deepEqual(calls.find(([name]) => name === 'draft'), ['draft', 'L1', 'u1']);
    assert.equal((await json('/leads/nope/quotations', { method: 'POST' })).status, 404);
    assert.equal((await json('/followups')).status, 200);
    assert.equal((await json('/metrics?from=2026-09-01')).status, 200);
    assert.equal(calls.find(([name]) => name === 'metrics')[1].from, '2026-09-01');
    assert.equal((await json('/catalogs')).status, 200);
  } finally {
    server.close();
  }
});

test('la página de Facebook del CRM: cualquiera del CRM ve el estado; conectar y desconectar, solo administradores y PM', async () => {
  const { createCrmRouter } = await import('../src/routes/api/crm.js');
  const calls = [];
  const metaChannel = async () => ({
    status: async () => ({ configured: true, channel: null }),
    start: async ({ actorId, origin }) => { calls.push(['start', actorId, origin]); return { url: 'https://www.facebook.com/dialog' }; },
    exchange: async () => ({ pages: [] }),
    link: async () => ({ channel: { pageId: '55' } }),
    disconnect: async () => { calls.push(['disconnect']); return { channel: null }; }
  });
  let role = 'EDITOR';
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = { userId: 'u1', role }; next(); });
  app.use('/api/crm', createCrmRouter({ service: {}, db: {}, metaChannel }));
  const server = app.listen(0);
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/crm`;
  try {
    assert.equal((await fetch(`${base}/meta-channel`)).status, 200);
    assert.equal((await fetch(`${base}/meta-channel/start`, { method: 'POST' })).status, 403);
    assert.equal((await fetch(`${base}/meta-channel`, { method: 'DELETE' })).status, 403);
    role = 'ADMIN';
    const started = await fetch(`${base}/meta-channel/start`, { method: 'POST', headers: { origin: 'https://labs.brainstudioagencia.com' } });
    assert.equal((await started.json()).url, 'https://www.facebook.com/dialog');
    assert.equal((await fetch(`${base}/meta-channel/link`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 201);
    assert.equal((await fetch(`${base}/meta-channel`, { method: 'DELETE' })).status, 200);
    assert.deepEqual(calls, [['start', 'u1', 'https://labs.brainstudioagencia.com'], ['disconnect']]);
  } finally {
    server.close();
  }
});
