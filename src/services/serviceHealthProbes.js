import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { Storage } from '@google-cloud/storage';
import nodemailer from 'nodemailer';
import prisma from '../lib/prisma.js';
import { AI_MODELS } from '../config/aiConfig.js';
import { META_GRAPH_ORIGIN, META_GRAPH_VERSION } from './metaGraphService.js';
import { fetchOfficialUsdCopRate } from './exchangeRateService.js';
import { classifyHttpFailure, classifyNetworkFailure } from '../lib/serviceHealth.js';
import { isWorkingTime } from '../lib/briaNudges.js';

/**
 * Las comprobaciones del semáforo de servicios (4 de octubre de 2026).
 *
 * Todas son de solo lectura y gratuitas: a Claude y a OpenAI se les pregunta si existe el modelo, a Fireflies
 * quién es el usuario, a Meta de quién es el token, a cada bucket si existe, al correo solo se le
 * inicia sesión. Nunca se envía contenido a un proveedor de IA, por eso no pasan por `governedFetch`
 * ni ensucian el registro de uso de IA; su rastro queda en `ServiceHealthCheck`.
 *
 * Además del chequeo activo, algunas miran el uso real (llamadas fallidas, minutas esperando a la IA,
 * cuentas de clientes que piden reconectar): un proveedor puede contestar a la pregunta fácil y
 * fallar en el trabajo de verdad. Si esa lectura falla, se ignora: no puede tumbar la comprobación.
 */

const PROBE_TIMEOUT_MS = 10 * 1000;
const RECENT_USAGE_MS = 15 * 60 * 1000;
const MIN_CALLS_FOR_ERROR_RATE = 5;
const ERROR_RATE_WARN = 0.3;
const SLOW = { database: 2000, http: 5000 };
const CALENDAR_STALE_MS = 30 * 60 * 1000;
const MAIL_STALE_MS = 45 * 60 * 1000;
const SHEETS_STALE_MS = 3 * 60 * 60 * 1000;
const TRM_STALE_DAYS = 5;
// El vigilante externo corre cada 10 minutos, pero GitHub puede retrasar una corrida programada.
const UPTIME_WORKFLOW_FILE = 'uptime.yml';
const UPTIME_STALE_MINUTES = 45;

// Los buzones de Bria viven en la base lateral; aquí solo se leen sus columnas públicas, nunca la contraseña.
const defaultReadMailAccounts = async () => {
  const { getSidecarPool } = await import('../lib/sidecarPool.js');
  const { rows } = await getSidecarPool().query('SELECT email, is_active, last_read_at, last_error FROM bria_memory.mail_accounts');
  return rows.map((row) => ({ email: row.email, isActive: row.is_active, lastReadAt: row.last_read_at, lastError: row.last_error }));
};

const result = (status, message, extra = {}) => ({ status, message, critical: false, errorCode: null, ...extra });
const notConfigured = (message) => result('NOT_CONFIGURED', message);
const fail = (failure) => result('FAIL', failure.message, { critical: failure.critical, errorCode: failure.errorCode });

const withTimeout = (promise, ms = PROBE_TIMEOUT_MS) => {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), ms);
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

const readJson = async (response) => {
  try {
    return await response.json();
  } catch {
    return null;
  }
};

const plural = (count, singular, pluralForm) => `${count} ${count === 1 ? singular : pluralForm}`;

const s3ErrorFailure = (error, bucket) => {
  const status = error?.$metadata?.httpStatusCode;
  if (status === 404 || error?.name === 'NotFound' || error?.name === 'NoSuchBucket') {
    return { critical: true, errorCode: 'HTTP_404', message: `El bucket «${bucket}» no existe.` };
  }
  if (status) return classifyHttpFailure(status);
  return classifyNetworkFailure(error);
};

