import { registerAgencyRoutes, registerAgencyDirectories } from './agencyModuleRoutes.js';
import express from 'express';
import { serveAnnouncementFile } from '../services/announcementFileService.js';
import { receivesFiles } from '../lib/uploadMarker.js';
import { createTaskDeliverableRouter } from './api/taskDeliverables.js';
import * as authController from '../controllers/authController.js';
import * as taskController from '../controllers/taskController.js';
import { changeParticipation, getParticipationDetail } from '../controllers/taskParticipationController.js';
import { taskCollaboratorController } from '../controllers/taskCollaboratorController.js';
import * as clientController from '../controllers/clientController.js';
import * as notificationController from '../controllers/notificationController.js';
import * as pushNotificationController from '../controllers/pushNotificationController.js';
import * as announcementController from '../controllers/announcementController.js';
import * as flowController from '../controllers/flowController.js';
import * as proxyController from '../controllers/proxyController.js';
import * as publicController from '../controllers/publicController.js';
import * as managerTaskAnalyticsController from '../controllers/managerTaskAnalyticsController.js';
import * as teamRhythmController from '../controllers/teamRhythmController.js';
import * as briaMemoryController from '../controllers/briaMemoryController.js';
import * as briaObserverController from '../controllers/briaObserverController.js';
import * as managerDecisionController from '../controllers/managerDecisionController.js';
import * as ceoOverviewController from '../controllers/ceoOverviewController.js';
import * as meetingTaskInboxController from '../controllers/meetingTaskInboxController.js';
import * as commercialRequestController from '../controllers/commercialRequestController.js';
import { authenticateToken, requireManagerRole, requireModulePermission } from '../middlewares/authMiddleware.js';
import { isMfaRequiredForUser } from '../lib/mfaPolicy.js';
import { aiRequestContextMiddleware, runWithAiContext } from '../lib/aiRequestContext.js';
import { createBriaAssistantRouter } from './api/briaAssistant.js';
import { createBriaLivingRouter } from './api/briaLiving.js';
import { createBriaKnowledgeRouter } from './api/briaKnowledge.js';
import { createBriaConversationRouter } from './api/briaConversations.js';
import { createBriaNudgeRouter } from './api/briaNudges.js';
import { createBriaWaitingRouter } from './api/briaWaiting.js';
import { createBriaVoiceRouter } from './api/briaVoice.js';
import { createBriaMailRouter } from './api/briaMail.js';
import { createWhatsAppWebhookRouter, createBriaWhatsAppRouter } from './api/whatsapp.js';
import { createMetaWebhookRouter } from './api/metaWebhook.js';
import { createVaultRouter } from './api/vault.js';
// La cerradura de un pendiente privado: el tablero ya no manda su contenido, y estas
// rutas —comentarios, adjuntos y la propia tarea— tampoco se lo dan a quien no puede
// abrirla. Contrato que vigila que no se olvide ninguna: tests/taskPrivacyRoutes.test.js
import { requireTaskAccess } from '../middlewares/taskPrivacyMiddleware.js';
import { reportClientErrorHandler } from '../controllers/clientErrorController.js';
import { createRateLimiter } from '../config/security.js';

const guardTask = requireTaskAccess();
guardTask.resourcePolicy = 'visibilidad de la tarea';
const clientErrorRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 30,
    keyGenerator: (req) => `client-errors:${req.user?.userId || req.user?.id || req.ip}`
});
import prisma from '../lib/prisma.js';
import multer from 'multer';
import { MAX_COMMENT_FILES, MAX_COMMENT_FILE_BYTES } from '../lib/taskCommentAttachments.js';

