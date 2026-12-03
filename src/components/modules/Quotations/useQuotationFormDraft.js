import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { useFormDraft } from '@/hooks/useFormDraft';
import { quotationFingerprint } from '@/lib/quotationSaveTarget';
import { useQuotationEditLock } from './QuotationEditLock';
import { fetchWorkingCopy, useQuotationWorkingCopy } from './useQuotationWorkingCopy';
import { restoreFormFields, saveFormDraft } from '@/lib/formDraft';
import { quotationAsBase } from '@/lib/quotationBase';
import { useLocation } from 'react-router-dom';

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

/** El formulario tal como quedó guardada una cotización. */
export const formFromQuotation = (data) => {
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
    const base = {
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
    };
    return base;
};

export function useQuotationFormDraft(id, navigate) {
    const isEditing = Boolean(id);
    const [draftForm, setRawForm, localDraft] = useFormDraft({ scope: `quotation:${id || 'new'}`, initial: emptyQuotationForm(), defer: isEditing });
    const [isLoadingData, setIsLoadingData] = useState(false);
    const editLock = useQuotationEditLock(id);
    const workingCopy = useQuotationWorkingCopy({ id, form: draftForm, draft: localDraft, lock: editLock });
    const adoptCopy = workingCopy.adopt;
    // Rodny, 2 de diciembre de 2026: «apenas entro en una cotización aparece esto, ni siquiera he tocado nada».
    // Al abrir una cotización guardada la pantalla completa cosas sola (costos del catálogo, términos). Hasta que la
    // persona haga clic o escriba, y siempre que solo esté mirando, nada de eso cuenta como un cambio suyo.
    const touched = useRef(false);
    const locked = Boolean(editLock.lockedBy);
    useEffect(() => {
        const mark = () => { touched.current = true; };
        const events = ['pointerdown', 'keydown', 'input', 'paste', 'drop'];
        events.forEach(name => window.addEventListener(name, mark, true));
        return () => events.forEach(name => window.removeEventListener(name, mark, true));
    }, []);
    const setDraftForm = useCallback((update, options) => setRawForm(update, isEditing && (locked || !touched.current) ? { ...options, automatic: true } : options), [setRawForm, isEditing, locked]);
    const watching = Boolean(editLock.lockedBy), liveKey = watching ? editLock.live : null;

    // `live`: otra persona la está editando y esta pantalla solo mira; se vuelve a leer cada vez que ella cambia algo.
    const fetchQuotation = useCallback(async (signal, { live = false, quiet = false } = {}) => {
        if (!quiet) setIsLoadingData(true);
        try {
            const pendingCopy = fetchWorkingCopy(id, signal);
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
            const base = formFromQuotation(data);
            const copy = await pendingCopy;
            if (signal.aborted) return;
            touched.current = false;
            if (live) {
                // Lo que la otra persona lleva escrito, tal como va. No se mezcla con el borrador de este navegador.
                localDraft.initialize(copy ? restoreFormFields(base, copy.form) : base, { fingerprint: 'live', restore: false });
            } else if (copy) {
                // Alguien dejó cambios sin guardar: se sigue desde ahí, como cambios pendientes sobre lo guardado.
                localDraft.initialize(base, { fingerprint: quotationFingerprint(data), restore: false });
                setRawForm(() => restoreFormFields(base, copy.form));
                let me = null; try { me = JSON.parse(localStorage.getItem('currentUser') || 'null')?.id || null; } catch { /* sin sesión local */ }
                adoptCopy(copy, me);
            } else localDraft.initialize(base, { fingerprint: quotationFingerprint(data) });
        } catch (error) {
            if (signal.aborted) return;
            toast.error("No se pudo cargar la cotización");
            navigate('/cotizaciones');
        } finally {
            if (!signal.aborted) setIsLoadingData(false);
        }
    }, [id, navigate, localDraft.initialize, setRawForm, adoptCopy]);

    // Fetch existing data if editing
    // Espera a saber de quién es el turno: quien edita sigue desde la copia de trabajo; quien mira, la ve en vivo.
    const loadedLive = useRef(false);
    useEffect(() => {
        if (!isEditing || !editLock.checked) return;
        const controller = new AbortController();
        fetchQuotation(controller.signal, { live: watching, quiet: watching && loadedLive.current });
        loadedLive.current = watching;
        return () => controller.abort();
    }, [fetchQuotation, isEditing, editLock.checked, watching, liveKey]);

    // Usar una propuesta anterior como base: llega por el estado de la navegación, se aplica una vez sobre la propuesta
    // nueva y se retira, para que recargar la página no vuelva a pisar lo que la persona ya cambió.
    const location = useLocation();
    const baseRequest = isEditing ? null : location.state?.quotationBase;
    const baseId = baseRequest?.id || null, baseKeepsClient = baseRequest?.keepClient !== false;
    useEffect(() => {
        if (!baseId) return undefined;
        const controller = new AbortController();
        (async () => {
            setIsLoadingData(true);
            try {
                const res = await fetch(`${getApiBaseUrl()}/api/quotations/${baseId}`, { signal: controller.signal, headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` } });
                if (!res.ok) throw new Error('Failed to load base quotation');
                const data = await res.json();
                if (controller.signal.aborted) return;
                const form = quotationAsBase(formFromQuotation(data), emptyQuotationForm(), { keepClient: baseKeepsClient });
                // Entra por el mismo camino que un borrador recuperado: así los términos y condiciones de la
                // original se conservan en vez de recalcularse como en una propuesta en blanco.
                let me = null; try { me = JSON.parse(localStorage.getItem('currentUser') || 'null')?.id || null; } catch { /* sin sesión local */ }
                let stored = false; try { stored = saveFormDraft(window.localStorage, me, 'quotation:new', form, { fingerprint: null }); } catch { /* sin almacenamiento */ }
                if (stored) localDraft.initialize(emptyQuotationForm(), { fingerprint: null }); else setRawForm(() => form);
                toast.success(`Empezaste desde la ${data.consecutive_formatted || 'propuesta anterior'}. Es una propuesta nueva: la original no cambia.`);
            } catch (error) {
                if (controller.signal.aborted) return;
                toast.error('No se pudo cargar la propuesta que elegiste como base.');
            }
            setIsLoadingData(false);
            navigate(location.pathname, { replace: true, state: { ...(location.state || {}), quotationBase: undefined } });
        })();
        return () => controller.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando llega una base nueva
    }, [baseId, baseKeepsClient]);
    const startFrom = useCallback((base) => navigate(location.pathname, { replace: true, state: { ...(location.state || {}), quotationBase: base } }), [navigate, location.pathname, location.state]);

    return { draftForm, setDraftForm, localDraft, isLoadingData: isLoadingData || (isEditing && !editLock.checked), editLock: { ...editLock, copy: workingCopy, startFrom: isEditing ? null : startFrom } };
}
