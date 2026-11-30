import { commercialRequestConfig } from '../config/commercialRequestPrivacy.js';
import prisma from '../lib/prisma.js';
import { receiveCommercialRequest, CommercialRequestError, buildConfirmationEmail, intakeRecipients } from '../services/commercialRequestService.js';
import { createNotification } from '../services/notificationService.js';
import { sendPlainEmail } from '../services/transactionalEmailService.js';
import { createQuotationDraftForLead } from '../services/quotationDraftService.js';
import { runWithAiContext } from '../lib/aiRequestContext.js';
import { QUOTATION_DRAFT_USE_CASE } from '../services/quotationDraftAi.js';

export const config = (_req, res) => res.set('Cache-Control', 'no-store').json(commercialRequestConfig());

/**
 * POST /api/public/commercial-request — public, rate limited by the /api/public limiter.
 * Creates the CRM opportunity; the notification and the confirmation email never block the response.
 */
export const createCommercialRequestReceiver = ({
  db = prisma, env = process.env, notify = createNotification,
  createDraft = createQuotationDraftForLead, sendConfirmation = sendPlainEmail
} = {}) => async (req, res) => {
  try {
    const settings = commercialRequestConfig(env);
    const result = await receiveCommercialRequest(db, req.body || {}, { env, config: settings });
    if (result.ignored) return res.status(201).json({ ok: true, reference: null });
    // The draft quotation is a convenience for the team: it never blocks nor fails the prospect's submission.
    // A public route has no signed-in person: the AI usage log gets the flow's name instead.
    if (!settings.policy) {
      runWithAiContext({ module: 'crm', route: QUOTATION_DRAFT_USE_CASE }, () => createDraft(db, result.leadId, {}, { auto: true }))
        .then(draft => { if (draft.created) console.log(`[CommercialRequest] Borrador ${draft.quotation.code} creado para ${result.reference}${draft.ai?.used ? ' con IA' : ' sin IA'}.`); })
        .catch(error => console.error('[CommercialRequest] Quotation draft failed:', error?.message || error));
    }
    intakeRecipients(db, result.ownerUserId)
      .then(recipients => Promise.all(recipients.map(userId => notify({
        userId,
        type: 'CRM_REQUEST_RECEIVED',
        message: `Nueva solicitud comercial: ${result.company || result.contactName || 'sin nombre'} (${result.reference}).`,
        relatedId: result.leadId,
        url: `/crm/oportunidades/${result.leadId}`
      }, settings.policy ? { db, pushSender: () => {} } : { db }))))
      .catch(error => console.error('[CommercialRequest] Notification failed:', error?.message || error));
    if (!settings.policy && result.email) {
      const email = buildConfirmationEmail({ contactName: result.contactName, reference: result.reference });
      sendConfirmation({ to: result.email, ...email }).catch(error => console.error('[CommercialRequest] Confirmation email failed:', error?.message || error));
    }
    return res.status(201).json({ ok: true, reference: result.reference });
  } catch (error) {
    if (error instanceof CommercialRequestError) return res.status(error.statusCode).json({ error: error.message, details: error.details });
    console.error('[CommercialRequest] Intake failed:', error);
    return res.status(500).json({ error: 'No pudimos registrar tu solicitud. Inténtalo de nuevo en un momento.' });
  }
};

export const receive = createCommercialRequestReceiver();
