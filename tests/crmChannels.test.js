import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  channelOf, contactKey, recipientFor, referralFromMeta, parseMetaMessaging, parseLeadgen, leadFromForm,
  formOrigin, formOriginDetail, quickRepliesFor, plainForMeta, splitForMeta
} from '../src/lib/crmChannels.js';
import { createCrmMetaChannelService, CRM_PAGE_FIELDS } from '../src/services/crmMetaChannelService.js';
import { CONSENT_BUTTONS } from '../src/lib/whatsappProspects.js';

// El CRM con Instagram, Messenger y formularios de anuncios (Rodny, 4 de diciembre de 2026).

test('cada canal guarda a la persona con su prefijo y se le responde por el identificador sin prefijo', () => {
  assert.equal(contactKey('INSTAGRAM', '123'), 'ig:123');
  assert.equal(contactKey('MESSENGER', '456'), 'fb:456');
  assert.equal(contactKey('WHATSAPP', '573001234567'), '573001234567');
  assert.equal(channelOf({}).value, 'WHATSAPP');
  assert.equal(recipientFor({ channel: 'INSTAGRAM', waId: 'ig:123' }), '123');
  assert.equal(recipientFor({ channel: 'MESSENGER', waId: 'fb:456' }), '456');
  assert.equal(recipientFor({ waId: '57300', phone: '573001234567' }), '573001234567');
  assert.equal(recipientFor({ channel: 'INSTAGRAM', waId: 'fb:456' }), null);
});

test('el anuncio de Messenger o Instagram se traduce a la forma de WhatsApp', () => {
  assert.deepEqual(referralFromMeta({ ref: 'promo', ad_id: '120', source: 'ADS', type: 'OPEN_THREAD', ads_context_data: { ad_title: 'Branding' } }),
    { source_type: 'ad', source_id: '120', headline: 'Branding', body: 'promo' });
  assert.equal(referralFromMeta({ source: 'SHORTLINK', ref: 'x' }), null);
  assert.equal(referralFromMeta(null), null);
});

test('se leen mensajes, respuestas rápidas, adjuntos, ecos y aperturas desde un anuncio', () => {
  const instagram = parseMetaMessaging({
    object: 'instagram',
    entry: [{ id: '1784', messaging: [
      { sender: { id: '9001' }, recipient: { id: '1784' }, timestamp: 1764850000000, message: { mid: 'm1', text: 'Hola', referral: { ad_id: '7', source: 'ADS', ads_context_data: { ad_title: 'Reels' } } } },
      { sender: { id: '9001' }, recipient: { id: '1784' }, timestamp: 1764850001000, message: { mid: 'm2', text: 'Acepto', quick_reply: { payload: 'crm:datos:si' } } },
      { sender: { id: '9001' }, recipient: { id: '1784' }, timestamp: 1764850002000, message: { mid: 'm3', attachments: [{ type: 'image', payload: { url: 'https://x' } }] } },
      { sender: { id: '1784' }, recipient: { id: '9001' }, timestamp: 1764850003000, message: { mid: 'm4', text: 'Respuesta', is_echo: true, app_id: 555 } },
      { sender: { id: '9001' }, recipient: { id: '1784' }, message: { mid: 'm5', is_deleted: true } }
    ] }]
  });
  assert.deepEqual(instagram.map((row) => [row.channel, row.accountId, row.from, row.messageId, row.type, row.replyId, row.echo]), [
    ['INSTAGRAM', '1784', '9001', 'm1', 'text', null, false],
    ['INSTAGRAM', '1784', '9001', 'm2', 'text', 'crm:datos:si', false],
    ['INSTAGRAM', '1784', '9001', 'm3', 'image', null, false],
    ['INSTAGRAM', '1784', '9001', 'm4', 'text', null, true]
  ]);
  assert.equal(instagram[0].referral.headline, 'Reels');
  assert.equal(instagram[3].appId, '555');
  assert.equal(instagram[0].at.toISOString(), new Date(1764850000000).toISOString());
  const page = parseMetaMessaging({ object: 'page', entry: [{ id: '55', messaging: [
    { sender: { id: '321' }, recipient: { id: '55' }, postback: { mid: 'p1', title: 'Acepto', payload: 'crm:datos:si' } },
    { sender: { id: '321' }, recipient: { id: '55' }, referral: { ad_id: '9', source: 'ADS', ads_context_data: { ad_title: 'Promo' } } },
    { sender: { id: 'not-an-id' }, recipient: { id: '55' }, message: { mid: 'bad', text: 'x' } }
  ] }] });
  assert.deepEqual(page.map((row) => [row.channel, row.type, row.replyId]), [['MESSENGER', 'text', 'crm:datos:si'], ['MESSENGER', 'referral', null]]);
  assert.deepEqual(parseMetaMessaging({ object: 'whatsapp_business_account', entry: [] }), []);
});

