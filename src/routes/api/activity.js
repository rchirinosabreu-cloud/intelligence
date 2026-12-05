import express from 'express';
import {
  getOperationalEvents,
  createOperationalEvent,
  updateOperationalEvent,
  deleteOperationalEvent,
  syncGoogleCalendarToOperationalEvents,
  syncAllGoogleCalendars,
  getOperationalEventReconciliationPreview,
  reconcilePendingOperationalEvents,
  dismissOperationalEventGoogleError,
  dismissOperationalEventReconciliation,
  retryOperationalEventGoogleSync
} from '../../services/operationalEventService.js';
import { getOfficeState, getTeamActivityStatus } from '../../services/activityStatusService.js';
import { createMeetEvent } from '../../services/calendarService.js';
import {
  getGoogleCalendarAuthUrl,
  verifyGoogleCalendarOAuthState,
  storeGoogleCalendarOAuthCode,
  getCentralGoogleCalendarConnectionStatus,
  getGoogleCalendarConnections,
  listAccessibleGoogleCalendars,
  setActiveGoogleCalendar,
  isGoogleOAuthReauthError,
  markGoogleCalendarReauthRequired
} from '../../services/googleCalendarOAuthService.js';
import { requireManagerRole } from '../../middlewares/authMiddleware.js';
import { productionDayService } from '../../services/productionDayService.js';

const router = express.Router();

export const sendOperationalEventSaveError = (res, error, fallbackError) => {
  if (error.preserveLocal && error.eventId) {
    return res.status(503).json({ error: 'El evento está guardado; falta confirmar Google Calendar',
      code: error.code, eventId: error.eventId, preserveLocal: true, googleSyncStatus: 'PENDING',
      details: 'Se reintentará automáticamente con el mismo evento. No es necesario crearlo de nuevo.' });
  }
  if (['GOOGLE_CALENDAR_BUSY', 'EVENT_REQUEST_CONFLICT', 'EVENT_SYNC_IN_PROGRESS', 'GOOGLE_CALENDAR_MOVE_REQUIRED', 'GOOGLE_CALENDAR_ACCOUNT_MISMATCH', 'GOOGLE_CALENDAR_DESTINATION_MISMATCH'].includes(error.code)) {
    return res.status(409).json({ error: error.message, code: error.code, details: error.message });
  }
  if (error.code === 'GOOGLE_CALENDAR_NOT_CONNECTED') {
    return res.status(503).json({ error: error.message, code: error.code, reconnectRequired: true, details: error.message });
  }
  if (error.code === 'EVENT_NOT_FOUND') {
    return res.status(404).json({ error: 'El evento ya no existe', code: error.code, details: error.message });
  }
  if (['INVALID_GOOGLE_CALENDAR_ACCOUNT', 'INVALID_EVENT_PAST', 'INVALID_EVENT_REQUEST_ID', 'INVALID_EVENT_RANGE', 'INVALID_GOOGLE_EVENT_TIME', 'INVALID_EVENT_TITLE', 'INVALID_EVENT_TYPE', 'INVALID_EVENT_RECURRENCE', 'INVALID_EVENT_ATTENDEES'].includes(error.code)) {
    return res.status(422).json({
      error: ['INVALID_EVENT_PAST', 'INVALID_EVENT_RANGE', 'INVALID_GOOGLE_EVENT_TIME'].includes(error.code)
        ? 'Revisa las fechas y horas del evento'
        : 'Revisa los datos del evento',
      code: error.code,
      details: error.code === 'INVALID_GOOGLE_EVENT_TIME'
        ? 'Google Calendar rechazó la fecha u hora del evento. Verifica el rango y activa “Todo el día” cuando corresponda.'
        : error.message
    });
  }
  if (error.code === 'GOOGLE_CALENDAR_CONFLICT') {
    return res.status(409).json({
      error: 'El evento cambió en Google Calendar',
      code: error.code,
      details: 'Google Calendar recibió otra modificación antes que esta. Sincroniza el calendario, revisa la versión más reciente y vuelve a guardar.'
    });
  }
  if (error.code === 'GOOGLE_SYNC_METADATA_PENDING') {
    return res.status(503).json({
      error: 'Google Calendar recibió el cambio; falta confirmar la sincronización local',
      code: error.code,
      details: 'El evento conserva el cambio. Usa Sincronizar para completar la confirmación sin duplicarlo.'
    });
  }
  return res.status(500).json({ error: fallbackError, details: error.message });
};

