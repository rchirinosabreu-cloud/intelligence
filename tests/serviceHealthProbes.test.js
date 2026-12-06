import test from 'node:test';
import assert from 'node:assert/strict';
import { createServiceHealthProbes } from '../src/services/serviceHealthProbes.js';

// Cada comprobación es de solo lectura y no se cobra: nunca envía contenido a un proveedor ni manda un correo.

const jsonResponse = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('platform files probe only their bucket and never share chat or agency memory', async () => {
  const calls = [];
  const shared = { AWS_ENDPOINT_URL: 'https://storage.test', AWS_ACCESS_KEY_ID: 'chat', AWS_SECRET_ACCESS_KEY: 'chat-secret', AWS_S3_BUCKET_NAME: 'chat-files' };
  const createS3Client = config => ({ send: async command => { calls.push({ config, command: command.constructor.name, bucket: command.input.Bucket }); return {}; } });
  const missing = createServiceHealthProbes({ env: shared, createS3Client });
  assert.equal((await missing['storage-platform']()).status, 'NOT_CONFIGURED');
  assert.deepEqual(calls, []);
  const dedicated = { ...shared, PLATFORM_STORAGE_ENDPOINT: 'https://storage.test', PLATFORM_STORAGE_ACCESS_KEY_ID: 'platform', PLATFORM_STORAGE_SECRET_ACCESS_KEY: 'platform-secret', PLATFORM_STORAGE_BUCKET: 'platform-files' };
  const ready = createServiceHealthProbes({ env: dedicated, createS3Client });
  assert.equal((await ready['storage-platform']()).status, 'OK');
  assert.equal(calls.length, 1); assert.equal(calls[0].command, 'HeadBucketCommand');
  assert.equal(calls[0].bucket, 'platform-files'); assert.equal(calls[0].config.accessKeyId, 'platform');
  assert.equal(calls[0].config.forcePathStyle, false, 'new Railway buckets use virtual-hosted addressing');
  const sharedAgain = createServiceHealthProbes({ env: { ...dedicated, PLATFORM_STORAGE_BUCKET: 'chat-files' }, createS3Client });
  const rejected = await sharedAgain['storage-platform']();
  assert.equal(rejected.status, 'FAIL'); assert.equal(rejected.critical, true);
  assert.equal(calls.length, 1, 'a known shared destination is rejected before network');
  const sharedMemory = createServiceHealthProbes({ env: { ...dedicated, BRIA_STORAGE_ENDPOINT: 'https://storage.test/', BRIA_STORAGE_BUCKET: 'platform-files' }, createS3Client });
  assert.equal((await sharedMemory['storage-platform']()).status, 'FAIL');
  assert.equal(calls.length, 1, 'agency memory cannot receive general files');
  const localPathStyle = createServiceHealthProbes({ env: { ...dedicated, PLATFORM_STORAGE_FORCE_PATH_STYLE: 'true' }, createS3Client });
  assert.equal((await localPathStyle['storage-platform']()).status, 'OK');
  assert.equal(calls[1].config.forcePathStyle, true);
});

test('Bria attachments have a dedicated read-only storage probe without shared credentials', async () => {
  let input;
  const probes = createServiceHealthProbes({ env: { BRIA_CHAT_STORAGE_ENDPOINT: 'https://example.test', BRIA_CHAT_STORAGE_BUCKET: 'bria-chat-files', BRIA_CHAT_STORAGE_ACCESS_KEY_ID: 'bria', BRIA_CHAT_STORAGE_SECRET_ACCESS_KEY: 'fixture' }, createS3Client: config => ({ send: async command => { input = { config, command: command.constructor.name, bucket: command.input.Bucket }; return {}; } }) });
  assert.equal((await probes['storage-bria']()).status, 'OK');
  assert.equal(input.bucket, 'bria-chat-files'); assert.equal(input.command, 'HeadBucketCommand'); assert.equal(input.config.accessKeyId, 'bria');
});

test('Claude health also checks the independently configured Bria model without generating content', async () => {
  const { probes, requests } = build({ env: { ...baseEnv, BRIA_CHAT_MODEL: 'claude-opus-5-5' } });
  assert.equal((await probes.claude()).status, 'OK');
  assert.ok(requests.some(row => row.url === 'https://api.anthropic.com/v1/models/claude-opus-5-5'));
  assert.ok(requests.every(row => row.options?.method === 'GET'));
});

