// Canales del CRM (Rodny, 4 de diciembre de 2026: «¿podemos conectar el CRM a Facebook e IG de una vez?»). Los
// prospectos ya entraban por WhatsApp; ahora también por los mensajes directos de Instagram, por Messenger (la
// página de Facebook) y por los formularios de los anuncios de Meta. Aquí viven las reglas puras: cómo se llama cada
// canal, cómo se reconoce a la misma persona y cómo se lee lo que Meta manda. El servicio
// (src/services/crmMetaChannelService.js) guarda, responde y avisa con el mismo motor de prospectos de WhatsApp.

import { isMetaMediaUrl } from './whatsappBridge.js';

// Dónde guarda Meta los audios de Instagram y Messenger: sus servidores de siempre o el de Instagram, por https.
const isMessagingMediaUrl = (value) => {
  if (isMetaMediaUrl(value)) return true;
  try { const url = new URL(String(value || '')); return url.protocol === 'https:' && (url.hostname === 'cdninstagram.com' || url.hostname.endsWith('.cdninstagram.com')); }
  catch { return false; }
};

/** Los canales de una conversación con un prospecto. WhatsApp es el de siempre; los otros dos llegan por la página. */
export const CRM_CHANNELS = Object.freeze({
  WHATSAPP: Object.freeze({ value: 'WHATSAPP', label: 'WhatsApp', origin: 'WHATSAPP', prefix: '' }),
  INSTAGRAM: Object.freeze({ value: 'INSTAGRAM', label: 'Instagram', origin: 'INSTAGRAM', prefix: 'ig:' }),
  MESSENGER: Object.freeze({ value: 'MESSENGER', label: 'Messenger', origin: 'FACEBOOK', prefix: 'fb:' })
});

/** El canal de un contacto. Los contactos de antes de esta versión no lo tienen: son de WhatsApp. */
export const channelOf = (contact) => CRM_CHANNELS[contact?.channel] || CRM_CHANNELS.WHATSAPP;
export const channelLabel = (value) => (CRM_CHANNELS[value] || CRM_CHANNELS.WHATSAPP).label;

/**
 * La llave única de la persona en la tabla de contactos. En WhatsApp es su número o su BSUID, como siempre; en
 * Instagram y Messenger, el identificador que Meta le da para esa página, con un prefijo para que nunca choque.
 */
export const contactKey = (channel, scopedId) => `${(CRM_CHANNELS[channel] || CRM_CHANNELS.WHATSAPP).prefix}${String(scopedId || '').trim()}`;

/** A quién se le responde: en WhatsApp el número (o el BSUID); en los otros, el identificador sin el prefijo. */
export const recipientFor = (contact) => {
  const channel = channelOf(contact);
  if (channel.value === 'WHATSAPP') return contact?.phone || contact?.waId || null;
  const key = String(contact?.waId || '');
  return key.startsWith(channel.prefix) ? key.slice(channel.prefix.length) : null;
};

const clip = (value, max) => {
  const text = String(value ?? '').trim();
  return text ? text.slice(0, max) : null;
};
const isScopedId = (value) => /^\d{1,30}$/.test(String(value || ''));

/**
 * El anuncio del que vino la persona, en la misma forma que manda WhatsApp, para que el CRM lo guarde y lo nombre igual
 * (`parseReferral` y `originDetailFor` de whatsappProspects.js). Meta lo manda en `message.referral` o en un aviso
 * `referral` aparte (abrió el chat desde el anuncio sin escribir todavía).
 */
export const referralFromMeta = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  const source = String(raw.source || '').toUpperCase();
  const context = raw.ads_context_data && typeof raw.ads_context_data === 'object' ? raw.ads_context_data : {};
  const adId = clip(raw.ad_id, 60);
  if (source !== 'ADS' && !adId) return null;
  return {
    source_type: 'ad',
    source_id: adId,
    headline: clip(context.ad_title, 200),
    body: clip(raw.ref, 200)
  };
};

/** Lo que Meta manda como adjunto, en el nombre corto que usa el CRM («[Foto]», «[Video]»…). */
const ATTACHMENT_KINDS = Object.freeze({ image: 'image', video: 'video', audio: 'audio', file: 'document', ig_reel: 'video', reel: 'video', story_mention: 'image', share: 'document', fallback: 'document', sticker: 'sticker' });

