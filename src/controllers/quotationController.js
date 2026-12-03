import { reviewQuotation } from '../services/quotationReviewService.js';
import prisma from '../lib/prisma.js';
import crypto from 'crypto';
import { Prisma } from '@prisma/client';
import { normalizeProposalDetails, ProposalValidationError } from '../services/quotationProposalDetails.js';
import { generateQuotationPdfBuffer } from '../services/quotationPdfService.js';
import {
    buildContractTermsText,
    resolveSuggestedContractTermIds,
    sanitizeContractTermsText, termsWithProposalPayments
} from '../services/quotationContractTerms.js';
import {
    QuotationValidationError,
    buildNewQuotationValidity,
    buildQuotationValidityUpdate,
    calculateQuotationEconomics,
    calculateQuotationTotals,
    isScenarioQuotation,
    normalizeQuotationTaxForCurrency,
    normalizeQuotationExchangeRate,
    normalizeQuotationDiscount,
    normalizeQuotationDuration,
    prepareQuotationItems,
    resolveQuotationTaxExemption,
    serializeCatalogService,
    serializePublicQuotation,
    quotationProposalTotals
} from '../services/quotationDomainService.js';
import { fetchOfficialUsdCopRate } from '../services/exchangeRateService.js';
import { syncLeadStageFromQuotation, supersedeSiblingDrafts } from '../services/quotationDraftService.js';
import { linkQuotationParty, readQuotationParty } from '../services/quotationPartyService.js';
import { quotationEmailDraft, sendQuotationByChannel } from '../services/quotationDeliveryService.js';
import { AgencyQuotationError, quotationIssuer, quotationDocumentBranding } from '../services/quotationAgencyIssuer.js';
import { holdQuotationEditLock, quotationLockHeldByOther, releaseQuotationEditLock } from '../services/quotationEditLockService.js';
import { clearWorkingCopy, dropWorkingCopyAfterSave, readWorkingCopy, saveWorkingCopy, workingCopyLiveKey } from '../services/quotationWorkingCopyService.js';
import { QUOTATION_EMISORES } from '../components/public/legalEntity.js';
import { assertQuotationFilesAttachable, listQuotationFiles, publicQuotationFile, setQuotationFiles } from '../services/quotationFileService.js';

// A quotation born from the CRM moves its opportunity forward; a CRM hiccup never undoes the quotation itself.
const syncLeadStage = async (quotation, event) => {
    try {
        await syncLeadStageFromQuotation(prisma, quotation, event);
    } catch (error) {
        console.error(`[QuotationController] CRM stage sync (${event}) failed:`, error?.message || error);
    }
};

// Al emitir, los otros borradores de la misma oportunidad quedan reemplazados (Elisa, 13 de noviembre de 2026). Un
// fallo aquí se anota: la cotización ya quedó emitida.
const supersedeDrafts = async (quotation, actor) => {
    try {
        await supersedeSiblingDrafts(prisma, quotation, actor);
    } catch (error) {
        console.error('[QuotationController] Borradores de la oportunidad no reemplazados:', error?.message || error);
    }
};

// Toda cotización queda ligada a su tercero: el cliente que ya existe o su ficha de cliente potencial en el CRM.
// Un fallo aquí se anota y la cotización queda guardada: el siguiente guardado vuelve a intentarlo.
const linkParty = async (quotation, actor) => {
    try {
        const { party } = await linkQuotationParty(prisma, quotation, actor);
        return party;
    } catch (error) {
        console.error('[QuotationController] Tercero de la cotización no ligado:', error?.message || error);
        return null;
    }
};
import {
    QuotationAcceptanceError,
    acceptQuotationBySlug
} from '../services/quotationAcceptanceService.js';
import { startFormalization } from '../services/projectFormalizationService.js';
import { REJECTED_QUOTATION_STATUS, rejectQuotation, reopenQuotation } from '../services/quotationRejectionService.js';
import { answerQuotationReview, cancelQuotationReview, quotationReviewers, readQuotationReview, requestQuotationReview, reviewAfterEdit } from '../services/quotationInternalReviewService.js';
import { DELETED_QUOTATION_STATUS, canTrashQuotations, deleteQuotation, restoreQuotation } from '../services/quotationTrashService.js';