// Import existing modular routers
import teamRouter from './api/team.js';
import userRouter from './api/user.js';
import feedbackRouter from './api/feedback.js';
import contentRouter from './api/content.js';
import dbRouter from './api/db.js';
import servicesRouter from './api/services.js';
import clientFileRouter from './api/clientFiles.js';
import talentRadarRouter from './api/talentRadar.js';
import activityRouter from './api/activity.js';
import productionDaysRouter, { productionTaskRouter } from './api/productionDays.js';
import reportsRouter from './api/reports.js';
import boardsRouter from './api/boards.js';
import quotationsRouter from './api/quotations.js';
import financialsRouter from './api/financials.js';
import dashboardRouter from './api/dashboard.js';
import recognitionRouter from './api/recognitions.js';
import reportPdfRouter from './api/reportPdf.js';
import minutesRouter from './api/minutes.js';
import driveRouter from './api/drive.js';
import crmRouter from './api/crm.js';
import socialPublishingRouter from './api/socialPublishing.js';
import clientOperationsRouter from './api/clientOperations.js';
import { createAiGovernanceRouter } from './api/aiGovernance.js';
import { createIncidentReportRouter } from './api/incidentReports.js';
import { createImportantNoticeRouter } from './api/importantNotices.js';
import { createPlatformLeagueRouter } from './api/platformLeague.js';
import { createServiceHealthRouter } from './api/serviceHealth.js';
import { createPlatformHealthRouter } from './api/platformHealth.js';
import { listApiRoutes } from '../lib/platformRoutes.js';
import { describeGuards } from '../lib/platformCatalog.js';
import { createClientProfitabilityRouter } from './api/clientProfitability.js';
import { createSpecialProjectRouter } from './api/specialProjects.js';
import { createAdBudgetRouter } from './api/adBudgets.js';
import { createClientBrandRouter } from './api/clientBrands.js';
import { createClientKnowledgeRouter } from './api/clientKnowledge.js';
import { createTeamChatRouter, createTeamChatMediaRouter } from './api/teamChat.js';
import { handleGoogleCalendarWebhook } from '../services/operationalEventService.js';
import { handleFirefliesWebhook } from '../services/firefliesWebhookService.js';
import { uploadMemoryStorage } from '../lib/uploadStorage.js';

const router = express.Router();
const upload = multer({
    storage: uploadMemoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024, files: 1 }
});
const commentUpload = multer({
    storage: uploadMemoryStorage(),
    limits: { fileSize: MAX_COMMENT_FILE_BYTES, files: MAX_COMMENT_FILES }
});

registerAgencyRoutes(router);

// --- Public Routes (No Auth) ---
router.get('/public/parrilla/:token', publicController.getPublicPlan);
router.get('/public/parrilla/:token/items/:id/final-assets/:assetId', publicController.getPublicFinalAssetById);
router.post('/public/parrilla/:token/items/:id/approve', publicController.approvePublicItem);
router.post('/public/parrilla/:token/items/:id/comment', publicController.commentPublicItem);
// Public commercial request form → CRM opportunity. Rate limited by the /api/public limiter in server.js.
router.get('/public/commercial-request/config', commercialRequestController.config);
router.post('/public/commercial-request', express.json({ limit: '200kb' }), commercialRequestController.receive);
router.use('/quotations', quotationsRouter);
router.use('/services', servicesRouter);
// Aliases for services catalog (ensuring compatibility with various frontend versions)
router.get('/services-catalog', (req, res) => res.redirect(307, '/api/services'));

// --- Auth Routes ---
router.post('/login', authController.login);
// Segundo paso del inicio de sesión; comparte el límite de intentos de /api/login.
router.post('/login/mfa', authController.loginWithMfa);
router.post('/password-reset/request', authController.sendPasswordReset);
router.post('/password-reset/confirm', authController.resetPasswordWithCode);
router.post('/users', authenticateToken, authController.createUser);

// Public by design: Fireflies cannot authenticate, so the HMAC signature is the
// door. Answers 202 immediately and analyses afterwards.
router.post('/minutes/fireflies/webhook', async (req, res) => {
    try {
        // Sin persona detrás: el registro de uso de IA lo anota como minutas automáticas.
        const outcome = await runWithAiContext({ module: 'minutes-automatic', route: 'POST /api/minutes/fireflies/webhook' }, () => handleFirefliesWebhook({
            rawBody: req.rawBody,
            signature: req.headers['x-hub-signature'] || req.headers['x-hub-signature-256'],
            body: req.body
        }));
        return res.status(outcome.status).json(outcome.body);
    } catch (error) {
        console.error('[FirefliesWebhook] Error procesando el aviso:', error.response?.data || error.message || error);
        return res.status(500).json({ error: 'FIREFLIES_WEBHOOK_FAILED' });
    }
});

