import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { receiveCommercialRequest, sanitizeAnswers, validateAnswers, resolveIntakeOwner, buildConfirmationEmail, intakeRecipients, CommercialRequestError } from '../src/services/commercialRequestService.js';
import { serializeLead, listLeads, metricsFor, isNewRequest } from '../src/services/crmService.js';
import { createCrmMemoryDb } from './fixtures/crmMemoryDb.js';
import { PRIVACY_POLICY_VERSION } from '../src/lib/commercialRequestForm.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
const NOW = new Date('2026-09-18T20:00:00Z'); // Friday afternoon in Bogotá

const complete = () => ({
  contactName: '  Catalina Rojas ', company: 'HDI Seguros', email: 'Catalina@HDI.test', phone: '+57 310 000 0001', location: 'Bogotá',
  need: 'Campaña de marca.', hasKeyDate: 'NO', startWhen: 'ASAP',
  services: ['WEB'], 'web.needs': ['LANDING'], 'web.hasSite': 'NO',
  'event.related': 'NO', 'amc.interest': 'NO', 'budget.has': 'NO',
  stage: 'PRONTO', 'decision.others': 'NO', 'proposal.when': 'ASAP', source: 'INSTAGRAM', workedBefore: 'NO', extra: 'x'.repeat(5000), evil: '<script>', 'weird key!': 'no',
  dataAuthorization: true
});

// Ley 1581 (27 de septiembre de 2026): sin la casilla marcada no se crea nada.
test('receiveCommercialRequest rejects a submission without data authorization and writes nothing', async () => {
  const db = createCrmMemoryDb({ members });
  const { dataAuthorization, ...withoutConsent } = complete();
  assert.equal(dataAuthorization, true);
  await assert.rejects(
    receiveCommercialRequest(db, { answers: { ...withoutConsent, dataAuthorization: 'true' } }, { now: NOW }),
    (error) => error instanceof CommercialRequestError && Boolean(error.details?.dataAuthorization)
  );
  assert.equal(db.state.leads.length, 0);
  assert.equal(sanitizeAnswers(complete()).dataAuthorization, true, 'the boolean survives sanitizing');
});

const members = [{ id: 'tm-francys', name: 'Francys Villa', isActive: true, userId: 'user-francys' }, { id: 'tm-old', name: 'Francys Antigua', isActive: false }, { id: 'tm-r', name: 'Rodny Chirinos', isActive: true, userId: 'user-r' }];

test('sanitizeAnswers trims, caps and drops unknown shapes', () => {
  const answers = sanitizeAnswers(complete());
  assert.equal(answers.contactName, 'Catalina Rojas');
  assert.equal(answers.extra.length, 4000);
  assert.equal('weird key!' in answers, false);
  assert.equal(answers.evil, '<script>', 'stored as text; rendering escapes it');
  assert.throws(() => sanitizeAnswers('nope'), CommercialRequestError);
});

test('validateAnswers runs every visible step server-side', () => {
  assert.deepEqual(validateAnswers(sanitizeAnswers(complete())), {});
  const missing = validateAnswers(sanitizeAnswers({ ...complete(), email: 'bad', services: [] }));
  assert.match(missing.email, /correo/);
  assert.match(missing.services, /al menos/);
});

test('resolveIntakeOwner matches the active roster by full or first name', async () => {
  const db = createCrmMemoryDb({ members });
  assert.equal((await resolveIntakeOwner(db, 'Francys')).id, 'tm-francys');
  assert.equal((await resolveIntakeOwner(db, 'francys villa')).id, 'tm-francys');
  assert.equal(await resolveIntakeOwner(db, 'Nadie'), null);
});