test('de una nota de voz se guarda su dirección solo si es de los servidores de Meta', () => {
  const [audio, outside] = parseMetaMessaging({ object: 'instagram', entry: [{ id: '1784', messaging: [
    { sender: { id: '9001' }, recipient: { id: '1784' }, message: { mid: 'a1', attachments: [{ type: 'audio', payload: { url: 'https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1' } }] } },
    { sender: { id: '9001' }, recipient: { id: '1784' }, message: { mid: 'a2', attachments: [{ type: 'audio', payload: { url: 'https://evil.example/a.mp4' } }] } }
  ] }] });
  assert.deepEqual(audio.medias, [{ kind: 'audio', url: 'https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=1' }]);
  assert.equal(audio.type, 'audio');
  assert.deepEqual(outside.medias, [{ kind: 'audio' }]);
});

test('los formularios de anuncios se leen del aviso y sus respuestas se ordenan para la oportunidad', () => {
  assert.deepEqual(parseLeadgen({ object: 'page', entry: [{ id: '55', changes: [{ field: 'leadgen', value: { leadgen_id: '444', page_id: '55', form_id: '66', ad_id: '77', created_time: 1764850000 } }, { field: 'feed', value: {} }] }] }),
    [{ leadgenId: '444', pageId: '55', formId: '66', adId: '77', at: new Date(1764850000 * 1000) }]);
  const lead = leadFromForm([
    { name: 'full_name', values: ['Ana Torres'] }, { name: 'email', values: ['ANA@marca.co'] }, { name: 'phone_number', values: ['+573001112233'] },
    { name: 'company_name', values: ['Marca SAS'] }, { name: 'ciudad', values: ['Cali'] }, { name: '¿qué_servicio_necesitas?', values: ['Branding'] }
  ]);
  assert.deepEqual(lead, { contactName: 'Ana Torres', email: 'ana@marca.co', phone: '+573001112233', company: 'Marca SAS', city: 'Cali', answers: ['¿qué servicio necesitas?: Branding'] });
  assert.equal(leadFromForm([{ name: 'first_name', values: ['Ana'] }, { name: 'last_name', values: ['Torres'] }]).contactName, 'Ana Torres');
  assert.equal(formOrigin('ig'), 'INSTAGRAM');
  assert.equal(formOrigin('fb'), 'FACEBOOK');
  assert.equal(formOriginDetail({ adName: 'Branding diciembre' }), 'Formulario del anuncio: Branding diciembre');
  assert.equal(formOriginDetail({ organic: true, formName: 'Contacto' }), 'Formulario de Meta sin pauta: Contacto');
});

test('Instagram y Messenger reciben texto sin formato de WhatsApp, partido a su largo y con respuestas rápidas', () => {
  assert.equal(plainForMeta('Te queda en *7 millones* e incluye _todo_.'), 'Te queda en 7 millones e incluye todo.');
  const parts = splitForMeta(`${'Frase corta. '.repeat(120)}`, 1000);
  assert.ok(parts.length >= 2 && parts.every((part) => part.length <= 1000));
  assert.deepEqual(quickRepliesFor(CONSENT_BUTTONS), [
    { content_type: 'text', title: 'Acepto', payload: 'crm:datos:si' },
    { content_type: 'text', title: 'No acepto', payload: 'crm:datos:no' }
  ]);
});