// Bria en WhatsApp (20 de octubre de 2026): público a propósito, como el de Fireflies; la cerradura es la firma
// de Meta con el secreto de la app sobre los bytes originales. El GET es la verificación al registrar el webhook.
router.use('/whatsapp', createWhatsAppWebhookRouter());
// El CRM con Instagram, Messenger y formularios de anuncios (4 de diciembre de 2026): misma cerradura que WhatsApp.
router.use('/meta', createMetaWebhookRouter());

router.post('/activity/google-calendar/webhook', async (req, res) => {
    try {
        const result = await handleGoogleCalendarWebhook(req.headers);
        if (!result.accepted) return res.status(404).json({ accepted: false });
        return res.status(202).json({ accepted: true });
    } catch (error) {
        console.error('[GoogleCalendarWebhook] Error procesando notificación:', error.response?.data || error);
        return res.status(500).json({ accepted: false });
    }
});

// --- Protected Routes ---
// Scoped media tickets validate user, session and exact message/attachment on every request.
router.use('/team-chat-media', createTeamChatMediaRouter());
// Archivos de los anuncios: el pase de la dirección solo abre ese archivo para esa persona.
router.get('/announcement-files/:id', (req, res) => serveAnnouncementFile(req, res).catch((error) => {
    console.error('[AnnouncementFiles] No se pudo entregar el archivo:', error.message);
    if (!res.headersSent) res.status(error?.$metadata?.httpStatusCode === 404 || error?.name === 'NoSuchKey' ? 404 : 500).json({ error: 'No se pudo abrir el archivo.' });
}));
router.use(authenticateToken);
registerAgencyDirectories(router, prisma);
// Quién y desde qué módulo, para el registro de uso de IA del control de salida.
router.use(aiRequestContextMiddleware);
router.use('/team-chat', createTeamChatRouter());
// Bria a la que se le pregunta (6 de octubre de 2026): los permisos van en cada herramienta, no aquí.
router.use('/bria', createBriaAssistantRouter());
router.use('/bria/living', createBriaLivingRouter());
router.use('/bria/knowledge', createBriaKnowledgeRouter());
router.use('/bria/conversations', createBriaConversationRouter());
// «Bria se adelanta» (10 de octubre de 2026): avisos discretos para quien dirige, encima del botón de Bria.
router.use('/bria/nudges', createBriaNudgeRouter());
// «Esperando por ti» (20 de noviembre de 2026): lo que espera una decisión de la persona, en el inicio de Bria.
router.use('/bria/waiting', createBriaWaitingRouter());
router.use('/bria/voice', createBriaVoiceRouter());
// Buzones compartidos que lee Bria (11 de octubre de 2026): la contraseña de aplicación entra una vez y se sella.
router.use('/bria/mail', createBriaMailRouter());
// Bria en WhatsApp (20 de octubre de 2026): el vínculo del número de la persona, desde su perfil y con su sesión.
router.use('/bria/whatsapp', createBriaWhatsAppRouter());
// Bóveda de accesos (9 de octubre de 2026): administradores y project managers; quién ve cada acceso lo
// decide el servicio en cada llamada.
router.use('/vault', requireManagerRole, createVaultRouter());
// Lo que vio la persona cuando una pantalla falló (5 de octubre de 2026). Con tope por persona:
// una pantalla que falla en bucle no puede inundar el registro.
router.post('/client-errors', clientErrorRateLimiter, reportClientErrorHandler);

router.get('/auth/me', async (req, res) => {
    try {
        const user = await prisma.user.findUnique({
            where: { id: req.user.userId },
            select: {
                id: true,
                name: true,
                email: true,
                bio: true,
                avatarUrl: true,
                role: true,
                hasFinancialAccess: true,
                financialRole: true,
                mustChangePassword: true,
                sessionVersion: true,
                createdAt: true,
                modulePermissions: true,
                mfaEnabledAt: true
            }
        });
        if (user) {
            user.mfaEnabled = Boolean(user.mfaEnabledAt);
            user.mfaEnrollmentRequired = !user.mfaEnabledAt && isMfaRequiredForUser(user);
            delete user.mfaEnabledAt;
        }
        if (user && user.modulePermissions) {
            if (typeof user.modulePermissions === 'string') {
                try {
                    user.modulePermissions = JSON.parse(user.modulePermissions);
                } catch(e) {}
            }
        }
        res.json(user);
    } catch(err) {
        res.status(500).json({ error: err.message });
    }
});