test('receiveCommercialRequest creates lead + request + first log entry, assigned to Francys, in one go', async () => {
  const db = createCrmMemoryDb({ members });
  const result = await receiveCommercialRequest(db, { answers: complete(), meta: { referrer: 'https://instagram.com', campaign: 'sep26', locale: 'es-CO', extra: 'ignored' } }, { now: NOW });
  assert.equal(result.reference, 'CRM-0001');
  assert.equal(result.ownerId, 'tm-francys');
  assert.equal(result.ownerUserId, 'user-francys');
  assert.equal(result.email, 'catalina@hdi.test');
  const lead = db.state.leads[0];
  assert.equal(lead.stage, 'POR_GESTIONAR');
  assert.equal(lead.origin, 'INSTAGRAM', 'quien nos conoció por Instagram es un lead de Instagram (reunión del 4 de noviembre de 2026)');
  assert.equal(lead.priority, 'ALTA');
  assert.equal(lead.companyKey, 'hdi seguros');
  assert.equal(lead.enteredAtEstimated, false);
  assert.equal(lead.nextFollowUpAt.toISOString(), '2026-09-21T00:00:00.000Z', 'Monday after a Friday submission');
  const request = db.state.requests[0];
  assert.equal(request.leadId, lead.id);
  assert.deepEqual(request.services, ['WEB']);
  assert.deepEqual(request.suggestedItems.map(item => item.name), ['Landing page']);
  assert.deepEqual(request.meta, {
    referrer: 'https://instagram.com', campaign: 'sep26', source: null, locale: 'es-CO',
    dataAuthorization: { granted: true, grantedAt: NOW.toISOString(), policyVersion: PRIVACY_POLICY_VERSION }
  });
  assert.equal(db.state.activities.length, 1);
  assert.match(db.state.activities[0].note, /Solicitud recibida por el formulario comercial/);
  assert.equal(db.state.activities[0].authorId, null);

  const serialized = serializeLead(await db.crmLead.findUnique({ where: { id: lead.id } }), NOW);
  assert.equal(serialized.hasRequest, true);
  assert.equal(serialized.request.answers.company, 'HDI Seguros');
  assert.deepEqual(serialized.quotations, []);
  assert.equal(serialized.trafficLight.value, 'AMARILLO');
});

test('a fresh request never sinks in the list, can be filtered, and the dashboard counts it', async () => {
  const db = createCrmMemoryDb({ members, leads: [
    { id: 'old-overdue', stage: 'PROPUESTA_ENVIADA', origin: 'LINKEDIN', priority: 'ALTA', enteredAt: new Date('2026-08-01T15:00:00Z'), lastActivityAt: new Date('2026-09-10T15:00:00Z'), nextFollowUpAt: new Date('2026-09-10T00:00:00Z') }
  ] });
  await receiveCommercialRequest(db, { answers: complete() }, { now: NOW });
  const { items } = await listLeads(db, {}, NOW);
  assert.equal(items[0].hasRequest, true, 'the new request comes before an overdue lead');
  assert.equal(isNewRequest(items[0]), true);
  assert.equal(items[1].id, 'old-overdue');
  assert.equal((await listLeads(db, { request: 'NUEVAS' }, NOW)).items.length, 1);
  assert.equal((await listLeads(db, { request: 'FORMULARIO' }, NOW)).items.length, 1);
  const metrics = await metricsFor(db, {}, NOW);
  assert.equal(metrics.newRequests, 1);
  assert.equal(metrics.recentRequests[0].company, 'HDI Seguros');
  assert.deepEqual(metrics.recentRequests[0].request.services, ['WEB']);
  assert.equal(metrics.recentRequests[0].activities, undefined);

  // A referred prospect who used the form: origin REFERIDO, yet the "Formulario web" origin filter still finds it.
  await receiveCommercialRequest(db, { answers: { ...complete(), company: 'Prueba', source: 'REFERIDO' } }, { now: NOW });
  const byOrigin = (await listLeads(db, { origin: 'FORMULARIO' }, NOW)).items;
  assert.deepEqual(byOrigin.map(lead => [lead.company, lead.origin]).sort(), [['HDI Seguros', 'INSTAGRAM'], ['Prueba', 'REFERIDO']]);
  assert.equal((await listLeads(db, { origin: 'LINKEDIN' }, NOW)).items.length, 1, 'other origin filters are untouched');
});