// ---- El servicio, con Meta y la base de mentiras ----
const APP_SECRET = 'secreto-de-la-app';
const sign = (raw) => `sha256=${crypto.createHmac('sha256', APP_SECRET).update(raw).digest('hex')}`;
const channelRow = { id: 'ch1', pageId: '55', pageName: 'Brain Studio', instagramId: '1784', instagramUsername: 'brainstudio', encryptedToken: 'enc:page-token', active: true, connectedAt: new Date(), subscribedFields: [...CRM_PAGE_FIELDS] };

const fakeMetaDb = ({ channel = channelRow } = {}) => {
  const state = { leadgens: [], leads: [], activities: [], authorizations: [], channels: channel ? [{ ...channel }] : [] };
  const db = {
    state,
    crmMetaChannel: {
      findFirst: async () => state.channels.find((row) => row.active) || null,
      update: async ({ where, data }) => Object.assign(state.channels.find((row) => row.id === where.id), data),
      updateMany: async () => ({ count: 0 }),
      upsert: async ({ where, create, update }) => {
        const found = state.channels.find((row) => row.pageId === where.pageId);
        if (found) return Object.assign(found, update);
        const row = { id: 'ch-new', ...create }; state.channels.push(row); return row;
      }
    },
    crmMetaAuthorization: {
      deleteMany: async ({ where }) => {
        const before = state.authorizations.length;
        state.authorizations = state.authorizations.filter((row) => !(where.id ? row.id === where.id : row.expiresAt <= where.expiresAt.lte));
        return { count: before - state.authorizations.length };
      },
      create: async ({ data }) => { state.authorizations.push(data); return data; },
      findFirst: async ({ where }) => state.authorizations.find((row) => row.id === where.id && row.actorId === where.actorId && row.expiresAt > where.expiresAt.gt) || null
    },
    crmMetaLeadgen: {
      findUnique: async ({ where }) => state.leadgens.find((row) => row.leadgenId === where.leadgenId) || null,
      create: async ({ data }) => {
        if (state.leadgens.some((row) => row.leadgenId === data.leadgenId)) throw Object.assign(new Error('dup'), { code: 'P2002' });
        state.leadgens.push({ ...data }); return data;
      },
      update: async ({ where, data }) => Object.assign(state.leadgens.find((row) => row.leadgenId === where.leadgenId), data)
    },
    crmLead: {
      findFirst: async ({ where }) => state.leads.find((row) => row.email === where.email) || null,
      create: async ({ data }) => { const row = { id: `lead-${state.leads.length + 1}`, consecutive: 200 + state.leads.length, ...data }; state.leads.push(row); return row; }
    },
    crmActivity: { create: async ({ data }) => { state.activities.push(data); return data; } },
    teamMember: { findUnique: async () => ({ userId: 'u-francys' }) },
    async $transaction(work) { return work(db); }
  };
  return db;
};

const graphFake = (routes) => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const parsed = new URL(url);
    const key = `${init.method || 'GET'} ${parsed.pathname.replace(/^\/v[\d.]+\//, '')}`;
    calls.push({ key, url: parsed, init, body: init.body && typeof init.body === 'string' && init.body.startsWith('{') ? JSON.parse(init.body) : init.body });
    const handler = routes[key];
    const result = typeof handler === 'function' ? handler(parsed, init) : handler;
    if (!result) return new Response(JSON.stringify({ error: { message: `sin ruta ${key}` } }), { status: 400 });
    return new Response(JSON.stringify(result), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { calls, fetchImpl };
};

