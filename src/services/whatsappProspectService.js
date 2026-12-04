// Prospectos por WhatsApp (Rodny, 26 de noviembre de 2026). Quien escribe al número de la agencia sin haber vinculado
// su WhatsApp desde el perfil es un prospecto: entra solo al CRM como oportunidad (origen WhatsApp, el anuncio de Meta
// si vino de uno, responsable por defecto), su conversación queda en la ficha, recibe una bienvenida y quien lo
// atiende recibe el aviso en la campana. El equipo le responde desde la ficha dentro de las 24 horas que Meta deja.
// Reglas puras en src/lib/whatsappProspects.js; el puente (whatsappBridgeService.js) llama a `receive`.
import prisma from '../lib/prisma.js';
import { createNotification } from './notificationService.js';
import { resolveIntakeOwner, intakeRecipients, DEFAULT_INTAKE_OWNER } from './commercialRequestService.js';
import { addActivity } from './crmService.js';
import { formatLeadCode, bogotaDateKey } from '../lib/crmRules.js';
import { LEGAL_ENTITY } from '../components/public/legalEntity.js';
import { displayPhone } from '../lib/whatsappBridge.js';
import {
  parseReferral, originDetailFor, phoneKey, leadPhone, welcomeText, shouldWelcome, shouldNotify, inboundTextFor,
  canReplyFreely, cleanReply, nextStatus, CLOSED_STAGES, PROSPECT_TEXT_MAX,
  consentAnswer, CONSENT_BUTTONS, CONSENT_THANKS_TEXT, CONSENT_DECLINED_TEXT
} from '../lib/whatsappProspects.js';
import { PRIVACY_POLICY_VERSION } from '../lib/privacyPolicy.js';
import { shouldRemindConsent, CONSENT_REMINDER_TEXT } from '../lib/whatsappProspectAgent.js';
import { getProspectAgent } from './whatsappProspectAgentService.js';
import { SERVICE_WINDOW_MS, WINDOW_MARGIN_MS } from '../lib/whatsappAlerts.js';
import { CRM_CHANNELS, channelOf, contactKey, recipientFor } from '../lib/crmChannels.js';

const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const MESSAGES_SHOWN = 300;
/** Cuántas notas de voz de un mismo mensaje (o de varios juntados) se escuchan. */
const VOICE_NOTES_PER_MESSAGE = 3;

const serializeMessage = (row) => ({
  id: row.id,
  direction: row.direction,
  author: row.author,
  authorName: row.authorName || null,
  type: row.type,
  text: row.text,
  status: row.status || null,
  error: row.error || null,
  referral: row.referral || null,
  occurredAt: row.occurredAt
});

const serializeContact = (row, at) => {
  const open = canReplyFreely(row, at);
  const channel = channelOf(row);
  return {
    id: row.id,
    channel: channel.value,
    channelLabel: channel.label,
    username: row.username || null,
    phone: channel.value === 'WHATSAPP' ? displayPhone(row.phone) || null : null,
    profileName: row.profileName || null,
    lastInboundAt: row.lastInboundAt || null,
    dataAuthorizedAt: row.dataAuthorizedAt || null,
    authorizationPending: !row.dataAuthorizedAt,
    botPausedAt: row.botPausedAt || null,
    botPausedReason: row.botPausedReason || null,
    brief: row.brief || null,
    canReply: open,
    windowClosesAt: row.lastInboundAt ? new Date(new Date(row.lastInboundAt).getTime() + SERVICE_WINDOW_MS - WINDOW_MARGIN_MS) : null
  };
};

const isOpenLead = (lead) => Boolean(lead) && !lead.archivedAt && !CLOSED_STAGES.includes(lead.stage);