// Una cotización aprobada abre su formalización (punto 3 de la solicitud de Elisa, 29 de octubre de 2026): ficha del
// cliente, cuotas en Cuentas por cobrar y aviso a Administración. Un fallo aquí nunca deshace la aprobación; el reloj de
// formalizaciones lo vuelve a intentar.
const openFormalization = async (quotation, actor) => {
    try {
        await startFormalization(prisma, quotation.id, actor);
    } catch (error) {
        console.error('[QuotationController] Formalización no abierta:', error?.message || error);
    }
};

// Lo que pasa después de aprobar, venga del enlace del cliente o de Comercial.
const afterAcceptance = async (quotation, actor) => {
    const party = await linkParty(quotation, actor);
    const linked = { ...quotation, lead_id: party?.leadId || quotation.lead_id };
    await syncLeadStage(linked, 'ACCEPTED');
    await openFormalization(linked, actor);
};

const EMISORES_DATA = QUOTATION_EMISORES;

export const getCorporateQuotationIssuer = (_req, res) => {
    try {
        return res.json(quotationIssuer({ emisor_type: 'BRAIN_STUDIO' }, EMISORES_DATA.BRAIN_STUDIO));
    } catch (error) {
        if (error instanceof AgencyQuotationError) return res.status(error.statusCode).json({ error: error.message });
        throw error;
    }
};

const VALID_EMISORES = new Set(['BRAIN_STUDIO', 'FRANCISCO_VILLA']);
const VALID_CURRENCIES = new Set(['COP', 'USD']);
const VALID_STATUSES = new Set(['BORRADOR', 'ACTIVA']);

const adaptTermsForIssuer = (terms, emisorType) => {
    if (emisorType === 'FRANCISCO_VILLA') {
        return terms.replace(/BRAIN STUDIO/gi, 'El Prestador').replace(/Brain Studio/gi, 'El Prestador');
    }
    return terms;
};

const buildQuotationTerms = ({ services, emisorType, currency, isTaxExempt }) => adaptTermsForIssuer(
    buildContractTermsText(resolveSuggestedContractTermIds(services, { currency, isTaxExempt })),
    emisorType
);

const findCatalogServicesForItems = async (items = []) => {
    const ids = [...new Set(items.map((item) => item?.serviceId).filter(Boolean))];
    if (ids.length === 0) return [];
    return prisma.serviceCatalog.findMany({ where: { id: { in: ids } } });
};

const sendQuotationError = (res, error, fallbackMessage) => {
    if (error instanceof QuotationValidationError || error instanceof ProposalValidationError) {
        return res.status(error.statusCode).json({ error: error.message });
    }
    if (error?.code === 'P2025') {
        return res.status(404).json({ error: 'Cotización no encontrada' });
    }
    // Los adjuntos dicen su problema en palabras (archivo de otra propuesta, ya borrado, demasiados).
    if (Number.isInteger(error?.statusCode) && error.statusCode >= 400 && error.statusCode < 500) {
        return res.status(error.statusCode).json({ error: error.message });
    }
    return res.status(500).json({ error: fallbackMessage });
};

const validateQuotationEnums = ({ emisorType, currency, status }) => {
    if (!VALID_EMISORES.has(emisorType)) throw new QuotationValidationError('Emisor inválido');
    if (!VALID_CURRENCIES.has(currency)) throw new QuotationValidationError('Moneda inválida');
    if (!VALID_STATUSES.has(status)) throw new QuotationValidationError('Estado de cotización inválido');
};

/**
 * Creates a new quotation with financial rules and contractual sanitization.
 */
