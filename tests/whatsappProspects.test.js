import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  parseReferral, originDetailFor, phoneKey, leadPhone, welcomeText, shouldWelcome, shouldNotify, inboundTextFor,
  canReplyFreely, cleanReply, nextStatus, parseStatuses, PROSPECT_TEXT_MAX,
  consentAnswer, CONSENT_ACCEPT_ID, CONSENT_DECLINE_ID, CONSENT_THANKS_TEXT, CONSENT_DECLINED_TEXT
} from '../src/lib/whatsappProspects.js';
import { PRIVACY_POLICY_VERSION } from '../src/lib/privacyPolicy.js';
import { parseInboundMessages } from '../src/lib/whatsappBridge.js';
import { createWhatsAppProspectService } from '../src/services/whatsappProspectService.js';
import { createWhatsAppBridgeService } from '../src/services/whatsappBridgeService.js';

// Prospectos por WhatsApp (Rodny, 26 de noviembre de 2026): quien escribe al número de la agencia sin ser del equipo
// entra solo al CRM con su origen, su anuncio y su responsable, y su conversación queda en la ficha.

const AT = new Date('2026-11-26T15:00:00Z');
const HOUR = 60 * 60 * 1000;

test('el anuncio de Meta se guarda recortado y solo con enlaces https', () => {
  const referral = parseReferral({ source_type: 'ad', source_id: '120210000000', source_url: 'https://fb.me/abc', headline: 'Branding para tu marca', body: 'Escríbenos', ctwa_clid: 'ARAk', extra: 'x' });
  assert.deepEqual(referral, { sourceType: 'ad', sourceId: '120210000000', sourceUrl: 'https://fb.me/abc', headline: 'Branding para tu marca', body: 'Escríbenos', ctwaClid: 'ARAk' });
  assert.equal(parseReferral({ source_url: 'javascript:alert(1)' }), null);
  assert.equal(parseReferral(null), null);
  assert.equal(originDetailFor(referral), 'Anuncio: Branding para tu marca');
  assert.equal(originDetailFor({ sourceType: 'post', sourceId: '99' }), 'Publicación: id 99');
  assert.equal(originDetailFor(null), 'Escribió directo al WhatsApp');
});

test('el aviso de Meta deja pasar el anuncio crudo hasta el prospecto', () => {
  const [message] = parseInboundMessages({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '1' }, contacts: [{ profile: { name: 'Ana' }, wa_id: '573001234567' }], messages: [{ from: '573001234567', id: 'wamid.a', timestamp: '1', type: 'text', text: { body: 'Hola, vi su anuncio' }, referral: { source_type: 'ad', headline: 'Branding' } }] } }] }]
  });
  assert.deepEqual(message.referral, { source_type: 'ad', headline: 'Branding' });
});

test('la misma persona se reconoce por los últimos 10 dígitos, escriba su número como lo escriba', () => {
  assert.equal(phoneKey('573001234567'), '3001234567');
  assert.equal(phoneKey('+57 300 123 4567'), '3001234567');
  assert.equal(phoneKey('CO.13491208655302741918'), null);
  assert.equal(leadPhone('573001234567'), '+57 300 123 4567');
  assert.equal(leadPhone('15551234567'), '+15551234567');
  assert.equal(leadPhone(null), null);
});

test('la bienvenida saluda por el nombre, promete una persona y enlaza la política de datos', () => {
  const text = welcomeText({ name: 'Camila Pérez', privacyUrl: 'https://labs.brainstudioagencia.com/privacidad' });
  assert.match(text, /^¡Hola, Camila!/);
  assert.match(text, /una persona te responde/);
  assert.match(text, /https:\/\/labs\.brainstudioagencia\.com\/privacidad/);
  assert.match(welcomeText({}), /^¡Hola!/);
  assert.equal(shouldWelcome({ welcomedAt: null }, AT), true);
  assert.equal(shouldWelcome({ welcomedAt: new Date(AT.getTime() - 2 * HOUR) }, AT), false);
  assert.equal(shouldWelcome({ welcomedAt: new Date(AT.getTime() - 31 * 24 * HOUR) }, AT), true);
});

