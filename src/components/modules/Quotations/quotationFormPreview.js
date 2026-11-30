import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { QUOTATION_EMISORES } from '@/components/public/legalEntity';
import { serializeQuotationForClient } from '@/services/quotationDomainService';
import { normalizeProposalDetails } from '@/services/quotationProposalDetails';

async function previewIssuer(type, agency) {
    if (agency.originalBrand) return QUOTATION_EMISORES[type] || {};
    if (type !== 'BRAIN_STUDIO') throw new Error('Selecciona el emisor jurídico de la agencia.');
    const response = await fetch(`${getApiBaseUrl()}/api/quotations/issuer`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` }
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'No se pudo consultar el emisor de esta propuesta.');
    return data;
}

export async function buildQuotationFormPreview(draft, { items, durationMonths, effectiveTaxExempt, proposalTotals, agency }) {
    let details = null;
    try {
        details = normalizeProposalDetails(draft.proposalDetails, { totalsByScenario: proposalTotals });
    } catch {
        // La vista previa también admite borradores cuyos detalles aún no están completos.
    }
    const now = new Date();
    const standard = draft.quotationMode === 'STANDARD';
    const quotation = serializeQuotationForClient({
        uuid_slug: 'vista-previa',
        emisor_type: draft.emisorType,
        status: 'BORRADOR',
        client_name: draft.clientName,
        client_company: draft.clientCompany,
        client_email: draft.clientEmail,
        client_phone: draft.clientPhone,
        is_tax_exempt: effectiveTaxExempt,
        duration_months: Number(durationMonths) || 1,
        discount_type: standard ? draft.discountType || null : null,
        discount_value: standard ? Number(draft.discountValue) || 0 : 0,
        discount_label: standard ? draft.discountLabel : '',
        currency: draft.currency,
        terms_and_conditions: draft.contractTermsText,
        proposal_details: details,
        items,
        created_at: now.toISOString(),
        issued_at: now.toISOString(),
        expires_at: new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000).toISOString()
    });
    return {
        ...quotation,
        attachments: Array.isArray(draft.attachments) ? draft.attachments : [],
        consecutive_formatted: 'Vista previa',
        emisor_data: await previewIssuer(draft.emisorType, agency),
        isExpired: false
    };
}
