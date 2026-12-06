// El CRM conectado a la página de Facebook y a su Instagram (Rodny, 4 de diciembre de 2026: «¿podemos conectar el CRM
// a Facebook e IG de una vez?»). Tres cosas:
// 1. Conectar: quien administra el CRM entra con Facebook (Facebook Login for Business, configuración
//    META_CRM_LOGIN_CONFIG_ID), elige la página y la plataforma guarda su token cifrado y la suscribe a los avisos.
//    Cada agencia conecta lo suyo, sin llaves compartidas (Rodny, 23 de noviembre de 2026).
// 2. Recibir: `/api/meta/webhook` recibe los mensajes directos de Instagram y de Messenger y los formularios de
//    anuncios. Los mensajes entran al mismo motor de prospectos de WhatsApp (whatsappProspectService.js): oportunidad,
//    autorización de datos, Bria, paso al equipo y ventana de 24 horas. Los formularios crean la oportunidad.
// 3. Responder: el equipo y Bria escriben por la misma página.
// Reglas puras en src/lib/crmChannels.js.
import { createHash, hkdfSync, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma.js';
import { encrypt, decrypt } from '../utils/encryption.js';
import { openSecret, sealSecret } from '../lib/vaultCrypto.js';
import { META_GRAPH_ORIGIN, META_GRAPH_VERSION } from './metaGraphService.js';
import { verifyMetaSignature, webhookChallenge } from '../lib/whatsappBridge.js';
import { isAllowedOrigin, normalizeOrigin } from '../config/security.js';
import { getWhatsAppProspectService } from './whatsappProspectService.js';
import { createNotification } from './notificationService.js';
import { resolveIntakeOwner, intakeRecipients, DEFAULT_INTAKE_OWNER } from './commercialRequestService.js';
import { normalizeCompanyKey } from './crmService.js';
import { formatLeadCode, bogotaDateKey } from '../lib/crmRules.js';
import { CLOSED_STAGES, consentAnswer } from '../lib/whatsappProspects.js';
import {
  CRM_CHANNELS, parseMetaMessaging, parseLeadgen, leadFromForm, formOrigin, formOriginDetail,
  quickRepliesFor, plainForMeta, splitForMeta, META_TEXT_MAX
} from '../lib/crmChannels.js';

/** Los avisos a los que se suscribe la página. `leadgen` necesita además el permiso de formularios (leads_retrieval). */
export const CRM_PAGE_FIELDS = Object.freeze(['messages', 'messaging_postbacks', 'messaging_referrals', 'message_echoes', 'leadgen']);
/** Cuánto se espera a que la persona termine de mandar lo que manda seguido, como en WhatsApp. */
export const META_BATCH_WINDOW_MS = 2500;
const PROSPECT_AUDIO_MAX_BYTES = 20 * 1024 * 1024;
const AUDIO_TIMEOUT_MS = 20 * 1000;
const PROFILE_TTL_MS = 6 * 60 * 60 * 1000;
const REFERRAL_MEMORY_MS = 24 * 60 * 60 * 1000;
const REFERRAL_MEMORY_MAX = 5000;
const TIMEOUT_MS = 20 * 1000;
const GRANT_MINUTES = 10;
const PURPOSE = 'crm-meta-authorization';
const CALLBACK_PATH = '/crm/meta/callback';

const fail = (status, message, code = 'CRM_META') => Object.assign(new Error(message), { status, statusCode: status, code });
const digest = (value) => createHash('sha256').update(value).digest('hex');
const grantKey = (handle, secret) => Buffer.from(hkdfSync('sha256', secret, handle, PURPOSE, 32));
const binding = (row) => JSON.stringify([row.id, row.actorId]);
const keyOk = (value) => Buffer.byteLength(value || '') === 32 || /^[a-f0-9]{64}$/i.test(value || '');

const publicChannel = (row) => (row ? {
  pageId: row.pageId,
  pageName: row.pageName,
  instagram: row.instagramId ? { id: row.instagramId, username: row.instagramUsername || null } : null,
  connectedAt: row.connectedAt,
  subscribedFields: row.subscribedFields || [],
  formsActive: (row.subscribedFields || []).includes('leadgen'),
  lastError: row.lastError || null,
  lastEventAt: row.lastEventAt || null
} : null);

export const createCrmMetaChannelService = ({
  db = prisma,
  env = process.env,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  logger = console,
  prospects = () => getWhatsAppProspectService(),
  notify = createNotification,
  resolveOwner = resolveIntakeOwner,
  recipientsFor = intakeRecipients,
  scheduleWork = (work) => queueMicrotask(work),
  delay = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
  batchWindowMs = META_BATCH_WINDOW_MS,
  encryptToken = encrypt,
  decryptToken = decrypt,
  // Transcribe la nota de voz de un prospecto (se carga al usarla: arrastra el cliente de transcripción).
  hearProspect = async (file) => (await import('./prospectVoiceService.js')).transcribeProspectAudio(file)
} = {}) => {
  const config = () => ({
    appId: String(env.META_PUBLISH_APP_ID || '').trim(),
    appSecret: String(env.META_PUBLISH_APP_SECRET || '').trim(),
    // Los avisos los firma la app con su secreto: es la misma app de WhatsApp y de publicación (BrainStudio Metrics).
    webhookSecret: String(env.META_APP_SECRET || env.META_PUBLISH_APP_SECRET || '').trim(),
    configId: String(env.META_CRM_LOGIN_CONFIG_ID || '').trim(),
    verifyToken: String(env.META_WEBHOOK_VERIFY_TOKEN || env.META_WHATSAPP_VERIFY_TOKEN || '').trim(),
    // La dirección de regreso: la que diga el servidor o, si no dice, la del dominio desde el que se abrió el CRM
    // (producción no define APP_URL; LinkedIn aprendió lo mismo el 24 de noviembre de 2026). Debe estar registrada en
    // la app de Meta como «URI de redireccionamiento de OAuth válido».
    redirectUri: String(env.META_CRM_OAUTH_REDIRECT_URI || '').trim()
  });
  const redirectOk = (value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && url.pathname === CALLBACK_PATH && !url.search && !url.hash && !url.username && !url.password;
    } catch { return false; }
  };
  const isConfigured = () => {
    const c = config();
    return Boolean(c.appId && c.appSecret && c.configId && (!c.redirectUri || redirectOk(c.redirectUri)) && String(env.JWT_SECRET || '').length >= 32 && keyOk(env.ENCRYPTION_KEY));
  };

  // ---- Graph API: el token siempre en la cabecera o en el cuerpo, nunca en la URL ----
  const graph = async (method, path, { token, params = null, body = null } = {}) => {
    const url = new URL(`${META_GRAPH_ORIGIN}/${META_GRAPH_VERSION}/${path}`);
    if (params) for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    const response = await fetchImpl(url.href, {
      method,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    let data = null;
    try { data = await response.json(); } catch { data = null; }
    if (!response.ok || data?.error) {
      const error = fail(502, data?.error?.message || `Meta respondió ${response.status}`, 'META_GRAPH');
      error.metaCode = data?.error?.code ?? null;
      throw error;
    }
    return data;
  };

  const activeChannel = () => db.crmMetaChannel.findFirst({ where: { active: true }, orderBy: { connectedAt: 'desc' } });
  const tokenOf = (row) => decryptToken(row.encryptedToken);

  // ---- Conectar ----
  const status = async () => ({ configured: isConfigured(), webhookReady: Boolean(config().webhookSecret && config().verifyToken), channel: publicChannel(await activeChannel()) });

  const start = async ({ actorId, origin }) => {
    if (!isConfigured()) throw fail(503, 'Falta configurar la app de Meta para el CRM en el servidor (META_CRM_LOGIN_CONFIG_ID).');
    const { appId, configId } = config();
    let redirectUri = config().redirectUri;
    if (redirectUri) {
      if (origin && normalizeOrigin(origin) !== new URL(redirectUri).origin) throw fail(400, 'Abre el CRM desde el dominio registrado en Meta.');
    } else {
      const from = normalizeOrigin(origin);
      if (!from || !/^https:\/\//.test(from) || !isAllowedOrigin(from, env)) throw fail(400, 'Abre el CRM desde el dominio de la plataforma para conectar Facebook.');
      redirectUri = `${from}${CALLBACK_PATH}`;
    }
    if (!redirectOk(redirectUri)) throw fail(503, 'La dirección de regreso de Meta no es válida.');
    const state = jwt.sign({ redirectUri, iat: Math.floor(now().getTime() / 1000) }, env.JWT_SECRET, {
      audience: PURPOSE, subject: String(actorId), algorithm: 'HS256', expiresIn: GRANT_MINUTES * 60, jwtid: randomBytes(16).toString('hex')
    });
    const url = new URL(`https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`);
    url.search = new URLSearchParams({ client_id: appId, config_id: configId, redirect_uri: redirectUri, response_type: 'code', state }).toString();
    return { url: url.href };
  };

  const tokenRequest = async (params) => {
    const { appId, appSecret } = config();
    const response = await fetchImpl(`${META_GRAPH_ORIGIN}/${META_GRAPH_VERSION}/oauth/access_token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...params, client_id: appId, client_secret: appSecret }),
      redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    let data = null;
    try { data = await response.json(); } catch { data = null; }
    if (!response.ok || !data?.access_token) throw fail(502, 'Meta no autorizó la conexión. Revisa los permisos y vuelve a conectar.');
    return data.access_token;
  };

  const listPages = async (userToken) => {
    const pages = [];
    let params = { fields: 'id,name,access_token,instagram_business_account{id,username}', limit: '100' };
    for (let guard = 0; guard < 20; guard += 1) {
      let data;
      try { data = await graph('GET', 'me/accounts', { token: userToken, params }); }
      catch { throw fail(502, 'Meta no pudo listar las páginas autorizadas. Revisa los permisos y vuelve a conectar.'); }
      for (const entry of data?.data || []) {
        if (!entry?.id || !entry.access_token) continue;
        pages.push({
          pageId: String(entry.id), pageName: entry.name || '', pageToken: entry.access_token,
          instagram: entry.instagram_business_account ? { id: String(entry.instagram_business_account.id), username: entry.instagram_business_account.username || '' } : null
        });
      }
      const after = data?.paging?.cursors?.after;
      if (!data?.paging?.next || !after) break;
      params = { ...params, after };
    }
    return pages;
  };

  const exchange = async ({ code, state, actorId }) => {
    if (!isConfigured()) throw fail(503, 'La conexión de Meta para el CRM está sin configurar.');
    let claims;
    try {
      claims = jwt.verify(String(state || ''), env.JWT_SECRET, { algorithms: ['HS256'], audience: PURPOSE, subject: String(actorId), clockTimestamp: Math.floor(now().getTime() / 1000) });
    } catch { throw fail(403, 'La autorización venció o corresponde a otra sesión. Vuelve a empezar.'); }
    // La dirección viaja firmada en el estado; si el servidor fija una, debe seguir siendo esa.
    if (!redirectOk(claims.redirectUri) || (config().redirectUri && claims.redirectUri !== config().redirectUri)) throw fail(403, 'La dirección de regreso cambió. Vuelve a empezar.');
    if (!code) throw fail(400, 'Meta no devolvió la autorización.');
    const short = await tokenRequest({ code: String(code), redirect_uri: claims.redirectUri });
    const token = await tokenRequest({ grant_type: 'fb_exchange_token', fb_exchange_token: short });
    const pages = (await listPages(token)).map(({ pageId, pageName, instagram }) => ({ pageId, pageName, instagram }));
    if (!pages.length) return { pages };
    await db.crmMetaAuthorization.deleteMany({ where: { expiresAt: { lte: now() } } });
    const pending = randomBytes(32).toString('base64url');
    const row = { id: digest(pending), actorId: String(actorId) };
    await db.crmMetaAuthorization.create({ data: { ...row, sealedGrant: sealSecret(token, grantKey(pending, env.ENCRYPTION_KEY), binding(row)), expiresAt: new Date(now().getTime() + GRANT_MINUTES * 60_000) } });
    return { pages, pending };
  };

  // Suscribe la página a los avisos. Si Meta no deja los formularios (falta leads_retrieval), quedan solo los mensajes.
  const subscribe = async (pageId, pageToken) => {
    try {
      await graph('POST', `${pageId}/subscribed_apps`, { token: pageToken, params: { subscribed_fields: CRM_PAGE_FIELDS.join(',') } });
      return { fields: [...CRM_PAGE_FIELDS], error: null };
    } catch (failure) {
      const fields = CRM_PAGE_FIELDS.filter((field) => field !== 'leadgen');
      try {
        await graph('POST', `${pageId}/subscribed_apps`, { token: pageToken, params: { subscribed_fields: fields.join(',') } });
        return { fields, error: `Los formularios de anuncios no quedaron activos: ${failure.message}` };
      } catch (second) {
        return { fields: [], error: `Meta no suscribió la página a los mensajes: ${second.message}` };
      }
    }
  };

  const link = async ({ pending, pageId, actorId }) => {
    if (!isConfigured()) throw fail(503, 'La conexión de Meta para el CRM está sin configurar.');
    if (!/^[\w-]{43}$/.test(String(pending || ''))) throw fail(400, 'Vuelve a conectar con Meta.');
    const where = { id: digest(pending), actorId: String(actorId), expiresAt: { gt: now() } };
    const row = await db.crmMetaAuthorization.findFirst({ where });
    if (!row) throw fail(403, 'Esta autorización ya se utilizó, venció o pertenece a otra persona.');
    const userToken = openSecret(row.sealedGrant, grantKey(pending, env.ENCRYPTION_KEY), binding(row));
    const page = (await listPages(userToken)).find((item) => item.pageId === String(pageId));
    if (!page) throw fail(403, 'Meta ya no concede acceso a esa página.');
    const consumed = await db.crmMetaAuthorization.deleteMany({ where });
    if (consumed.count !== 1) throw fail(409, 'La autorización ya se utilizó o venció.');
    const subscription = await subscribe(page.pageId, page.pageToken);
    const at = now();
    const data = {
      pageName: page.pageName, instagramId: page.instagram?.id || null, instagramUsername: page.instagram?.username || null,
      encryptedToken: encryptToken(page.pageToken), active: true, connectedById: String(actorId), connectedAt: at,
      subscribedFields: subscription.fields, lastError: subscription.error
    };
    // Una sola página activa: conectar otra apaga la anterior.
    await db.crmMetaChannel.updateMany({ where: { active: true, pageId: { not: page.pageId } }, data: { active: false } });
    const saved = await db.crmMetaChannel.upsert({ where: { pageId: page.pageId }, create: { pageId: page.pageId, ...data }, update: data });
    if (subscription.error) logger.warn?.(`[CRM Meta] ${subscription.error}`);
    return { channel: publicChannel(saved) };
  };

  const disconnect = async () => {
    const row = await activeChannel();
    if (!row) return { channel: null };
    try { await graph('DELETE', `${row.pageId}/subscribed_apps`, { token: tokenOf(row) }); }
    catch (failure) { logger.warn?.(`[CRM Meta] La página no se pudo desuscribir en Meta: ${failure.message}`); }
    await db.crmMetaChannel.update({ where: { id: row.id }, data: { active: false } });
    return { channel: null };
  };

  // ---- Responder ----
  /**
   * Un mensaje a una persona por Instagram o Messenger, desde la página conectada. Con `buttons`, como respuestas
   * rápidas (la autorización de datos); si Meta no las acepta, las opciones van escritas. Devuelve el id del último trozo.
   */
  const sendTo = async (recipientId, text, contact = null, { buttons = [] } = {}) => {
    const row = await activeChannel();
    if (!row) throw fail(503, 'La página de Facebook no está conectada al CRM.');
    if (contact?.accountId && contact.accountId !== row.pageId && contact.accountId !== row.instagramId) {
      throw fail(409, 'Esta conversación llegó por otra página. Vuelve a conectar esa página para responderle.');
    }
    const channel = contact?.channel === 'MESSENGER' ? 'MESSENGER' : 'INSTAGRAM';
    const token = tokenOf(row);
    const parts = splitForMeta(plainForMeta(text), META_TEXT_MAX[channel]);
    const post = (message) => graph('POST', `${row.pageId}/messages`, { token, body: { recipient: { id: String(recipientId) }, messaging_type: 'RESPONSE', message } });
    let id = null;
    for (const [index, part] of parts.entries()) {
      const last = index === parts.length - 1;
      if (last && buttons.length) {
        try { id = (await post({ text: part, quick_replies: quickRepliesFor(buttons) }))?.message_id || null; continue; }
        catch (failure) { logger.warn?.(`[CRM Meta] Meta no aceptó las respuestas rápidas; van escritas: ${failure.message}`); }
        id = (await post({ text: `${part}\n\nResponde «${buttons.map((button) => button.label).join('» o «')}».` }))?.message_id || null;
        continue;
      }
      id = (await post({ text: part }))?.message_id || null;
    }
    return id;
  };

  // El nombre de la persona, para la oportunidad: Messenger da nombre y apellido; Instagram, nombre y usuario.
  const profiles = new Map();
  const profileOf = async (row, channel, personId) => {
    const cacheKey = `${channel}:${personId}`;
    const cached = profiles.get(cacheKey);
    if (cached && now().getTime() - cached.at < PROFILE_TTL_MS) return cached.value;
    let value = { profileName: null, username: null };
    try {
      const fields = channel === 'INSTAGRAM' ? 'name,username' : 'first_name,last_name';
      const data = await graph('GET', personId, { token: tokenOf(row), params: { fields } });
      const name = channel === 'INSTAGRAM' ? data?.name : [data?.first_name, data?.last_name].filter(Boolean).join(' ');
      value = { profileName: String(name || '').trim().slice(0, 120) || null, username: String(data?.username || '').trim().replace(/^@/, '').slice(0, 60) || null };
    } catch (failure) {
      logger.info?.(`[CRM Meta] Meta no dio el perfil de quien escribe por ${CRM_CHANNELS[channel].label}: ${failure.message}`);
    }
    profiles.set(cacheKey, { at: now().getTime(), value });
    return value;
  };

  // ---- Recibir mensajes ----
  const inbox = new Map();
  const queues = new Map();
  const enqueue = (key, work) => {
    const run = (queues.get(key) || Promise.resolve()).catch(() => {}).then(work);
    queues.set(key, run);
    run.finally(() => { if (queues.get(key) === run) queues.delete(key); }).catch(() => {});
    return run;
  };
  // Una nota de voz de Instagram o Messenger: Meta da una dirección firmada que se descarga sin el token de la página.
  // Solo de sus servidores, sin redirecciones a otro lado y hasta 20 MB.
  const downloadAudio = async (media) => {
    if (!media?.url) throw Object.assign(new Error('La nota de voz llegó sin dirección'), { code: 'PROSPECT_AUDIO_URL' });
    const response = await fetchImpl(media.url, { redirect: 'error', signal: AbortSignal.timeout(AUDIO_TIMEOUT_MS) });
    if (!response.ok) throw Object.assign(new Error(`Meta respondió ${response.status} al pedir el audio`), { code: 'PROSPECT_AUDIO_DOWNLOAD' });
    if (Number(response.headers?.get?.('content-length')) > PROSPECT_AUDIO_MAX_BYTES) throw Object.assign(new Error('Audio demasiado grande'), { code: 'PROSPECT_AUDIO_SIZE' });
    // Se lee por partes y se corta al pasar el tope, aunque Meta no diga el tamaño de antemano.
    const chunks = [];
    let size = 0;
    if (response.body?.getReader) {
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > PROSPECT_AUDIO_MAX_BYTES) { await reader.cancel().catch(() => {}); throw Object.assign(new Error('Audio demasiado grande'), { code: 'PROSPECT_AUDIO_SIZE' }); }
        chunks.push(Buffer.from(value));
      }
    } else {
      const whole = Buffer.from(await response.arrayBuffer());
      if (whole.length > PROSPECT_AUDIO_MAX_BYTES) throw Object.assign(new Error('Audio demasiado grande'), { code: 'PROSPECT_AUDIO_SIZE' });
      chunks.push(whole);
    }
    const buffer = Buffer.concat(chunks);
    const mimetype = String(response.headers?.get?.('content-type') || 'audio/mp4').split(';')[0].trim();
    const extension = mimetype.includes('mpeg') ? 'mp3' : mimetype.includes('ogg') ? 'ogg' : mimetype.includes('wav') ? 'wav' : 'mp4';
    return { buffer, mimetype, originalname: `nota-de-voz.${extension}`, size: buffer.length };
  };
  const deliver = async (row, message) => {
    const profile = await profileOf(row, message.channel, message.from);
    return prospects().receive({ ...profile, ...message }, {
      send: (text, options) => sendTo(message.from, text, { channel: message.channel, accountId: message.accountId }, options),
      hear: async (media) => hearProspect(await downloadAudio(media))
    });
  };
  // El anuncio con el que alguien abrió el chat sin escribir todavía: se guarda hasta su primer mensaje (un día).
  const pendingReferrals = new Map();
  const keepReferral = (key, referral) => {
    if (pendingReferrals.size >= REFERRAL_MEMORY_MAX) pendingReferrals.delete(pendingReferrals.keys().next().value);
    pendingReferrals.set(key, { referral, at: now().getTime() });
  };
  const takeReferral = (key) => {
    const kept = pendingReferrals.get(key);
    pendingReferrals.delete(key);
    return kept && now().getTime() - kept.at < REFERRAL_MEMORY_MS ? kept.referral : null;
  };
  // Lo que la persona manda seguido se junta en un solo turno. Un toque de botón o una respuesta escrita a la
  // autorización («Acepto», «No acepto») se atiende tal cual, para que no se pierda dentro de otro texto.
  const flush = async (key) => {
    const batch = inbox.get(key) || [];
    inbox.delete(key);
    const row = await activeChannel();
    if (!row) return [];
    const real = batch.filter((message) => message.type !== 'referral');
    const seen = batch.find((message) => message.referral)?.referral || null;
    if (!real.length) {
      if (seen) keepReferral(key, seen);
      return [];
    }
    const referral = seen || takeReferral(key);
    if (seen) pendingReferrals.delete(key);
    if (real.length === 1 || real.some((message) => message.replyId || consentAnswer(message))) {
      const out = [];
      for (const message of real) out.push(await deliver(row, { ...message, referral: message.referral || referral }));
      return out;
    }
    const last = real.at(-1);
    const merged = {
      ...last,
      text: real.map((message) => message.text).filter(Boolean).join('\n') || null,
      medias: real.flatMap((message) => message.medias || []).slice(0, 10),
      replyId: null,
      referral,
      // Se guarda con el id del último; los anteriores quedan contenidos en él.
      messageId: last.messageId
    };
    return [await deliver(row, merged)];
  };
  const accept = (message) => {
    const key = `${message.channel}:${message.from}`;
    if (inbox.has(key)) { inbox.get(key).push(message); return; }
    inbox.set(key, [message]);
    scheduleWork(() => delay(batchWindowMs)
      .then(() => enqueue(key, () => flush(key)))
      .then((rows) => { for (const result of rows || []) logger.info?.(`[CRM Meta] Mensaje por ${CRM_CHANNELS[message.channel].label}: ${result?.outcome || 'sin resultado'}.`); })
      .catch((failure) => logger.error?.('[CRM Meta] Falló un mensaje:', failure?.message || failure)));
  };

  // ---- Recibir formularios de anuncios ----
  const openLeadByEmail = async (email) => {
    if (!email) return null;
    return db.crmLead.findFirst({ where: { email, archivedAt: null, stage: { notIn: CLOSED_STAGES } }, orderBy: { enteredAt: 'desc' } });
  };
  const processLeadgen = async (row, item) => {
    if (await db.crmMetaLeadgen.findUnique({ where: { leadgenId: item.leadgenId } })) return { outcome: 'duplicate' };
    const token = tokenOf(row);
    const data = await graph('GET', item.leadgenId, { token, params: { fields: 'created_time,field_data,ad_id,ad_name,campaign_name,form_id,platform,is_organic' } });
    let formName = null;
    const formId = data?.form_id || item.formId;
    if (formId) {
      try { formName = (await graph('GET', String(formId), { token, params: { fields: 'name' } }))?.name || null; }
      catch { formName = null; }
    }
    const form = leadFromForm(data?.field_data);
    const at = now();
    const origin = formOrigin(data?.platform);
    const originDetail = formOriginDetail({ adName: data?.ad_name || null, formName, campaignName: data?.campaign_name || null, organic: Boolean(data?.is_organic) });
    const answers = [
      `Llegó por un formulario de ${origin === 'INSTAGRAM' ? 'Instagram' : 'Facebook'}. ${originDetail}.`,
      formName ? `Formulario: ${formName}.` : null,
      data?.campaign_name ? `Campaña: ${data.campaign_name}.` : null,
      form.city ? `Ciudad: ${form.city}.` : null,
      ...form.answers,
      'Aceptó la política de privacidad que muestra el formulario de Meta antes de enviarlo.'
    ].filter(Boolean).join('\n');
    const existing = await openLeadByEmail(form.email);
    const owner = existing ? null : await resolveOwner(db, env.CRM_INTAKE_OWNER || DEFAULT_INTAKE_OWNER).catch(() => null);
    const outcome = await db.$transaction(async (tx) => {
      const claimed = await tx.crmMetaLeadgen.create({ data: { leadgenId: item.leadgenId, pageId: item.pageId, formId: formId ? String(formId) : null, adId: data?.ad_id ? String(data.ad_id) : item.adId } })
        .then(() => true).catch((error) => { if (error?.code === 'P2002') return false; throw error; });
      if (!claimed) return { duplicate: true };
      let lead = existing;
      if (!lead) {
        lead = await tx.crmLead.create({
          data: {
            origin, originDetail, enteredAt: at, enteredAtEstimated: false,
            contactName: form.contactName || form.email || 'Prospecto de formulario de Meta',
            email: form.email, phone: form.phone, company: form.company, companyKey: form.company ? normalizeCompanyKey(form.company) : null,
            stage: 'POR_GESTIONAR', ownerId: owner?.id || null,
            nextAction: 'Contactar: dejó sus datos en un formulario de Meta',
            nextFollowUpAt: new Date(`${bogotaDateKey(at)}T00:00:00.000Z`),
            createdById: null
          }
        });
      }
      await tx.crmActivity.create({ data: { leadId: lead.id, type: 'NOTA', occurredAt: at, note: answers.slice(0, 4000), result: existing ? 'Volvió a dejar sus datos en un formulario.' : 'Pendiente de primer contacto.', authorId: null } });
      await tx.crmMetaLeadgen.update({ where: { leadgenId: item.leadgenId }, data: { leadId: lead.id } });
      return { lead, created: !existing };
    });
    if (outcome.duplicate) return { outcome: 'duplicate' };
    const { lead, created } = outcome;
    const ownerUserId = lead.ownerId ? (await db.teamMember.findUnique({ where: { id: lead.ownerId }, select: { userId: true } }).catch(() => null))?.userId || null : null;
    const name = lead.contactName || lead.company || 'Un prospecto';
    recipientsFor(db, ownerUserId)
      .then((userIds) => Promise.all(userIds.map((userId) => notify({
        userId, type: 'CRM_WHATSAPP_MESSAGE',
        message: created ? `Nuevo lead por formulario de Meta: ${name} (${formatLeadCode(lead.consecutive)}). ${originDetail}` : `${name} (${formatLeadCode(lead.consecutive)}) volvió a dejar sus datos en un formulario de Meta.`,
        relatedId: lead.id, url: `/crm/oportunidades/${lead.id}`
      }))))
      .catch((failure) => logger.error?.('[CRM Meta] El aviso del formulario no salió:', failure?.message || failure));
    return { outcome: created ? 'form-new' : 'form-existing', leadId: lead.id };
  };

  // ---- El aviso de Meta ----
  const handleWebhook = async ({ rawBody, signature, body }) => {
    const refuse = (statusCode, error, reason) => { logger.warn?.(`[CRM Meta] Aviso rechazado (${error}): ${reason}`); return { status: statusCode, body: { error } }; };
    const { webhookSecret, appId } = config();
    if (!webhookSecret) return refuse(503, 'META_WEBHOOK_DISABLED', 'falta META_APP_SECRET en el servidor.');
    if (!verifyMetaSignature({ rawBody, signature, appSecret: webhookSecret })) return refuse(401, 'META_SIGNATURE_INVALID', signature ? 'la firma no coincide con el secreto de la app.' : 'el aviso llegó sin la cabecera x-hub-signature-256.');
    const messages = parseMetaMessaging(body);
    const forms = parseLeadgen(body);
    if (!messages.length && !forms.length) return { status: 200, body: { accepted: true, messages: 0 } };
    // Los formularios se guardan antes de responder: si Meta o la base fallan, se contesta con error y Meta reenvía
    // el aviso (lo reintenta por horas). Traer un formulario tarda un segundo; no espera al modelo.
    if (forms.length) {
      const row = await activeChannel();
      if (row) {
        let failed = 0;
        for (const item of forms) {
          if (item.pageId && item.pageId !== row.pageId) continue;
          await processLeadgen(row, item)
            .then((result) => logger.info?.(`[CRM Meta] Formulario de anuncio: ${result.outcome}.`))
            .catch((failure) => { failed += 1; logger.warn?.(`[CRM Meta] Un formulario de anuncio no entró al CRM; Meta lo reenviará: ${failure.message}`); });
        }
        if (failed && !messages.length) return { status: 503, body: { error: 'META_LEADGEN_RETRY', failed } };
      } else {
        logger.warn?.('[CRM Meta] Llegaron formularios pero no hay una página conectada al CRM.');
      }
    }
    if (!messages.length) return { status: 200, body: { accepted: true, messages: 0, forms: forms.length } };
    // Los mensajes se atienden después de responder: un aviso que espera al modelo vence y Meta lo reenvía.
    scheduleWork(async () => {
      try {
        const row = await activeChannel();
        if (!row) { logger.warn?.('[CRM Meta] Llegaron mensajes pero no hay una página conectada al CRM.'); return; }
        const mine = (accountId, channel) => (channel === 'INSTAGRAM' ? accountId === row.instagramId : accountId === row.pageId);
        await db.crmMetaChannel.update({ where: { id: row.id }, data: { lastEventAt: now() } }).catch(() => {});
        for (const message of messages) {
          if (!mine(message.accountId, message.channel)) continue;
          if (message.echo) {
            // Lo que mandamos nosotros vuelve como eco con nuestra app: ya está guardado.
            if (message.appId && appId && message.appId === appId) continue;
            await prospects().recordEcho(message).catch((failure) => logger.warn?.(`[CRM Meta] No se guardó una respuesta escrita desde Meta: ${failure.message}`));
            continue;
          }
          accept(message);
        }
      } catch (failure) {
        logger.error?.('[CRM Meta] Falló un aviso:', failure?.message || failure);
      }
    });
    return { status: 200, body: { accepted: true, messages: messages.length, forms: forms.length } };
  };

  return {
    isConfigured, status, start, exchange, link, disconnect, sendTo, handleWebhook, processLeadgen, downloadProspectAudio: downloadAudio,
    verificationChallenge: (query) => webhookChallenge(query, config().verifyToken),
    senders: () => ({ INSTAGRAM: sendTo, MESSENGER: sendTo })
  };
};

let instance;
export const getCrmMetaChannelService = () => instance ||= createCrmMetaChannelService();