// Get real-time status for the map
router.get('/status', async (req, res) => {
  try {
    const status = await getTeamActivityStatus();
    res.json(status);
  } catch (error) {
    console.error('[Activity API] Error fetching status:', error);
    res.status(500).json({ error: 'Failed to fetch activity status' });
  }
});

// Horario de la oficina virtual: abierta o cerrada, de día o de noche, y cuándo abre.
router.get('/office', (req, res) => {
  res.json(getOfficeState());
});

// Operational Calendar Events
router.get('/events', async (req, res) => {
  // El catálogo de Bria decía `from`/`to` hasta el 2 de diciembre de 2026 y el calendario rechazaba el rango: se aceptan ambos.
  const start = req.query.start ?? req.query.from;
  const end = req.query.end ?? req.query.to;
  try {
    const events = await getOperationalEvents(start, end);
    res.json(events);
  } catch (error) {
    console.error('[Activity API] Error fetching events:', error.response?.data || error.message);
    if (['INVALID_CALENDAR_RANGE', 'GOOGLE_CALENDAR_RECURRENCE_LIMIT'].includes(error.code)) {
      return res.status(422).json({ error: error.message, code: error.code, details: error.message });
    }
    res.status(500).json({ error: 'Failed to fetch events' });
  }
});

// El cliente de una jornada de producción se elige en el mismo formulario del evento (10 de noviembre de 2026). El evento
// se guarda primero; ligar la jornada va después y, si falla, el evento no se pierde: la respuesta lo dice.
const linkProductionClient = async (eventId, body, user) => {
  if (!eventId || !body || body.type !== 'PRODUCTION') return null;
  try {
    if (Object.hasOwn(body, 'productionClientId')) {
      const current = await productionDayService.getByEvent(eventId, user);
      const wanted = body.productionClientId || null;
      if ((current.productionDay?.client?.id || null) !== wanted) await productionDayService.linkClient(eventId, wanted, user);
    }
    // Lugar y guion de la jornada (12 de noviembre de 2026), en el mismo guardado.
    if (Object.hasOwn(body, 'productionLocation') || Object.hasOwn(body, 'productionScriptUrl')) {
      await productionDayService.setDetails(eventId, { location: body.productionLocation, scriptUrl: body.productionScriptUrl }, user);
    }
    // Cada jornada crea su pendiente en Gestión (11 de noviembre de 2026), con o sin cliente.
    await productionDayService.ensureTask(eventId);
    return null;
  } catch (error) {
    console.error('[Activity API] El evento se guardó pero no se pudo completar la jornada:', error?.message || error);
    return error?.message || 'No se pudo ligar la jornada al cliente.';
  }
};

router.post('/events', requireManagerRole, async (req, res) => {
  try {
    const event = await createOperationalEvent(req.body, req.user?.userId || null);
    const productionLinkError = await linkProductionClient(event?.id, req.body, req.user);
    res.json(productionLinkError ? { ...event, productionLinkError } : event);
  } catch (error) {
    if (error.preserveLocal && error.eventId) await linkProductionClient(error.eventId, req.body, req.user);
    console.error('[Activity API] Error creating event:', error.response?.data || error);
    if (isGoogleOAuthReauthError(error)) {
      return res.status(401).json({
        error: 'Google Calendar requiere reconexión',
        code: 'GOOGLE_CALENDAR_REAUTH_REQUIRED',
        reconnectRequired: true,
        details: error.message
      });
    }
    return sendOperationalEventSaveError(res, error, 'Failed to create event');
  }
});

