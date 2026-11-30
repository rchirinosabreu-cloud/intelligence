import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';

// Cargar el mismo router que monta server.js. Sólo sustituimos los datos por un directorio sintético.
test('autorización HTTP de Clientes, Equipo y Parrillas en una instalación parcial', async t => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.AGENCY_MODULES = 'clientes,equipo,parrillas';
  const people = new Map(Object.entries({
    admin: { role: 'ADMIN', modulePermissions: {} },
    pm: { role: 'PROJECT_MANAGER', modulePermissions: { clientes: true, equipo: true, parrillas: true } },
    editor: { role: 'EDITOR', modulePermissions: { parrillas: true } },
    viewer: { role: 'VIEWER', modulePermissions: { clientes: true, equipo: true, parrillas: true } },
    none: { role: 'VIEWER', modulePermissions: {} }
  }));
  const calls = [];
  const record = (operation, value) => async args => { calls.push({ operation, args }); return value; };
  globalThis.prisma = {
    user: {
      findUnique: async ({ where, select }) => {
        if (select.avatarUrl && !select.role) return null;
        const person = people.get(where.id);
        return person ? { ...person, id: where.id, isActive: true, teamMember: { isActive: true },
          sessionVersion: 1, mfaEnabledAt: new Date(0) } : null;
      }
    },
    client: { findMany: record('client.findMany', []), findUnique: record('client.findUnique', null) },
    teamMember: { findMany: record('teamMember.findMany', []), findUnique: record('teamMember.findUnique', null) }
  };
  const { default: router } = await import('../src/routes/index.js');
  const app = express();
  app.use(express.json());
  app.use('/api', router);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const request = (path, actor, method = 'GET') => {
    const headers = { 'Content-Type': 'application/json' };
    if (actor) headers.Authorization = 'Bearer ' + jwt.sign({ userId: actor, sessionVersion: 1 }, process.env.JWT_SECRET, { expiresIn: 60 });
    return fetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
      method, headers, body: method === 'POST' ? '{}' : undefined, redirect: 'manual'
    });
  };

  await t.test('las tres entradas privadas exigen sesión', async () => {
    for (const path of ['/clients', '/team', '/content/plans']) {
      assert.equal((await request(path)).status, 401, path);
    }
  });

  await t.test('el selector reduce los campos, y una cuenta sin módulos no ve el directorio', async () => {
    for (const [path, expected] of [
      ['/clients', ['id', 'isArchived', 'name', 'slug']], ['/db/clients', ['id', 'isArchived', 'name', 'slug']],
      ['/team', ['avatarUrl', 'id', 'name', 'userId']]
    ]) {
      assert.equal((await request(path, 'editor')).status, 200, path);
      assert.deepEqual(Object.keys(calls.at(-1).args.select).sort(), expected);
      const before = calls.length;
      assert.equal((await request(path, 'none')).status, 403, path);
      assert.equal(calls.length, before);
    }
    assert.equal((await request('/db/clients/cliente-local', 'editor')).status, 403);
    assert.equal((await request('/team?includeInactive=true', 'viewer')).status, 200);
    assert.deepEqual(calls.at(-1).args.where, { isActive: true });
    assert.equal((await request('/team?includeInactive=true', 'pm')).status, 200);
    assert.deepEqual(calls.at(-1).args.where, {});
  });

  await t.test('roles personales se comprueban también dentro de los controladores', async () => {
    assert.equal((await request('/clients', 'viewer', 'POST')).status, 403);
    assert.equal((await request('/team', 'pm', 'POST')).status, 403);
    assert.equal((await request('/team', 'admin', 'POST')).status, 400, 'ADMIN llega a la validación del formulario vacío');
    assert.equal((await request('/content/plans/plan-local', 'viewer', 'DELETE')).status, 403);
    assert.equal((await request('/social/meta/status', 'editor')).status, 403);
    assert.equal((await request('/social/meta/status', 'pm')).status, 200, 'estado local, sin llamadas a Meta');
  });

  await t.test('una instalación sin Parrillas bloquea al administrador y al visitante del portal', async () => {
    process.env.AGENCY_MODULES = 'clientes,equipo';
    for (const [path, actor] of [['/content/plans', 'admin'], ['/social/meta/status', 'admin'], ['/public/parrilla/plan-local', null]]) {
      const response = await request(path, actor);
      assert.equal(response.status, 403, path);
      assert.equal((await response.json()).code, 'AGENCY_MODULE_DISABLED');
    }
  });

  await t.test('en catálogo completo los métodos de lectura de logo y avatar llegan al registro del recurso', async () => {
    delete process.env.AGENCY_MODULES;
    for (const [path, operation] of [
      ['/clients/cliente-local/logo-image', 'client.findUnique'],
      ['/talent-radar/member/persona-local/avatar-image', 'teamMember.findUnique']
    ]) {
      for (const method of ['GET', 'HEAD']) {
        const count = calls.length;
        assert.equal((await request(path, null, method)).status, 404, 'El registro de prueba no tiene imagen');
        assert.equal(calls.length, count + 1);
        assert.equal(calls.at(-1).operation, operation);
      }
      assert.equal((await request(path, null, 'POST')).status, 401);
    }
  });
});