test('a Bria model inherited from another provider is ignored, and OpenAI is only probed for dictation and memory', async () => {
  const { probes, requests } = build({ env: { ...baseEnv, BRIA_CHAT_MODEL: 'gpt-6-luna' } });
  assert.equal((await probes.claude()).status, 'OK');
  assert.ok(requests.every(row => !row.url.includes('gpt-6-luna')));
  assert.equal((await probes.openai()).status, 'OK');
  assert.ok(requests.some(row => row.url === 'https://api.openai.com/v1/models/text-embedding-3-small'));
});

const baseEnv = {
  ANTHROPIC_API_KEY: 'sk-ant-test',
  OPENAI_API_KEY: 'sk-test',
  FIREFLIES_API_KEY: 'ff-test',
  META_SYSTEM_USER_TOKEN: 'meta-test',
  GOOGLE_OAUTH_CLIENT_ID: 'id',
  GOOGLE_OAUTH_CLIENT_SECRET: 'secret',
  GOOGLE_APPLICATION_CREDENTIALS_JSON: '{"client_email":"x@y.z"}',
  GOOGLE_CLOUD_PROJECT: 'project',
  GCS_BUCKET_NAME: 'bucket-gcs',
  AWS_ACCESS_KEY_ID: 'a',
  AWS_SECRET_ACCESS_KEY: 'b',
  AWS_S3_BUCKET_NAME: 'chat-evidence',
  BRIA_STORAGE_BUCKET: 'agency-memory',
  FINANCIAL_EVIDENCE_BUCKET_NAME: 'financial-evidence',
  FINANCIAL_EVIDENCE_ACCESS_KEY_ID: 'c',
  FINANCIAL_EVIDENCE_SECRET_ACCESS_KEY: 'd',
  SMTP_USER: 'mail@brainstudio.test',
  SMTP_PASS: 'pass',
  WEB_PUSH_PUBLIC_KEY: 'pub',
  WEB_PUSH_PRIVATE_KEY: 'priv',
  WEB_PUSH_SUBJECT: 'mailto:hola@brainstudio.test'
};

const fakeDb = (overrides = {}) => ({
  $queryRaw: async () => [{ ok: 1 }],
  aiUsageEvent: { groupBy: async () => [] },
  meetingMinute: { count: async () => 0 },
  googleCalendarConnection: {
    findMany: async () => [{ email: 'coordinador@brainstudio.test', isActive: true, lastSyncedAt: new Date('2026-10-04T14:58:00.000Z') }]
  },
  clientSocialAccount: { count: async () => 0 },
  pushSubscription: { count: async ({ where }) => (where.failureCount ? 0 : 7) },
  ...overrides
});

const build = ({ env = baseEnv, fetchImpl, db = fakeDb(), s3 = {}, gcs, mail, trm, clock } = {}) => {
  const requests = [];
  const probes = createServiceHealthProbes({
    env,
    db,
    now: () => new Date('2026-10-04T15:00:00.000Z'),
    clock: clock || (() => 0),
    fetchImpl: async (url, options = {}) => {
      requests.push({ url: String(url), options });
      return fetchImpl ? fetchImpl(String(url), options) : jsonResponse(200, {});
    },
    createS3Client: (config) => ({
      send: async (command) => {
        requests.push({ s3: config, bucket: command.input.Bucket });
        if (s3[command.input.Bucket]) throw s3[command.input.Bucket];
        return {};
      }
    }),
    createGcsClient: () => ({ bucket: () => ({ exists: async () => (gcs ? gcs() : [true]) }) }),
    createMailTransport: () => ({ verify: async () => (mail ? mail() : true) }),
    fetchTrm: trm || (async () => ({ rate: 3900, validFrom: '2026-10-03T00:00:00.000' }))
  });
  return { probes, requests };
};

test('every service in the catalog has its probe, and there is no probe for a service outside it', async () => {
  const { SERVICE_CATALOG } = await import('../src/lib/serviceHealth.js');
  const { probes } = build();
  assert.deepEqual(Object.keys(probes).sort(), SERVICE_CATALOG.map((service) => service.id).sort());
});