export const createQuotation = async (req, res) => {
    try {
        const {
            emisor_type,
            client_name,
            client_company,
            client_email,
            client_phone,
            client_type, // "EMPRESA" or "PERSONA_NATURAL"
            items, // Array: [{ serviceId, name, description, price, quantity, note }]
            currency = 'COP',
            status = 'ACTIVA',
            exchange_rate,
            exchange_rate_source,
            exchange_rate_date,
            is_tax_exempt: manual_tax_exempt,
            duration_months = 3,
            discount_type,
            discount_value,
            discount_label,
            terms_and_conditions
        } = req.body;

        validateQuotationEnums({ emisorType: emisor_type, currency, status });
        const isDraft = status === 'BORRADOR';
        // Para emitir basta saber a quién va y qué se cotiza; el celular es opcional (Rodny, 27 de noviembre de 2026: «no necesito tantos frenos»).
        if (!isDraft && ((!String(client_name || '').trim() && !String(client_company || '').trim()) || !Array.isArray(items) || items.length === 0)) {
            return res.status(400).json({ error: !Array.isArray(items) || items.length === 0 ? 'Agrega al menos un servicio para emitir.' : 'Escribe el nombre del cliente o de la empresa para emitir.' });
        }

        const rawItems = Array.isArray(items) ? items : [];
        const catalogServices = await findCatalogServicesForItems(rawItems);
        const preparedItems = prepareQuotationItems(rawItems, catalogServices);
        const durationMonths = normalizeQuotationDuration(duration_months);
        const discount = normalizeQuotationDiscount({
            type: discount_type,
            value: discount_value,
            label: discount_label
        });
        const exchangeRateSnapshot = normalizeQuotationExchangeRate({
            currency,
            exchangeRate: exchange_rate,
            exchangeRateSource: exchange_rate_source,
            exchangeRateDate: exchange_rate_date
        });

        // 2. Generate UUID Slug and validity window (15 days)
        const uuid_slug = crypto.randomUUID();
        const created_at = new Date();
        const validity = buildNewQuotationValidity(status, created_at);

        // 3. Automated VAT (IVA) Logic
        const is_tax_exempt = resolveQuotationTaxExemption({
            currency,
            emisorType: emisor_type,
            clientType: client_type,
            manualTaxExempt: manual_tax_exempt
        });

        // 4. Financial Calculations
        const scenarioMode = isScenarioQuotation(preparedItems);
        const totals = scenarioMode
            ? { subtotal: 0, discountAmount: 0, taxAmount: 0, totalAmount: 0 }
            : calculateQuotationTotals(preparedItems, is_tax_exempt, {
                durationMonths,
                discountType: discount.discountType,
                discountValue: discount.discountValue
            });

        // 5. Terms and Conditions (Immutable + Sanitization)
        const hasExplicitTerms = Object.prototype.hasOwnProperty.call(req.body, 'terms_and_conditions');
        const final_terms = hasExplicitTerms
            ? adaptTermsForIssuer(sanitizeContractTermsText(terms_and_conditions), emisor_type)
            : buildQuotationTerms({ services: catalogServices, emisorType: emisor_type, currency, isTaxExempt: is_tax_exempt });

        // 6. Persistence
        const proposalDetails = normalizeProposalDetails(req.body.proposal_details, { issue: !isDraft, totalsByScenario: quotationProposalTotals(preparedItems, is_tax_exempt, { durationMonths, ...discount }) });
        const fileIds = await assertQuotationFilesAttachable(prisma, { fileIds: req.body.file_ids });
        const quotation = await prisma.quotation.create({
            data: {
                uuid_slug,
                emisor_type: emisor_type || 'BRAIN_STUDIO',
                status: status || 'ACTIVA',
                client_name: client_name || 'Borrador',
                client_company: client_type === 'EMPRESA' ? client_company : null,
                client_email: client_email || '',
                client_phone: client_phone || '',
                is_tax_exempt,
                items: preparedItems,
                ...(proposalDetails ? { proposal_details: proposalDetails } : {}),
                duration_months: durationMonths,
                discount_type: scenarioMode ? null : discount.discountType,
                discount_value: scenarioMode ? 0 : discount.discountValue,
                discount_label: scenarioMode ? null : (discount.discountLabel || null),
                discount_amount: totals.discountAmount,
                currency,
                ...exchangeRateSnapshot,
                subtotal: totals.subtotal,
                tax_amount: totals.taxAmount,
                total_amount: totals.totalAmount,
                terms_and_conditions: termsWithProposalPayments(final_terms, Boolean(proposalDetails?.paymentPlans?.length)),
                created_at,
                ...validity
            }
        });

        if (fileIds?.length) await setQuotationFiles(prisma, { fileIds, quotationId: quotation.id });
        const attachments = (await listQuotationFiles(prisma, quotation.id)).map(row => publicQuotationFile(row));

        // Format for response if needed
        const formattedConsecutive = `COT-${String(quotation.consecutive).padStart(4, '0')}`;
        const party = await linkParty(quotation, req.user);
        const linked = { ...quotation, lead_id: party?.leadId || quotation.lead_id };
        if (quotation.status === 'ACTIVA') await supersedeDrafts(linked, req.user);

        res.status(201).json({
            ...quotation,
            ...(party ? { lead_id: party.leadId } : {}),
            party,
            attachments,
            consecutive_formatted: formattedConsecutive
        });
    } catch (error) {
        console.error("[QuotationController] Create failed:", error);
        sendQuotationError(res, error, "Error al crear la cotización");
    }
};