test('invalid submissions are rejected with field details and nothing is written; honeypot is swallowed', async () => {
  const db = createCrmMemoryDb({ members });
  await assert.rejects(receiveCommercialRequest(db, { answers: { ...complete(), phone: '12' } }, { now: NOW }), error => error instanceof CommercialRequestError && /dígitos/.test(error.details.phone));
  assert.equal(db.state.leads.length, 0);
  const bot = await receiveCommercialRequest(db, { answers: complete(), website_confirm: 'http://spam' }, { now: NOW });
  assert.equal(bot.ignored, true);
  assert.equal(db.state.leads.length, 0);
});

test('without a matching owner the lead is still created, unassigned', async () => {
  const db = createCrmMemoryDb({ members: [] });
  const result = await receiveCommercialRequest(db, { answers: complete() }, { now: NOW });
  assert.equal(result.ownerId, null);
  assert.equal(db.state.leads[0].ownerId, null);
});

test('the in-app notice goes to the owner and to every active admin, without duplicates', async () => {
  const db = createCrmMemoryDb({ users: [
    { id: 'user-francys', role: 'EDITOR', isActive: true },
    { id: 'user-rodny', role: 'ADMIN', isActive: true },
    { id: 'user-old-admin', role: 'ADMIN', isActive: false },
    { id: 'user-gone', role: 'ADMIN', isActive: true, teamMemberActive: false }
  ] });
  assert.deepEqual(await intakeRecipients(db, 'user-francys'), ['user-francys', 'user-rodny']);
  assert.deepEqual(await intakeRecipients(db, 'user-rodny'), ['user-rodny']);
  assert.deepEqual(await intakeRecipients(db, null), ['user-rodny']);
  assert.deepEqual(await intakeRecipients({}, 'x'), ['x'], 'a client without users still notifies the owner');
});

test('confirmation email is plain, mentions the reference and never needs SMTP to build', () => {
  const email = buildConfirmationEmail({ contactName: 'Catalina', reference: 'CRM-0172' });
  assert.match(email.subject, /Brain Studio/);
  assert.match(email.text, /CRM-0172/);
});

