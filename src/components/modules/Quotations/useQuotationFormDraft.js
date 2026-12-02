import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { useFormDraft } from '@/hooks/useFormDraft';
import { quotationFingerprint } from '@/lib/quotationSaveTarget';
import { useQuotationEditLock } from './QuotationEditLock';

const emptyQuotationForm = () => ({
    emisorType: 'BRAIN_STUDIO',
    clientCompany: '',
    clientName: '',
    clientEmail: '',
    clientPhone: '',
    clientType: 'EMPRESA',
    currency: 'COP',
    isTaxExempt: false,
    durationMonths: 3,
    discountType: '',
    discountValue: '',
    discountLabel: '',
    selectedItems: [],
    proposalDetails: null,
    savedQuotationId: null,
    party: null,
    wasExpired: false,
    issuedAt: null,
    exchangeRate: '',
    exchangeRateSource: null,
    exchangeRateDate: null,
    contractTermsText: '',
    quotationMode: 'STANDARD',
    scenarios: [],
    activeScenarioId: null,
    attachments: [],
});

export const createScenario = (position, name = `Opción ${position + 1}`) => ({
    id: crypto.randomUUID(), name, description: '', externalBudget: '', externalBudgetNote: '', order: position,
    discountType: '', discountValue: '', discountLabel: ''
});

export function useQuotationFormDraft(id, navigate) {
    const isEditing = Boolean(id);
    const [draftForm, setDraftForm, localDraft] = useFormDraft({ scope: `quotation:${id || 'new'}`, initial: emptyQuotationForm(), defer: isEditing });
    const [isLoadingData, setIsLoadingData] = useState(false);
    const editLock = useQuotationEditLock(id);

    const fetchQuotation = useCallback(async (signal) => {
        setIsLoadingData(true);
        try {
            // Using admin endpoint for authenticated edit
            const res = await fetch(`${getApiBaseUrl()}/api/quotations/${id}`, {
                signal,
                headers: {
                    'Authorization': `Bearer ${localStorage.getItem('authToken')}`
                }
            });
            if (!res.ok) throw new Error("Failed to load quotation");
            const data = await res.json();
            if (signal.aborted) return;
            // Robust parsing for items to prevent crash
            let parsedItems = [];
            if (Array.isArray(data.items)) {
                parsedItems = data.items;
            } else if (typeof data.items === 'string') {
                try {
                    parsedItems = JSON.parse(data.items);
                } catch (e) {
                    console.error("Failed to parse items:", e);
                    parsedItems = [];
                }
            }
            if (!Array.isArray(parsedItems)) parsedItems = [];
            const scenarioMap = new Map();
            parsedItems.forEach((item) => {
                if (item?.scenarioId && !scenarioMap.has(item.scenarioId)) scenarioMap.set(item.scenarioId, {
                    id: item.scenarioId,
                    name: item.scenarioName || 'Escenario',
                    description: item.scenarioDescription || '',
                    externalBudget: item.scenarioExternalBudget ?? '',
                    externalBudgetNote: item.scenarioExternalBudgetNote || '',
                    order: Number(item.scenarioOrder) || 0,
                    discountType: item.scenarioDiscountType || '',
                    discountValue: Number(item.scenarioDiscountValue) || '',
                    discountLabel: item.scenarioDiscountLabel || ''
                });
            });
            const loadedScenarios = [...scenarioMap.values()].sort((a, b) => a.order - b.order);
            localDraft.initialize({
                ...emptyQuotationForm(), emisorType: data.emisor_type, clientCompany: data.client_company || '',
                clientName: data.client_name || '', clientEmail: data.client_email || '', clientPhone: data.client_phone || '',
                clientType: data.client_type || (data.client_company ? 'EMPRESA' : 'PERSONA_NATURAL'), currency: data.currency,
                isTaxExempt: data.is_tax_exempt, durationMonths: Number(data.duration_months) || 1,
                discountType: data.discount_type || '', discountValue: data.discount_value ? Number(data.discount_value) : '',
                discountLabel: data.discount_label || '', wasExpired: Boolean(data.isExpired), issuedAt: data.issued_at || data.created_at,
                exchangeRate: data.exchange_rate ? Number(data.exchange_rate) : '', exchangeRateSource: data.exchange_rate_source || null,
                exchangeRateDate: data.exchange_rate_date || null, contractTermsText: data.terms_and_conditions || '',
                proposalDetails: data.proposal_details || null, party: data.party || null, selectedItems: parsedItems,
                quotationMode: loadedScenarios.length ? 'SCENARIOS' : 'STANDARD', scenarios: loadedScenarios,
                activeScenarioId: loadedScenarios[0]?.id || null,
                attachments: Array.isArray(data.attachments) ? data.attachments : []
            }, { fingerprint: quotationFingerprint(data) });
        } catch (error) {
            if (signal.aborted) return;
            toast.error("No se pudo cargar la cotización");
            navigate('/cotizaciones');
        } finally {
            if (!signal.aborted) setIsLoadingData(false);
        }
    }, [id, navigate, localDraft.initialize]);

    // Fetch existing data if editing
    useEffect(() => {
        if (!isEditing) return;
        const controller = new AbortController();
        fetchQuotation(controller.signal);
        return () => controller.abort();
    }, [fetchQuotation, isEditing]);

    return { draftForm, setDraftForm, localDraft, isLoadingData, editLock };
}