/**
 * Updates an existing quotation regardless of status.
 */
export const updateQuotation = async (req, res) => {
    try {
        const { id } = req.params;
        const {
            emisor_type,
            client_name,
            client_company,
            client_email,
            client_phone,
            client_type,
            items,
            currency,
            status,
            exchange_rate,
            exchange_rate_source,
            exchange_rate_date,
            is_tax_exempt: manual_tax_exempt,
            duration_months,
            discount_type,
            discount_value,
            discount_label,
            terms_and_conditions
        } = req.body;

        const existing = await prisma.quotation.findUnique({ where: { id } });
        if (!existing) return res.status(404).json({ error: "Cotización no encontrada" });
        if (existing.status === 'APROBADA') {
            return res.status(409).json({ error: "Una cotización aprobada no puede modificarse" });
        }
        if (existing.status === DELETED_QUOTATION_STATUS) {
            return res.status(409).json({ error: "Esta cotización está en la papelera. Restáurala para editarla." });
        }
        if (existing.status === REJECTED_QUOTATION_STATUS) {
            return res.status(409).json({ error: "Esta cotización está marcada como rechazada. Reábrela para editarla." });
        }
        const editor = await quotationLockHeldByOther(prisma, id, req.user);
        if (editor) return res.status(409).json({ error: `${editor.userName} está editando esta cotización. Ponte en contacto con ${editor.userName} o toma el control desde el aviso.` });

        const targetStatus = status || existing.status;
        const targetEmisor = emisor_type || existing.emisor_type;
        const targetCurrency = currency || existing.currency;
        const rawItems = Array.isArray(items) ? items : (Array.isArray(existing.items) ? existing.items : []);
        validateQuotationEnums({ emisorType: targetEmisor, currency: targetCurrency, status: targetStatus });

        const isDraft = targetStatus === 'BORRADOR';
        const targetName = client_name ?? existing.client_name;
        const targetCompany = client_company ?? existing.client_company;
        if (!isDraft && ((!String(targetName || '').trim() && !String(targetCompany || '').trim()) || rawItems.length === 0)) {
            return res.status(400).json({ error: rawItems.length === 0 ? 'Agrega al menos un servicio para emitir.' : 'Escribe el nombre del cliente o de la empresa para emitir.' });
        }

        const catalogServices = await findCatalogServicesForItems(rawItems);
        const preparedItems = prepareQuotationItems(rawItems, catalogServices, existing.items || []);
        const durationMonths = normalizeQuotationDuration(duration_months ?? existing.duration_months ?? 1);
        const discount = normalizeQuotationDiscount({
            type: discount_type ?? existing.discount_type,
            value: discount_value ?? existing.discount_value,
            label: discount_label ?? existing.discount_label
        });
        const exchangeRateSnapshot = normalizeQuotationExchangeRate({
            currency: targetCurrency,
            exchangeRate: exchange_rate ?? existing.exchange_rate,
            exchangeRateSource: exchange_rate_source ?? existing.exchange_rate_source,
            exchangeRateDate: exchange_rate_date ?? existing.exchange_rate_date
        });

        const is_tax_exempt = resolveQuotationTaxExemption({
            currency: targetCurrency,
            emisorType: targetEmisor,
            clientType: client_type,
            manualTaxExempt: manual_tax_exempt
        });

        const scenarioMode = isScenarioQuotation(preparedItems);
        const totals = scenarioMode
            ? { subtotal: 0, discountAmount: 0, taxAmount: 0, totalAmount: 0 }
            : calculateQuotationTotals(preparedItems, is_tax_exempt, {
                durationMonths,
                discountType: discount.discountType,
                discountValue: discount.discountValue
            });

        const hasExplicitTerms = Object.prototype.hasOwnProperty.call(req.body, 'terms_and_conditions');
        const final_terms = hasExplicitTerms
            ? adaptTermsForIssuer(sanitizeContractTermsText(terms_and_conditions), targetEmisor)
            : existing.terms_and_conditions;

        const proposalDetails = normalizeProposalDetails(Object.hasOwn(req.body, 'proposal_details') ? req.body.proposal_details : existing.proposal_details, { issue: !isDraft, totalsByScenario: quotationProposalTotals(preparedItems, is_tax_exempt, { durationMonths, ...discount }) });
        await assertQuotationFilesAttachable(prisma, { fileIds: req.body.file_ids, quotationId: id });

        const quotation = await prisma.quotation.update({
            where: { id, status: { not: 'APROBADA' }, updated_at: existing.updated_at },
            data: {
                emisor_type: targetEmisor,
                status: targetStatus,
                client_name,
                client_company: client_type === 'EMPRESA' ? client_company : null,
                client_email,
                client_phone,
                is_tax_exempt,
                items: preparedItems,
                ...(proposalDetails ? { proposal_details: proposalDetails } : Object.hasOwn(req.body, 'proposal_details') ? { proposal_details: Prisma.DbNull } : {}),
                duration_months: durationMonths,
                discount_type: scenarioMode ? null : discount.discountType,
                discount_value: scenarioMode ? 0 : discount.discountValue,
                discount_label: scenarioMode ? null : (discount.discountLabel || null),
                discount_amount: totals.discountAmount,
                currency: targetCurrency,
                ...exchangeRateSnapshot,
                subtotal: totals.subtotal,
                tax_amount: totals.taxAmount,
                total_amount: totals.totalAmount,
                terms_and_conditions: termsWithProposalPayments(final_terms, Boolean(proposalDetails?.paymentPlans?.length)),
                ...buildQuotationValidityUpdate(existing, targetStatus),
                ...reviewAfterEdit(existing)
            }
        });

        await dropWorkingCopyAfterSave(prisma, quotation.id);
        // Los adjuntos antes del correo: salen con la propuesta que se acaba de emitir.
        await setQuotationFiles(prisma, { fileIds: req.body.file_ids, quotationId: quotation.id });
        const attachments = (await listQuotationFiles(prisma, quotation.id)).map(row => publicQuotationFile(row));

        // Ligar antes de mover la etapa: una propuesta que se emite por primera vez también avanza su oportunidad.
        const party = await linkParty(quotation, req.user);
        const linked = { ...quotation, lead_id: party?.leadId || quotation.lead_id };
        const issued = existing.status !== 'ACTIVA' && targetStatus === 'ACTIVA';
        if (existing.status === 'BORRADOR' && targetStatus === 'ACTIVA') await syncLeadStage(linked, 'ISSUED');
        if (issued) await supersedeDrafts(linked, req.user);
        // Emitir no envía (Francisco, 2 de diciembre de 2026): el correo sale después, cuando la persona lo revisa y lo manda.

        // Misma forma que la lectura: la pantalla compara ambas para saber si su borrador local sigue vigente.
        res.json({
            ...normalizeQuotationTaxForCurrency(quotation),
            ...(party ? { lead_id: party.leadId } : {}),
            party,
            attachments,
            consecutive_formatted: `COT-${String(quotation.consecutive).padStart(4, '0')}`
        });

    } catch (error) {
        console.error("[QuotationController] Update failed:", error);
        if (error?.code === 'P2025') return res.status(409).json({ error: 'La propuesta cambió mientras la editabas. Recarga para revisar su versión actual.' });
        sendQuotationError(res, error, "Error al actualizar la cotización");
    }
};

