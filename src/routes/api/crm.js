import express from 'express';
import prisma from '../../lib/prisma.js';
import { isManagerRole } from '../../lib/taskEditPermissions.js';
import * as crmService from '../../services/crmService.js';
import * as quotationDrafts from '../../services/quotationDraftService.js';
import * as crmFollowUpAlerts from '../../services/crmFollowUpAlertService.js';

// La conversación de WhatsApp de un prospecto (26 de noviembre de 2026). Se cargan al usarlas: el puente arrastra
// el motor de Bria y el CRM no lo necesita para nada más.
const defaultWhatsApp = {
  prospects: async () => (await import('../../services/whatsappProspectService.js')).getWhatsAppProspectService(),
  sendMessage: async () => {
    const bridge = (await import('../../services/whatsappBridgeService.js')).getWhatsAppBridgeService();
    return (to, text) => bridge.sendProspectText(to, text);
  },
  // Instagram y Messenger (4 de diciembre de 2026) salen por la página de Facebook conectada al CRM.
  senders: async () => (await import('../../services/crmMetaChannelService.js')).getCrmMetaChannelService().senders()
};
const defaultMetaChannel = async () => (await import('../../services/crmMetaChannelService.js')).getCrmMetaChannelService();

// Mounted in src/routes/index.js behind authenticateToken + requireModulePermission('crm').
export const createCrmRouter = ({ service = crmService, drafts = quotationDrafts, followUpAlerts = crmFollowUpAlerts, db = prisma, whatsapp = defaultWhatsApp, metaChannel = defaultMetaChannel } = {}) => {
  const router = express.Router();

  const send = (res, error, fallback) => {
    if (error?.statusCode) return res.status(error.statusCode).json({ error: error.message });
    if (error?.code === 'P2025') return res.status(404).json({ error: 'Oportunidad no encontrada.' });
    if (error?.code === 'P2002') return res.status(409).json({ error: 'Ya existe un registro con esos datos.' });
    console.error('[CRM]', fallback, error);
    return res.status(500).json({ error: fallback });
  };

  const handle = (fallback, run) => async (req, res) => {
    try {
      await run(req, res);
    } catch (error) {
      send(res, error, fallback);
    }
  };

  router.get('/catalogs', (_req, res) => res.json(service.catalogs()));

  router.get('/activity-suggestions', handle('No pudimos cargar tus frases frecuentes.', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await service.activityNoteSuggestions(db, req.user));
  }));

  // Los días de las alertas comerciales: los lee quien usa el CRM y solo un administrador los cambia.
  router.get('/follow-up-alerts', handle('No pudimos cargar los días de las alertas.', async (_req, res) => {
    res.json(await followUpAlerts.readFollowUpAlertDays(db));
  }));

  router.put('/follow-up-alerts', handle('No pudimos guardar los días de las alertas.', async (req, res) => {
    res.json(await followUpAlerts.saveFollowUpAlertDays(db, req.body || {}, req.user));
  }));

  router.get('/metrics', handle('No pudimos calcular las métricas.', async (req, res) => {
    res.json(await service.metricsFor(db, req.query));
  }));

  router.get('/followups', handle('No pudimos cargar los seguimientos.', async (req, res) => {
    res.json(await service.followUps(db, req.query));
  }));

  router.get('/leads', handle('No pudimos cargar las oportunidades.', async (req, res) => {
    res.json(await service.listLeads(db, req.query));
  }));

  router.post('/leads', handle('No pudimos crear la oportunidad.', async (req, res) => {
    res.status(201).json(await service.createLead(db, req.body || {}, req.user));
  }));

  // Varias de una vez desde la lista filtrada (reunión del 4 de noviembre de 2026: 55 oportunidades viejas sin respuesta).
  router.post('/leads/archive', handle('No pudimos archivar las oportunidades.', async (req, res) => {
    res.json(await service.archiveLeads(db, req.body?.ids || [], req.user));
  }));

  router.get('/leads/:leadId', handle('No pudimos cargar la oportunidad.', async (req, res) => {
    const lead = await service.getLead(db, req.params.leadId);
    if (!lead) return res.status(404).json({ error: 'Oportunidad no encontrada.' });
    return res.json(lead);
  }));

  router.patch('/leads/:leadId', handle('No pudimos guardar la oportunidad.', async (req, res) => {
    res.json(await service.updateLead(db, req.params.leadId, req.body || {}, req.user));
  }));

  router.post('/leads/:leadId/stage', handle('No pudimos cambiar la etapa.', async (req, res) => {
    res.json(await service.changeStage(db, req.params.leadId, req.body || {}, req.user));
  }));

  router.post('/leads/:leadId/activities', handle('No pudimos registrar la gestión.', async (req, res) => {
    res.status(201).json(await service.addActivity(db, req.params.leadId, req.body || {}, req.user));
  }));

  router.patch('/leads/:leadId/activities/:activityId', handle('No pudimos corregir la gestión.', async (req, res) => {
    res.json(await service.updateActivity(db, req.params.leadId, req.params.activityId, req.body || {}, req.user));
  }));

  router.post('/leads/:leadId/traffic-light', handle('No pudimos actualizar el semáforo.', async (req, res) => {
    res.json(await service.setTrafficLight(db, req.params.leadId, req.body || {}, req.user));
  }));

  router.post('/leads/:leadId/archive', handle('No pudimos archivar la oportunidad.', async (req, res) => {
    res.json(await service.archiveLead(db, req.params.leadId, req.user));
  }));

  router.post('/leads/:leadId/unarchive', handle('No pudimos desarchivar la oportunidad.', async (req, res) => {
    res.json(await service.unarchiveLead(db, req.params.leadId, req.user));
  }));

  router.get('/leads/:leadId/whatsapp', handle('No pudimos cargar la conversación de WhatsApp.', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json(await (await whatsapp.prospects()).conversationForLead(req.params.leadId));
  }));

  router.post('/leads/:leadId/whatsapp/bria', handle('No pudimos cambiar quién atiende la conversación.', async (req, res) => {
    const prospects = await whatsapp.prospects();
    // Al devolverle la conversación, Bria responde lo que la persona dejó pendiente.
    const active = req.body?.active === true;
    const sendMessage = active ? await whatsapp.sendMessage() : undefined;
    const senders = active && whatsapp.senders ? await whatsapp.senders() : undefined;
    res.json(await prospects.setBria(req.params.leadId, req.body || {}, req.user, { sendMessage, senders }));
  }));

  router.post('/leads/:leadId/whatsapp', handle('No pudimos enviar el mensaje por WhatsApp.', async (req, res) => {
    const prospects = await whatsapp.prospects();
    const senders = whatsapp.senders ? await whatsapp.senders() : undefined;
    res.status(201).json(await prospects.reply(req.params.leadId, req.body || {}, req.user, { sendMessage: await whatsapp.sendMessage(), senders }));
  }));

  // La página de Facebook y su Instagram conectados al CRM (4 de diciembre de 2026). Ver el estado puede cualquiera
  // del CRM; conectar y desconectar, administradores y project managers, como las cuentas de los clientes.
  const managers = (req, res, next) => {
    if (!isManagerRole(req.user?.role)) return res.status(403).json({ error: 'Solo administradores y project managers conectan la página de Facebook.' });
    return next();
  };
  const metaError = (res, error, fallback) => {
    const statusCode = Number.isInteger(error?.status) ? error.status : Number.isInteger(error?.statusCode) ? error.statusCode : 500;
    if (statusCode >= 500 && statusCode !== 502 && statusCode !== 503) { console.error('[CRM Meta]', fallback, error?.message || error); return res.status(500).json({ error: fallback }); }
    return res.status(statusCode).json({ error: error.message });
  };
  router.get('/meta-channel', async (_req, res) => {
    try { res.set('Cache-Control', 'no-store').json(await (await metaChannel()).status()); }
    catch (error) { metaError(res, error, 'No pudimos leer la conexión con Facebook e Instagram.'); }
  });
  router.post('/meta-channel/start', managers, async (req, res) => {
    try { res.json(await (await metaChannel()).start({ actorId: req.user.userId || req.user.id, origin: req.get('origin') })); }
    catch (error) { metaError(res, error, 'No pudimos empezar la conexión con Facebook.'); }
  });
  router.post('/meta-channel/exchange', managers, async (req, res) => {
    try {
      const { code, state } = req.body || {};
      res.set('Cache-Control', 'no-store').json(await (await metaChannel()).exchange({ code, state, actorId: req.user.userId || req.user.id }));
    } catch (error) { metaError(res, error, 'No pudimos completar la conexión con Facebook.'); }
  });
  router.post('/meta-channel/link', managers, async (req, res) => {
    try {
      const { pending, pageId } = req.body || {};
      res.status(201).json(await (await metaChannel()).link({ pending, pageId, actorId: req.user.userId || req.user.id }));
    } catch (error) { metaError(res, error, 'No pudimos conectar la página.'); }
  });
  router.delete('/meta-channel', managers, async (_req, res) => {
    try { res.json(await (await metaChannel()).disconnect()); }
    catch (error) { metaError(res, error, 'No pudimos desconectar la página.'); }
  });

  // Manual path: always a new BORRADOR in Cotizaciones, linked to the lead, built from its request (if any).
  router.post('/leads/:leadId/quotations', handle('No pudimos crear el borrador de cotización.', async (req, res) => {
    res.status(201).json(await drafts.createQuotationDraftForLead(db, req.params.leadId, req.user));
  }));

  return router;
};

export default createCrmRouter();