test('the public route, the page route and the schema are wired', async () => {
  const routes = await read('src/routes/index.js');
  const publicBlock = routes.slice(routes.indexOf('// --- Public Routes'), routes.indexOf('// --- Protected Routes'));
  assert.match(publicBlock, /router\.post\('\/public\/commercial-request'/);
  const app = await read('src/App.jsx');
  assert.match(app, /path="\/solicitud" element=\{<PublicModule module="crm"><CommercialRequestPage \/><\/PublicModule>\}/);
  const schema = await read('prisma/schema.prisma');
  assert.match(schema, /model CrmRequest \{/);
  assert.match(schema, /lead_id\s+String\?/);
  const server = await read('server.js');
  assert.match(server, /app\.use\('\/api\/public', publicRateLimiter\)/);
});

test('una agencia exige su aviso vigente antes de crear datos y conserva el consentimiento que mostró', async () => {
  const db = createCrmMemoryDb({ members });
  const env = { AGENCY_NAME: 'Faro' };
  const payload = { answers: complete(), policyVersion: '2026-11' };
  const receive = data => receiveCommercialRequest(db, data, { env, now: NOW });
  await assert.rejects(receive(payload), { statusCode: 503 });
  Object.assign(env, {
    AGENCY_PRIVACY_CONTROLLER: 'Servicios Faro SL',
    AGENCY_PRIVACY_POLICY_URL: 'https://faro.example/privacidad',
    AGENCY_PRIVACY_POLICY_VERSION: payload.policyVersion
  });
  await assert.rejects(receive({ ...payload, policyVersion: 'anterior' }), { statusCode: 409 });
  await assert.rejects(receive({ answers: payload.answers }), { statusCode: 409 });
  await assert.rejects(receive({ ...payload, answers: { ...payload.answers, dataAuthorization: false } }), { statusCode: 400 });
  assert.equal(db.state.leads.length, 0);
  assert.equal(db.state.activities.length, 0);
  assert.equal(db.state.requests.length, 0);
  const accepted = await receive({ ...payload, meta: { dataAuthorization: { controller: 'Falso' } } });
  assert.equal(accepted.ownerId, null);
  const saved = db.state.requests[0].meta.dataAuthorization;
  assert.equal(saved.policyVersion, payload.policyVersion);
  assert.equal(saved.controller, env.AGENCY_PRIVACY_CONTROLLER);
  assert.equal(saved.policyUrl, env.AGENCY_PRIVACY_POLICY_URL);
  assert.match(saved.consentText, /Autorizo a Servicios Faro SL/);
  assert.equal(saved.grantedAt, NOW.toISOString());
});

test('la confirmación de la agencia es local y los efectos heredados siguen disponibles en el operador', async () => {
  const { createCommercialRequestReceiver } = await import('../src/controllers/commercialRequestController.js');
  const { commercialRequestConfig } = await import('../src/config/commercialRequestPrivacy.js');
  const policyEnv = {
    AGENCY_NAME: 'Ejemplo', AGENCY_PRIVACY_CONTROLLER: 'Agencia Ejemplo',
    AGENCY_PRIVACY_POLICY_URL: 'https://ejemplo.test/datos', AGENCY_PRIVACY_POLICY_VERSION: '1'
  };
  for (const env of [policyEnv, {}]) {
    const external = Boolean(env.AGENCY_NAME);
    const db = createCrmMemoryDb({ members, users: [{ id: 'admin-propio', role: 'ADMIN', isActive: true }] });
    const calls = { ai: 0, mail: 0, local: 0 };
    const receive = createCommercialRequestReceiver({
      db, env,
      notify: async (_notice, options) => {
        assert.equal(Boolean(options.pushSender), external);
        calls.local++;
      },
      createDraft: async () => { calls.ai++; return { created: false }; },
      sendConfirmation: async () => { calls.mail++; }
    });
    const res = { status(value) { this.code = value; return this; }, json(value) { this.body = value; return this; } };
    await receive({ body: { answers: complete(), policyVersion: commercialRequestConfig(env).policy?.version } }, res);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(res.code, 201);
    assert.ok(res.body.reference);
    assert.equal(calls.local, external ? 1 : 2);
    assert.equal(calls.ai, external ? 0 : 1);
    assert.equal(calls.mail, external ? 0 : 1);
  }
});

test('el aviso dedicado requiere responsable, HTTPS sin credenciales y versión explícita', async () => {
  const { commercialRequestConfig } = await import('../src/config/commercialRequestPrivacy.js');
  const env = { AGENCY_DISTRIBUTION: 'true', AGENCY_PRIVACY_CONTROLLER: 'Agencia',
    AGENCY_PRIVACY_POLICY_URL: 'https://example.test/privacidad', AGENCY_PRIVACY_POLICY_VERSION: '1' };
  assert.equal(commercialRequestConfig(env).available, true);
  for (const field of ['AGENCY_PRIVACY_CONTROLLER', 'AGENCY_PRIVACY_POLICY_URL', 'AGENCY_PRIVACY_POLICY_VERSION']) {
    assert.deepEqual(commercialRequestConfig({ ...env, [field]: '' }), { available: false });
  }
  for (const url of ['/privacidad', 'https:example.test', 'http://example.test/privacidad', 'javascript:prompt(1)', 'https://user:pass@example.test/']) {
    assert.deepEqual(commercialRequestConfig({ ...env, AGENCY_PRIVACY_POLICY_URL: url }), { available: false });
  }
  assert.deepEqual(commercialRequestConfig({}), { available: true, policy: null });
});
