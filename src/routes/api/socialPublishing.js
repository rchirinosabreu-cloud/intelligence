import express from 'express';
import { metaPageAuthorization } from '../../services/metaPageAuthorization.js';
import { isAllowedOrigin, isManagerRole, normalizeOrigin } from '../../config/security.js';
import { socialPublishingService } from '../../services/socialPublishingService.js';
import { socialAccountService } from '../../services/socialAccountService.js';
import { linkedinAccountService } from '../../services/linkedinAccountService.js';
import { tiktokAccountService } from '../../services/tiktokAccountService.js';

// Publicación automática en Instagram y Facebook (29 de septiembre de 2026). Todo bajo el permiso de
// parrillas; conectar o desconectar cuentas es de administradores y project managers.

const requireManager = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Usuario no autenticado' });
  if (!isManagerRole(req.user.role)) return res.status(403).json({ error: 'Solo administradores y project managers conectan cuentas.' });
  return next();
};

const reply = (res, error, logger) => {
  const status = Number(error?.status) || 500;
  // Un 503 con código propio («falta META_SYSTEM_USER_TOKEN») es un mensaje deliberado; lo demás se oculta.
  const opaque = status >= 500 && !error?.code;
  if (opaque) logger.error('[SocialPublishing] Error de ruta:', error.response?.data || error.message || error);
  const body = opaque
    ? { error: 'No se pudo completar la operación. Inténtalo de nuevo en un momento.' }
    : { error: error.message, ...(error.code ? { code: error.code } : {}), ...(error.problems ? { problems: error.problems } : {}) };
  return res.status(status).json(body);
};