/**
 * Public endpoint to retrieve a quotation by its token.
 */
export const getPublicQuotation = async (req, res) => {
    try {
        const { uuid_slug } = req.params;

        const quotation = await prisma.quotation.findUnique({
            where: { uuid_slug }
        });

        if (!quotation || [DELETED_QUOTATION_STATUS, REJECTED_QUOTATION_STATUS].includes(quotation.status)) {
            return res.status(404).json({ error: "Cotización no encontrada" });
        }

        const publicQuotation = serializePublicQuotation(quotation);
        if (!publicQuotation) {
            return res.status(404).json({ error: "Cotización no encontrada" });
        }

        const now = new Date();
        const isExpired = quotation.status === 'ACTIVA' && now > quotation.expires_at;

        const emisor_data = quotationIssuer(quotation, EMISORES_DATA[quotation.emisor_type] || {});
        const attachments = (await listQuotationFiles(prisma, quotation.id)).map(row => publicQuotationFile(row, { slug: quotation.uuid_slug }));

        res.json({
            ...publicQuotation,
            attachments,
            consecutive_formatted: `COT-${String(quotation.consecutive).padStart(4, '0')}`,
            emisor_data,
            isExpired
        });
    } catch (error) {
        if (error instanceof AgencyQuotationError) return res.status(error.statusCode).json({ error: 'La agencia debe revisar esta propuesta antes de compartirla.' });
        console.error("[QuotationController] Fetch public failed:", error);
        res.status(500).json({ error: "Error al obtener la cotización" });
    }
};