const buildMeta = ({ db = fakeMetaDb(), routes = {}, env = {}, received = [], echoes = [] } = {}) => {
  const graph = graphFake(routes);
  const work = [];
  const notices = [];
  const service = createCrmMetaChannelService({
    db, fetchImpl: graph.fetchImpl, now: () => new Date('2026-12-04T15:00:00Z'),
    env: { META_APP_SECRET: APP_SECRET, META_PUBLISH_APP_ID: '555', META_PUBLISH_APP_SECRET: 'secreto', META_WEBHOOK_VERIFY_TOKEN: 'verifica', ...env },
    logger: { info() {}, warn() {}, error() {} },
    prospects: () => ({ receive: async (message, { send }) => { received.push({ message, send }); return { outcome: 'prospect-new' }; }, recordEcho: async (message) => { echoes.push(message); return { outcome: 'echo' }; } }),
    notify: async (notice) => { notices.push(notice); },
    resolveOwner: async () => ({ id: 'tm-francys' }),
    recipientsFor: async () => ['u-francys'],
    scheduleWork: (fn) => work.push(fn()),
    delay: async () => {},
    encryptToken: (value) => `enc:${value}`,
    decryptToken: (value) => String(value).replace(/^enc:/, '')
  });
  const settle = async () => { while (work.length) await work.shift(); await new Promise((resolve) => setImmediate(resolve)); };
  return { service, graph, settle, notices, db };
};

test('el aviso sin firma válida se rechaza y la verificación del webhook usa su token', async () => {
  const { service } = buildMeta();
  const body = { object: 'instagram', entry: [] };
  const raw = Buffer.from(JSON.stringify(body));
  assert.equal((await service.handleWebhook({ rawBody: raw, signature: 'sha256=00', body })).status, 401);
  assert.equal((await service.handleWebhook({ rawBody: raw, signature: sign(raw), body })).status, 200);
  assert.equal(service.verificationChallenge({ 'hub.mode': 'subscribe', 'hub.verify_token': 'verifica', 'hub.challenge': '42' }), '42');
  assert.equal(service.verificationChallenge({ 'hub.mode': 'subscribe', 'hub.verify_token': 'otro', 'hub.challenge': '42' }), null);
});

test('un mensaje de Instagram llega al motor de prospectos con el perfil, y Bria responde por la página con respuestas rápidas', async () => {
  const received = [];
  const echoes = [];
  const routes = {
    'GET 9001': { name: 'Laura Ríos', username: 'laurarios' },
    'POST 55/messages': { recipient_id: '9001', message_id: 'mid.out' }
  };
  const { service, graph, settle } = buildMeta({ routes, received, echoes });
  const body = { object: 'instagram', entry: [{ id: '1784', messaging: [
    { sender: { id: '9001' }, recipient: { id: '1784' }, timestamp: 1, message: { mid: 'm1', text: 'Hola' } },
    { sender: { id: '9001' }, recipient: { id: '1784' }, timestamp: 2, message: { mid: 'm2', text: '¿Precios?' } },
    { sender: { id: '1784' }, recipient: { id: '9001' }, timestamp: 3, message: { mid: 'm3', text: 'mío', is_echo: true, app_id: 555 } },
    { sender: { id: '1784' }, recipient: { id: '9002' }, timestamp: 4, message: { mid: 'm4', text: 'desde la bandeja', is_echo: true, app_id: 999 } }
  ] }, { id: 'otra-cuenta', messaging: [{ sender: { id: '7777' }, recipient: { id: 'otra-cuenta' }, message: { mid: 'x', text: 'no es nuestra' } }] }] };
  const raw = Buffer.from(JSON.stringify(body));
  const outcome = await service.handleWebhook({ rawBody: raw, signature: sign(raw), body });
  assert.equal(outcome.status, 200);
  await settle();
  assert.equal(received.length, 1, 'los dos mensajes seguidos se juntan en un turno');
  const [{ message, send }] = received;
  assert.equal(message.channel, 'INSTAGRAM');
  assert.equal(message.text, 'Hola\n¿Precios?');
  assert.equal(message.profileName, 'Laura Ríos');
  assert.equal(message.username, 'laurarios');
  assert.deepEqual(echoes.map((row) => row.messageId), ['m4'], 'el eco de nuestra app no se repite; el de la bandeja sí se guarda');
  const id = await send('Hola *Laura*', { buttons: CONSENT_BUTTONS });
  assert.equal(id, 'mid.out');
  const post = graph.calls.find((call) => call.key === 'POST 55/messages');
  assert.deepEqual(post.body, { recipient: { id: '9001' }, messaging_type: 'RESPONSE', message: { text: 'Hola Laura', quick_replies: [{ content_type: 'text', title: 'Acepto', payload: 'crm:datos:si' }, { content_type: 'text', title: 'No acepto', payload: 'crm:datos:no' }] } });
  assert.equal(post.init.headers.Authorization, 'Bearer page-token');
  assert.ok(!post.url.search.includes('page-token'), 'el token nunca va en la URL');
});