router.post('/events/generate-meet', requireManagerRole, async (req, res) => {
  const { title, startAt, endAt, description, googleConnectionId } = req.body;
  try {
    if (typeof googleConnectionId !== 'string' || !googleConnectionId.trim() || googleConnectionId !== googleConnectionId.trim()) {
      throw Object.assign(new Error('Selecciona una cuenta de Google antes de generar el enlace de Meet.'), { code: 'INVALID_GOOGLE_CALENDAR_ACCOUNT' });
    }
    const meeting = await createMeetEvent(title, startAt, endAt, description, googleConnectionId);
    if (!meeting?.meetingLink) throw new Error('No se pudo generar el enlace');
    res.json(meeting);
  } catch (error) {
    console.error('[Activity API] Error generating Meet link:', error.response?.data || error);
    if (isGoogleOAuthReauthError(error)) {
      return res.status(401).json({
        error: 'Google Calendar requiere reconexión',
        code: 'GOOGLE_CALENDAR_REAUTH_REQUIRED',
        reconnectRequired: true,
        details: error.message
      });
    }
    return sendOperationalEventSaveError(res, error, 'Failed to generate Meet link');
  }
});

router.get('/google-calendar/status', async (req, res) => {
  try {
    const status = await getCentralGoogleCalendarConnectionStatus();
    res.json(status);
  } catch (error) {
    console.error('[Activity API] Error fetching Google Calendar status:', error.response?.data || error);
    res.status(500).json({ error: 'Failed to fetch Google Calendar status', details: error.message });
  }
});

router.get('/google-calendar/auth-url', requireManagerRole, async (req, res) => {
  try {
    res.json({ url: getGoogleCalendarAuthUrl(req.query.email || null) });
  } catch (error) {
    console.error('[Activity API] Error generating Google Calendar OAuth URL:', error.response?.data || error);
    res.status(500).json({ error: 'Failed to generate Google Calendar OAuth URL', details: error.message });
  }
});

router.get('/google-calendar/connections', requireManagerRole, async (_req, res) => {
  try {
    res.json(await getGoogleCalendarConnections());
  } catch (error) {
    console.error('[Activity API] Error consultando conexiones de Google Calendar:', error.response?.data || error);
    res.status(500).json({ error: 'No se pudieron consultar las conexiones de Google Calendar', details: error.message });
  }
});

router.get('/google-calendar/calendars', requireManagerRole, async (req, res) => {
  try {
    const calendars = await listAccessibleGoogleCalendars(req.query.connectionId || null);
    res.json(calendars);
  } catch (error) {
    console.error('[Activity API] Error listing Google calendars:', error.response?.data || error);
    res.status(500).json({ error: 'Failed to list Google calendars', details: error.message });
  }
});

router.patch('/google-calendar/active-calendar', requireManagerRole, async (req, res) => {
  try {
    const connection = await setActiveGoogleCalendar(req.body.calendarId, req.body.connectionId || null);
    res.json(connection);
  } catch (error) {
    console.error('[Activity API] Error setting active Google calendar:', error.response?.data || error);
    res.status(500).json({ error: 'Failed to set active Google calendar', details: error.message });
  }
});

router.post('/google-calendar/oauth-callback', requireManagerRole, async (req, res) => {
  try {
    const oauthState = verifyGoogleCalendarOAuthState(req.body.state);
    const connection = await storeGoogleCalendarOAuthCode(req.body.code, req.user?.userId || null, oauthState.requestedEmail || null);
    res.json(connection);
  } catch (error) {
    console.error('[Activity API] Error completing Google Calendar OAuth:', error.response?.data || error);
    res.status(500).json({ error: 'Failed to connect Google Calendar', details: error.message });
  }
});