export const acceptPublicQuotation = async (req, res) => {
    try {
        const { scenarioId, expectedUpdatedAt } = req.body || {};
        const { quotation, alreadyAccepted } = await acceptQuotationBySlug({
            db: prisma,
            slug: req.params.uuid_slug,
            scenarioId,
            expectedUpdatedAt
        });
        if (!alreadyAccepted) await afterAcceptance(quotation, null);
        const publicQuotation = serializePublicQuotation(quotation);
        const emisor_data = quotationIssuer(quotation, EMISORES_DATA[quotation.emisor_type] || {});
        const attachments = (await listQuotationFiles(prisma, quotation.id)).map(row => publicQuotationFile(row, { slug: quotation.uuid_slug }));

        res.json({
            ...publicQuotation,
            attachments,
            consecutive_formatted: `COT-${String(quotation.consecutive).padStart(4, '0')}`,
            emisor_data,
            isExpired: false,
            alreadyAccepted
        });
    } catch (error) {
        console.error("[QuotationController] Public acceptance failed:", error);
        if (error instanceof AgencyQuotationError || error instanceof QuotationAcceptanceError) {
            return res.status(error.statusCode).json({ error: error.message });
        }
        return res.status(500).json({ error: "Error al aprobar la cotización" });
    }
};

/**
 * Comercial registra la aprobación (punto 3 de la solicitud de Elisa: «Comercial registra la aprobación»): el cliente
 * aprobó por WhatsApp, por correo o en una reunión, no desde su enlace. Pasa por la misma aprobación que el enlace —la
 * misma versión, el mismo escenario elegido, los mismos totales— y abre la misma formalización.
 */
/** POST /api/quotations/:id/send: reenviar por correo, o registrar que se mandó por WhatsApp desde el teléfono. */
export const sendQuotation = async (req, res) => {
    try {
        const { to, subject, message } = req.body || {};
        const result = await sendQuotationByChannel(prisma, req.params.id, String(req.body?.channel || '').toUpperCase(), EMISORES_DATA, req.user, { to, subject, message });
        res.json(result);
    } catch (error) {
        if (error?.statusCode) return res.status(error.statusCode).json({ error: error.message });
        console.error('[QuotationController] Send failed:', error);
        return res.status(500).json({ error: 'No pudimos enviar la propuesta.' });
    }
};

/** GET /api/quotations/:id/email-draft: el destinatario, el asunto y el mensaje con los que arranca el correo. */
export const getQuotationEmailDraft = async (req, res) => {
    try {
        res.json(await quotationEmailDraft(prisma, req.params.id, EMISORES_DATA));
    } catch (error) {
        if (error?.statusCode) return res.status(error.statusCode).json({ error: error.message });
        console.error('[QuotationController] Email draft failed:', error);
        return res.status(500).json({ error: 'No pudimos preparar el correo.' });
    }
};

export const acceptQuotationInternally = async (req, res) => {
    try {
        const existing = await prisma.quotation.findUnique({ where: { id: req.params.id }, select: { uuid_slug: true } });
        if (!existing) return res.status(404).json({ error: 'Cotización no encontrada' });
        const { scenarioId, expectedUpdatedAt } = req.body || {};
        const { quotation, alreadyAccepted } = await acceptQuotationBySlug({ db: prisma, slug: existing.uuid_slug, scenarioId, expectedUpdatedAt });
        if (alreadyAccepted) return res.status(409).json({ error: 'Esta cotización ya estaba aprobada.' });
        await afterAcceptance(quotation, req.user);
        return res.json({ id: quotation.id, status: quotation.status, accepted_at: quotation.accepted_at });
    } catch (error) {
        console.error('[QuotationController] Internal acceptance failed:', error?.message || error);
        if (error instanceof AgencyQuotationError || error instanceof QuotationAcceptanceError) return res.status(error.statusCode).json({ error: error.message });
        return res.status(500).json({ error: 'No fue posible registrar la aprobación' });
    }
};

