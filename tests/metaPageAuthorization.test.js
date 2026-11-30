import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createMetaPageAuthorization } from '../src/services/metaPageAuthorization.js';
import { isExcludedOperation } from '../src/lib/platformCatalog.js';

function setup() {
  const grants = new Map();
  const saves = [], requests = [];
  const assets = [{ pageId: '34', pageName: 'Agencia piloto', pageToken: 'fake-page-secret',
    instagram: { id: '56', username: 'piloto' } }];
  let clock = new Date('2030-03-10T12:00:00Z');
  const find = where => {
    const row = grants.get(where.id);
    return row && row.actorId === where.actorId && row.expiresAt > where.expiresAt.gt ? row : null;
  };
  const db = {
    client: { findUnique: async ({ where }) => where.id === 'client' ? { id: 'client', name: 'Piloto' } : null },
    metaPageAuthorization: {
      create: async ({ data }) => grants.set(data.id, data),
      findFirst: async ({ where }) => find(where),
      deleteMany: async ({ where }) => {
        if (where.id && find(where)) return { count: Number(grants.delete(where.id)) };
        return { count: 0 };
      }
    },
    $transaction: async work => work(db)
  };
  const env = { META_PUBLISH_APP_ID: 'app', META_PUBLISH_APP_SECRET: 'fake-app-secret', META_LOGIN_CONFIG_ID: 'config',
    META_OAUTH_REDIRECT_URI: 'https://agency.example/meta/callback', JWT_SECRET: randomBytes(32).toString('hex'), ENCRYPTION_KEY: randomBytes(32).toString('hex') };
  const svc = createMetaPageAuthorization({ db, env,
    meta: { listManagedPages: async token => { assert.equal(token, 'fake-user-extended'); return assets; } },
    accounts: { savePage: async (tx, data) => { assert.equal(tx, db); saves.push(data); return [{ platform: 'FACEBOOK' }, { platform: 'INSTAGRAM' }]; } },
    fetchImpl: async (url, opts) => {
      requests.push({ url, opts });
      const token = opts.body.has('code') ? 'fake-user-short' : 'fake-user-extended';
      return { ok: true, json: async () => ({ access_token: token }) };
    }, now: () => clock
  });
  const start = async () => {
    const { url } = await svc.start({ clientId: 'client', actorId: 'actor', origin: 'https://agency.example' });
    const auth = new URL(url);
    assert.equal(auth.hostname, 'www.facebook.com');
    assert.equal(auth.searchParams.get('redirect_uri'), env.META_OAUTH_REDIRECT_URI);
    assert.equal(auth.searchParams.get('config_id'), 'config');
    assert.doesNotMatch(url, /fake-app-secret/);
    return auth.searchParams.get('state');
  };
  return { svc, grants, assets, saves, requests, start, advance: () => { clock = new Date(clock.getTime() + 11 * 60_000); } };
}

test('Meta intercambia el código y vincula solo el activo confirmado para el cliente de la sesión', async () => {
  const { svc, start, grants, saves, requests } = setup();
  const state = await start();
  await assert.rejects(svc.exchange({ code: 'test', state, actorId: 'distinto' }), { status: 403 });
  assert.equal(requests.length, 0);
  const form = await svc.exchange({ code: 'test', state, actorId: 'actor' });
  assert.equal(requests.length, 2);
  assert.equal(requests[1].opts.body.get('fb_exchange_token'), 'fake-user-short');
  assert.ok(requests.every(req => req.opts.method === 'POST' && !new URL(req.url).search));
  assert.deepEqual(form.pages.map(p => p.instagram.username), ['piloto']);
  assert.doesNotMatch(JSON.stringify(form), /fake-user|fake-page|fake-app/);
  assert.doesNotMatch(JSON.stringify(Array.from(grants.values())), /fake-user|fake-page/);
  assert.equal(saves.length, 0);
  const choice = { pending: form.pending, pageId: '34', actorId: 'actor' };
  await assert.rejects(svc.link({ ...choice, pageId: 'no-ofrecida' }), { status: 403 });
  await assert.rejects(svc.link({ ...choice, actorId: 'distinto' }), { status: 403 });
  const results = await Promise.allSettled([svc.link(choice), svc.link(choice)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(grants.size, 0);
  assert.equal(saves.length, 1);
  assert.equal(saves[0].clientId, 'client');
  assert.equal(saves[0].actorUserId, 'actor');
});

test('Meta rechaza orígenes ajenos, elección vencida o activo retirado', async () => {
  const { svc, start, advance, assets } = setup();
  await assert.rejects(svc.start({ clientId: 'client', actorId: 'actor', origin: 'https://other.example' }), { status: 400 });
  const state = await start();
  const { pending } = await svc.exchange({ code: 'code', state, actorId: 'actor' });
  assets.length = 0;
  await assert.rejects(svc.link({ pending, pageId: '34', actorId: 'actor' }), { status: 403 });
  advance();
  await assert.rejects(svc.link({ pending, pageId: '34', actorId: 'actor' }), { status: 403 });
  await assert.rejects(svc.exchange({ code: 'code', state, actorId: 'actor' }), { status: 403 });
  for (const path of ['GET /social/meta/status', 'POST /social/meta/start', 'POST /social/meta/exchange', 'POST /social/meta/link']) {
    assert.ok(isExcludedOperation(path));
  }
});