/**
 * Los mensajes de un aviso de Meta para la página (`object: page`, Messenger) o para su Instagram (`object: instagram`).
 * Devuelve `[{ channel, accountId, from, messageId, text, replyId, type, medias, referral, echo, appId, at }]`.
 * `echo` es un mensaje que salió de la página: lo mandamos nosotros (trae nuestro `app_id`) o alguien del equipo lo
 * escribió desde la bandeja de Meta. Lo que no se entiende se descarta sin error.
 */
export const parseMetaMessaging = (body) => {
  const object = String(body?.object || '');
  const channel = object === 'instagram' ? 'INSTAGRAM' : object === 'page' ? 'MESSENGER' : null;
  if (!channel) return [];
  const out = [];
  for (const entry of Array.isArray(body?.entry) ? body.entry : []) {
    const accountId = clip(entry?.id, 40);
    for (const event of Array.isArray(entry?.messaging) ? entry.messaging : []) {
      const message = event?.message && typeof event.message === 'object' ? event.message : null;
      const echo = Boolean(message?.is_echo);
      // En un eco, quien escribe es la página y la persona es el destinatario.
      const person = clip(echo ? event?.recipient?.id : event?.sender?.id, 40);
      if (!person || !isScopedId(person) || person === accountId) continue;
      const seconds = Number(event?.timestamp);
      const at = Number.isFinite(seconds) && seconds > 0 ? new Date(seconds) : null;
      if (message) {
        if (message.is_deleted || message.is_unsupported) continue;
        const attachments = Array.isArray(message.attachments) ? message.attachments : [];
        // De una nota de voz se guarda su dirección en los servidores de Meta, para escucharla (4 de diciembre de 2026).
        const medias = attachments.map((item) => {
          const kind = ATTACHMENT_KINDS[String(item?.type || '')] || 'document';
          const url = kind === 'audio' && isMessagingMediaUrl(item?.payload?.url) ? String(item.payload.url) : null;
          return url ? { kind, url } : { kind };
        }).slice(0, 10);
        out.push({
          channel, accountId, from: person,
          messageId: clip(message.mid, 200),
          text: clip(message.text, 64000),
          replyId: clip(message.quick_reply?.payload, 200),
          type: message.text ? 'text' : medias[0]?.kind || 'text',
          medias,
          referral: referralFromMeta(message.referral),
          echo,
          appId: message.app_id != null ? String(message.app_id) : null,
          at
        });
      } else if (event?.postback && typeof event.postback === 'object') {
        out.push({
          channel, accountId, from: person,
          messageId: clip(event.postback.mid, 200),
          text: clip(event.postback.title, 500),
          replyId: clip(event.postback.payload, 200),
          type: 'text', medias: [], referral: referralFromMeta(event.postback.referral), echo: false, appId: null, at
        });
      } else if (event?.referral && typeof event.referral === 'object') {
        // Abrió el chat desde un anuncio y todavía no escribe: se recuerda el anuncio para su primer mensaje.
        const referral = referralFromMeta(event.referral);
        if (referral) out.push({ channel, accountId, from: person, messageId: null, text: null, replyId: null, type: 'referral', medias: [], referral, echo: false, appId: null, at });
      }
    }
  }
  return out;
};

/** Los formularios de anuncios que llegaron por el aviso de la página: `[{ leadgenId, pageId, formId, adId, at }]`. */
export const parseLeadgen = (body) => {
  if (String(body?.object || '') !== 'page') return [];
  const out = [];
  for (const entry of Array.isArray(body?.entry) ? body.entry : []) {
    for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
      if (change?.field !== 'leadgen') continue;
      const value = change.value || {};
      const leadgenId = clip(value.leadgen_id, 40);
      if (!leadgenId || !isScopedId(leadgenId)) continue;
      const seconds = Number(value.created_time);
      out.push({
        leadgenId,
        pageId: clip(value.page_id ?? entry?.id, 40),
        formId: clip(value.form_id, 40),
        adId: clip(value.ad_id, 40),
        at: Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null
      });
    }
  }
  return out;
};