export const createServiceHealthProbes = ({
  env = process.env,
  db = prisma,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  clock = () => Date.now(),
  createS3Client = (config) => new S3Client({
    endpoint: config.endpoint,
    region: config.region || 'us-east-1',
    forcePathStyle: config.forcePathStyle ?? true,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey }
  }),
  createGcsClient = ({ projectId, credentials }) => new Storage({ projectId, credentials }),
  createMailTransport = (config) => nodemailer.createTransport(config),
  fetchTrm = () => fetchOfficialUsdCopRate(),
  readMailAccounts = defaultReadMailAccounts
} = {}) => {
  const safe = async (read) => {
    try {
      return await read();
    } catch {
      return null;
    }
  };

  const timed = async (run) => {
    const startedAt = clock();
    const value = await run();
    return { value, latencyMs: Math.max(0, Math.round(clock() - startedAt)) };
  };

  const get = (url, headers) => fetchImpl(url, { method: 'GET', headers, redirect: 'error', signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) });

  /** Cuántas llamadas reales a este proveedor fallaron en el último cuarto de hora. */
  const recentErrorRate = async (provider) => {
    const rows = await safe(() => db.aiUsageEvent.groupBy({
      by: ['outcome'],
      where: { provider, occurredAt: { gte: new Date(now().getTime() - RECENT_USAGE_MS) } },
      _count: { _all: true }
    }));
    if (!rows) return null;
    // Una llamada bloqueada por el gobierno de IA no es una caída del proveedor.
    const total = rows.filter((row) => row.outcome !== 'BLOCKED').reduce((sum, row) => sum + row._count._all, 0);
    const errors = rows.find((row) => row.outcome === 'ERROR')?._count._all || 0;
    if (total < MIN_CALLS_FOR_ERROR_RATE || errors / total < ERROR_RATE_WARN) return null;
    return `${errors} de ${total} llamadas reales fallaron en los últimos 15 minutos.`;
  };

  const slowOrOk = (latencyMs, threshold, okMessage) => (latencyMs > threshold
    ? result('WARN', `Responde, pero lento (${(latencyMs / 1000).toFixed(1)} s).`, { latencyMs })
    : result('OK', okMessage, { latencyMs }));

  const s3Probe = async ({ endpoint, accessKeyId, secretAccessKey, bucket, region, forcePathStyle }) => {
    if (!accessKeyId || !secretAccessKey || !bucket) return null;
    const client = createS3Client({ endpoint, accessKeyId, secretAccessKey, ...(region ? { region } : {}), ...(forcePathStyle === undefined ? {} : { forcePathStyle }) });
    try {
      const { latencyMs } = await timed(() => withTimeout(client.send(new HeadBucketCommand({ Bucket: bucket }))));
      return slowOrOk(latencyMs, SLOW.http, `El bucket «${bucket}» responde.`);
    } catch (error) {
      return fail(s3ErrorFailure(error, bucket));
    }
  };

  const probes = {
    async database() {
      const { latencyMs } = await timed(() => withTimeout(db.$queryRaw`SELECT 1`));
      return slowOrOk(latencyMs, SLOW.database, 'Responde con normalidad.');
    },

    async claude() {
      if (!env.ANTHROPIC_API_KEY) return notConfigured('Falta la clave de la API de Claude.');
      const headers = { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' };
      const model = AI_MODELS.fast;
      const { value: response, latencyMs } = await timed(() => get(`https://api.anthropic.com/v1/models/${encodeURIComponent(model)}`, headers));
      if (!response.ok) {
        const body = await readJson(response);
        if (response.status === 404) return fail({ critical: true, errorCode: 'HTTP_404', message: `El modelo «${model}» no existe o la cuenta no tiene acceso.` });
        return fail(classifyHttpFailure(response.status, { code: body?.error?.type }));
      }
      const chatModel = /^claude-/.test(String(env.BRIA_CHAT_MODEL || '').trim()) ? env.BRIA_CHAT_MODEL.trim() : null;
      if (chatModel && chatModel !== model) {
        const chatResponse = await get(`https://api.anthropic.com/v1/models/${encodeURIComponent(chatModel)}`, headers);
        if (!chatResponse.ok) {
          const body = await readJson(chatResponse);
          if (chatResponse.status === 404) return fail({ critical: true, errorCode: 'HTTP_404', message: `El modelo de Bria «${chatModel}» no está disponible.` });
          return fail(classifyHttpFailure(chatResponse.status, { code: body?.error?.type }));
        }
      }
      const [errorRate, waitingMinutes] = await Promise.all([
        recentErrorRate('anthropic'),
        safe(() => db.meetingMinute.count({ where: { status: 'PENDING_PROVIDER' } }))
      ]);
      if (errorRate) return result('WARN', errorRate, { latencyMs });
      if (waitingMinutes > 0) {
        return result('WARN', `${plural(waitingMinutes, 'minuta espera', 'minutas esperan')} a que la IA vuelva a atender.`, { latencyMs });
      }
      return slowOrOk(latencyMs, SLOW.http, 'Responde con normalidad.');
    },

    // Lo único que queda en OpenAI: el dictado (audio a texto) y los vectores de la memoria de reuniones.
    async openai() {
      if (!env.OPENAI_API_KEY) return notConfigured('Falta la clave de OpenAI (dictado y memoria de reuniones).');
      const model = AI_MODELS.memoryEmbedding;
      const { value: response, latencyMs } = await timed(() => get(
        `https://api.openai.com/v1/models/${encodeURIComponent(model)}`,
        { Authorization: `Bearer ${env.OPENAI_API_KEY}` }
      ));
      if (!response.ok) {
        const body = await readJson(response);
        if (response.status === 404) return fail({ critical: true, errorCode: 'HTTP_404', message: `El modelo «${model}» no existe o la cuenta no tiene acceso.` });
        return fail(classifyHttpFailure(response.status, { code: body?.error?.code }));
      }
      const errorRate = await recentErrorRate('openai');
      if (errorRate) return result('WARN', errorRate, { latencyMs });
      return slowOrOk(latencyMs, SLOW.http, 'Responde con normalidad.');
    },

    async fireflies() {
      if (!env.FIREFLIES_API_KEY) return notConfigured('Falta la clave de Fireflies.');
      const { value: response, latencyMs } = await timed(() => fetchImpl('https://api.fireflies.ai/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.FIREFLIES_API_KEY}` },
        body: JSON.stringify({ query: '{ user { user_id } }' }),
        redirect: 'error',
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS)
      }));
      const body = await readJson(response);
      if (!response.ok) return fail(classifyHttpFailure(response.status));
      if (body?.errors?.length) {
        const code = String(body.errors[0]?.extensions?.code || '');
        const auth = /auth|api_key|forbidden|unauth/i.test(`${code} ${body.errors[0]?.message || ''}`);
        return fail(auth
          ? { critical: true, errorCode: 'AUTH', message: 'Fireflies rechazó la clave: hay que revisarla.' }
          : { critical: false, errorCode: 'GRAPHQL', message: 'Fireflies respondió con un error.' });
      }
      const errorRate = await recentErrorRate('fireflies');
      if (errorRate) return result('WARN', errorRate, { latencyMs });
      return slowOrOk(latencyMs, SLOW.http, 'Responde con normalidad.');
    },

    async 'google-calendar'() {
      if (!env.GOOGLE_OAUTH_CLIENT_ID || !env.GOOGLE_OAUTH_CLIENT_SECRET) return notConfigured('Faltan las credenciales de Google.');
      // La sincronización corre cada 5 minutos y marca la cuenta en cuanto Google la rechaza: leer ese
      // estado dice lo mismo que preguntarle a Google, sin gastar una llamada más.
      const connections = await db.googleCalendarConnection.findMany({ select: { email: true, isActive: true, lastSyncedAt: true } });
      if (!connections.length) return notConfigured('No hay ninguna cuenta de Google conectada.');
      const active = connections.filter((connection) => connection.isActive);
      const inactive = connections.filter((connection) => !connection.isActive);
      if (!active.length) {
        return fail({ critical: true, errorCode: 'REAUTH_REQUIRED', message: 'Todas las cuentas de Google piden volver a conectarse.' });
      }
      if (inactive.length) {
        return result('WARN', `Pide volver a conectarse: ${inactive.map((connection) => connection.email).join(', ')}.`);
      }
      const lastSync = Math.max(...active.map((connection) => (connection.lastSyncedAt ? new Date(connection.lastSyncedAt).getTime() : 0)));
      if (!lastSync || now().getTime() - lastSync > CALENDAR_STALE_MS) {
        return result('WARN', 'La sincronización con Google no ha corrido en la última media hora.');
      }
      return result('OK', `${plural(active.length, 'cuenta conectada', 'cuentas conectadas')} y sincronizando.`);
    },

    // Las hojas de MIO (29 de octubre de 2026): se mira lo que dejó la última lectura de cada cliente, sin volver a
    // pedirle nada a Google.
    async 'google-sheets'() {
      const clients = await db.client.findMany({ where: { isArchived: false, externalPlanUrl: { not: null } }, select: { name: true } });
      if (!clients.length) return notConfigured('Ningún cliente tiene su parrilla en una hoja de Google.');
      // Las hojas solo se leen en horario hábil, cada dos horas. Mirar «las últimas 6 horas» avisaba cada noche, cada fin
      // de semana y cada mañana antes de la primera lectura, con las hojas al día (Rodny, 28 de noviembre de 2026). Se
      // juzga la última tanda de lecturas, y solo se echa de menos una lectura cuando ya van tres horas hábiles sin ella.
      const last = await db.externalPlanSnapshot.findFirst({ orderBy: { readAt: 'desc' }, select: { readAt: true } });
      const lastAt = last?.readAt ? new Date(last.readAt).getTime() : 0;
      const overdue = isWorkingTime(now()) && isWorkingTime(new Date(now().getTime() - SHEETS_STALE_MS)) && now().getTime() - lastAt > SHEETS_STALE_MS;
      if (!lastAt || overdue) return result('WARN', lastAt ? 'Las hojas de MIO no se han leído en las últimas 3 horas hábiles.' : 'Las hojas de MIO todavía no se han leído.');
      const rows = await db.externalPlanSnapshot.findMany({
        where: { readAt: { gte: new Date(lastAt - 30 * 60 * 1000) } },
        select: { problem: true, okAt: true, readAt: true, client: { select: { name: true } } }
      });
      const failing = [...new Set(rows.filter((row) => row.problem && (!row.okAt || row.okAt < row.readAt)).map((row) => row.client?.name).filter(Boolean))];
      if (failing.length) return result('WARN', `No se pudo leer la hoja de ${failing.join(', ')}.`);
      return result('OK', `${plural(clients.length, 'hoja leída', 'hojas leídas')} sin problema.`);
    },

    async 'google-storage'() {
      if (!env.GOOGLE_APPLICATION_CREDENTIALS_JSON || !env.GOOGLE_CLOUD_PROJECT) return notConfigured('Faltan las credenciales de Google Cloud.');
      let credentials;
      try {
        credentials = JSON.parse(env.GOOGLE_APPLICATION_CREDENTIALS_JSON);
      } catch {
        return fail({ critical: true, errorCode: 'BAD_CREDENTIALS', message: 'Las credenciales de Google Cloud no son un JSON válido.' });
      }
      const bucketName = env.GCS_BUCKET_NAME || 'brainstudio-unstructured-v2';
      const client = createGcsClient({ projectId: env.GOOGLE_CLOUD_PROJECT, credentials });
      try {
        const { value: [exists], latencyMs } = await timed(() => withTimeout(client.bucket(bucketName).exists()));
        if (!exists) return fail({ critical: true, errorCode: 'HTTP_404', message: `El bucket «${bucketName}» no existe.` });
        return slowOrOk(latencyMs, SLOW.http, `El bucket «${bucketName}» responde.`);
      } catch (error) {
        const status = Number(error?.code);
        return fail(Number.isInteger(status) && status >= 400 ? classifyHttpFailure(status) : classifyNetworkFailure(error));
      }
    },

    async meta() {
      if (!env.META_SYSTEM_USER_TOKEN) return notConfigured('Falta el token del usuario del sistema de Meta.');
      // El token va en la cabecera: las URLs acaban en registros y el token no.
      const { value: response, latencyMs } = await timed(() => get(
        `${META_GRAPH_ORIGIN}/${META_GRAPH_VERSION}/me?fields=id,name`,
        { Authorization: `Bearer ${env.META_SYSTEM_USER_TOKEN}` }
      ));
      const body = await readJson(response);
      if (!response.ok || body?.error) {
        if (body?.error?.code === 190 || body?.error?.code === 102) {
          return fail({ critical: true, errorCode: 'META_TOKEN_INVALID', message: 'El token de Meta venció o fue revocado: hay que generar otro.' });
        }
        return fail(classifyHttpFailure(response.status || 500));
      }
      const disconnected = await safe(() => db.clientSocialAccount.count({ where: { platform: { in: ['INSTAGRAM', 'FACEBOOK'] }, isActive: false, lastError: { not: null } } }));
      if (disconnected > 0) {
        return result('WARN', `${plural(disconnected, 'cuenta de cliente pide', 'cuentas de clientes piden')} volver a conectarse.`, { latencyMs });
      }
      return slowOrOk(latencyMs, SLOW.http, 'El token es válido.');
    },

    // Bria en WhatsApp (20 de octubre de 2026): se le pregunta a Meta por el número, nada más. Es solo lectura y
    // gratuito; no manda ningún mensaje.
    async whatsapp() {
      if (!env.META_WHATSAPP_TOKEN || !env.META_WHATSAPP_PHONE_NUMBER_ID) return notConfigured('Falta el token o el identificador del número de WhatsApp de Bria.');
      const { value: response, latencyMs } = await timed(() => get(
        `${META_GRAPH_ORIGIN}/${META_GRAPH_VERSION}/${encodeURIComponent(String(env.META_WHATSAPP_PHONE_NUMBER_ID))}?fields=display_phone_number,quality_rating,code_verification_status,name_status`,
        { Authorization: `Bearer ${env.META_WHATSAPP_TOKEN}` }
      ));
      const body = await readJson(response);
      if (!response.ok || body?.error) {
        if (body?.error?.code === 190 || body?.error?.code === 102) {
          return fail({ critical: true, errorCode: 'META_TOKEN_INVALID', message: 'El token de WhatsApp venció o fue revocado: hay que generar otro.' });
        }
        return fail(classifyHttpFailure(response.status || 500));
      }
      const number = body?.display_phone_number ? `+${String(body.display_phone_number).replace(/\D/g, '')}` : 'El número';
      if (String(body?.quality_rating || '').toUpperCase() === 'RED') return result('WARN', `Meta marca la calidad del número ${number} en rojo: revisar WhatsApp Manager.`, { latencyMs });
      // `code_verification_status` es el código por SMS o llamada con que se registró el número. Meta lo marca EXPIRED
      // tiempo después aunque el número siga registrado y funcionando (28 de noviembre de 2026: el tablero mostraba
      // amarillo con Bria contestando normal). Solo NOT_VERIFIED dice que falta verificarlo.
      if (String(body?.code_verification_status || '').toUpperCase() === 'NOT_VERIFIED') return result('WARN', `${number} todavía no está verificado en Meta.`, { latencyMs });
      return slowOrOk(latencyMs, SLOW.http, `${number} responde.`);
    },

    async 'storage-chat'() {
      const outcome = await s3Probe({
        endpoint: env.AWS_ENDPOINT_URL || 'https://t3.storageapi.dev',
        accessKeyId: env.AWS_ACCESS_KEY_ID,
        secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
        bucket: env.AWS_S3_BUCKET_NAME || 'chat-evidence'
      });
      return outcome || notConfigured('Faltan las credenciales del almacenamiento.');
    },

    async 'storage-bria'() {
      const outcome = await s3Probe({ endpoint: env.BRIA_CHAT_STORAGE_ENDPOINT, bucket: env.BRIA_CHAT_STORAGE_BUCKET, accessKeyId: env.BRIA_CHAT_STORAGE_ACCESS_KEY_ID, secretAccessKey: env.BRIA_CHAT_STORAGE_SECRET_ACCESS_KEY, region: env.BRIA_CHAT_STORAGE_REGION || 'auto' });
      return outcome || notConfigured('Faltan las credenciales de los archivos de Bria.');
    },

    async 'storage-platform'() {
      const endpoint = String(env.PLATFORM_STORAGE_ENDPOINT || '').trim().replace(/\/+$/, '');
      const bucket = env.PLATFORM_STORAGE_BUCKET;
      if (!endpoint || !bucket || !env.PLATFORM_STORAGE_ACCESS_KEY_ID || !env.PLATFORM_STORAGE_SECRET_ACCESS_KEY) {
        return notConfigured('Falta configurar el almacenamiento de archivos de la plataforma.');
      }
      const sharedEndpoint = String(env.AWS_ENDPOINT_URL || 'https://t3.storageapi.dev').replace(/\/+$/, '');
      if (endpoint === sharedEndpoint && bucket === (env.AWS_S3_BUCKET_NAME || 'chat-evidence')) {
        return fail({ critical: true, errorCode: 'SHARED_BUCKET', message: 'Los archivos de plataforma deben usar un bucket distinto al del chat.' });
      }
      const memoryEndpoint = String(env.BRIA_STORAGE_ENDPOINT || env.AWS_ENDPOINT_URL || 'https://t3.storageapi.dev').trim().replace(/\/+$/, '');
      if (env.BRIA_STORAGE_BUCKET && endpoint === memoryEndpoint && bucket === env.BRIA_STORAGE_BUCKET) {
        return fail({ critical: true, errorCode: 'SHARED_BUCKET', message: 'La memoria de la agencia debe tener su propio bucket, separado de los archivos generales.' });
      }
      return await s3Probe({ endpoint, bucket, accessKeyId: env.PLATFORM_STORAGE_ACCESS_KEY_ID,
        secretAccessKey: env.PLATFORM_STORAGE_SECRET_ACCESS_KEY, forcePathStyle: env.PLATFORM_STORAGE_FORCE_PATH_STYLE === 'true' }) || notConfigured('Falta configurar el almacenamiento de archivos de la plataforma.');
    },

    async 'storage-memory'() {
      const ownBucket = env.BRIA_STORAGE_BUCKET;
      const outcome = await s3Probe({
        endpoint: env.BRIA_STORAGE_ENDPOINT || env.AWS_ENDPOINT_URL || 'https://t3.storageapi.dev',
        accessKeyId: env.BRIA_STORAGE_ACCESS_KEY_ID || env.AWS_ACCESS_KEY_ID,
        secretAccessKey: env.BRIA_STORAGE_SECRET_ACCESS_KEY || env.AWS_SECRET_ACCESS_KEY,
        bucket: ownBucket || env.AWS_S3_BUCKET_NAME
      });
      if (!outcome) return notConfigured('Faltan las credenciales de la memoria de la agencia.');
      if (outcome.status === 'OK' && !ownBucket) {
        return result('WARN', 'Usa el bucket compartido del chat, que se purga solo: falta BRIA_STORAGE_BUCKET.', { latencyMs: outcome.latencyMs });
      }
      return outcome;
    },

    async 'storage-financial'() {
      const bucket = env.FINANCIAL_EVIDENCE_BUCKET_NAME;
      if (bucket && bucket === (env.AWS_S3_BUCKET_NAME || 'chat-evidence')) {
        return fail({ critical: true, errorCode: 'SHARED_BUCKET', message: 'Apunta al bucket del chat, que se purga solo; los soportes necesitan el suyo.' });
      }
      const outcome = await s3Probe({
        endpoint: env.FINANCIAL_EVIDENCE_ENDPOINT_URL || env.AWS_ENDPOINT_URL || 'https://t3.storageapi.dev',
        accessKeyId: env.FINANCIAL_EVIDENCE_ACCESS_KEY_ID,
        secretAccessKey: env.FINANCIAL_EVIDENCE_SECRET_ACCESS_KEY,
        bucket
      });
      return outcome || notConfigured('Faltan las credenciales de los soportes financieros.');
    },

    async email() {
      const user = env.SMTP_USER || env.GMAIL_SMTP_USER;
      const pass = env.SMTP_PASS || env.GMAIL_SMTP_PASS;
      if (!user || !pass) return notConfigured('Falta el usuario o la contraseña del correo.');
      const port = Number(env.SMTP_PORT || 465);
      const transport = createMailTransport({ host: env.SMTP_HOST || 'smtp.gmail.com', port, secure: port === 465, auth: { user, pass } });
      try {
        // `verify` se conecta e inicia sesión; no envía ningún correo.
        const { latencyMs } = await timed(() => withTimeout(transport.verify()));
        return slowOrOk(latencyMs, SLOW.http, 'Inicia sesión con normalidad.');
      } catch (error) {
        if (error?.code === 'EAUTH') {
          return fail({ critical: true, errorCode: 'EAUTH', message: 'El servidor de correo rechazó el usuario o la contraseña.' });
        }
        return fail(classifyNetworkFailure(error));
      } finally {
        transport.close?.();
      }
    },

    async mailboxes() {
      if (!(env.VAULT_ENCRYPTION_KEY || env.ENCRYPTION_KEY)) return notConfigured('Falta la llave de cifrado de los buzones.');
      // El pulso lee cada 15 minutos y anota el resultado; mirar eso dice lo mismo que entrar al buzón otra vez.
      const accounts = await readMailAccounts();
      if (!accounts.length) return notConfigured('No hay ningún buzón conectado.');
      const disabled = accounts.filter((account) => !account.isActive);
      if (disabled.length === accounts.length) return fail({ critical: true, errorCode: 'EAUTH', message: `Gmail rechazó la contraseña de ${disabled.map((a) => a.email).join(', ')}: hay que volver a conectar.` });
      if (disabled.length) return result('WARN', `Pide volver a conectarse: ${disabled.map((a) => a.email).join(', ')}.`);
      const failing = accounts.filter((account) => account.lastError);
      if (failing.length) return result('WARN', `${failing.map((a) => `${a.email}: ${a.lastError}`).join(' · ')}`);
      const stale = accounts.filter((account) => !account.lastReadAt || now().getTime() - new Date(account.lastReadAt).getTime() > MAIL_STALE_MS);
      if (stale.length && isWorkingTime(now())) return result('WARN', `Bria no ha leído ${stale.map((a) => a.email).join(', ')} en los últimos 45 minutos.`);
      return result('OK', `${plural(accounts.length, 'buzón leyéndose', 'buzones leyéndose')} con normalidad.`);
    },

    async push() {
      const configured = Boolean(env.WEB_PUSH_PUBLIC_KEY && env.WEB_PUSH_PRIVATE_KEY && /^(mailto:|https?:\/\/)/i.test(String(env.WEB_PUSH_SUBJECT || '').trim()));
      if (!configured) return notConfigured('Faltan las claves de notificaciones push.');
      // No existe forma de comprobar el envío sin mandar un aviso: se mira cómo les va a los dispositivos.
      const [active, failing] = await Promise.all([
        db.pushSubscription.count({ where: { isActive: true } }),
        db.pushSubscription.count({ where: { isActive: true, failureCount: { gt: 0 } } })
      ]);
      if (active >= 3 && failing / active > 0.5) {
        return result('WARN', `${failing} de ${active} dispositivos fallan al recibir avisos.`);
      }
      return result('OK', active
        ? `${plural(active, 'dispositivo registrado', 'dispositivos registrados')}.`
        : 'Configurado; todavía no hay dispositivos registrados.');
    },

    async trm() {
      const { value: rate, latencyMs } = await timed(() => withTimeout(fetchTrm()));
      const validFrom = new Date(rate.validFrom);
      const days = (now().getTime() - validFrom.getTime()) / (24 * 60 * 60 * 1000);
      if (!Number.isFinite(days) || days > TRM_STALE_DAYS) {
        return result('WARN', `La última TRM publicada es vieja (${String(rate.validFrom).slice(0, 10)}).`, { latencyMs });
      }
      return slowOrOk(latencyMs, SLOW.http, `TRM vigente: ${Math.round(rate.rate).toLocaleString('es-CO')}.`);
    },

    // El vigilante externo corre en GitHub (`.github/workflows/uptime.yml`), fuera de Railway. Aquí solo se
    // lee su última corrida programada: si dejó de correr, nadie avisaría de una caída completa.
    async watcher() {
      const repo = String(env.UPTIME_WATCHER_REPO || '').trim();
      if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) return notConfigured('Falta decir en qué repositorio corre el vigilante externo.');
      const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'platform-service-health', 'X-GitHub-Api-Version': '2022-11-28' };
      if (env.UPTIME_WATCHER_TOKEN) headers.Authorization = `Bearer ${env.UPTIME_WATCHER_TOKEN}`;
      const { value: response, latencyMs } = await timed(() => get(`https://api.github.com/repos/${repo}/actions/workflows/${UPTIME_WORKFLOW_FILE}/runs?per_page=1&status=completed&event=schedule`, headers));
      const body = await readJson(response);
      if (!response.ok) return fail(classifyHttpFailure(response.status));
      const run = body?.workflow_runs?.[0];
      if (!run) return result('WARN', 'El vigilante todavía no ha hecho ninguna revisión.', { latencyMs });
      const minutes = Math.max(0, Math.round((now().getTime() - new Date(run.updated_at || run.created_at).getTime()) / 60_000));
      const ago = minutes < 1 ? 'hace un momento' : `hace ${plural(minutes, 'minuto', 'minutos')}`;
      if (!Number.isFinite(minutes) || minutes > UPTIME_STALE_MINUTES) {
        return result('WARN', `El vigilante no revisa desde ${ago}: puede estar detenido.`, { latencyMs });
      }
      if (run.conclusion !== 'success') {
        return result('WARN', `En su última revisión (${ago}) el vigilante no obtuvo respuesta desde fuera.`, { latencyMs });
      }
      return result('OK', `Revisó ${ago} y la plataforma respondió.`, { latencyMs });
    }
  };

  // Ninguna comprobación puede reventar: lo que lance se convierte en un fallo explicado.
  return Object.fromEntries(Object.entries(probes).map(([id, probe]) => [id, async () => {
    try {
      return await probe();
    } catch (error) {
      return fail(classifyNetworkFailure(error));
    }
  }]));
};