export const createSocialPublishingRouter = ({
  publishing = socialPublishingService,
  accounts = socialAccountService,
  metaAuthorization = metaPageAuthorization,
  linkedinAccounts = linkedinAccountService,
  tiktokAccounts = tiktokAccountService,
  logger = console
} = {}) => {
  const router = express.Router();

  router.get('/publications', async (req, res) => {
    try {
      const planId = String(req.query.planId || '').trim();
      if (!planId) return res.status(400).json({ error: 'Falta planId.' });
      return res.json(await publishing.listPlanPublications(planId));
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  router.post('/publications', async (req, res) => {
    try {
      const itemId = String(req.body?.itemId || '').trim();
      const platforms = Array.isArray(req.body?.platforms) ? req.body.platforms.map((value) => String(value)) : [];
      if (!itemId) return res.status(400).json({ error: 'Falta itemId.' });
      // Con varias cuentas por cliente se programa por cuenta (`accountIds`); `platforms` es la forma de antes.
      const accountIds = Array.isArray(req.body?.accountIds) ? req.body.accountIds.map((value) => String(value)) : null;
      // TikTok obliga a preguntar en cada publicación quién la ve y qué se permite; llega aquí tal como se respondió.
      const tiktokOptions = req.body?.tiktokOptions && typeof req.body.tiktokOptions === 'object' ? req.body.tiktokOptions : null;
      const rows = await publishing.schedulePublications({ itemId, platforms, ...(accountIds ? { accountIds } : {}), ...(tiktokOptions ? { tiktokOptions } : {}), actorUserId: req.user.userId });
      return res.status(201).json(rows);
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  // A qué cuentas del cliente va una pieza (Rodny, 2 de octubre de 2026). Cancela lo programado en las que deja.
  router.put('/items/:itemId/pages', async (req, res) => {
    try {
      const pageIds = Array.isArray(req.body?.pageIds) ? req.body.pageIds.map((value) => String(value)) : [];
      return res.json(await publishing.setItemSocialPages({ itemId: req.params.itemId, pageIds, actorUserId: req.user.userId }));
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  router.delete('/publications/:publicationId', async (req, res) => {
    try {
      return res.json(await publishing.cancelPublication({ publicationId: req.params.publicationId, actorUserId: req.user.userId }));
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  router.post('/publications/:publicationId/retry', async (req, res) => {
    try {
      return res.json(await publishing.retryPublication({ publicationId: req.params.publicationId, actorUserId: req.user.userId }));
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  // Volver a publicar lo que ya salió (la persona lo borró en la red): deja la fila libre para «Programar».
  router.post('/publications/:publicationId/reopen', async (req, res) => {
    try {
      return res.json(await publishing.reopenPublication({ publicationId: req.params.publicationId, actorUserId: req.user.userId }));
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  router.get('/accounts', async (req, res) => {
    try {
      const clientId = String(req.query.clientId || '').trim();
      if (!clientId) return res.status(400).json({ error: 'Falta clientId.' });
      return res.json(await accounts.listClientAccounts(clientId));
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  router.get('/meta/status', requireManager, (_req, res) => res.json({ configured: metaAuthorization.isConfigured(), assisted: accounts.isConfigured() }));

  router.post('/meta/start', requireManager, async (req, res) => {
    try {
      const clientId = String(req.body?.clientId || '').trim();
      if (!clientId) return res.status(400).json({ error: 'Falta el cliente.' });
      return res.json(await metaAuthorization.start({ clientId, actorId: req.user.userId, origin: req.get('origin') }));
    } catch (error) { return reply(res, error, logger); }
  });
  router.post('/meta/exchange', requireManager, async (req, res) => {
    try {
      const { code, state } = req.body || {};
      if (typeof code !== 'string' || !code || typeof state !== 'string' || !state) return res.status(400).json({ error: 'Falta la autorización de Meta.' });
      return res.set('Cache-Control', 'no-store').json(await metaAuthorization.exchange({ code, state, actorId: req.user.userId }));
    } catch (error) { return reply(res, error, logger); }
  });
  router.post('/meta/link', requireManager, async (req, res) => {
    try {
      const { pending, pageId } = req.body || {};
      if (typeof pending !== 'string' || typeof pageId !== 'string' || !pageId) return res.status(400).json({ error: 'Elige una página.' });
      return res.status(201).json(await metaAuthorization.link({ pending, pageId, actorId: req.user.userId }));
    } catch (error) { return reply(res, error, logger); }
  });

  router.get('/accounts/available', requireManager, async (_req, res) => {
    try {
      const pages = await accounts.listAvailablePages();
      return res.json({ configured: true, pages });
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  router.post('/accounts/link', requireManager, async (req, res) => {
    try {
      const clientId = String(req.body?.clientId || '').trim();
      const pageId = String(req.body?.pageId || '').trim();
      if (!clientId || !pageId) return res.status(400).json({ error: 'Faltan clientId y pageId.' });
      const rows = await accounts.linkPage({ clientId, pageId, actorUserId: req.user.userId });
      return res.status(201).json(rows);
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  // LinkedIn (23 de noviembre de 2026): un administrador de la página del cliente inicia sesión en LinkedIn
  // y autoriza. `start` da la dirección a la que ir; `exchange` recibe el código con el que LinkedIn
  // devuelve a la persona y lista sus páginas; `link` guarda la elegida.
  router.get('/linkedin/status', requireManager, (_req, res) => res.json({ configured: linkedinAccounts.isConfigured() }));

  router.post('/linkedin/start', requireManager, async (req, res) => {
    try {
      const clientId = String(req.body?.clientId || '').trim();
      if (!clientId) return res.status(400).json({ error: 'Falta clientId.' });
      // Solo un origen que la plataforma ya acepta puede ser la dirección de regreso.
      const asked = normalizeOrigin(req.get('origin') || `${req.protocol}://${req.get('host')}`);
      const origin = asked && isAllowedOrigin(asked) ? asked : undefined;
      return res.json(await linkedinAccounts.start({ clientId, actorUserId: req.user.userId, origin }));
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  router.post('/linkedin/exchange', requireManager, async (req, res) => {
    try {
      const code = String(req.body?.code || '').trim();
      const state = String(req.body?.state || '').trim();
      if (!code || !state) return res.status(400).json({ error: 'LinkedIn no devolvió un código de autorización.' });
      return res.json(await linkedinAccounts.exchange({ code, state, actorUserId: req.user.userId }));
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  router.post('/linkedin/link', requireManager, async (req, res) => {
    try {
      const pending = String(req.body?.pending || '').trim();
      const organizationId = String(req.body?.organizationId || '').trim();
      if (!pending || !organizationId) return res.status(400).json({ error: 'Faltan la conexión y la página elegida.' });
      return res.status(201).json(await linkedinAccounts.link({ pending, organizationId, actorUserId: req.user.userId }));
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  // TikTok (25 de noviembre de 2026): el dueño de la cuenta inicia sesión en TikTok y autoriza. Los mismos
  // tres pasos que LinkedIn; en `link` no se elige nada, se confirma que la cuenta que autorizó es la del cliente.
  router.get('/tiktok/status', requireManager, (_req, res) => res.json({ configured: tiktokAccounts.isConfigured() }));

  router.post('/tiktok/start', requireManager, async (req, res) => {
    try {
      const clientId = String(req.body?.clientId || '').trim();
      if (!clientId) return res.status(400).json({ error: 'Falta clientId.' });
      const asked = normalizeOrigin(req.get('origin') || `${req.protocol}://${req.get('host')}`);
      const origin = asked && isAllowedOrigin(asked) ? asked : undefined;
      return res.json(await tiktokAccounts.start({ clientId, actorUserId: req.user.userId, origin }));
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  router.post('/tiktok/exchange', requireManager, async (req, res) => {
    try {
      const code = String(req.body?.code || '').trim();
      const state = String(req.body?.state || '').trim();
      if (!code || !state) return res.status(400).json({ error: 'TikTok no devolvió un código de autorización.' });
      return res.json(await tiktokAccounts.exchange({ code, state, actorUserId: req.user.userId }));
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  router.post('/tiktok/link', requireManager, async (req, res) => {
    try {
      const pending = String(req.body?.pending || '').trim();
      if (!pending) return res.status(400).json({ error: 'Falta la conexión por confirmar.' });
      return res.status(201).json(await tiktokAccounts.link({ pending, actorUserId: req.user.userId }));
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  // Lo que la cuenta de TikTok permite ahora mismo. La pantalla de publicar lo pide cada vez que se abre:
  // TikTok no deja guardarlo. Lo lee cualquiera con permiso de parrillas, que es quien programa.
  router.get('/tiktok/creator-info', async (req, res) => {
    try {
      const accountId = String(req.query.accountId || '').trim();
      if (!accountId) return res.status(400).json({ error: 'Falta accountId.' });
      return res.json(await tiktokAccounts.creatorInfoFor({ accountId }));
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  router.delete('/accounts/:accountId', requireManager, async (req, res) => {
    try {
      return res.json(await accounts.disconnectAccount({ accountId: req.params.accountId, actorUserId: req.user.userId }));
    } catch (error) {
      return reply(res, error, logger);
    }
  });

  return router;
};

export default createSocialPublishingRouter();