test('se avisa en cada lead nuevo y cuando la persona vuelve tras un silencio largo', () => {
  assert.equal(shouldNotify({ createdLead: true, previousInboundAt: new Date(AT.getTime() - HOUR) }, AT), true);
  assert.equal(shouldNotify({ createdLead: false, previousInboundAt: new Date(AT.getTime() - HOUR) }, AT), false);
  assert.equal(shouldNotify({ createdLead: false, previousInboundAt: new Date(AT.getTime() - 13 * HOUR) }, AT), true);
});

test('un archivo sin texto queda dicho en palabras', () => {
  assert.equal(inboundTextFor({ type: 'text', text: 'Hola' }), 'Hola');
  assert.equal(inboundTextFor({ type: 'image', text: 'Mi logo', media: { kind: 'image' } }), '[Foto] Mi logo');
  assert.equal(inboundTextFor({ type: 'audio', media: { kind: 'audio' } }), '[Nota de voz]');
  assert.equal(inboundTextFor({ type: 'location' }), '[Ubicación]');
});

test('una nota de voz escuchada se guarda con lo que dijo; una que no se pudo escuchar queda marcada', () => {
  assert.equal(inboundTextFor({ type: 'audio', media: { kind: 'audio', transcript: 'Quiero cotizar un logo' } }), '[Nota de voz] Quiero cotizar un logo');
  assert.equal(inboundTextFor({ type: 'audio', text: 'Mira', medias: [{ kind: 'image' }, { kind: 'audio', transcript: 'Es para mi café' }] }), '[Foto] Mira\n[Nota de voz] Es para mi café');
  assert.equal(inboundTextFor({ type: 'audio', media: { kind: 'audio', unheard: true } }), '[Nota de voz que no se pudo escuchar]');
});

test('varios mensajes largos seguidos, que el puente junta en uno, se guardan completos', () => {
  const batch = `${'a'.repeat(3000)}\n${'b'.repeat(3000)}`;
  assert.equal(inboundTextFor({ type: 'text', text: batch }), batch);
});

test('el equipo escribe libre solo dentro de las 24 horas y con un texto válido', () => {
  assert.equal(canReplyFreely({ lastInboundAt: new Date(AT.getTime() - 2 * HOUR) }, AT), true);
  assert.equal(canReplyFreely({ lastInboundAt: new Date(AT.getTime() - 25 * HOUR) }, AT), false);
  assert.equal(canReplyFreely({ lastInboundAt: null }, AT), false);
  assert.deepEqual(cleanReply('  Hola Ana  '), { text: 'Hola Ana' });
  assert.ok(cleanReply('   ').error);
  assert.ok(cleanReply('x'.repeat(PROSPECT_TEXT_MAX + 1)).error);
});

test('un estado de entrega viejo nunca pisa uno nuevo', () => {
  assert.equal(nextStatus(null, 'sent'), 'SENT');
  assert.equal(nextStatus('SENT', 'delivered'), 'DELIVERED');
  assert.equal(nextStatus('READ', 'delivered'), 'READ');
  assert.equal(nextStatus('DELIVERED', 'failed'), 'FAILED');
  assert.equal(nextStatus('SENT', 'raro'), 'SENT');
  const statuses = parseStatuses({ entry: [{ changes: [
    { field: 'messages', value: { metadata: { phone_number_id: '1' }, statuses: [{ id: 'wamid.x', status: 'read', timestamp: '1764169200' }] } },
    { field: 'messages', value: { metadata: { phone_number_id: '2' }, statuses: [{ id: 'wamid.y', status: 'read' }] } }
  ] }] }, '1');
  assert.deepEqual(statuses.map((row) => [row.messageId, row.status]), [['wamid.x', 'READ']]);
});

