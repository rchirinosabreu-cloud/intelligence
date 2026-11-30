import { createHash, hkdfSync, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma.js';
import { openSecret, sealSecret } from '../lib/vaultCrypto.js';
import { createMetaGraphClient, META_GRAPH_ORIGIN, META_GRAPH_VERSION } from './metaGraphService.js';
import { socialAccountService } from './socialAccountService.js';

const minutes = 10;
const purpose = 'meta-page-authorization';
const fail = (status, message) => Object.assign(new Error(message), { status, code: 'META_AUTHORIZATION' });
const digest = value => createHash('sha256').update(value).digest('hex');
// The database only holds a hash of the random handle. Decrypting the staged grant requires
// both the handle retained in browser memory and this installation's encryption key.
const grantKey = (handle, secret) => Buffer.from(hkdfSync('sha256', secret, handle, purpose, 32));
const binding = row => JSON.stringify([row.id, row.clientId, row.actorId]);

export function createMetaPageAuthorization({
  db = prisma, meta = createMetaGraphClient(), accounts = socialAccountService,
  env = process.env, fetchImpl = globalThis.fetch, now = () => new Date()
} = {}) {
  const isConfigured = () => {
    try {
      const url = new URL(env.META_OAUTH_REDIRECT_URI);
      return Boolean(env.META_PUBLISH_APP_ID && env.META_PUBLISH_APP_SECRET && env.META_LOGIN_CONFIG_ID
        && env.JWT_SECRET?.length >= 32 && (Buffer.byteLength(env.ENCRYPTION_KEY || '') === 32 || /^[a-f0-9]{64}$/i.test(env.ENCRYPTION_KEY || '')) && url.protocol === 'https:'
        && url.pathname === '/meta/callback' && !url.search && !url.hash && !url.username && !url.password);
    } catch { return false; }
  };
  const start = async ({ clientId, actorId, origin }) => {
    if (!isConfigured()) throw fail(503, 'Configura la aplicación de Meta y su dirección de regreso en esta instalación.');
    const redirectUri = env.META_OAUTH_REDIRECT_URI;
    if (origin !== new URL(redirectUri).origin) throw fail(400, 'Abre la ficha desde el dominio registrado en Meta.');
    if (!await db.client.findUnique({ where: { id: clientId }, select: { id: true } })) throw fail(404, 'El cliente no existe.');
    const state = jwt.sign({ clientId, redirectUri, iat: Math.floor(now().getTime() / 1000) }, env.JWT_SECRET, {
      audience: purpose, subject: actorId, algorithm: 'HS256', expiresIn: minutes * 60, jwtid: randomBytes(16).toString('hex')
    });
    const url = new URL(`https://www.facebook.com/${META_GRAPH_VERSION}/dialog/oauth`);
    url.search = new URLSearchParams({ client_id: env.META_PUBLISH_APP_ID, config_id: env.META_LOGIN_CONFIG_ID,
      redirect_uri: redirectUri, response_type: 'code', state }).toString();
    return { url: url.href };
  };

  const tokenRequest = async params => {
    const response = await fetchImpl(`${META_GRAPH_ORIGIN}/${META_GRAPH_VERSION}/oauth/access_token`, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...params, client_id: env.META_PUBLISH_APP_ID, client_secret: env.META_PUBLISH_APP_SECRET }),
      redirect: 'error', signal: AbortSignal.timeout(15000)
    });
    const data = await response.json();
    if (!response.ok || !data?.access_token) throw fail(502, 'Meta no autorizó la conexión. Revisa los permisos y vuelve a conectar.');
    return data.access_token;
  };
  const listPages = async token => {
    try { return await meta.listManagedPages(token); }
    catch { throw fail(502, 'Meta no pudo listar las páginas autorizadas. Comprueba los permisos del negocio y vuelve a conectar.'); }
  };
  const exchange = async ({ code, state, actorId }) => {
    if (!isConfigured()) throw fail(503, 'La conexión de Meta está sin configurar.');
    let claims;
    try {
      claims = jwt.verify(state, env.JWT_SECRET, { algorithms: ['HS256'], audience: purpose, subject: actorId, clockTimestamp: Math.floor(now().getTime() / 1000) });
    } catch { throw fail(403, 'La autorización venció o corresponde a otra sesión. Vuelve a empezar.'); }
    if (claims.redirectUri !== env.META_OAUTH_REDIRECT_URI) throw fail(403, 'La dirección de regreso cambió. Vuelve a empezar.');
    const client = await db.client.findUnique({ where: { id: claims.clientId }, select: { id: true, name: true } });
    if (!client) throw fail(404, 'El cliente ya no está disponible.');
    const short = await tokenRequest({ code, redirect_uri: claims.redirectUri });
    const token = await tokenRequest({ grant_type: 'fb_exchange_token', fb_exchange_token: short });
    const pages = (await listPages(token)).filter(page => page.pageToken)
      .map(({ pageId, pageName, instagram }) => ({ pageId, pageName, instagram }));
    const data = { clientId: client.id, clientName: client.name, pages };
    if (!pages.length) return data;
    await db.metaPageAuthorization.deleteMany({ where: { expiresAt: { lte: now() } } });
    const pending = randomBytes(32).toString('base64url');
    const row = { id: digest(pending), actorId, clientId: client.id };
    await db.metaPageAuthorization.create({ data: { ...row,
      sealedGrant: sealSecret(token, grantKey(pending, env.ENCRYPTION_KEY), binding(row)),
      expiresAt: new Date(now().getTime() + minutes * 60_000) } });
    return { ...data, pending };
  };
  const link = async ({ pending, pageId, actorId }) => {
    if (!isConfigured()) throw fail(503, 'La conexión de Meta está sin configurar.');
    if (!/^[\w-]{43}$/.test(pending)) throw fail(400, 'Vuelve a conectar con Meta.');
    const where = { id: digest(pending), actorId, expiresAt: { gt: now() } };
    const row = await db.metaPageAuthorization.findFirst({ where });
    if (!row) throw fail(403, 'Esta autorización ya se utilizó, venció o pertenece a otra persona.');
    const token = openSecret(row.sealedGrant, grantKey(pending, env.ENCRYPTION_KEY), binding(row));
    const page = (await listPages(token)).find(page => page.pageId === pageId && page.pageToken);
    if (!page) throw fail(403, 'Meta ya no concede acceso a esa página.');
    return db.$transaction(async tx => {
      const consumed = await tx.metaPageAuthorization.deleteMany({ where: { ...where, expiresAt: { gt: now() } } });
      if (consumed.count !== 1) throw fail(409, 'La autorización ya se utilizó o venció.');
      return accounts.savePage(tx, { clientId: row.clientId, page, actorUserId: actorId });
    });
  };
  return { isConfigured, start, exchange, link };
}

export const metaPageAuthorization = createMetaPageAuthorization();