router.post('/google-calendar/sync', requireManagerRole, async (req, res) => {
  try {
    const result = req.body?.connectionId
      ? await syncGoogleCalendarToOperationalEvents(req.body)
      : await syncAllGoogleCalendars(req.body || {});
    res.json(result);
  } catch (error) {
    console.error('[Activity API] Error syncing Google Calendar:', error.response?.data || error);
    if (isGoogleOAuthReauthError(error)) {
      await markGoogleCalendarReauthRequired(req.body?.connectionId || null);
      return res.status(401).json({
        error: 'Google Calendar requiere reconexión',
        code: 'GOOGLE_CALENDAR_REAUTH_REQUIRED',
        reconnectRequired: true,
        details: 'La autorización de Google venció o fue revocada. Vuelve a conectar la cuenta.'
      });
    }
    res.status(500).json({ error: 'Failed to sync Google Calendar', details: error.message });
  }
});

router.get('/google-calendar/reconciliation', requireManagerRole, async (req, res) => {
  try {
    res.json(await getOperationalEventReconciliationPreview(req.query.limit));
  } catch (error) {
    console.error('[Activity API] Error consultando reconciliación de Google Calendar:', error.response?.data || error);
    res.status(500).json({ error: 'No se pudo consultar la reconciliación', details: error.message });
  }
});

router.post('/google-calendar/reconciliation', requireManagerRole, async (req, res) => {
  try {
    res.json(await reconcilePendingOperationalEvents(req.body));
  } catch (error) {
    console.error('[Activity API] Error reconciliando Google Calendar:', error.response?.data || error);
    res.status(400).json({ error: 'No se pudieron reconciliar los eventos', details: error.message });
  }
});

router.patch('/google-calendar/errors/:id/dismiss', requireManagerRole, async (req, res) => {
  try {
    const result = await dismissOperationalEventGoogleError(req.params.id);
    if (!result.count) return res.status(404).json({ error: 'El error ya no está disponible' });
    res.json({ success: true });
  } catch (error) {
    console.error('[Activity API] Error descartando diagnóstico de Google Calendar:', error.response?.data || error);
    res.status(500).json({ error: 'No se pudo descartar el error', details: error.message });
  }
});

router.post('/google-calendar/errors/:id/retry', requireManagerRole, async (req, res) => {
  try {
    res.json(await retryOperationalEventGoogleSync(req.params.id, req.body?.connectionId || null));
  } catch (error) {
    console.error('[Activity API] Error reintentando evento de Google Calendar:', error.response?.data || error);
    return sendOperationalEventSaveError(res, error, 'No se pudo reintentar la sincronización');
  }
});

router.patch('/google-calendar/reconciliation/:id/dismiss', requireManagerRole, async (req, res) => {
  try {
    const result = await dismissOperationalEventReconciliation(req.params.id);
    if (!result.count) return res.status(404).json({ error: 'El evento ya no está pendiente de conciliación' });
    res.json({ success: true });
  } catch (error) {
    console.error('[Activity API] Error descartando conciliación de Google Calendar:', error.response?.data || error);
    res.status(500).json({ error: 'No se pudo descartar de conciliación', details: error.message });
  }
});

router.patch('/events/:id', requireManagerRole, async (req, res) => {
  try {
    const event = await updateOperationalEvent(req.params.id, req.body);
    const productionLinkError = await linkProductionClient(req.params.id, { type: event?.type, ...req.body }, req.user);
    res.json(productionLinkError ? { ...event, productionLinkError } : event);
  } catch (error) {
    if (error.preserveLocal && error.eventId) await linkProductionClient(error.eventId, req.body, req.user);
    console.error('[Activity API] Error updating event:', error.response?.data || error);
    return sendOperationalEventSaveError(res, error, 'Failed to update event');
  }
});

router.delete('/events/:id', requireManagerRole, async (req, res) => {
  try {
    const event = await deleteOperationalEvent(req.params.id);
    if (event.googleSyncStatus === 'PENDING_DELETE') return res.status(202).json(event);
    res.json({ success: true });
  } catch (error) {
    console.error('[Activity API] Error deleting event:', error.response?.data || error);
    return sendOperationalEventSaveError(res, error, 'Failed to delete event');
  }
});

export default router;