// Manager descriptive task intelligence. Keep this restricted to operational leaders.
router.get(
    '/manager/task-analytics',
    requireModulePermission('manager'),
    requireManagerRole,
    managerTaskAnalyticsController.getTaskAnalytics
);
// Ritmo: cuánto tarda cada persona por tipo de trabajo (9 de octubre de 2026). Misma puerta que el resto de Manager.
router.get(
    '/manager/rhythm',
    requireModulePermission('manager'),
    requireManagerRole,
    teamRhythmController.getTeamRhythm
);
// Fase A de Ritmo (10 de octubre de 2026): mapa de carga y lectura de la semana. Misma puerta.
router.get('/manager/rhythm/load', requireModulePermission('manager'), requireManagerRole, teamRhythmController.getTeamLoad);
router.post('/manager/rhythm/assignment-preview', requireModulePermission('manager'), requireManagerRole, teamRhythmController.previewAssignment);
router.get('/manager/rhythm/reading', requireModulePermission('manager'), requireManagerRole, teamRhythmController.getWeeklyReading);
router.post('/manager/rhythm/reading', requireModulePermission('manager'), requireManagerRole, teamRhythmController.generateWeeklyReading);
router.get(
    '/manager/bria-memory',
    requireModulePermission('manager'),
    requireManagerRole,
    briaMemoryController.overview
);
router.get(
    '/manager/bria-memory/search',
    requireModulePermission('manager'),
    requireManagerRole,
    briaMemoryController.search
);
router.post(
    '/manager/bria-memory/sync',
    requireModulePermission('manager'),
    requireManagerRole,
    briaMemoryController.sync
);
router.get(
    '/manager/observer-signals',
    requireModulePermission('manager'),
    requireManagerRole,
    briaObserverController.inbox
);
router.post(
    '/manager/observer-signals/sync',
    requireModulePermission('manager'),
    requireManagerRole,
    briaObserverController.sync
);
router.patch(
    '/manager/observer-signals/:id',
    requireModulePermission('manager'),
    requireManagerRole,
    briaObserverController.transition
);
// El panorama de la dirección: lo urgente, qué delegar, qué está detenido y el recorrido de un cliente nuevo. Solo lee;
// el servicio lo limita a administración.
router.get(
    '/manager/overview',
    requireModulePermission('manager'),
    requireManagerRole,
    ceoOverviewController.overview
);
// El tablero de decisiones: lectura de la mañana + Observer, con respuestas que aprenden.
router.get(
    '/manager/decisions',
    requireModulePermission('manager'),
    requireManagerRole,
    managerDecisionController.board
);
router.get(
    '/manager/decisions/pulse',
    requireModulePermission('manager'),
    requireManagerRole,
    managerDecisionController.pulse
);
router.post(
    '/manager/decisions/respond',
    requireModulePermission('manager'),
    requireManagerRole,
    managerDecisionController.respond
);
// La bandeja de pendientes de reuniones (13 de noviembre de 2026): lo que Bria armó de cada minuta, para despachar o
// descartar. Despachar es el `POST /tasks` de siempre con la marca `source` del compromiso.
router.get(
    '/manager/meeting-tasks',
    requireModulePermission('manager'),
    requireManagerRole,
    meetingTaskInboxController.list
);
router.post(
    '/manager/meeting-tasks/discard',
    requireModulePermission('manager'),
    requireManagerRole,
    meetingTaskInboxController.discard
);

