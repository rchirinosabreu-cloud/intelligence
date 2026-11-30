import { calculateQuotationTotals } from './quotationDomainService.js';
import { activeTeamUserWhere } from './teamRosterService.js';

import { quotationIssuer } from './quotationAgencyIssuer.js';

export class QuotationAcceptanceError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = 'QuotationAcceptanceError';
    this.statusCode = statusCode;
  }
}

const ensureAcceptableQuotation = (quotation, now) => {
  if (!quotation || quotation.status === 'BORRADOR') {
    throw new QuotationAcceptanceError('Propuesta no encontrada', 404);
  }
  if (quotation.status === 'APROBADA') return 'ALREADY_ACCEPTED';
  if (quotation.status !== 'ACTIVA') {
    throw new QuotationAcceptanceError('La propuesta no esta disponible para aprobacion', 409);
  }
  if (new Date(quotation.expires_at) < now) {
    throw new QuotationAcceptanceError('La propuesta esta vencida y debe ser reactivada', 409);
  }
  return 'ACCEPTABLE';
};

export const acceptQuotationBySlug = async ({ db, slug, scenarioId, expectedUpdatedAt, now = new Date() }) => (
  db.$transaction(async (tx) => {
    const quotation = await tx.quotation.findUnique({ where: { uuid_slug: slug } });
    const acceptanceState = ensureAcceptableQuotation(quotation, now);
    quotationIssuer(quotation);
    if (acceptanceState === 'ALREADY_ACCEPTED') {
      return { quotation, alreadyAccepted: true };
    }
    if (quotation.proposal_details && (!expectedUpdatedAt || new Date(expectedUpdatedAt).getTime() !== new Date(quotation.updated_at).getTime())) {
      throw new QuotationAcceptanceError('La versión de la propuesta cambió. Recarga y revisa su contenido antes de aceptar.', 409);
    }

    const scenarioItems = Array.isArray(quotation.items) && quotation.items.some((item) => item?.scenarioId)
      ? quotation.items.filter((item) => item.scenarioId === scenarioId)
      : null;
    if (Array.isArray(scenarioItems) && scenarioItems.length === 0) {
      throw new QuotationAcceptanceError('Debes seleccionar uno de los escenarios disponibles', 400);
    }
    const acceptedItems = scenarioItems
      ? quotation.items.map((item) => ({ ...item, selectedScenario: item.scenarioId === scenarioId }))
      : quotation.items;
    const selectedScenarioItem = scenarioItems?.[0];
    const discountType = scenarioItems
      ? selectedScenarioItem?.scenarioDiscountType || null
      : quotation.discount_type || null;
    const discountValue = scenarioItems
      ? Number(selectedScenarioItem?.scenarioDiscountValue) || 0
      : Number(quotation.discount_value) || 0;
    const discountLabel = scenarioItems
      ? String(selectedScenarioItem?.scenarioDiscountLabel || '')
      : quotation.discount_label || null;
    const totals = scenarioItems
      ? calculateQuotationTotals(scenarioItems, quotation.is_tax_exempt, {
        durationMonths: quotation.duration_months || 1,
        discountType,
        discountValue
      })
      : {
        subtotal: Number(quotation.subtotal),
        discountAmount: Number(quotation.discount_amount) || 0,
        taxAmount: Number(quotation.tax_amount),
        totalAmount: Number(quotation.total_amount)
      };

    const update = await tx.quotation.updateMany({
      where: {
        id: quotation.id,
        status: 'ACTIVA',
        ...(quotation.updated_at ? { updated_at: quotation.updated_at } : {}),
        expires_at: { gte: now }
      },
      data: {
        status: 'APROBADA',
        accepted_at: now,
        items: acceptedItems,
        duration_months: quotation.duration_months || 1,
        discount_type: discountType,
        discount_value: discountValue,
        discount_label: discountLabel || null,
        discount_amount: totals.discountAmount,
        subtotal: totals.subtotal,
        tax_amount: totals.taxAmount,
        total_amount: totals.totalAmount
      }
    });

    if (update.count === 0) {
      const current = await tx.quotation.findUnique({ where: { uuid_slug: slug } });
      if (current?.status === 'APROBADA') return { quotation: current, alreadyAccepted: true };
      ensureAcceptableQuotation(current, now);
      throw new QuotationAcceptanceError('No fue posible aprobar la propuesta', 409);
    }

    const approvedQuotation = {
      ...quotation,
      status: 'APROBADA',
      accepted_at: now,
      items: acceptedItems,
      duration_months: quotation.duration_months || 1,
      discount_type: discountType,
      discount_value: discountValue,
      discount_label: discountLabel || null,
      discount_amount: totals.discountAmount,
      subtotal: totals.subtotal,
      tax_amount: totals.taxAmount,
      total_amount: totals.totalAmount
    };
    const recipients = await tx.user.findMany({
      where: {
        ...activeTeamUserWhere(),
        role: { in: ['ADMIN', 'PROJECT_MANAGER'] }
      },
      select: { id: true }
    });

    if (recipients.length > 0) {
      const formattedConsecutive = `COT-${String(quotation.consecutive).padStart(4, '0')}`;
      await tx.notification.createMany({
        data: recipients.map((recipient) => ({
          userId: recipient.id,
          message: `${quotation.client_name || 'Un cliente'} aprobó la cotización ${formattedConsecutive}.`,
          type: 'QUOTATION_ACCEPTED',
          relatedId: quotation.id,
          resourceId: quotation.id,
          url: '/cotizaciones'
        }))
      });
    }

    return { quotation: approvedQuotation, alreadyAccepted: false };
  })
);