const plain = (value) => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const FIELD_ROLES = Object.freeze({
  full_name: 'name', nombre_completo: 'name', name: 'name', nombre: 'name',
  first_name: 'first', nombre_de_pila: 'first', last_name: 'last', apellido: 'last', apellidos: 'last',
  email: 'email', correo: 'email', correo_electronico: 'email', work_email: 'email',
  phone_number: 'phone', phone: 'phone', telefono: 'phone', celular: 'phone', numero_de_telefono: 'phone', whatsapp: 'phone',
  company_name: 'company', company: 'company', empresa: 'company', nombre_de_la_empresa: 'company', marca: 'company',
  city: 'city', ciudad: 'city', job_title: 'job', cargo: 'job'
});

/**
 * Lo que la persona llenó en el formulario del anuncio, ordenado para la oportunidad: nombre, correo, teléfono,
 * empresa, y el resto de preguntas como líneas «pregunta: respuesta» para la nota.
 */
export const leadFromForm = (fieldData = []) => {
  const known = {};
  const answers = [];
  for (const field of Array.isArray(fieldData) ? fieldData : []) {
    const name = clip(field?.name, 120);
    const value = (Array.isArray(field?.values) ? field.values : []).map((item) => clip(item, 500)).filter(Boolean).join(', ');
    if (!name || !value) continue;
    const role = FIELD_ROLES[plain(name)];
    if (role && !known[role]) known[role] = value;
    else answers.push(`${name.replace(/_/g, ' ')}: ${value}`);
  }
  const contactName = known.name || [known.first, known.last].filter(Boolean).join(' ') || null;
  return {
    contactName: contactName ? contactName.slice(0, 200) : null,
    email: known.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(known.email) ? known.email.toLowerCase().slice(0, 200) : null,
    phone: known.phone ? known.phone.slice(0, 40) : null,
    company: known.company ? known.company.slice(0, 200) : null,
    city: known.city || null,
    answers: answers.slice(0, 30)
  };
};

/** El origen de un formulario de anuncio: Instagram si Meta dice que se llenó allí; si no, Facebook. */
export const formOrigin = (platform) => (String(platform || '').toLowerCase() === 'ig' ? 'INSTAGRAM' : 'FACEBOOK');

/** El «detalle del origen» de un formulario: el anuncio o el formulario, o que no vino de pauta. */
export const formOriginDetail = ({ adName = null, formName = null, campaignName = null, organic = false } = {}) => {
  if (organic) return `Formulario de Meta sin pauta${formName ? `: ${formName}` : ''}`.slice(0, 250);
  const name = adName || campaignName || formName;
  return (name ? `Formulario del anuncio: ${name}` : 'Formulario de un anuncio de Meta').slice(0, 250);
};

/** Respuestas rápidas de Instagram y Messenger: hasta 13 opciones de 20 caracteres. */
export const quickRepliesFor = (buttons = []) => buttons.slice(0, 13).map((button) => ({ content_type: 'text', title: String(button.label).slice(0, 20), payload: String(button.id).slice(0, 1000) }));

/** Instagram y Messenger no muestran la *negrita* de WhatsApp: se quitan los asteriscos y guiones bajos de formato. */
export const plainForMeta = (text) => String(text || '')
  .replace(/\*([^*\n]+)\*/g, '$1')
  .replace(/(^|\s)_([^_\n]+)_(?=\s|$|[.,;:!?])/g, '$1$2')
  .replace(/~([^~\n]+)~/g, '$1');

/** Instagram corta cada mensaje en 1.000 caracteres y Messenger en 2.000: se parte en trozos por párrafo o frase. */
export const META_TEXT_MAX = Object.freeze({ INSTAGRAM: 1000, MESSENGER: 2000 });
export const splitForMeta = (text, max = 1000) => {
  const parts = [];
  let rest = String(text || '').trim();
  while (rest.length > max) {
    const slice = rest.slice(0, max);
    const cut = Math.max(slice.lastIndexOf('\n\n'), slice.lastIndexOf('. ') + 1, slice.lastIndexOf('\n'));
    const at = cut > max * 0.4 ? cut : slice.lastIndexOf(' ') > max * 0.4 ? slice.lastIndexOf(' ') : max;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) parts.push(rest);
  return parts;
};