// Tasks
router.use('/tasks', requireModulePermission('gestion'));
router.get('/metrics/quality-streak', taskController.getStreak);
router.get('/tasks/completed', taskController.getCompleted);
router.get('/tasks/work-alerts', taskController.getMyExcessiveTaskAlerts);
router.get('/tasks/returned-alerts', taskController.getMyReturnedTaskAlerts);
router.get('/tasks', taskController.getAllTasks);
router.post('/tasks', taskController.createNewTask);
router.post('/tasks/upload-temp', receivesFiles(upload.single('file'), { field: 'file' }), taskController.uploadTempFile);
router.post('/tasks/reorder', taskController.reorderTasks);
router.post('/tasks/:taskId/work-confirmation', guardTask, taskController.confirmExcessiveTaskWork);
router.post('/tasks/:taskId/alert-interaction', taskController.taskAlertInteractionHandler);
router.post('/tasks/:taskId/returned-reminder/snooze', guardTask, taskController.snoozeReturnedTaskReminder);
router.post('/tasks/:taskId/focus-extension', guardTask, taskController.requestTaskFocusExtension);
router.post('/tasks/:taskId/declared-time', guardTask, taskController.declareTaskTimeHandler);
router.patch('/tasks/:taskId', guardTask, taskController.updateExistingTask);
router.get('/tasks/:taskId', guardTask, getParticipationDetail);
router.use('/tasks/:taskId/deliverables', guardTask, createTaskDeliverableRouter());
router.patch('/tasks/:taskId/participants/:memberId', guardTask, changeParticipation);
router.delete('/tasks/:taskId', guardTask, taskController.deleteExistingTask);
router.post('/tasks/:taskId/toggle-follow', taskController.toggleFollow);
router.get('/tasks/:taskId/follow-status', taskController.getFollowStatus);
router.post('/tasks/:taskId/trace-open', taskController.traceTaskOpen);
router.get('/tasks/:taskId/work-history', guardTask, taskController.getTaskWorkHistory);
// El historial de la tarea (19 de noviembre de 2026): quién cambió qué y cuándo; lo ve quien puede abrirla.
router.get('/tasks/:taskId/history', guardTask, taskController.getTaskHistory);
// Corregir el tiempo de una sesión (23 de octubre de 2026): solo administradores, con motivo, hacia arriba o abajo.
router.post('/tasks/:taskId/work-sessions/:sessionId/correction', guardTask, taskController.correctTaskWorkSessionHandler);
// Colaboradores (5 de octubre de 2026): el tiempo del equipo y el reloj propio de cada colaborador.
router.get('/tasks/:taskId/work/team', guardTask, taskCollaboratorController.getTeamTime);
router.post('/tasks/:taskId/work/start', guardTask, taskCollaboratorController.startWork);
router.post('/tasks/:taskId/work/pause', guardTask, taskCollaboratorController.pauseWork);
router.get('/tasks/:taskId/attachments/:attachmentId/file', guardTask, taskController.getTaskAttachmentFileProxy);
router.get('/tasks/:taskId/attachments/:attachmentId/download', guardTask, taskController.getTaskAttachmentDownloadProxy);
router.get('/tasks/:taskId/comments', guardTask, taskController.getTaskComments);
router.post('/tasks/:taskId/comments', guardTask, receivesFiles(commentUpload.array('file', MAX_COMMENT_FILES), { field: 'file', max: MAX_COMMENT_FILES }), taskController.addTaskComment);
router.get('/tasks/:taskId/comments/:commentId/file', guardTask, taskController.getCommentFileProxy);
router.get('/tasks/:taskId/comments/:commentId/download', guardTask, taskController.getCommentFileDownloadProxy);
router.post('/tasks/:taskId/comments/:commentId/reactions', guardTask, taskController.toggleCommentReaction);
router.patch('/tasks/:taskId/comments/:commentId', guardTask, taskController.updateTaskComment);
router.delete('/tasks/:taskId/comments/:commentId', guardTask, taskController.deleteTaskComment);

// Client Specific (Links, Logo)
router.get('/db/clients/:clientId/links', clientController.getLinks);
router.post('/db/clients/:clientId/links', clientController.addLink);
router.delete('/db/links/:linkId', clientController.deleteLink);

router.get('/clients/:clientId/logo-image', clientController.getLogoProxy);

// Clients
router.get('/clients', clientController.listClients);
router.get('/db/clients', clientController.listClients);
router.post('/clients', requireManagerRole, clientController.createNewClient);
router.patch('/clients/:id', requireManagerRole, clientController.updateClient);
router.patch('/clients/:id/archive', requireManagerRole, clientController.archiveClientHandler);

// Notifications
router.get('/notifications', notificationController.listNotifications);
router.post('/notifications', requireManagerRole, notificationController.addNotification);
router.patch('/notifications/:id/read', notificationController.markRead);
router.post('/notifications/read-all', notificationController.markAllRead);
// Las preferencias de avisos son siempre las de quien pregunta: no llevan id en la ruta.
router.patch('/notifications/preferences', notificationController.updateNotificationPreferences);