test('una respuesta escrita a la autorización no se pierde al juntar mensajes, y el anuncio se recuerda hasta el primer mensaje', async () => {
  const received = [];
  const { service, settle } = buildMeta({ routes: { 'GET 9001': { name: 'Laura', username: 'laura' } }, received });
  const send = async (body) => { const raw = Buffer.from(JSON.stringify(body)); await service.handleWebhook({ rawBody: raw, signature: sign(raw), body }); await settle(); };
  // Abre el chat desde el anuncio y escribe después de la ventana de espera.
  await send({ object: 'instagram', entry: [{ id: '1784', messaging: [{ sender: { id: '9001' }, recipient: { id: '1784' }, timestamp: 1, referral: { source: 'ADS', ad_id: '321', ads_context_data: { ad_title: 'Branding' } } }] }] });
  assert.equal(received.length, 0);
  await send({ object: 'instagram', entry: [{ id: '1784', messaging: [
    { sender: { id: '9001' }, recipient: { id: '1784' }, timestamp: 2, message: { mid: 'a1', text: 'Acepto' } },
    { sender: { id: '9001' }, recipient: { id: '1784' }, timestamp: 3, message: { mid: 'a2', text: 'Necesito branding' } }
  ] }] });
  assert.deepEqual(received.map(({ message }) => message.text), ['Acepto', 'Necesito branding'], 'el «Acepto» escrito se atiende aparte');
  assert.equal(received[0].message.referral.source_id, '321', 'el anuncio con que abrió el chat llega con su primer mensaje');
  await send({ object: 'instagram', entry: [{ id: '1784', messaging: [{ sender: { id: '9001' }, recipient: { id: '1784' }, timestamp: 4, message: { mid: 'a3', text: 'Otra cosa' } }] }] });
  assert.equal(received[2].message.referral, null, 'el anuncio se usa una sola vez');
});

test('si un formulario no se puede traer, Meta recibe un error para reenviar el aviso', async () => {
  const { service, db } = buildMeta({ routes: {} });
  const body = { object: 'page', entry: [{ id: '55', changes: [{ field: 'leadgen', value: { leadgen_id: '444', page_id: '55' } }] }] };
  const raw = Buffer.from(JSON.stringify(body));
  const outcome = await service.handleWebhook({ rawBody: raw, signature: sign(raw), body });
  assert.equal(outcome.status, 503);
  assert.equal(db.state.leadgens.length, 0, 'no queda marcado como recibido: el reenvío de Meta lo vuelve a intentar');
});