// Pasadas 24 horas desde el último mensaje de la persona, cada canal deja escribirle de una forma distinta.
const windowClosedMessage = (channel) => (channel.value === 'WHATSAPP'
  ? 'Pasaron más de 24 horas desde el último mensaje de esta persona. WhatsApp solo deja escribirle con una plantilla aprobada; mientras llegan las plantillas, llámala o escríbele por otro medio.'
  : `Pasaron más de 24 horas desde el último mensaje de esta persona. ${channel.label} solo deja responder dentro de ese plazo: cuando vuelva a escribir se abre otra vez; mientras tanto, búscala por otro medio.`);

/**
 * Cómo se le escribe a un contacto: WhatsApp por el puente de siempre (`sendMessage(to, text)`); Instagram y
 * Messenger por la página conectada (`senders.INSTAGRAM(to, text, contact)`). Sin canal disponible, `null`.
 */
const senderFor = (contact, { sendMessage, senders } = {}) => {
  const channel = channelOf(contact).value;
  const fn = senders?.[channel] || (channel === 'WHATSAPP' ? sendMessage : null);
  if (typeof fn !== 'function') return null;
  const to = recipientFor(contact);
  return (text, options) => fn(to, text, contact, options);
};

export const createWhatsAppProspectService = ({
  db = prisma,
  env = process.env,
  now = () => new Date(),
  notify = createNotification,
  resolveOwner = resolveIntakeOwner,
  recipientsFor = intakeRecipients,
  logActivity = addActivity,
  logger = console,
  prospectAgent = undefined
} = {}) => {
  // Bria con IA (src/services/whatsappProspectAgentService.js). `null` la apaga; sin pasarla, la del servicio.
  const agent = () => (prospectAgent === undefined ? (prospectAgent = getProspectAgent()) : prospectAgent);
  const privacyUrl = () => {
    const base = String(env.APP_URL || LEGAL_ENTITY.platformUrl).trim().replace(/\/+$/, '');
    return /^https:\/\//.test(base) ? `${base}/privacidad` : null;
  };

  // La oportunidad abierta de la misma persona, por su número: los últimos 10 dígitos, como sea que esté escrito.
  const openLeadByPhone = async (tx, key) => {
    if (!key) return null;
    const candidates = await tx.crmLead.findMany({
      where: { archivedAt: null, stage: { notIn: CLOSED_STAGES }, phone: { contains: key.slice(-4) } },
      orderBy: { enteredAt: 'desc' },
      take: 20
    });
    return candidates.find((lead) => phoneKey(lead.phone) === key) || null;
  };

  /**
   * «No acepto»: se borra la conversación y el contacto. Si la oportunidad la creó su mensaje y nadie del equipo la ha
   * gestionado, se retira (sin nombre ni número, descartada y archivada); si ya era una oportunidad trabajada, queda
   * una nota y se avisa para que el equipo decida qué más retirar.
   */
  const decline = async (contact, { send, at }) => {
    const outcome = await db.$transaction(async (tx) => {
      const lead = contact.leadId ? await tx.crmLead.findUnique({ where: { id: contact.leadId } }) : null;
      const worked = lead ? await tx.crmActivity.count({ where: { leadId: lead.id, authorId: { not: null } } }) : 0;
      const retire = Boolean(lead) && contact.createdLeadId === lead.id && worked === 0;
      const label = channelOf(contact).label;
      await tx.crmWhatsAppMessage.deleteMany({ where: { contactId: contact.id } });
      await tx.crmWhatsAppContact.delete({ where: { id: contact.id } });
      if (retire) {
        await tx.crmLead.update({
          where: { id: lead.id },
          data: {
            contactName: 'Datos retirados por su titular', phone: null, email: null, company: null, companyKey: null, notes: null,
            stage: 'DESCARTADO', lostReason: 'No autorizó el tratamiento de sus datos', closedAt: at, archivedAt: at, nextAction: null, nextFollowUpAt: null
          }
        });
      } else if (lead) {
        await tx.crmActivity.create({ data: { leadId: lead.id, type: 'NOTA', occurredAt: at, note: `No autorizó por ${label} el tratamiento de sus datos: se borró la conversación. Revisar qué más se debe retirar de esta oportunidad.`, authorId: null } });
      }
      return { lead, retire, label };
    });
    if (send) {
      try { await send(CONSENT_DECLINED_TEXT); }
      catch (failure) { logger.warn?.(`[WhatsApp prospectos] La confirmación del retiro no salió: ${failure.message}`); }
    }
    if (outcome.lead && !outcome.retire) {
      const ownerUserId = outcome.lead.ownerId ? (await db.teamMember.findUnique({ where: { id: outcome.lead.ownerId }, select: { userId: true } }).catch(() => null))?.userId || null : null;
      recipientsFor(db, ownerUserId)
        .then((userIds) => Promise.all(userIds.map((userId) => notify({
          userId,
          type: 'CRM_WHATSAPP_MESSAGE',
          message: `${outcome.lead.contactName || 'Un prospecto'} (${formatLeadCode(outcome.lead.consecutive)}) no autorizó el tratamiento de sus datos por ${outcome.label}.`,
          relatedId: outcome.lead.id,
          url: `/crm/oportunidades/${outcome.lead.id}`
        }))))
        .catch((failure) => logger.error?.('[WhatsApp prospectos] El aviso no salió:', failure?.message || failure));
    }
    return { outcome: 'prospect-declined', leadId: outcome.retire ? null : outcome.lead?.id || null };
  };

  /**
   * Las notas de voz de un prospecto (Rodny, 4 de diciembre de 2026): Bria las «escucha» (se transcriben) y responde a
   * lo que dijo, y el texto queda en la conversación del CRM. Solo con su autorización de datos: sin ella el audio no
   * sale a ningún servicio y queda anotado como «[Nota de voz]». `hear(media)` descarga y transcribe; si falla, la
   * nota queda marcada como no escuchada para que Bria le pida repetirla o escribirla.
   */
  const listen = async (message, waId, hear) => {
    const medias = message.medias || (message.media ? [message.media] : []);
    if (!hear || !medias.some((media) => media?.kind === 'audio')) return message;
    const known = await db.crmWhatsAppContact.findUnique({ where: { waId }, select: { dataAuthorizedAt: true } }).catch(() => null);
    if (!known?.dataAuthorizedAt) return message;
    const heard = [];
    let listened = 0;
    for (const media of medias) {
      if (media?.kind !== 'audio' || listened >= VOICE_NOTES_PER_MESSAGE) { heard.push(media); continue; }
      listened += 1;
      try {
        const transcript = String(await hear(media) || '').trim();
        heard.push(transcript ? { ...media, transcript } : { ...media, unheard: true });
      } catch (failure) {
        logger.warn?.(`[WhatsApp prospectos] Nota de voz sin escuchar: ${failure?.code || failure?.message || failure}`);
        heard.push({ ...media, unheard: true });
      }
    }
    return { ...message, medias: heard, media: undefined };
  };

  /**
   * Un mensaje de alguien que no es del equipo. `send(text)` le responde por el mismo chat y devuelve el
   * identificador de Meta. Nunca lanza hacia el puente por un aviso o una bienvenida que no salió.
   */
  const receive = async (incoming, { send, hear } = {}) => {
    const at = now();
    let message = incoming;
    // Instagram y Messenger (4 de diciembre de 2026) entran por aquí igual que WhatsApp; la persona se guarda con el
    // identificador que Meta le da en ese canal, con prefijo para que nunca choque con un número.
    const channel = CRM_CHANNELS[message.channel] || CRM_CHANNELS.WHATSAPP;
    const waId = channel.value === 'WHATSAPP' ? message.from : contactKey(channel.value, message.from);
    // Meta reenvía un aviso si tardamos: el mismo mensaje no se guarda ni se atiende dos veces.
    if (message.messageId && await db.crmWhatsAppMessage.findUnique({ where: { metaMessageId: message.messageId } }).catch(() => null)) {
      return { outcome: 'duplicate' };
    }
    const answer = consentAnswer(message);
    if (answer === 'DECLINE') {
      const known = await db.crmWhatsAppContact.findUnique({ where: { waId } });
      if (known) return decline(known, { send, at });
    }
    message = await listen(message, waId, hear);
    const referral = parseReferral(message.referral);
    const key = channel.value === 'WHATSAPP' ? phoneKey(message.phone) : null;
    const owner = await resolveOwner(db, env.CRM_INTAKE_OWNER || DEFAULT_INTAKE_OWNER).catch(() => null);
    const saved = await db.$transaction(async (tx) => {
      let contact = await tx.crmWhatsAppContact.findUnique({ where: { waId } });
      if (!contact) {
        contact = await tx.crmWhatsAppContact.create({
          data: {
            waId, phone: channel.value === 'WHATSAPP' ? message.phone || null : null, phoneKey: key, profileName: message.profileName || null,
            ...(channel.value === 'WHATSAPP' ? {} : { channel: channel.value, accountId: message.accountId || null, username: message.username || null })
          }
        });
      }
      const previousInboundAt = contact.lastInboundAt;
      let lead = contact.leadId ? await tx.crmLead.findUnique({ where: { id: contact.leadId } }) : null;
      if (!isOpenLead(lead)) lead = await openLeadByPhone(tx, key || contact.phoneKey);
      let createdLead = false;
      if (!lead) {
        const originDetail = originDetailFor(referral, channel.label);
        const handle = message.username ? `@${message.username}` : null;
        lead = await tx.crmLead.create({
          data: {
            origin: channel.origin,
            originDetail,
            enteredAt: at,
            enteredAtEstimated: false,
            contactName: message.profileName || contact.profileName || handle || leadPhone(message.phone) || `Prospecto de ${channel.label}`,
            phone: channel.value === 'WHATSAPP' ? leadPhone(message.phone || contact.phone) : null,
            ...(handle && channel.value === 'INSTAGRAM' ? { notes: `Instagram: ${handle}` } : {}),
            stage: 'POR_GESTIONAR',
            ownerId: owner?.id || null,
            nextAction: `Responder por ${channel.label}`,
            nextFollowUpAt: new Date(`${bogotaDateKey(at)}T00:00:00.000Z`),
            createdById: null
          }
        });
        await tx.crmActivity.create({
          data: { leadId: lead.id, type: 'NOTA', occurredAt: at, note: `Llegó por ${channel.label}. ${originDetail}.`, result: 'Pendiente de primera respuesta.', authorId: null }
        });
        createdLead = true;
      }
      contact = await tx.crmWhatsAppContact.update({
        where: { id: contact.id },
        data: {
          leadId: lead.id,
          lastInboundAt: at,
          ...(createdLead ? { createdLeadId: lead.id } : {}),
          ...(message.phone && channel.value === 'WHATSAPP' ? { phone: message.phone, phoneKey: key } : {}),
          ...(message.profileName ? { profileName: message.profileName } : {}),
          ...(message.username ? { username: message.username } : {})
        }
      });
      await tx.crmWhatsAppMessage.create({
        data: {
          contactId: contact.id, leadId: lead.id, direction: 'IN', author: 'CONTACT', metaMessageId: message.messageId || null,
          type: String(message.type || 'text').slice(0, 30), text: inboundTextFor(message), referral: referral || undefined, occurredAt: at
        }
      });
      await tx.crmLead.update({ where: { id: lead.id }, data: { updatedAt: at } });
      return { contact, lead, createdLead, previousInboundAt };
    });

    const { contact, lead, createdLead, previousInboundAt } = saved;
    let turn = null;
    const record = async (text, extra = {}) => {
      const metaMessageId = await send(text, extra);
      await db.crmWhatsAppMessage.create({ data: { contactId: contact.id, leadId: lead.id, direction: 'OUT', author: 'BRIA', authorName: 'Bria', metaMessageId: metaMessageId || null, text, status: 'SENT', occurredAt: now() } });
    };
    if (answer === 'ACCEPT' && !contact.dataAuthorizedAt && contact.welcomedAt) {
      // La prueba de la autorización: cuándo y con qué versión de la política, en el contacto y en la oportunidad.
      await db.crmWhatsAppContact.update({ where: { id: contact.id }, data: { dataAuthorizedAt: at, dataAuthorizationVersion: PRIVACY_POLICY_VERSION } });
      await db.crmActivity.create({ data: { leadId: lead.id, type: 'NOTA', occurredAt: at, note: `Autorizó por ${channel.label} el tratamiento de sus datos (política ${PRIVACY_POLICY_VERSION}).`, authorId: null } })
        .catch((failure) => logger.warn?.(`[WhatsApp prospectos] La autorización quedó en el contacto pero no en la oportunidad: ${failure.message}`));
      contact.dataAuthorizedAt = at;
      // Con Bria activa, ella agradece y sigue con lo que la persona ya contó; si no, el agradecimiento fijo.
      if (send && agent()?.active(contact, at)) turn = { justAuthorized: true };
      else if (send) {
        try { await record(CONSENT_THANKS_TEXT); await db.crmWhatsAppContact.update({ where: { id: contact.id }, data: { lastOutboundAt: now() } }); }
        catch (failure) { logger.warn?.(`[WhatsApp prospectos] El agradecimiento no salió: ${failure.message}`); }
      }
    } else if (send && !contact.dataAuthorizedAt && shouldWelcome(contact, at)) {
      const text = welcomeText({ name: contact.profileName, privacyUrl: privacyUrl(), channel: channel.value });
      try {
        const metaMessageId = await send(text, { buttons: CONSENT_BUTTONS });
        await db.crmWhatsAppMessage.create({ data: { contactId: contact.id, leadId: lead.id, direction: 'OUT', author: 'BRIA', authorName: 'Bria', metaMessageId: metaMessageId || null, text, status: 'SENT', occurredAt: now() } });
        await db.crmWhatsAppContact.update({ where: { id: contact.id }, data: { welcomedAt: at, lastOutboundAt: now() } });
      } catch (failure) {
        logger.warn?.(`[WhatsApp prospectos] La bienvenida no salió: ${failure.message}`);
      }
    } else if (send && contact.dataAuthorizedAt) {
      turn = {};
    } else if (send && shouldRemindConsent(contact, at)) {
      // Escribió sin tocar «Acepto»: sin autorización su mensaje no va a la IA; se le recuerda con los botones.
      try {
        await record(CONSENT_REMINDER_TEXT, { buttons: CONSENT_BUTTONS });
        await db.crmWhatsAppContact.update({ where: { id: contact.id }, data: { consentReminderAt: at, lastOutboundAt: now() } });
      } catch (failure) {
        logger.warn?.(`[WhatsApp prospectos] El recordatorio de autorización no salió: ${failure.message}`);
      }
    }

    if (shouldNotify({ createdLead, previousInboundAt }, at)) {
      const name = lead.contactName || lead.company || `Prospecto de ${channel.label}`;
      const code = formatLeadCode(lead.consecutive);
      const ownerUserId = lead.ownerId ? (await db.teamMember.findUnique({ where: { id: lead.ownerId }, select: { userId: true } }).catch(() => null))?.userId || null : null;
      recipientsFor(db, ownerUserId)
        .then((userIds) => Promise.all(userIds.map((userId) => notify({
          userId,
          type: 'CRM_WHATSAPP_MESSAGE',
          message: createdLead ? `Nuevo lead por ${channel.label}: ${name} (${code}). ${lead.originDetail || ''}`.trim() : `${name} (${code}) volvió a escribir por ${channel.label}.`,
          relatedId: lead.id,
          url: `/crm/oportunidades/${lead.id}`
        }))))
        .catch((failure) => logger.error?.('[WhatsApp prospectos] El aviso no salió:', failure?.message || failure));
    }
    let agentResult = null;
    if (turn && agent()) {
      try { agentResult = await agent().respond({ contact, lead, send: (text) => send(text), ...turn }); }
      catch (failure) { logger.warn?.(`[WhatsApp prospectos] Bria no pudo atender: ${failure.message}`); }
    }
    return { outcome: createdLead ? 'prospect-new' : 'prospect-message', leadId: lead.id, ...(agentResult ? { agent: agentResult } : {}) };
  };

  /** La conversación de WhatsApp de una oportunidad, para su ficha. */
  const conversationForLead = async (leadId) => {
    const at = now();
    const lead = await db.crmLead.findUnique({ where: { id: leadId }, select: { id: true } });
    if (!lead) throw httpError(404, 'Oportunidad no encontrada.');
    const contacts = await db.crmWhatsAppContact.findMany({ where: { leadId }, orderBy: { lastInboundAt: 'desc' } });
    const rows = await db.crmWhatsAppMessage.findMany({ where: { leadId }, orderBy: { occurredAt: 'desc' }, take: MESSAGES_SHOWN });
    return { contacts: contacts.map((row) => serializeContact(row, at)), messages: rows.reverse().map(serializeMessage), maxLength: PROSPECT_TEXT_MAX, briaAvailable: Boolean(agent()?.available()) };
  };

  /**
   * Un mensaje que salió de la página sin pasar por Intelligence: alguien del equipo respondió desde la bandeja de
   * Meta (Business Suite o la app de Instagram). Queda en la conversación y toma la conversación, como responder desde
   * la ficha. Lo que mandamos nosotros vuelve como eco con el mismo identificador y no se repite.
   */
  const recordEcho = async (message) => {
    const channel = CRM_CHANNELS[message.channel];
    if (!channel || channel.value === 'WHATSAPP') return { outcome: 'ignored' };
    if (message.messageId && await db.crmWhatsAppMessage.findUnique({ where: { metaMessageId: message.messageId } }).catch(() => null)) return { outcome: 'duplicate' };
    const contact = await db.crmWhatsAppContact.findUnique({ where: { waId: contactKey(channel.value, message.from) } });
    if (!contact?.leadId) return { outcome: 'ignored' };
    const at = message.at instanceof Date ? message.at : now();
    await db.crmWhatsAppMessage.create({
      data: { contactId: contact.id, leadId: contact.leadId, direction: 'OUT', author: 'TEAM', authorName: `Equipo (desde ${channel.label})`, metaMessageId: message.messageId || null, type: String(message.type || 'text').slice(0, 30), text: inboundTextFor(message), status: 'SENT', occurredAt: at }
    });
    await db.crmWhatsAppContact.update({ where: { id: contact.id }, data: { lastOutboundAt: at, ...(contact.botPausedAt ? {} : { botPausedAt: at, botPausedReason: `Alguien del equipo respondió desde ${channel.label}.` }) } });
    return { outcome: 'echo', leadId: contact.leadId };
  };

  /**
   * Una respuesta del equipo desde la ficha. `sendMessage(to, text)` la manda por Meta y devuelve su identificador.
   * Queda en la conversación y como gestión «WhatsApp» de la oportunidad (cuenta como primer contacto).
   */
  const reply = async (leadId, payload = {}, actor = {}, { sendMessage, senders } = {}) => {
    const cleaned = cleanReply(payload.text);
    if (cleaned.error) throw httpError(400, cleaned.error);
    const at = now();
    const contact = await db.crmWhatsAppContact.findFirst({ where: { leadId }, orderBy: { lastInboundAt: 'desc' } });
    if (!contact) throw httpError(404, 'Esta oportunidad no tiene una conversación.');
    const channel = channelOf(contact);
    const send = senderFor(contact, { sendMessage, senders });
    if (!send) throw httpError(503, `${channel.label} todavía no está conectado en el servidor.`);
    if (!canReplyFreely(contact, at)) throw httpError(409, windowClosedMessage(channel));
    const userId = actor.userId || actor.id || null;
    const author = userId ? await db.user.findUnique({ where: { id: userId }, select: { name: true } }).catch(() => null) : null;
    let metaMessageId;
    try { metaMessageId = await send(cleaned.text); }
    catch (failure) {
      logger.warn?.(`[Prospectos ${channel.label}] Una respuesta del equipo no salió: ${failure.message}`);
      throw httpError(502, `${channel.label} no aceptó el mensaje. Inténtalo de nuevo en un momento.`);
    }
    const row = await db.crmWhatsAppMessage.create({
      data: { contactId: contact.id, leadId, direction: 'OUT', author: 'TEAM', authorId: userId, authorName: author?.name || null, metaMessageId: metaMessageId || null, text: cleaned.text, status: 'SENT', occurredAt: at }
    });
    // Quien responde desde la ficha toma la conversación: Bria deja de contestar hasta que se la devuelvan.
    await db.crmWhatsAppContact.update({ where: { id: contact.id }, data: { lastOutboundAt: at, ...(contact.botPausedAt ? {} : { botPausedAt: at, botPausedReason: `${author?.name || 'El equipo'} respondió desde la ficha.` }) } });
    let lead = null;
    try {
      lead = (await logActivity(db, leadId, { type: channel.value === 'WHATSAPP' ? 'WHATSAPP' : 'MENSAJE_REDES', occurredAt: at.toISOString(), note: cleaned.text.slice(0, 500), result: channel.value === 'WHATSAPP' ? 'Enviado desde Intelligence' : `Enviado por ${channel.label} desde Intelligence` }, actor, at)).lead;
    } catch (failure) {
      logger.warn?.(`[WhatsApp prospectos] El mensaje salió pero no quedó como gestión: ${failure.message}`);
    }
    return { message: serializeMessage(row), lead };
  };

  /** Los estados de entrega que manda Meta (enviado, entregado, leído, fallido) sobre los mensajes que salieron. */
  const recordStatuses = async (statuses = []) => {
    for (const { messageId, status } of statuses) {
      const row = await db.crmWhatsAppMessage.findUnique({ where: { metaMessageId: messageId } }).catch(() => null);
      if (!row || row.direction !== 'OUT') continue;
      const next = nextStatus(row.status, status);
      if (next !== row.status) await db.crmWhatsAppMessage.update({ where: { id: row.id }, data: { status: next } });
    }
  };

  /** El equipo toma la conversación o se la devuelve a Bria. */
  // Al devolverle la conversación, si lo último lo escribió la persona y nadie le respondió, Bria lo contesta
  // enseguida (Rodny, 26 de noviembre de 2026: el cliente había preguntado algo más y Bria no siguió).
  const setBria = async (leadId, payload = {}, actor = {}, { sendMessage, senders } = {}) => {
    if (typeof payload.active !== 'boolean') throw httpError(400, 'Indica si Bria atiende o no esta conversación.');
    if (!agent() || (payload.active && !agent().available())) throw httpError(409, 'Bria no puede atender prospectos todavía: falta activar la IA en el servidor.');
    const row = await agent().setActive(leadId, payload, actor);
    let agentResult = null;
    const send = payload.active ? senderFor(row, { sendMessage, senders }) : null;
    if (send) {
      const [last] = await db.crmWhatsAppMessage.findMany({ where: { contactId: row.id }, orderBy: { occurredAt: 'desc' }, take: 1 });
      const lead = last?.direction === 'IN' ? await db.crmLead.findUnique({ where: { id: leadId } }) : null;
      if (lead) {
        try { agentResult = await agent().respond({ contact: row, lead, send: (text) => send(text) }); }
        catch (failure) { logger.warn?.(`[WhatsApp prospectos] Bria no pudo retomar la conversación: ${failure.message}`); }
      }
    }
    const contact = agentResult ? await db.crmWhatsAppContact.findUnique({ where: { id: row.id } }) : row;
    return { contact: serializeContact(contact || row, now()), ...(agentResult ? { agent: agentResult } : {}) };
  };

  return { receive, recordEcho, conversationForLead, reply, recordStatuses, setBria };
};

let instance;
export const getWhatsAppProspectService = () => instance ||= createWhatsAppProspectService();