export const getExchangeRate = async (_req, res) => {
    try {
        const rate = await fetchOfficialUsdCopRate();
        res.json(rate);
    } catch (error) {
        console.error("[QuotationController] Exchange rate fetch failed:", error);
        res.status(503).json({
            error: "No fue posible consultar la TRM oficial. Puedes registrar una tasa manual."
        });
    }
};

/**
 * List all quotations (Admin view).
 */
/**
 * GET /api/quotations/:id
 * Admin endpoint to retrieve a single quotation for editing
 */
export const getQuotation = async (req, res) => {
    try {
        const { id } = req.params;
        const quotation = await prisma.quotation.findUnique({
            where: { id }
        });

        if (!quotation) {
            return res.status(404).json({ error: "Cotización no encontrada" });
        }
        const normalizedQuotation = normalizeQuotationTaxForCurrency(quotation);
        const party = await readQuotationParty(prisma, quotation.lead_id).catch((partyError) => {
            console.error('[QuotationController] Tercero de la cotización no leído:', partyError?.message || partyError);
            return null;
        });

        const attachments = (await listQuotationFiles(prisma, quotation.id)).map(row => publicQuotationFile(row));

        res.json({
            ...normalizedQuotation,
            party,
            attachments,
            consecutive_formatted: `COT-${String(quotation.consecutive).padStart(4, '0')}`,
            isExpired: quotation.status === 'ACTIVA' && new Date() > quotation.expires_at,
            profitability: calculateQuotationEconomics(quotation.items || [], {
                currency: quotation.currency,
                exchangeRate: quotation.exchange_rate,
                durationMonths: quotation.duration_months,
                discountType: quotation.discount_type,
                discountValue: quotation.discount_value
            })
        });
    } catch (error) {
        console.error("[QuotationController] Fetch failed:", error);
        res.status(500).json({ error: "Error al obtener la cotización" });
    }
};

export const listQuotations = async (req, res) => {
    try {
        const quotations = await prisma.quotation.findMany({
            orderBy: { created_at: 'desc' }
        });

        const formatted = quotations.map((quotation) => {
            const normalizedQuotation = normalizeQuotationTaxForCurrency(quotation);
            return {
                ...normalizedQuotation,
                consecutive_formatted: `COT-${String(quotation.consecutive).padStart(4, '0')}`,
                isExpired: quotation.status === 'ACTIVA' && new Date() > quotation.expires_at
            };
        });

        res.json(formatted);
    } catch (error) {
        console.error("[QuotationController] List failed:", error);
        res.status(500).json({ error: "Error al listar cotizaciones" });
    }
};

/**
 * Generates a PDF for a quotation.
 */