test('un formulario de anuncio crea la oportunidad una sola vez y avisa a la responsable', async () => {
  const routes = {
    'GET 444': { created_time: '2026-12-04T14:00:00+0000', ad_name: 'Branding diciembre', campaign_name: 'Diciembre', form_id: '66', platform: 'ig', field_data: [{ name: 'full_name', values: ['Ana Torres'] }, { name: 'email', values: ['ana@marca.co'] }, { name: 'presupuesto', values: ['5 millones'] }] },
    'GET 66': { name: 'Cotiza tu marca' }
  };
  const { service, db, settle, notices } = buildMeta({ routes });
  const body = { object: 'page', entry: [{ id: '55', changes: [{ field: 'leadgen', value: { leadgen_id: '444', page_id: '55', form_id: '66', ad_id: '77' } }] }] };
  const raw = Buffer.from(JSON.stringify(body));
  await service.handleWebhook({ rawBody: raw, signature: sign(raw), body });
  await settle();
  const [lead] = db.state.leads;
  assert.equal(lead.origin, 'INSTAGRAM');
  assert.equal(lead.originDetail, 'Formulario del anuncio: Branding diciembre');
  assert.equal(lead.contactName, 'Ana Torres');
  assert.equal(lead.email, 'ana@marca.co');
  assert.equal(lead.ownerId, 'tm-francys');
  assert.match(db.state.activities[0].note, /Formulario: Cotiza tu marca\.[\s\S]*presupuesto: 5 millones/);
  assert.equal(db.state.leadgens[0].leadId, lead.id);
  assert.match(notices[0].message, /^Nuevo lead por formulario de Meta: Ana Torres/);
  assert.equal((await service.processLeadgen(db.state.channels[0], { leadgenId: '444', pageId: '55' })).outcome, 'duplicate');
  assert.equal(db.state.leads.length, 1);
});

test('conectar: el permiso se canjea, se elige la página, se suscribe a los avisos y el token queda cifrado', async () => {
  const db = fakeMetaDb({ channel: null });
  const env = { JWT_SECRET: 'x'.repeat(40), ENCRYPTION_KEY: 'a'.repeat(64), META_CRM_LOGIN_CONFIG_ID: 'cfg', CORS_ORIGINS: 'https://labs.brainstudioagencia.com' };
  const routes = {
    'POST oauth/access_token': { access_token: 'user-token' },
    'GET me/accounts': { data: [{ id: '55', name: 'Brain Studio', access_token: 'page-token', instagram_business_account: { id: '1784', username: 'brainstudio' } }] },
    'POST 55/subscribed_apps': (url) => (url.searchParams.get('subscribed_fields').includes('leadgen') ? null : { success: true })
  };
  const { service, graph } = buildMeta({ db, routes, env });
  assert.equal(service.isConfigured(), true);
  await assert.rejects(service.start({ actorId: 'u1', origin: 'https://otro.com' }), /dominio de la plataforma/);
  const { url } = await service.start({ actorId: 'u1', origin: 'https://labs.brainstudioagencia.com' });
  const dialog = new URL(url);
  assert.equal(dialog.searchParams.get('config_id'), 'cfg');
  assert.equal(dialog.searchParams.get('redirect_uri'), 'https://labs.brainstudioagencia.com/crm/meta/callback');
  const state = dialog.searchParams.get('state');
  await assert.rejects(service.exchange({ code: 'c', state, actorId: 'otra-persona' }), /otra sesión/);
  const exchanged = await service.exchange({ code: 'c', state, actorId: 'u1' });
  assert.deepEqual(exchanged.pages, [{ pageId: '55', pageName: 'Brain Studio', instagram: { id: '1784', username: 'brainstudio' } }]);
  assert.ok(!JSON.stringify(exchanged).includes('page-token'));
  const linked = await service.link({ pending: exchanged.pending, pageId: '55', actorId: 'u1' });
  assert.equal(linked.channel.pageName, 'Brain Studio');
  assert.equal(linked.channel.formsActive, false, 'sin permiso de formularios quedan solo los mensajes');
  assert.match(linked.channel.lastError, /formularios de anuncios no quedaron activos/);
  assert.equal(db.state.channels[0].encryptedToken, 'enc:page-token');
  assert.ok(graph.calls.filter((call) => call.key === 'POST 55/subscribed_apps').length === 2);
  await assert.rejects(service.link({ pending: exchanged.pending, pageId: '55', actorId: 'u1' }), /ya se utilizó/);
});