// Una base en memoria con lo que el servicio usa de Prisma.
const fakeDb = ({ leads = [], members = [{ id: 'tm-francys', name: 'Francys', userId: 'u-francys', isActive: true }] } = {}) => {
  const tables = { contacts: [], leads: [...leads], activities: [], messages: [] };
  let consecutive = 100;
  const pick = (rows, where = {}) => rows.filter((row) => Object.entries(where).every(([key, value]) => {
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if ('notIn' in value) return !value.notIn.includes(row[key]);
      if ('contains' in value) return String(row[key] || '').includes(value.contains);
      if ('not' in value) return row[key] !== value.not && row[key] !== undefined;
    }
    return row[key] === value;
  }));
  const model = (rows, { unique = [] } = {}) => ({
    async findUnique({ where }) { return pick(rows, where)[0] || null; },
    async findFirst({ where }) { return pick(rows, where).sort((a, b) => (b.lastInboundAt || 0) - (a.lastInboundAt || 0))[0] || null; },
    async findMany({ where = {}, orderBy, take } = {}) {
      let out = pick(rows, where);
      if (orderBy?.occurredAt) out = out.sort((a, b) => (orderBy.occurredAt === 'desc' ? b.occurredAt - a.occurredAt : a.occurredAt - b.occurredAt));
      return take ? out.slice(0, take) : out;
    },
    async create({ data }) {
      for (const key of unique) if (data[key] && rows.some((row) => row[key] === data[key])) throw Object.assign(new Error('duplicado'), { code: 'P2002' });
      const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data };
      rows.push(row); return row;
    },
    async update({ where, data }) { const row = pick(rows, where)[0]; Object.assign(row, data); return row; },
    async delete({ where }) { const row = pick(rows, where)[0]; rows.splice(rows.indexOf(row), 1); return row; },
    async deleteMany({ where }) { const gone = pick(rows, where); for (const row of gone) rows.splice(rows.indexOf(row), 1); return { count: gone.length }; },
    async count({ where }) { return pick(rows, where).length; }
  });
  const db = {
    tables,
    crmWhatsAppContact: model(tables.contacts, { unique: ['waId'] }),
    crmWhatsAppMessage: model(tables.messages, { unique: ['metaMessageId'] }),
    crmActivity: model(tables.activities),
    crmLead: { ...model(tables.leads), async create({ data }) { const row = { id: crypto.randomUUID(), consecutive: consecutive += 1, archivedAt: null, ...data }; tables.leads.push(row); return row; } },
    teamMember: { async findUnique({ where }) { return members.find((member) => member.id === where.id) || null; }, async findMany() { return members; } },
    user: { async findUnique({ where }) { return { id: where.id, name: 'Francys Pérez' }; }, async findMany() { return [{ id: 'u-admin' }]; } },
    async $transaction(work) { return work(db); }
  };
  return db;
};

const prospectMessage = (overrides = {}) => ({ messageId: 'wamid.1', from: 'CO.111222333', phone: '573001234567', profileName: 'Ana Gómez', type: 'text', text: 'Hola, quiero cotizar branding', ...overrides });

const buildService = (db, extra = {}) => {
  const notices = [];
  const service = createWhatsAppProspectService({
    db, env: { APP_URL: 'https://labs.brainstudioagencia.com' }, now: () => AT,
    notify: async (notice) => { notices.push(notice); return notice; },
    logger: { warn() {}, error() {}, info() {} },
    ...extra
  });
  return { service, notices };
};

test('el primer mensaje crea la oportunidad con origen, anuncio, responsable y seguimiento de hoy', async () => {
  const db = fakeDb();
  const { service, notices } = buildService(db);
  const sent = [];
  const result = await service.receive(prospectMessage({ referral: { source_type: 'ad', headline: 'Branding 360' } }), { send: async (text, options) => { sent.push(text); sent.options = options; return 'wamid.out1'; } });
  assert.equal(result.outcome, 'prospect-new');
  const [lead] = db.tables.leads;
  assert.equal(lead.origin, 'WHATSAPP');
  assert.equal(lead.originDetail, 'Anuncio: Branding 360');
  assert.equal(lead.contactName, 'Ana Gómez');
  assert.equal(lead.phone, '+57 300 123 4567');
  assert.equal(lead.stage, 'POR_GESTIONAR');
  assert.equal(lead.ownerId, 'tm-francys');
  assert.equal(lead.nextFollowUpAt.toISOString(), '2026-11-26T00:00:00.000Z');
  assert.match(db.tables.activities[0].note, /Llegó por WhatsApp\. Anuncio: Branding 360\./);
  assert.deepEqual(db.tables.messages.map((row) => [row.direction, row.author]), [['IN', 'CONTACT'], ['OUT', 'BRIA']]);
  assert.equal(db.tables.messages[0].referral.headline, 'Branding 360');
  assert.equal(sent.length, 1);
  assert.match(sent[0], /¡Hola, Ana!/);
  assert.match(sent[0], /¿Nos autorizas\?/);
  assert.match(sent[0], /https:\/\/labs\.brainstudioagencia\.com\/privacidad/);
  assert.deepEqual(sent.options.buttons.map((button) => button.label), ['Acepto', 'No acepto']);
  assert.equal(db.tables.contacts[0].dataAuthorizedAt ?? null, null);
  assert.equal(db.tables.contacts[0].createdLeadId, lead.id);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(notices.map((notice) => notice.userId).sort(), ['u-admin', 'u-francys']);
  assert.match(notices[0].message, /Nuevo lead por WhatsApp: Ana Gómez \(.+\)\. Anuncio: Branding 360/);
  assert.equal(notices[0].url, `/crm/oportunidades/${lead.id}`);
});