export const generateQuotationPDF = async (req, res) => {
    try {
        const { id } = req.params;
        const storedQuotation = await prisma.quotation.findUnique({ where: { id } });

        if (!storedQuotation) return res.status(404).json({ error: "Cotización no encontrada" });
        const quotation = normalizeQuotationTaxForCurrency(storedQuotation);

        const emisor = quotationIssuer(quotation, EMISORES_DATA[quotation.emisor_type]);
        const consecutive = `COT-${String(quotation.consecutive).padStart(4, '0')}`;
        const buffer = generateQuotationPdfBuffer(quotation, emisor, quotationDocumentBranding(emisor));

        res.writeHead(200, {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="Propuesta_${consecutive}.pdf"`,
            'Content-Length': buffer.length,
            'Cache-Control': 'no-cache'
        });

        res.end(buffer);

    } catch (error) {
        if (error instanceof AgencyQuotationError) return res.status(error.statusCode).json({ error: error.message });
        console.error("[QuotationController] PDF gen failed:", error);
        res.status(500).json({ error: "Error al generar el PDF" });
    }
};

/**
 * Get the full service catalog for quotations.
 */
export const getCatalog = async (req, res) => {
    try {
        const catalog = await prisma.serviceCatalog.findMany({
            where: { activo: true },
            orderBy: [{ category: 'asc' }, { name: 'asc' }]
        });
        res.json(catalog.map(serializeCatalogService));
    } catch (error) {
        console.error("[QuotationController] Catalog fetch failed:", error);
        res.status(500).json({ error: "Error al obtener el catálogo de servicios" });
    }
};

/** ¿Puede esta persona eliminar y restaurar cotizaciones? La lista lo pregunta para mostrar los botones. */
export const getQuotationTrashAccess = async (req, res) => {
    try {
        res.json({ allowed: await canTrashQuotations(prisma, req.user) });
    } catch (error) {
        console.error('[QuotationController] Trash access failed:', error?.message || error);
        res.json({ allowed: false });
    }
};

const trashHandler = (action, fallback) => async (req, res) => {
    try {
        if (!(await canTrashQuotations(prisma, req.user))) {
            return res.status(403).json({ error: 'Eliminar y restaurar cotizaciones lo hacen Dirección, Administración y Comercial.' });
        }
        res.json(await action(prisma, req.params.id, req.user));
    } catch (error) {
        if (error?.statusCode) return res.status(error.statusCode).json({ error: error.message });
        console.error('[QuotationController] Trash failed:', error?.message || error);
        res.status(500).json({ error: fallback });
    }
};
export const deleteQuotationHandler = trashHandler(deleteQuotation, 'No pudimos eliminar la cotización.');
export const restoreQuotationHandler = trashHandler(restoreQuotation, 'No pudimos restaurar la cotización.');

/** Rechazada: la registra quien tiene Cotizaciones, igual que la aprobación; el motivo es opcional. */
const rejectionHandler = (action, fallback) => async (req, res) => {
    try {
        res.json(await action(req));
    } catch (error) {
        if (error?.statusCode) return res.status(error.statusCode).json({ error: error.message });
        console.error('[QuotationController] Rejection failed:', error?.message || error);
        res.status(500).json({ error: fallback });
    }
};
/** Turno de edición: tomarlo o renovarlo, y soltarlo al salir del formulario. */
export const holdQuotationLockHandler = rejectionHandler(async (req) => {
    const turn = await holdQuotationEditLock(prisma, req.params.id, req.user, { takeover: req.body?.takeover === true });
    // A quien mira se le dice también si algo cambió, para que vuelva a leer solo cuando hace falta.
    return turn.locked ? { ...turn, live: await workingCopyLiveKey(prisma, req.params.id) } : turn;
}, 'No pudimos comprobar quién edita la cotización.');
/** Copia de trabajo: lo que se va escribiendo, guardado solo. El cliente no la ve hasta que se guarda o se emite. */
export const getWorkingCopyHandler = rejectionHandler(req => readWorkingCopy(prisma, req.params.id), 'No pudimos leer lo que se está escribiendo.');
export const saveWorkingCopyHandler = rejectionHandler(req => saveWorkingCopy(prisma, req.params.id, req.body?.form, req.user), 'No pudimos guardar lo que estás escribiendo.');
export const clearWorkingCopyHandler = rejectionHandler(req => clearWorkingCopy(prisma, req.params.id, req.user), 'No pudimos descartar los cambios.');
export const releaseQuotationLockHandler = rejectionHandler(req => releaseQuotationEditLock(prisma, req.params.id, req.user), 'No pudimos soltar la cotización.');
export const reviewQuotationHandler = rejectionHandler(req => reviewQuotation(prisma, { quotation: req.body?.quotation, notes: req.body?.notes, quotationId: req.body?.quotationId || null }), 'Bria no pudo revisar la propuesta.');
export const rejectQuotationHandler = rejectionHandler(req => rejectQuotation(prisma, req.params.id, { reason: req.body?.reason }, req.user), 'No pudimos marcar la cotización como rechazada.');
export const reopenQuotationHandler = rejectionHandler(req => reopenQuotation(prisma, req.params.id, req.user), 'No pudimos reabrir la cotización.');
export const listQuotationReviewersHandler = rejectionHandler(async req => ({ reviewers: await quotationReviewers(prisma, req.user) }), 'No pudimos leer el equipo.');
export const requestQuotationReviewHandler = rejectionHandler(req => requestQuotationReview(prisma, req.params.id, { reviewerId: req.body?.reviewerId, note: req.body?.note }, req.user), 'No pudimos pedir la revisión.');
export const answerQuotationReviewHandler = rejectionHandler(req => answerQuotationReview(prisma, req.params.id, { approved: req.body?.approved === true, note: req.body?.note }, req.user), 'No pudimos guardar la respuesta.');
export const cancelQuotationReviewHandler = rejectionHandler(req => cancelQuotationReview(prisma, req.params.id, req.user), 'No pudimos retirar el pedido.');
export const readQuotationReviewHandler = rejectionHandler(req => readQuotationReview(prisma, req.params.id, req.user), 'No pudimos leer la revisión.');