// Native device notifications. All ownership comes from the authenticated session.
router.get('/push/status', pushNotificationController.status);
router.post('/push/subscriptions', pushNotificationController.subscribe);
router.delete('/push/subscriptions', pushNotificationController.unsubscribe);
router.patch('/push/subscriptions/preferences', pushNotificationController.updatePreferences);

// Announcements
router.get('/global-announcements', announcementController.listGlobal);
router.post('/global-announcements', requireManagerRole, announcementController.addGlobal);
router.delete('/global-announcements/:id', requireManagerRole, announcementController.deleteGlobal);

router.get('/clients/:clientId/announcements', announcementController.listClient);
router.post('/clients/:clientId/announcements', requireManagerRole, announcementController.addClient);

// Flow / Chat
router.get('/clients/:clientId/flow', flowController.listFlow);
router.post('/clients/:clientId/flow', flowController.addFlow);
router.get('/general-chat', flowController.listGeneral);
router.post('/general-chat', flowController.addGeneral);

// Proxies
router.post('/openai/v1/chat/completions', requireModulePermission('manager'), proxyController.openaiProxy);
router.post('/fireflies/graphql', requireModulePermission('minutas'), proxyController.firefliesProxy);
router.use('/report-pdf', requireModulePermission('minutas'), reportPdfRouter);
router.use('/minutes', requireModulePermission('minutas'), minutesRouter);
router.use('/drive', requireModulePermission('drive'), driveRouter);

// Re-mount existing routers
router.use('/user', userRouter);
router.use('/team', teamRouter);
router.use('/feedback', feedbackRouter);
router.use('/content', requireModulePermission('parrillas'), contentRouter);
router.use('/social', requireModulePermission('parrillas'), socialPublishingRouter);
router.use('/db', dbRouter);
router.use('/clients/:clientId', requireModulePermission('clientes'), clientFileRouter);
router.use('/client-operations', requireModulePermission('clientes'), clientOperationsRouter);
router.use('/ad-budgets', requireModulePermission('pautas'), createAdBudgetRouter());
// Proyectos Especiales (4 de diciembre de 2026): quién ve y cambia cada proyecto lo cuida el servicio.
router.use('/special-projects', requireModulePermission('proyectos'), createSpecialProjectRouter());
// Marcas de los clientes (18 de noviembre de 2026): una pestaña de Clientes; escribir lo cuida el router.
router.use('/brands', requireModulePermission('clientes'), createClientBrandRouter());
// Conocimiento del cliente (4 de diciembre de 2026): el widget del espacio del cliente que también lee Bria.
router.use('/client-knowledge', requireModulePermission('clientes'), createClientKnowledgeRouter());
router.use('/talent-radar', talentRadarRouter);
router.use('/activity', requireModulePermission('actividad'), activityRouter);
router.use('/production-days/by-task', requireModulePermission('gestion'), productionTaskRouter);
router.use('/production-days', requireModulePermission('actividad'), productionDaysRouter);
router.use('/dashboard', dashboardRouter);
router.use('/recognitions', recognitionRouter);
router.use('/reports', requireModulePermission('reportes'), reportsRouter);
router.use('/boards', requireModulePermission('inspiracion'), boardsRouter);
router.use('/financials', financialsRouter);
router.use('/crm', requireModulePermission('crm'), crmRouter);
// Reportar un incidente de seguridad (12 de octubre de 2026): cualquier persona activa del equipo, solo escribe.
router.use('/incident-reports', createIncidentReportRouter());
// Avisos importantes: la banda de abajo, de cada persona (el servicio comprueba que el aviso sea suyo).
router.use('/important-notices', createImportantNoticeRouter());
// La liga del mes (2 de noviembre de 2026): la liga de la persona con la carrera del equipo, y el regalo semanal.
router.use('/league', createPlatformLeagueRouter());
router.use('/ai-governance', createAiGovernanceRouter());
router.use('/service-health', createServiceHealthRouter());
// El health score de la plataforma (14 de noviembre de 2026): las rutas se cuentan sobre este mismo router.
router.use('/platform-health', createPlatformHealthRouter({ routes: () => { const routes = listApiRoutes(router); return { total: routes.length, unguarded: routes.filter((route) => !describeGuards(route.guards)).length }; } }));
// Rentabilidad por cliente (22 de octubre de 2026): solo administradores, solo lectura.
router.use('/client-profitability', createClientProfitabilityRouter());

export default router;