test('OpenAI is checked by reading the model, never by asking it something', async () => {
  const { probes, requests } = build({ fetchImpl: () => jsonResponse(200, { id: 'gpt' }) });
  const result = await probes.openai();
  assert.equal(result.status, 'OK');
  assert.equal(requests[0].options.method || 'GET', 'GET');
  assert.match(requests[0].url, /^https:\/\/api\.openai\.com\/v1\/models\//);
  assert.equal(requests[0].options.body, undefined);
  assert.equal(requests[0].options.headers.Authorization, 'Bearer sk-test');
});

test('OpenAI without credit is red at once and says so', async () => {
  const { probes } = build({ fetchImpl: () => jsonResponse(429, { error: { code: 'insufficient_quota', message: 'quota' } }) });
  const result = await probes.openai();
  assert.equal(result.status, 'FAIL');
  assert.equal(result.critical, true);
  assert.match(result.message, /crédito/);
});

test('Claude that answers but fails real calls is yellow with the share of failures', async () => {
  const db = fakeDb({ aiUsageEvent: { groupBy: async () => [{ outcome: 'ALLOWED', _count: { _all: 6 } }, { outcome: 'ERROR', _count: { _all: 4 } }] } });
  const { probes } = build({ db, fetchImpl: () => jsonResponse(200, {}) });
  const result = await probes.claude();
  assert.equal(result.status, 'WARN');
  assert.match(result.message, /4 de 10/);
});

test('Claude is checked by reading the model with its own key, and a billing problem is red at once', async () => {
  const ok = build({ fetchImpl: () => jsonResponse(200, { id: 'claude-sonnet-5-5' }) });
  assert.equal((await ok.probes.claude()).status, 'OK');
  assert.match(ok.requests[0].url, /^https:\/\/api\.anthropic\.com\/v1\/models\//);
  assert.equal(ok.requests[0].options.headers['x-api-key'], 'sk-ant-test');
  assert.equal(ok.requests[0].options.body, undefined);
  const broke = build({ fetchImpl: () => jsonResponse(402, { type: 'error', error: { type: 'billing_error', message: 'credit' } }) });
  const result = await broke.probes.claude();
  assert.deepEqual({ status: result.status, critical: result.critical }, { status: 'FAIL', critical: true });
  assert.match(result.message, /crédito/);
  assert.equal((await build({ env: { ...baseEnv, ANTHROPIC_API_KEY: '' } }).probes.claude()).status, 'NOT_CONFIGURED');
});

test('minutes waiting for the AI provider turn Claude yellow', async () => {
  const db = fakeDb({ meetingMinute: { count: async ({ where }) => (where.status === 'PENDING_PROVIDER' ? 3 : 0) } });
  const { probes } = build({ db, fetchImpl: () => jsonResponse(200, {}) });
  const result = await probes.claude();
  assert.equal(result.status, 'WARN');
  assert.match(result.message, /3 minutas/);
});

test('a missing key is "not configured", never a failure', async () => {
  const { probes, requests } = build({ env: { ...baseEnv, OPENAI_API_KEY: '', META_SYSTEM_USER_TOKEN: '', SMTP_USER: '' } });
  assert.equal((await probes.openai()).status, 'NOT_CONFIGURED');
  assert.equal((await probes.meta()).status, 'NOT_CONFIGURED');
  assert.equal((await probes.email()).status, 'NOT_CONFIGURED');
  assert.equal(requests.length, 0);
});

test('Fireflies is asked only who the user is, and an auth error is critical', async () => {
  const ok = build({ fetchImpl: () => jsonResponse(200, { data: { user: { user_id: 'u1' } } }) });
  assert.equal((await ok.probes.fireflies()).status, 'OK');
  assert.match(ok.requests[0].options.body, /user/);
  assert.doesNotMatch(ok.requests[0].options.body, /transcript/);

  const denied = build({ fetchImpl: () => jsonResponse(200, { errors: [{ message: 'Invalid API key', extensions: { code: 'invalid_api_key' } }] }) });
  const result = await denied.probes.fireflies();
  assert.equal(result.status, 'FAIL');
  assert.equal(result.critical, true);
});

test('Meta checks the system token and warns about client accounts that ask to reconnect', async () => {
  const ok = build({ fetchImpl: () => jsonResponse(200, { id: '1', name: 'Brainstudio' }) });
  const okResult = await ok.probes.meta();
  assert.equal(okResult.status, 'OK');
  assert.doesNotMatch(ok.requests[0].url, /meta-test/, 'el token nunca va en la URL');
  assert.equal(ok.requests[0].options.headers.Authorization, 'Bearer meta-test');

  const expired = build({ fetchImpl: () => jsonResponse(400, { error: { code: 190, message: 'Session has expired' } }) });
  const expiredResult = await expired.probes.meta();
  assert.equal(expiredResult.status, 'FAIL');
  assert.equal(expiredResult.critical, true);

  const reconnect = build({ db: fakeDb({ clientSocialAccount: { count: async () => 2 } }), fetchImpl: () => jsonResponse(200, { id: '1' }) });
  const reconnectResult = await reconnect.probes.meta();
  assert.equal(reconnectResult.status, 'WARN');
  assert.match(reconnectResult.message, /2 cuentas/);
});

test('Google Calendar reads the connections: none active is red, one asking to reconnect is yellow, stale sync is yellow', async () => {
  const allDown = build({ db: fakeDb({ googleCalendarConnection: { findMany: async () => [{ email: 'a@b.c', isActive: false, lastSyncedAt: null }] } }) });
  const down = await allDown.probes['google-calendar']();
  assert.equal(down.status, 'FAIL');
  assert.equal(down.critical, true);

  const one = build({ db: fakeDb({ googleCalendarConnection: { findMany: async () => [
    { email: 'a@b.c', isActive: true, lastSyncedAt: new Date('2026-10-04T14:58:00.000Z') },
    { email: 'otra@b.c', isActive: false, lastSyncedAt: null }
  ] } }) });
  const partial = await one.probes['google-calendar']();
  assert.equal(partial.status, 'WARN');
  assert.match(partial.message, /otra@b\.c/);

  const stale = build({ db: fakeDb({ googleCalendarConnection: { findMany: async () => [{ email: 'a@b.c', isActive: true, lastSyncedAt: new Date('2026-10-04T13:00:00.000Z') }] } }) });
  assert.equal((await stale.probes['google-calendar']()).status, 'WARN');

  assert.equal((await build().probes['google-calendar']()).status, 'OK');
});

test('each bucket is checked with its own credentials and a missing bucket is critical', async () => {
  const { probes, requests } = build();
  assert.equal((await probes['storage-chat']()).status, 'OK');
  assert.equal((await probes['storage-memory']()).status, 'OK');
  assert.equal((await probes['storage-financial']()).status, 'OK');
  assert.deepEqual(requests.map((request) => request.bucket), ['chat-evidence', 'agency-memory', 'financial-evidence']);
  assert.equal(requests[2].s3.accessKeyId, 'c');

  const missing = build({ s3: { 'agency-memory': Object.assign(new Error('NotFound'), { $metadata: { httpStatusCode: 404 } }) } });
  const result = await missing.probes['storage-memory']();
  assert.equal(result.status, 'FAIL');
  assert.equal(result.critical, true);
});

test('agency memory without its own bucket is yellow, because the shared one is purged', async () => {
  const { probes } = build({ env: { ...baseEnv, BRIA_STORAGE_BUCKET: '' } });
  const result = await probes['storage-memory']();
  assert.equal(result.status, 'WARN');
  assert.match(result.message, /compartido/);
});

test('email only connects and authenticates; a rejected login is critical', async () => {
  assert.equal((await build().probes.email()).status, 'OK');
  const rejected = build({ mail: () => { throw Object.assign(new Error('Invalid login'), { code: 'EAUTH' }); } });
  const result = await rejected.probes.email();
  assert.equal(result.status, 'FAIL');
  assert.equal(result.critical, true);
});

test('push reports the registered devices and warns when most of them fail', async () => {
  const ok = await build().probes.push();
  assert.equal(ok.status, 'OK');
  assert.match(ok.message, /7 dispositivos/);
  const failing = build({ db: fakeDb({ pushSubscription: { count: async ({ where }) => (where.failureCount ? 6 : 8) } }) });
  assert.equal((await failing.probes.push()).status, 'WARN');
});

test('el vigilante externo se lee de su última corrida en GitHub: al día, detenido, sin respuesta o sin configurar', async () => {
  const env = { ...baseEnv, UPTIME_WATCHER_REPO: 'agencia/plataforma' };
  const runs = (run) => async () => jsonResponse(200, { workflow_runs: run ? [run] : [] });

  const fresh = build({ env, fetchImpl: runs({ conclusion: 'success', updated_at: '2026-10-04T14:54:00.000Z' }) });
  const ok = await fresh.probes.watcher();
  assert.equal(ok.status, 'OK');
  assert.match(ok.message, /hace 6 minutos/);
  const request = fresh.requests.find((item) => item.url?.includes('api.github.com'));
  assert.match(request.url, /repos\/agencia\/plataforma\/actions\/workflows\/uptime\.yml\/runs\?per_page=1&status=completed&event=schedule/);
  assert.equal(request.options.headers.Authorization, undefined, 'un repositorio público se lee sin llave');

  const stale = await build({ env, fetchImpl: runs({ conclusion: 'success', updated_at: '2026-10-04T13:30:00.000Z' }) }).probes.watcher();
  assert.equal(stale.status, 'WARN');
  assert.match(stale.message, /puede estar detenido/);

  const down = await build({ env, fetchImpl: runs({ conclusion: 'failure', updated_at: '2026-10-04T14:58:00.000Z' }) }).probes.watcher();
  assert.equal(down.status, 'WARN');
  assert.match(down.message, /no obtuvo respuesta desde fuera/);

  assert.equal((await build({ env, fetchImpl: runs(null) }).probes.watcher()).status, 'WARN');
  assert.equal((await build({ env, fetchImpl: async () => jsonResponse(404, {}) }).probes.watcher()).status, 'FAIL');
  assert.equal((await build().probes.watcher()).status, 'NOT_CONFIGURED');

  const priv = build({ env: { ...env, UPTIME_WATCHER_TOKEN: 'llave' }, fetchImpl: runs({ conclusion: 'success', updated_at: '2026-10-04T14:59:50.000Z' }) });
  assert.match((await priv.probes.watcher()).message, /hace un momento/);
  assert.equal(priv.requests.find((item) => item.url?.includes('api.github.com')).options.headers.Authorization, 'Bearer llave');
});

test('the TRM warns when the last published rate is old', async () => {
  assert.equal((await build().probes.trm()).status, 'OK');
  const old = build({ trm: async () => ({ rate: 3900, validFrom: '2026-09-20T00:00:00.000' }) });
  assert.equal((await old.probes.trm()).status, 'WARN');
});

test('the database is checked with a trivial query and a slow answer is yellow', async () => {
  let tick = 0;
  const { probes } = build({ clock: () => (tick += 2500) });
  const result = await probes.database();
  assert.equal(result.status, 'WARN');
  assert.match(result.message, /lent/);
});

test('a probe that throws becomes a failure with a human message, never a crash', async () => {
  const { probes } = build({ fetchImpl: () => { throw Object.assign(new Error('fetch failed'), { name: 'TypeError' }); } });
  const result = await probes.openai();
  assert.equal(result.status, 'FAIL');
  assert.equal(result.errorCode, 'NETWORK');
  assert.equal(result.critical, false);
});

test('las hojas de MIO no avisan en fin de semana ni antes de la primera lectura del día', async () => {
  const sheetsAt = (nowIso, lastIso, rows) => createServiceHealthProbes({
    env: {}, now: () => new Date(nowIso),
    db: {
      client: { findMany: async () => [{ name: 'Verona' }] },
      externalPlanSnapshot: {
        findFirst: async () => (lastIso ? { readAt: new Date(lastIso) } : null),
        findMany: async () => rows || [{ problem: null, okAt: new Date(lastIso), readAt: new Date(lastIso), client: { name: 'Verona' } }]
      }
    }
  })['google-sheets']();
  // Sábado 8:45 a. m. en Bogotá, última lectura el viernes a las 5:40 p. m.
  assert.equal((await sheetsAt('2026-11-28T13:45:00Z', '2026-11-27T22:40:00Z')).status, 'OK');
  // Lunes 8:10 a. m., todavía sin la primera lectura del día.
  assert.equal((await sheetsAt('2026-11-30T13:10:00Z', '2026-11-27T22:40:00Z')).status, 'OK');
  // Viernes 3:00 p. m. y la última lectura fue a las 9:00 a. m.: sí falta.
  assert.equal((await sheetsAt('2026-11-27T20:00:00Z', '2026-11-27T14:00:00Z')).status, 'WARN');
  // Una hoja que Google no dejó leer en la última tanda se sigue avisando.
  const failed = await sheetsAt('2026-11-28T13:45:00Z', '2026-11-27T22:40:00Z', [{ problem: 'No pudimos conectarnos con Google.', okAt: new Date('2026-11-27T20:00:00Z'), readAt: new Date('2026-11-27T22:40:00Z'), client: { name: 'Verona' } }]);
  assert.equal(failed.status, 'WARN');
  assert.match(failed.message, /Verona/);
});

// Meta marca EXPIRED el código con que se registró el número tiempo después, aunque Bria siga contestando
// (28 de noviembre de 2026). Solo NOT_VERIFIED es un aviso.
test('WhatsApp only warns about verification when Meta says NOT_VERIFIED, not when the code expired', async () => {
  const env = { ...baseEnv, META_WHATSAPP_TOKEN: 'token', META_WHATSAPP_PHONE_NUMBER_ID: '123' };
  const status = async code_verification_status => (await build({ env, fetchImpl: () => jsonResponse(200, { display_phone_number: '57 304 378 6298', quality_rating: 'GREEN', code_verification_status }) }).probes.whatsapp());
  assert.equal((await status('EXPIRED')).status, 'OK');
  assert.equal((await status('VERIFIED')).status, 'OK');
  const pending = await status('NOT_VERIFIED');
  assert.equal(pending.status, 'WARN');
  assert.match(pending.message, /\+573043786298 todavía no está verificado/);
});