test('los mensajes siguientes van a la misma oportunidad, sin otra bienvenida ni otro aviso', async () => {
  const db = fakeDb();
  const { service, notices } = buildService(db);
  const send = async () => 'wamid.out';
  await service.receive(prospectMessage(), { send: async () => 'wamid.w' });
  const second = await service.receive(prospectMessage({ messageId: 'wamid.2', text: '¿Cuánto cuesta?' }), { send });
  assert.equal(second.outcome, 'prospect-message');
  assert.equal(db.tables.leads.length, 1);
  assert.equal(db.tables.messages.filter((row) => row.author === 'BRIA').length, 1);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(notices.length, 2);
});

test('«Acepto» guarda la prueba de la autorización (fecha y versión de la política) y da las gracias', async () => {
  const db = fakeDb();
  const { service } = buildService(db);
  await service.receive(prospectMessage(), { send: async () => 'wamid.w' });
  const sent = [];
  await service.receive(prospectMessage({ messageId: 'wamid.2', type: 'interactive', text: 'Acepto', replyId: CONSENT_ACCEPT_ID }), { send: async (text) => { sent.push(text); return 'wamid.t'; } });
  const [contact] = db.tables.contacts;
  assert.equal(contact.dataAuthorizedAt.toISOString(), AT.toISOString());
  assert.equal(contact.dataAuthorizationVersion, PRIVACY_POLICY_VERSION);
  assert.ok(db.tables.activities.some((row) => /Autorizó por WhatsApp el tratamiento de sus datos \(política /.test(row.note)));
  assert.deepEqual(sent, [CONSENT_THANKS_TEXT]);
  const view = await service.conversationForLead(db.tables.leads[0].id);
  assert.equal(view.contacts[0].authorizationPending, false);
  // Ya autorizado, escribir «acepto» otra vez no repite nada.
  const again = [];
  await service.receive(prospectMessage({ messageId: 'wamid.3', text: 'acepto' }), { send: async (text) => { again.push(text); return null; } });
  assert.deepEqual(again, []);
});

test('«No acepto» borra la conversación y retira la oportunidad que creó su mensaje', async () => {
  const db = fakeDb();
  const { service } = buildService(db);
  await service.receive(prospectMessage(), { send: async () => 'wamid.w' });
  const sent = [];
  const result = await service.receive(prospectMessage({ messageId: 'wamid.2', type: 'interactive', text: 'No acepto', replyId: CONSENT_DECLINE_ID }), { send: async (text) => { sent.push(text); return null; } });
  assert.equal(result.outcome, 'prospect-declined');
  assert.equal(db.tables.contacts.length, 0);
  assert.equal(db.tables.messages.length, 0);
  const [lead] = db.tables.leads;
  assert.equal(lead.phone, null);
  assert.equal(lead.contactName, 'Datos retirados por su titular');
  assert.equal(lead.stage, 'DESCARTADO');
  assert.ok(lead.archivedAt);
  assert.deepEqual(sent, [CONSENT_DECLINED_TEXT]);
});

test('«No acepto» en una oportunidad que el equipo ya gestionó borra la conversación, deja nota y avisa', async () => {
  const db = fakeDb({ leads: [{ id: 'lead-old', consecutive: 7, phone: '+57 300 123 4567', stage: 'CONTACTADO', archivedAt: null, contactName: 'Ana', enteredAt: AT, ownerId: 'tm-francys' }] });
  const { service, notices } = buildService(db);
  await service.receive(prospectMessage(), { send: async () => 'wamid.w' });
  await service.receive(prospectMessage({ messageId: 'wamid.2', text: 'No acepto' }), { send: async () => null });
  assert.equal(db.tables.contacts.length, 0);
  assert.equal(db.tables.messages.length, 0);
  const [lead] = db.tables.leads;
  assert.equal(lead.phone, '+57 300 123 4567');
  assert.ok(db.tables.activities.some((row) => /No autorizó por WhatsApp/.test(row.note)));
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(notices.some((notice) => /no autorizó el tratamiento de sus datos/.test(notice.message)));
});

test('la autorización se entiende por botón o escrita tal cual, no dentro de otra frase', () => {
  assert.equal(consentAnswer({ replyId: CONSENT_ACCEPT_ID }), 'ACCEPT');
  assert.equal(consentAnswer({ replyId: CONSENT_DECLINE_ID }), 'DECLINE');
  assert.equal(consentAnswer({ text: 'Sí, acepto.' }), 'ACCEPT');
  assert.equal(consentAnswer({ text: 'No acepto' }), 'DECLINE');
  assert.equal(consentAnswer({ text: '¿acepto el precio?' }), null);
  assert.equal(consentAnswer({ text: 'Acepto la propuesta si incluye video' }), null);
});

test('si ya había una oportunidad abierta con ese número, el mensaje se suma a ella', async () => {
  const db = fakeDb({ leads: [{ id: 'lead-old', consecutive: 7, phone: '+57 300 123 4567', stage: 'CONTACTADO', archivedAt: null, contactName: 'Ana', enteredAt: AT }] });
  const { service } = buildService(db);
  const result = await service.receive(prospectMessage(), { send: async () => null });
  assert.equal(result.leadId, 'lead-old');
  assert.equal(db.tables.leads.length, 1);
});

test('una oportunidad ganada o descartada no se reabre: el mensaje nuevo crea otra', async () => {
  const db = fakeDb({ leads: [{ id: 'lead-won', consecutive: 7, phone: '+57 300 123 4567', stage: 'GANADO', archivedAt: null, contactName: 'Ana', enteredAt: AT }] });
  const { service } = buildService(db);
  const result = await service.receive(prospectMessage(), { send: async () => null });
  assert.notEqual(result.leadId, 'lead-won');
  assert.equal(db.tables.leads.length, 2);
});

test('una bienvenida que no sale no impide registrar el lead', async () => {
  const db = fakeDb();
  const { service } = buildService(db);
  const result = await service.receive(prospectMessage(), { send: async () => { throw new Error('Meta caída'); } });
  assert.equal(result.outcome, 'prospect-new');
  assert.equal(db.tables.messages.length, 1);
  assert.equal(db.tables.contacts[0].welcomedAt, undefined);
});

test('el equipo responde desde la ficha dentro de las 24 horas y queda como gestión de WhatsApp', async () => {
  const db = fakeDb();
  const logged = [];
  const { service } = buildService(db, { logActivity: async (_db, leadId, payload) => { logged.push({ leadId, payload }); return { lead: { id: leadId } }; } });
  const { leadId } = await service.receive(prospectMessage(), { send: async () => null });
  const outbox = [];
  const result = await service.reply(leadId, { text: '  Hola Ana, te llamo en 10 minutos.  ' }, { userId: 'u-francys' }, { sendMessage: async (to, text) => { outbox.push({ to, text }); return 'wamid.team'; } });
  assert.deepEqual(outbox, [{ to: '573001234567', text: 'Hola Ana, te llamo en 10 minutos.' }]);
  assert.equal(result.message.author, 'TEAM');
  assert.equal(result.message.authorName, 'Francys Pérez');
  assert.equal(result.message.status, 'SENT');
  assert.equal(logged[0].payload.type, 'WHATSAPP');
  const conversation = await service.conversationForLead(leadId);
  assert.deepEqual(conversation.messages.map((row) => row.author).sort(), ['BRIA', 'CONTACT', 'TEAM']);
  assert.equal(conversation.contacts[0].canReply, true);
  assert.equal(conversation.contacts[0].phone, '+57 300 123 4567');
});

test('pasadas las 24 horas no se deja escribir libre y lo dice', async () => {
  const db = fakeDb();
  const { service } = buildService(db);
  const { leadId } = await service.receive(prospectMessage(), { send: async () => null });
  db.tables.contacts[0].lastInboundAt = new Date(AT.getTime() - 30 * HOUR);
  await assert.rejects(service.reply(leadId, { text: 'Hola' }, { userId: 'u-francys' }, { sendMessage: async () => 'x' }), (error) => error.statusCode === 409 && /plantilla aprobada/.test(error.message));
  await assert.rejects(service.reply(leadId, { text: '   ' }, {}, { sendMessage: async () => 'x' }), (error) => error.statusCode === 400);
});

test('los estados de Meta avanzan los mensajes que salieron', async () => {
  const db = fakeDb();
  const { service } = buildService(db);
  await service.receive(prospectMessage(), { send: async () => 'wamid.welcome' });
  await service.recordStatuses([{ messageId: 'wamid.welcome', status: 'DELIVERED' }, { messageId: 'wamid.welcome', status: 'READ' }, { messageId: 'wamid.welcome', status: 'DELIVERED' }]);
  assert.equal(db.tables.messages.find((row) => row.metaMessageId === 'wamid.welcome').status, 'READ');
});

// El puente: quien no está vinculado pasa al CRM en vez de recibir «este número es solo para el equipo».
const bridgeFor = ({ prospects, env = {} }) => {
  const sent = [];
  const repository = {
    async linkByWaId() { return null; }, async rememberInbound() { return true; }, async consumeCode() { return { ok: false, reason: 'unknown' }; },
    async unknownRepliesSince() { return 0; }, async rememberUnknownReply() {}
  };
  const service = createWhatsAppBridgeService({
    repository, conversations: () => ({}), prospects: () => prospects,
    env: { META_APP_SECRET: 's', META_WHATSAPP_TOKEN: 't', META_WHATSAPP_PHONE_NUMBER_ID: '1', ...env },
    fetchImpl: async (_url, options) => { sent.push(JSON.parse(options.body)); return { ok: true, json: async () => ({ messages: [{ id: `wamid.out${sent.length}` }] }) }; },
    logger: { info() {}, warn() {}, error() {} }
  });
  return { service, sent };
};

test('el puente manda al CRM a quien no es del equipo y le responde con el identificador de Meta', async () => {
  const calls = [];
  const prospects = { async receive(message, { send }) { calls.push(message); return { outcome: 'prospect-new', welcomeId: await send('Hola') }; } };
  const { service, sent } = bridgeFor({ prospects });
  const result = await service.processMessage(prospectMessage());
  assert.equal(result.outcome, 'prospect-new');
  assert.equal(result.welcomeId, 'wamid.out1');
  assert.equal(calls[0].from, 'CO.111222333');
  assert.equal(sent[0].to, '573001234567');
});

test('la bienvenida sale con los botones Acepto y No acepto', async () => {
  const prospects = { async receive(message, { send }) { return { outcome: 'prospect-new', welcomeId: await send('Hola. ¿Nos autorizas?', { buttons: [{ id: CONSENT_ACCEPT_ID, label: 'Acepto' }, { id: CONSENT_DECLINE_ID, label: 'No acepto' }] }) }; } };
  const { service, sent } = bridgeFor({ prospects });
  const result = await service.processMessage(prospectMessage());
  assert.equal(result.welcomeId, 'wamid.out1');
  assert.equal(sent[0].type, 'interactive');
  assert.deepEqual(sent[0].interactive.action.buttons.map((button) => [button.reply.id, button.reply.title]), [[CONSENT_ACCEPT_ID, 'Acepto'], [CONSENT_DECLINE_ID, 'No acepto']]);
});

test('con WHATSAPP_PROSPECTS=off vuelve el aviso de «solo para el equipo»', async () => {
  const prospects = { async receive() { throw new Error('no debería llamarse'); } };
  const { service } = bridgeFor({ prospects, env: { WHATSAPP_PROSPECTS: 'off' } });
  assert.equal((await service.processMessage(prospectMessage())).outcome, 'unknown');
});

test('un código de vínculo sigue funcionando para el equipo aunque haya prospectos', async () => {
  const prospects = { async receive() { throw new Error('no debería llamarse'); } };
  const { service } = bridgeFor({ prospects });
  const result = await service.processMessage(prospectMessage({ text: '123456' }));
  assert.equal(result.outcome, 'invalid-code');
});

test('la ficha lee la conversación y responde por las rutas del CRM, con los errores en palabras', async () => {
  const express = (await import('express')).default;
  const { once } = await import('node:events');
  const { createCrmRouter } = await import('../src/routes/api/crm.js');
  const replies = [];
  const prospects = {
    async conversationForLead(id) { if (id !== 'L1') throw Object.assign(new Error('Oportunidad no encontrada.'), { statusCode: 404 }); return { contacts: [], messages: [] }; },
    async reply(id, payload, actor, { sendMessage }) {
      if (!payload.text) throw Object.assign(new Error('Escribe el mensaje antes de enviarlo.'), { statusCode: 400 });
      replies.push({ id, actor: actor.userId, metaId: await sendMessage('573001234567', payload.text) });
      return { message: { id: 'm1' } };
    }
  };
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = { userId: 'u1' }; next(); });
  app.use('/api/crm', createCrmRouter({ service: {}, drafts: {}, db: {}, whatsapp: { prospects: async () => prospects, sendMessage: async () => async () => 'wamid.r' } }));
  const server = app.listen(0);
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api/crm/leads`;
  try {
    assert.equal((await fetch(`${base}/L1/whatsapp`)).status, 200);
    assert.equal((await fetch(`${base}/nope/whatsapp`)).status, 404);
    const bad = await fetch(`${base}/L1/whatsapp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    assert.equal(bad.status, 400);
    assert.equal((await bad.json()).error, 'Escribe el mensaje antes de enviarlo.');
    const ok = await fetch(`${base}/L1/whatsapp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'Hola' }) });
    assert.equal(ok.status, 201);
    assert.deepEqual(replies, [{ id: 'L1', actor: 'u1', metaId: 'wamid.r' }]);
  } finally { server.close(); }
});

// Instagram y Messenger (4 de diciembre de 2026): el mismo motor, con la persona reconocida por su identificador de Meta.
test('un mensaje directo de Instagram crea la oportunidad con origen Instagram, usuario y bienvenida sin número', async () => {
  const db = fakeDb();
  const { service, notices } = buildService(db);
  const sent = [];
  const result = await service.receive(
    { channel: 'INSTAGRAM', accountId: '1784', from: '9988776655', messageId: 'mid.ig1', profileName: 'Laura Ríos', username: 'laurarios', type: 'text', text: 'Hola, ¿hacen reels?', referral: { source_type: 'ad', source_id: '120', headline: 'Reels que venden' } },
    { send: async (text, options) => { sent.push([text, options]); return 'mid.out1'; } }
  );
  assert.equal(result.outcome, 'prospect-new');
  const [lead] = db.tables.leads;
  assert.equal(lead.origin, 'INSTAGRAM');
  assert.equal(lead.originDetail, 'Anuncio: Reels que venden');
  assert.equal(lead.phone, null);
  assert.equal(lead.nextAction, 'Responder por Instagram');
  assert.match(lead.notes, /@laurarios/);
  const [contact] = db.tables.contacts;
  assert.equal(contact.waId, 'ig:9988776655');
  assert.equal(contact.channel, 'INSTAGRAM');
  assert.equal(contact.username, 'laurarios');
  assert.match(sent[0][0], /tu usuario y esta conversación/);
  assert.deepEqual(sent[0][1].buttons.map((button) => button.label), ['Acepto', 'No acepto']);
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(notices[0].message, /^Nuevo lead por Instagram: Laura Ríos/);
  // El mismo aviso repetido por Meta no se guarda dos veces.
  const again = await service.receive({ channel: 'INSTAGRAM', from: '9988776655', messageId: 'mid.ig1', type: 'text', text: 'Hola, ¿hacen reels?' }, { send: async () => 'x' });
  assert.equal(again.outcome, 'duplicate');
  assert.equal(db.tables.messages.filter((row) => row.direction === 'IN').length, 1);
});

test('Messenger sin anuncio queda como Facebook y el equipo responde por la página dentro de las 24 horas', async () => {
  const db = fakeDb();
  const { service } = buildService(db);
  await service.receive({ channel: 'MESSENGER', accountId: '555', from: '1234567', messageId: 'mid.fb1', profileName: 'Pedro Gil', type: 'text', text: 'Buenas' }, { send: async () => 'mid.w' });
  const [lead] = db.tables.leads;
  assert.equal(lead.origin, 'FACEBOOK');
  assert.equal(lead.originDetail, 'Escribió directo por Messenger');
  const calls = [];
  const activities = [];
  const { service: replying } = buildService(db, { logActivity: async (_db, leadId, activity) => { activities.push(activity); return { lead: { id: leadId } }; } });
  await assert.rejects(replying.reply(lead.id, { text: 'Hola Pedro' }, { userId: 'u1' }, {}), /Messenger todavía no está conectado/);
  const out = await replying.reply(lead.id, { text: 'Hola Pedro' }, { userId: 'u1' }, { senders: { MESSENGER: async (to, text, contact) => { calls.push([to, text, contact.channel]); return 'mid.team'; } } });
  assert.deepEqual(calls, [['1234567', 'Hola Pedro', 'MESSENGER']]);
  assert.equal(out.message.author, 'TEAM');
  assert.equal(activities[0].type, 'MENSAJE_REDES');
  const view = await replying.conversationForLead(lead.id);
  assert.equal(view.contacts[0].channel, 'MESSENGER');
  assert.equal(view.contacts[0].channelLabel, 'Messenger');
  assert.equal(view.contacts[0].phone, null);
});

test('pasadas 24 horas, Instagram no deja responder y lo dice con su nombre', async () => {
  const db = fakeDb();
  const { service } = buildService(db);
  await service.receive({ channel: 'INSTAGRAM', from: '777', messageId: 'mid.a', type: 'text', text: 'Hola' }, { send: async () => 'w' });
  db.tables.contacts[0].lastInboundAt = new Date(AT.getTime() - 25 * HOUR);
  await assert.rejects(service.reply(db.tables.leads[0].id, { text: 'Hola' }, {}, { senders: { INSTAGRAM: async () => 'x' } }), /Instagram solo deja responder dentro de ese plazo/);
});

test('una respuesta escrita desde la bandeja de Meta queda en la conversación y toma la conversación', async () => {
  const db = fakeDb();
  const { service } = buildService(db);
  await service.receive({ channel: 'MESSENGER', from: '4242', messageId: 'mid.in', type: 'text', text: 'Hola' }, { send: async () => 'w' });
  const echo = await service.recordEcho({ channel: 'MESSENGER', from: '4242', messageId: 'mid.inbox', type: 'text', text: 'Te llamo en un rato', at: AT });
  assert.equal(echo.outcome, 'echo');
  const row = db.tables.messages.find((item) => item.metaMessageId === 'mid.inbox');
  assert.equal(row.author, 'TEAM');
  assert.equal(row.authorName, 'Equipo (desde Messenger)');
  assert.ok(db.tables.contacts[0].botPausedAt);
  assert.equal((await service.recordEcho({ channel: 'MESSENGER', from: '4242', messageId: 'mid.inbox', text: 'x' })).outcome, 'duplicate');
  assert.equal((await service.recordEcho({ channel: 'MESSENGER', from: '999', messageId: 'mid.z', text: 'x' })).outcome, 'ignored');
});

test('Bria escucha la nota de voz de un prospecto que ya autorizó y el texto queda en la conversación', async () => {
  const db = fakeDb();
  const { service } = buildService(db);
  await service.receive(prospectMessage(), { send: async () => 'wamid.w' });
  await service.receive(prospectMessage({ messageId: 'wamid.2', type: 'interactive', text: 'Acepto', replyId: CONSENT_ACCEPT_ID }), { send: async () => 'wamid.t' });
  const heard = [];
  await service.receive(prospectMessage({ messageId: 'wamid.3', type: 'audio', text: null, media: { kind: 'audio', id: 'media-1' } }), {
    send: async () => 'wamid.o', hear: async (media) => { heard.push(media.id); return 'Necesito redes para mi restaurante'; }
  });
  assert.deepEqual(heard, ['media-1']);
  assert.equal(db.tables.messages.find((row) => row.metaMessageId === 'wamid.3').text, '[Nota de voz] Necesito redes para mi restaurante');
});

test('sin autorización la nota de voz no se escucha, y si falla queda marcada para pedir repetirla', async () => {
  const db = fakeDb();
  const { service } = buildService(db);
  let calls = 0;
  const hear = async () => { calls += 1; throw new Error('sin servicio'); };
  await service.receive(prospectMessage({ type: 'audio', text: null, media: { kind: 'audio', id: 'm1' } }), { send: async () => 'wamid.w', hear });
  assert.equal(calls, 0);
  assert.equal(db.tables.messages[0].text, '[Nota de voz]');
  await service.receive(prospectMessage({ messageId: 'wamid.2', type: 'interactive', text: 'Acepto', replyId: CONSENT_ACCEPT_ID }), { send: async () => 'wamid.t' });
  await service.receive(prospectMessage({ messageId: 'wamid.3', type: 'audio', text: null, media: { kind: 'audio', id: 'm2' } }), { send: async () => 'wamid.o', hear });
  assert.equal(calls, 1);
  assert.equal(db.tables.messages.find((row) => row.metaMessageId === 'wamid.3').text, '[Nota de voz que no se pudo escuchar]');
});
