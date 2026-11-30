import Select from '@/components/ui/Select';
import { useFormDraft } from '@/hooks/useFormDraft';
import DraftNotice from '@/components/ui/DraftNotice';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { quotationSaveTarget } from '@/lib/quotationSaveTarget';
import { useQuery } from '@tanstack/react-query';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { Search, Plus, Trash2, Copy, Check, DollarSign, Eye, FileText, Globe, Building2, User as UserIcon, ArrowLeft, Loader2, RefreshCw } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/Card';
import CurrencyToggle from '@/components/ui/CurrencyToggle';
import MoneyInput from '@/components/ui/MoneyInput';
import { toast } from 'react-hot-toast';
import { cn } from '@/lib/utils';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useBackToOrigin, useOriginState } from '@/components/layout/BackToOrigin';
import SuccessModal from './SuccessModal';
import QuotationTermsEditor from './QuotationTermsEditor';
import QuotationAttachments from './QuotationAttachments';
import QuotationPreview from './QuotationPreview';
import { useAgency } from '@/context/AgencyContext';
import { QUOTATION_EMISORES } from '@/components/public/legalEntity';
import ServiceCatalogModal from './ServiceCatalogModal';
import ProposalDetailsEditor, { ExecutionEditor, ProposalRichField, proposalInput } from './ProposalDetailsEditor';
import { formatHoursLimit, normalizeProposalDetails, plainTextToProposalHtml } from '@/services/quotationProposalDetails';
import { catalogServiceHtml } from '@/services/serviceCatalogDescription';
import { QuotationValidationError, calculateQuotationEconomics, calculateQuotationTotals, clampQuotationDuration, normalizeQuotationItemTitle, quotationTaxExemptionReason, serializeQuotationForClient } from '@/services/quotationDomainService';
import { matchesServiceSearch } from '@/utils/serviceCatalogSearch';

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

const QuotationForm = () => {
    const agency = useAgency();
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const originState = useOriginState();
    const { origin, goBack } = useBackToOrigin('/cotizaciones');
    const backLabel = `Volver a ${origin?.label || 'Cotizaciones'}`;
    const isEditing = !!id;

    const [draftForm, setDraftForm, localDraft] = useFormDraft({ scope: `quotation:${id || 'new'}`, initial: emptyQuotationForm(), defer: isEditing });
    const { emisorType, clientCompany, clientName, clientEmail, clientPhone, clientType, currency, isTaxExempt, durationMonths: draftDurationMonths, discountType, discountValue, discountLabel, selectedItems, proposalDetails, savedQuotationId, party, wasExpired, issuedAt, exchangeRate, exchangeRateSource, exchangeRateDate, contractTermsText, quotationMode, scenarios, activeScenarioId } = draftForm;
    const durationMonths = clampQuotationDuration(draftDurationMonths, 3);
    const setEmisorType = value => setDraftForm(current => ({ ...current, emisorType: typeof value === 'function' ? value(current.emisorType) : value }));
    const setClientCompany = value => setDraftForm(current => ({ ...current, clientCompany: typeof value === 'function' ? value(current.clientCompany) : value }));
    const setClientName = value => setDraftForm(current => ({ ...current, clientName: typeof value === 'function' ? value(current.clientName) : value }));
    const setClientEmail = value => setDraftForm(current => ({ ...current, clientEmail: typeof value === 'function' ? value(current.clientEmail) : value }));
    const setClientPhone = value => setDraftForm(current => ({ ...current, clientPhone: typeof value === 'function' ? value(current.clientPhone) : value }));
    const setClientType = value => setDraftForm(current => ({ ...current, clientType: typeof value === 'function' ? value(current.clientType) : value }));
    const setCurrency = value => setDraftForm(current => ({ ...current, currency: typeof value === 'function' ? value(current.currency) : value }));
    const setIsTaxExempt = value => setDraftForm(current => ({ ...current, isTaxExempt: typeof value === 'function' ? value(current.isTaxExempt) : value }));
    const setDurationMonths = value => setDraftForm(current => ({ ...current, durationMonths: typeof value === 'function' ? value(current.durationMonths) : value }));
    const setDiscountType = value => setDraftForm(current => ({ ...current, discountType: typeof value === 'function' ? value(current.discountType) : value }));
    const setDiscountValue = value => setDraftForm(current => ({ ...current, discountValue: typeof value === 'function' ? value(current.discountValue) : value }));
    const setDiscountLabel = value => setDraftForm(current => ({ ...current, discountLabel: typeof value === 'function' ? value(current.discountLabel) : value }));
    const setSelectedItems = value => setDraftForm(current => ({ ...current, selectedItems: typeof value === 'function' ? value(current.selectedItems) : value }));
    const setProposalDetails = value => setDraftForm(current => ({ ...current, proposalDetails: typeof value === 'function' ? value(current.proposalDetails) : value }));
    const setExchangeRate = value => setDraftForm(current => ({ ...current, exchangeRate: typeof value === 'function' ? value(current.exchangeRate) : value }));
    const setExchangeRateSource = value => setDraftForm(current => ({ ...current, exchangeRateSource: typeof value === 'function' ? value(current.exchangeRateSource) : value }));
    const setExchangeRateDate = value => setDraftForm(current => ({ ...current, exchangeRateDate: typeof value === 'function' ? value(current.exchangeRateDate) : value }));
    const setContractTermsText = (value, options) => setDraftForm(current => ({ ...current, contractTermsText: typeof value === 'function' ? value(current.contractTermsText) : value }), options);
    const setQuotationMode = value => setDraftForm(current => ({ ...current, quotationMode: typeof value === 'function' ? value(current.quotationMode) : value }));
    const setScenarios = value => setDraftForm(current => ({ ...current, scenarios: typeof value === 'function' ? value(current.scenarios) : value }));
    const setActiveScenarioId = value => setDraftForm(current => ({ ...current, activeScenarioId: typeof value === 'function' ? value(current.activeScenarioId) : value }));

    // State
    const [searchTerm, setSearchText] = useState('');
    const [isSaving, setIsSaving] = useState(false);
    // La cotización que este formulario creó en su primer guardado: desde ahí se actualiza.
    // El tercero de la cotización: el cliente que ya existe o su ficha de cliente potencial (lo decide el servidor).
    const savingRef = useRef(false);
    const uploadingAttachmentsRef = useRef(false);
    const [generatedLink, setGeneratedLink] = useState('');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [previewQuotation, setPreviewQuotation] = useState(null);
    const [isServiceModalOpen, setIsServiceModalOpen] = useState(false);
    const [isLoadingData, setIsLoadingData] = useState(false);
    const [isLoadingRate, setIsLoadingRate] = useState(false);
    const [exchangeRateError, setExchangeRateError] = useState('');

    const createScenario = (position, name = `Opción ${position + 1}`) => ({
        id: crypto.randomUUID(), name, description: '', externalBudget: '', externalBudgetNote: '', order: position,
        discountType: '', discountValue: '', discountLabel: ''
    });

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
            }, { fingerprint: JSON.stringify([data.updated_at, data.status, data.accepted_at, data.items, data.proposal_details, data.terms_and_conditions]) });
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

    // Por qué el IVA no se puede tocar (dólares o Francisco Villa como emisor), o null si lo
    // decide quien cotiza. La misma regla que aplica el servidor al guardar.
    const taxLockReason = quotationTaxExemptionReason({ currency, emisorType });
    const effectiveTaxExempt = Boolean(taxLockReason) || isTaxExempt;

    const previousClientType = useRef(clientType);
    // Al crear, la propuesta para persona natural arranca exenta y la de empresa con IVA; quien
    // cotiza puede cambiarlo con el interruptor. Al editar se respeta lo guardado.
    useEffect(() => {
        if (!isEditing && previousClientType.current !== clientType) setIsTaxExempt(clientType === 'PERSONA_NATURAL');
        previousClientType.current = clientType;
    }, [clientType, isEditing]);

    // Fetch catalog
    const { data: catalog = [] } = useQuery({
        queryKey: ['service-catalog'],
        queryFn: async () => {
            const res = await fetch(`${getApiBaseUrl()}/api/quotations/catalog`, {
                headers: {
                    'Authorization': `Bearer ${localStorage.getItem('authToken')}`
                }
            });
            if (!res.ok) throw new Error("Failed to fetch catalog");
            return await res.json();
        }
    });

    useEffect(() => {
        if (catalog.length === 0 || isLoadingData) return;
        const catalogById = new Map(catalog.map((service) => [service.id, service]));
        setSelectedItems((currentItems) => {
            let changed = false;
            const enrichedItems = currentItems.map((item) => {
                const service = item.serviceId ? catalogById.get(item.serviceId) : null;
                if (!service) return item;

                const estimatedCost = item.estimatedCost ?? service.costo_real_estimado;
                const catalogFinalPrice = item.catalogFinalPrice ?? service.valor_neto;
                const category = item.category ?? service.category;
                if (estimatedCost === item.estimatedCost && catalogFinalPrice === item.catalogFinalPrice && category === item.category) return item;
                changed = true;
                return { ...item, estimatedCost, catalogFinalPrice, category };
            });
            return changed ? enrichedItems : currentItems;
        });
    }, [catalog, isLoadingData]);

    const filteredCatalog = catalog.filter((item) => matchesServiceSearch(item, searchTerm));

    const roundQuoteAmount = (value, targetCurrency = currency) => (
        targetCurrency === 'USD'
            ? Math.round((Number(value) + Number.EPSILON) * 100) / 100
            : Math.round(Number(value))
    );

    const loadOfficialExchangeRate = async () => {
        setIsLoadingRate(true);
        setExchangeRateError('');
        try {
            const res = await fetch(`${getApiBaseUrl()}/api/quotations/exchange-rate`, {
                headers: { 'Authorization': `Bearer ${localStorage.getItem('authToken')}` }
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'No fue posible consultar la TRM');
            setExchangeRate(Number(data.rate));
            setExchangeRateSource(data.source);
            setExchangeRateDate(data.validFrom);
            return Number(data.rate);
        } catch (error) {
            console.error('[QuotationForm] Exchange rate fetch failed:', error);
            setExchangeRateError(error.message || 'No fue posible consultar la TRM');
            return null;
        } finally {
            setIsLoadingRate(false);
        }
    };

    const handleCurrencyChange = async (nextCurrency) => {
        if (nextCurrency === currency) return;
        if (proposalDetails?.paymentPlans?.some(plan => plan.mode === 'FIXED')) {
            toast.error('Para cambiar la moneda, pasa las cuotas a porcentajes o quita el plan.');
            return;
        }
        let usableRate = Number(exchangeRate);
        if (nextCurrency === 'USD' && (!Number.isFinite(usableRate) || usableRate <= 0)) {
            usableRate = await loadOfficialExchangeRate();
            if (!usableRate) return;
        }
        if (!Number.isFinite(usableRate) || usableRate <= 0) return;

        setSelectedItems((items) => items.map((item) => ({
            ...item,
            price: roundQuoteAmount(
                nextCurrency === 'USD'
                    ? Number(item.price) / usableRate
                    : Number(item.price) * usableRate,
                nextCurrency
            )
        })));
        setCurrency(nextCurrency);
    };

    const addItem = (service) => {
        const quotePrice = currency === 'USD' && Number(exchangeRate) > 0
            ? Number(service.valor_neto) / Number(exchangeRate)
            : Number(service.valor_neto);
        setSelectedItems([...selectedItems, {
            serviceId: service.id,
            name: service.name,
            description: service.description,
            // The catalog arrives already formatted (labels + bullets, or the rich text
            // edited in the catalog modal), so the item never starts as one running paragraph.
            descriptionHtml: catalogServiceHtml(service),
            category: service.category,
            price: roundQuoteAmount(quotePrice),
            quantity: 1,
            note: '',
            estimatedCost: service.costo_real_estimado,
            catalogFinalPrice: service.valor_neto,
            billingType: 'MONTHLY',
            ...(quotationMode === 'SCENARIOS' ? { scenarioId: activeScenarioId } : {})
        }]);
        setSearchText('');
    };

    const enableScenarioMode = () => {
        const initialScenarios = [createScenario(0, 'Opción 1'), createScenario(1, 'Opción 2')];
        setQuotationMode('SCENARIOS');
        setScenarios(initialScenarios);
        setActiveScenarioId(initialScenarios[0].id);
        setSelectedItems((items) => items.map((item) => ({ ...item, scenarioId: initialScenarios[0].id })));
    };

    const disableScenarioMode = () => {
        setQuotationMode('STANDARD');
        setScenarios([]);
        setActiveScenarioId(null);
        setSelectedItems((items) => items.map((item) => {
            const cleanItem = { ...item };
            ['scenarioId', 'scenarioName', 'scenarioDescription', 'scenarioExternalBudget', 'scenarioExternalBudgetNote', 'scenarioOrder', 'selectedScenario', 'scenarioDiscountType', 'scenarioDiscountValue', 'scenarioDiscountLabel'].forEach((field) => delete cleanItem[field]);
            return cleanItem;
        }));
    };

    const updateScenario = (id, field, value) => setScenarios((current) => current.map((scenario) => (
        scenario.id === id ? { ...scenario, [field]: value } : scenario
    )));

    const addScenario = () => {
        const scenario = createScenario(scenarios.length, `Opción ${scenarios.length + 1}`);
        setScenarios((current) => [...current, scenario]);
        setActiveScenarioId(scenario.id);
    };

    const applyActiveDiscountToAllScenarios = () => {
        const active = scenarios.find(({ id: scenarioId }) => scenarioId === activeScenarioId);
        if (!active) return;
        setScenarios((current) => current.map((scenario) => ({
            ...scenario,
            discountType: active.discountType,
            discountValue: active.discountValue,
            discountLabel: active.discountLabel
        })));
    };

    const removeScenario = (id) => {
        if (scenarios.length <= 2) return toast.error('La propuesta debe conservar al menos dos escenarios');
        const remaining = scenarios.filter((scenario) => scenario.id !== id);
        setScenarios(remaining.map((scenario, order) => ({ ...scenario, order })));
        setSelectedItems((items) => items.filter((item) => item.scenarioId !== id));
        if (activeScenarioId === id) setActiveScenarioId(remaining[0].id);
    };

    const updateItem = (index, field, value) => {
        setSelectedItems(items => items.map((item, position) => position === index ? { ...item, [field]: value } : item));
    };

    const removeItem = (index) => {
        setSelectedItems(selectedItems.filter((_, i) => i !== index));
    };

    // Un valor a medio escribir (un descuento de 150 %, una cantidad vacía) no puede tumbar la pantalla: el
    // borrador local lo conserva y la propuesta fallaría cada vez que se abre. Se dibuja el cálculo sin lo
    // que no cuadra, se dice qué es y no se deja guardar hasta corregirlo.
    let calculationIssue = '';
    const guarded = (compute, items, options, ...rest) => {
        const attempts = [[items, options], [items, { ...options, discountType: '', discountValue: '' }], [[], { ...options, discountType: '', discountValue: '' }]];
        for (const [index, [tryItems, tryOptions]] of attempts.entries()) {
            try { return compute(tryItems, ...rest, tryOptions); } catch (error) {
                if (!(error instanceof QuotationValidationError) || index === attempts.length - 1) throw error;
                calculationIssue ||= error.message;
            }
        }
    };
    const safeTotals = (items, taxExempt, options) => guarded(calculateQuotationTotals, items, options, taxExempt);
    const safeEconomics = (items, options) => guarded(calculateQuotationEconomics, items, options);

    // Un servicio personalizado nuevo va al final y el cursor queda en su nombre. El botón está arriba de la
    // lista y también debajo del último servicio, para no tener que subir a buscarlo (equipo comercial, 23 de
    // noviembre de 2026).
    const addCustomService = () => {
        const position = selectedItems.length + 1;
        setSelectedItems(items => [...items, { name: '', description: '', price: 0, quantity: 1, billingType: 'ONE_TIME', note: '', estimatedCost: null, ...(quotationMode === 'SCENARIOS' ? { scenarioId: activeScenarioId } : {}) }]);
        setTimeout(() => {
            const field = document.querySelector(`[aria-label="Nombre del servicio ${position}"]`);
            field?.scrollIntoView({ block: 'center', behavior: 'smooth' }); field?.focus({ preventScroll: true });
        }, 50);
    };

    const calculateTotals = () => {
        const result = safeTotals(selectedItems, effectiveTaxExempt, {
            durationMonths,
            discountType,
            discountValue
        });
        return { ...result, tax: result.taxAmount, total: result.totalAmount };
    };

    const formatCurrency = (val) => {
        return new Intl.NumberFormat('es-CO', {
            style: 'currency',
            currency: currency,
            minimumFractionDigits: currency === 'USD' ? 2 : 0,
            maximumFractionDigits: currency === 'USD' ? 2 : 0
        }).format(val);
    };

    const formatCop = (val) => new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: 'COP',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(Number(val) || 0);

    const formatCatalogPrice = (copValue) => formatCurrency(
        currency === 'USD' && Number(exchangeRate) > 0
            ? Number(copValue) / Number(exchangeRate)
            : Number(copValue)
    );

    const payloadItems = () => selectedItems.map((item) => {
        if (quotationMode !== 'SCENARIOS') return item;
        const scenario = scenarios.find(({ id: scenarioId }) => scenarioId === item.scenarioId);
        return {
            ...item,
            scenarioName: scenario?.name,
            scenarioDescription: scenario?.description,
            scenarioExternalBudget: scenario?.externalBudget,
            scenarioExternalBudgetNote: scenario?.externalBudgetNote,
            scenarioOrder: scenario?.order,
            scenarioDiscountType: scenario?.discountType || null,
            scenarioDiscountValue: Number(scenario?.discountValue) || 0,
            scenarioDiscountLabel: scenario?.discountLabel || ''
        };
    });

    // Vista previa con lo que hay en pantalla, sin guardar ni emitir (Francisco, 28 de noviembre de 2026: «quiero ver
    // la propuesta antes de emitirla»). Usa la misma vista que el enlace del cliente, así se ve exactamente igual.
    const openPreview = async () => {
        if (calculationIssue) { toast.error(`${calculationIssue}. Corrígelo para ver la propuesta.`); return; }
        let details = null;
        try { details = normalizeProposalDetails(proposalDetails, { totalsByScenario: proposalTotals }); } catch { details = null; }
        const now = new Date();
        const quotation = serializeQuotationForClient({
            uuid_slug: 'vista-previa', emisor_type: emisorType, status: 'BORRADOR',
            client_name: clientName, client_company: clientCompany, client_email: clientEmail, client_phone: clientPhone,
            is_tax_exempt: effectiveTaxExempt, duration_months: Number(durationMonths) || 1,
            discount_type: quotationMode === 'STANDARD' ? (discountType || null) : null,
            discount_value: quotationMode === 'STANDARD' ? (Number(discountValue) || 0) : 0,
            discount_label: quotationMode === 'STANDARD' ? discountLabel : '',
            currency, terms_and_conditions: contractTermsText, proposal_details: details, items: payloadItems(),
            created_at: now.toISOString(), issued_at: now.toISOString(),
            expires_at: new Date(now.getTime() + 15 * 24 * 60 * 60 * 1000).toISOString()
        });
        let issuer = QUOTATION_EMISORES[emisorType] || {};
        if (!agency.originalBrand) {
            try {
                if (emisorType !== 'BRAIN_STUDIO') throw new Error('Selecciona el emisor jurídico de la agencia.');
                const res = await fetch(`${getApiBaseUrl()}/api/quotations/issuer`, {
                    headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` }
                });
                issuer = await res.json();
                if (!res.ok) throw new Error(issuer.error);
            } catch (error) {
                toast.error(error.message || 'No se pudo consultar el emisor de esta propuesta.');
                return;
            }
        }
        setPreviewQuotation({
            ...quotation,
            attachments: Array.isArray(draftForm.attachments) ? draftForm.attachments : [],
            consecutive_formatted: 'Vista previa',
            emisor_data: issuer,
            isExpired: false
        });
    };

    const handleSubmit = async (targetStatus = 'ACTIVA') => {
        if (localDraft.conflict) return;
        if (uploadingAttachmentsRef.current) { toast.error('Espera a que terminen de subir los adjuntos.'); return; }
        if (calculationIssue) { toast.error(`${calculationIssue}. Corrígelo antes de guardar.`); return; }
        // Un servicio sin nombre lo rechaza el servidor, y el aviso pasaba inadvertido (Francys, 23 de noviembre de
        // 2026: pulsó «Guardar como Borrador» y creyó que había quedado). Se dice antes de enviar y se lleva al campo.
        const unnamedIndex = selectedItems.findIndex(item => !String(item?.name || '').trim());
        if (unnamedIndex >= 0) {
            if (quotationMode === 'SCENARIOS' && selectedItems[unnamedIndex].scenarioId) setActiveScenarioId(selectedItems[unnamedIndex].scenarioId);
            toast.error(`No se guardó: al servicio ${unnamedIndex + 1} le falta el nombre.`, { duration: 8000 });
            setTimeout(() => {
                const field = document.querySelector(`[aria-label="Nombre del servicio ${unnamedIndex + 1}"]`);
                field?.scrollIntoView({ block: 'center' }); field?.focus();
            }, 50);
            return;
        }
        // Para emitir basta a quién va y qué se cotiza; el celular y el correo son opcionales (Rodny, 27 de noviembre de 2026).
        if (targetStatus === 'ACTIVA' && selectedItems.length === 0) { toast.error('Agrega al menos un servicio para emitir.'); return; }
        if (targetStatus === 'ACTIVA' && !String(clientName || '').trim() && !String(clientCompany || '').trim()) { toast.error('Escribe el nombre del cliente o de la empresa para emitir.'); return; }
        if (currency === 'USD' && (!Number.isFinite(Number(exchangeRate)) || Number(exchangeRate) <= 0)) {
            toast.error('Registra una tasa USD/COP válida antes de guardar');
            return;
        }
        if (targetStatus === 'ACTIVA' && quotationMode === 'SCENARIOS' && scenarios.some((scenario) => !selectedItems.some((item) => item.scenarioId === scenario.id))) {
            toast.error('Cada escenario debe incluir al menos un servicio');
            return;
        }

        // Dos toques rápidos no pueden mandar dos guardados: el estado tarda un repintado en llegar.
        if (savingRef.current) return;
        savingRef.current = true;
        setIsSaving(true);
        // Crea la primera vez; desde que existe —por la dirección o porque este formulario ya la
        // creó— actualiza la misma (Elisa, 6 de octubre de 2026: borrador y emisión quedaban en dos).
        const target = quotationSaveTarget(id, savedQuotationId);
        const wasExisting = target.method === 'PUT';
        try {
            const normalizedDetails = normalizeProposalDetails(proposalDetails, { issue: targetStatus === 'ACTIVA', totalsByScenario: proposalTotals });
            const url = `${getApiBaseUrl()}${target.path}`;
            const method = target.method;

            const res = await fetch(url, {
                method: method,
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${localStorage.getItem('authToken')}`
                },
                body: JSON.stringify({
                    emisor_type: emisorType,
                    client_name: clientName,
                    client_company: clientCompany,
                    client_email: clientEmail,
                    client_phone: clientPhone,
                    client_type: clientType,
                    items: payloadItems(),
                    currency,
                    proposal_details: normalizedDetails,
                    duration_months: Number(durationMonths),
                    discount_type: quotationMode === 'STANDARD' ? (discountType || null) : null,
                    discount_value: quotationMode === 'STANDARD' ? (Number(discountValue) || 0) : 0,
                    discount_label: quotationMode === 'STANDARD' ? discountLabel : '',
                    exchange_rate: currency === 'USD' ? Number(exchangeRate) : null,
                    exchange_rate_source: currency === 'USD' ? exchangeRateSource : null,
                    exchange_rate_date: currency === 'USD' ? exchangeRateDate : null,
                    status: targetStatus,
                    is_tax_exempt: effectiveTaxExempt,
                    terms_and_conditions: contractTermsText,
                    file_ids: (Array.isArray(draftForm.attachments) ? draftForm.attachments : []).map(file => file.id)
                })
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || "Error al guardar la cotización");


            const shouldShare = targetStatus === 'ACTIVA';
            if (shouldShare) {
                const link = `${window.location.origin}/cotizaciones/ver/${data.uuid_slug}`;
                setGeneratedLink(link);
                setIsModalOpen(true);
            } else {
                setGeneratedLink('');
                setIsModalOpen(false);
            }

            const wasReactivated = wasExpired && shouldShare;
            localDraft.commit({ ...draftForm, savedQuotationId: savedQuotationId || data.id || null,
                party: data.party || party, wasExpired: false, issuedAt: data.issued_at || issuedAt,
                exchangeRate: data.exchange_rate ? Number(data.exchange_rate) : '',
                exchangeRateSource: data.exchange_rate_source || null, exchangeRateDate: data.exchange_rate_date || null,
                attachments: Array.isArray(data.attachments) ? data.attachments : (draftForm.attachments || [])
            }, { fingerprint: isEditing ? JSON.stringify([data.updated_at, data.status, data.accepted_at, data.items, data.proposal_details, data.terms_and_conditions]) : null });
            toast.success(
                wasReactivated
                    ? "Cotización reactivada por 15 días"
                    : shouldShare
                        ? (isEditing ? "Cotización actualizada" : "Cotización generada con éxito")
                        : "Borrador guardado"
            );
            // Al emitir sale sola por correo (reunión del 4 de noviembre de 2026); si no salió, se dice y queda «Reenviar».
            if (data.delivery) {
                if (data.delivery.sent) toast.success(data.delivery.linked?.length ? data.delivery.message : 'Enviada por correo al cliente con el PDF', { duration: data.delivery.linked?.length ? 8000 : 4000 });
                else if (data.delivery.reason !== 'sin-correo') toast.error(data.delivery.message || 'El correo al cliente no salió');
            }
            if (!id && data.id) navigate(`/cotizaciones/editar/${data.id}`, { replace: true, state: location.state });
        } catch (error) {
            console.error("[QuotationForm] Save failed:", error);
            toast.error(`No se guardó: ${error.message || "fallo al guardar la cotización"}`, { duration: 8000 });
        } finally {
            savingRef.current = false;
            setIsSaving(false);
        }
    };

    const copyToClipboard = () => {
        navigator.clipboard.writeText(generatedLink);
        toast.success("Enlace copiado al portapapeles");
    };

    const totals = calculateTotals();
    const proposalTotals = quotationMode === 'SCENARIOS' ? scenarios.map(scenario => ({ id: scenario.id, name: scenario.name, totals: safeTotals(selectedItems.filter(item => item.scenarioId === scenario.id), effectiveTaxExempt, { durationMonths, discountType: scenario.discountType, discountValue: scenario.discountValue }) })) : [{ id: null, name: 'Propuesta completa', totals }];
    const activeScenarioItems = quotationMode === 'SCENARIOS'
        ? selectedItems.filter((item) => item.scenarioId === activeScenarioId)
        : selectedItems;
    const activeScenario = scenarios.find(({ id: scenarioId }) => scenarioId === activeScenarioId);
    const activeScenarioTotals = safeTotals(activeScenarioItems, effectiveTaxExempt, {
        durationMonths,
        discountType: activeScenario?.discountType,
        discountValue: activeScenario?.discountValue
    });
    const profitabilityAvailable = currency === 'COP' || Number(exchangeRate) > 0;
    const profitability = profitabilityAvailable
        ? safeEconomics(activeScenarioItems, {
            currency,
            exchangeRate: Number(exchangeRate),
            durationMonths,
            discountType: quotationMode === 'SCENARIOS' ? activeScenario?.discountType : discountType,
            discountValue: quotationMode === 'SCENARIOS' ? activeScenario?.discountValue : discountValue
        })
        : null;
    const displayIssueDate = wasExpired ? new Date() : new Date(issuedAt || Date.now());

    if (isEditing && (!localDraft.ready || isLoadingData)) {
        return (
            <div className="w-full h-[400px] flex items-center justify-center">
                <div className="flex flex-col items-center gap-3">
                    <Loader2 className="w-8 h-8 text-primary animate-spin" />
                    <p className="text-zinc-500 text-sm font-medium">Hidratando propuesta...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="space-y-8 pb-20" inert={isSaving ? '' : undefined} aria-busy={isSaving}>
            <DraftNotice draft={localDraft} disabled={isSaving} />
            {previewQuotation && <QuotationPreview quotation={previewQuotation} onClose={() => setPreviewQuotation(null)} />}
            <SuccessModal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                link={generatedLink}
            />
            <ServiceCatalogModal
                open={isServiceModalOpen}
                onOpenChange={setIsServiceModalOpen}
                initialName={searchTerm}
                onSaved={addItem}
            />
            <div className="flex justify-between items-center">
                <div className="flex items-center gap-4">
                    <Button variant="ghost" size="icon" onClick={goBack} aria-label={backLabel} title={backLabel} className="rounded-xl">
                        <ArrowLeft className="w-5 h-5" />
                    </Button>
                    <div>
                        <h1 className="text-3xl font-bold tracking-tight">
                            {isEditing ? (wasExpired ? 'Reactivar propuesta' : 'Editar propuesta') : 'Nueva propuesta'}
                        </h1>
                        <p className="text-zinc-500 mt-1 text-sm">
                            {wasExpired
                                ? 'Al emitirla, su vigencia comenzará nuevamente por 15 días calendario.'
                                : 'Crea propuestas comerciales elegantes y dinámicas.'}
                        </p>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8" inert={localDraft.conflict ? '' : undefined}>
                {/* Form Column */}
                <div className="lg:col-span-2 space-y-6">
                    <Card className="p-6">
                        <div className="space-y-6">
                            {/* Emisor Selector */}
                            <div>
                                <label className="text-sm font-medium mb-3 block">Emisor de la Propuesta</label>
                                <div className="grid grid-cols-2 gap-4">
                                    <button
                                        onClick={() => setEmisorType('BRAIN_STUDIO')}
                                        className={cn(
                                            "flex items-center gap-3 p-4 rounded-xl border transition-all text-left",
                                            emisorType === 'BRAIN_STUDIO'
                                                ? "border-primary bg-primary/5 ring-1 ring-primary"
                                                : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900"
                                        )}
                                    >
                                        <div className="p-2 bg-primary/10 rounded-lg">
                                            <Building2 className="w-5 h-5 text-primary" />
                                        </div>
                                        <div>
                                            <p className="font-bold text-sm">{!agency.originalBrand ? agency.name : 'Brain Studio'}</p>
                                            <p className="text-xs text-zinc-500">Agencia Creativa</p>
                                        </div>
                                    </button>
                                    {agency.originalBrand && <button
                                        onClick={() => setEmisorType('FRANCISCO_VILLA')}
                                        className={cn(
                                            "flex items-center gap-3 p-4 rounded-xl border transition-all text-left",
                                            emisorType === 'FRANCISCO_VILLA'
                                                ? "border-primary bg-primary/5 ring-1 ring-primary"
                                                : "border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-900"
                                        )}
                                    >
                                        <div className="p-2 bg-zinc-100 dark:bg-zinc-800 rounded-lg">
                                            <UserIcon className="w-5 h-5 text-zinc-600 dark:text-zinc-400" />
                                        </div>
                                        <div>
                                            <p className="font-bold text-sm">Francisco Villa</p>
                                            <p className="text-xs text-zinc-500">Persona Natural</p>
                                        </div>
                                    </button>}
                                </div>
                            </div>

                            {/* Client Data */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-2">
                                    <label htmlFor="quotation-client-type" className="text-xs font-medium text-zinc-500">Tipo de Propuesta</label>
                                    <Select
                                        id="quotation-client-type"
                                        value={clientType}
                                        onChange={(e) => setClientType(e.target.value)}
                                        className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-sm outline-none"
                                    >
                                        <option value="EMPRESA">{taxLockReason ? 'Para Empresa' : 'Para Empresa (Aplica IVA 19%)'}</option>
                                        <option value="PERSONA_NATURAL">{taxLockReason ? 'Para Persona Natural' : 'Para Persona Natural (Exento)'}</option>
                                    </Select>
                                </div>

                                <div className="space-y-2">
                                    <label className="text-xs font-medium text-zinc-500">Fecha de Emisión</label>
                                    <input
                                        type="text"
                                        disabled
                                        value={displayIssueDate.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                                        className="w-full bg-zinc-100 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-zinc-500"
                                    />
                                </div>

                                {clientType === 'EMPRESA' && (
                                    <div className="space-y-2 animate-in fade-in slide-in-from-top-2 duration-300">
                                        <label className="text-xs font-medium text-zinc-500">Nombre de la Empresa</label>
                                        <input
                                            type="text"
                                            value={clientCompany}
                                            onChange={(e) => setClientCompany(e.target.value)}
                                            className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 ring-primary/20"
                                            placeholder="Ej: Acme Corp SAS"
                                        />
                                    </div>
                                )}

                                <div className="space-y-2">
                                    <label className="text-xs font-medium text-zinc-500">Nombre del Cliente (Contacto)</label>
                                    <input
                                        type="text"
                                        value={clientName}
                                        onChange={(e) => setClientName(e.target.value)}
                                        className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 ring-primary/20"
                                        placeholder="Ej: Juan Pérez"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <label className="text-xs font-medium text-zinc-500">Correo Electrónico</label>
                                    <input
                                        type="email"
                                        value={clientEmail}
                                        onChange={(e) => setClientEmail(e.target.value)}
                                        className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 ring-primary/20"
                                        placeholder="juan@empresa.com"
                                    />
                                </div>

                                <div className="space-y-2">
                                    <label className="text-xs font-medium text-zinc-500">Celular / WhatsApp</label>
                                    <input
                                        type="text"
                                        value={clientPhone}
                                        onChange={(e) => setClientPhone(e.target.value)}
                                        className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-2.5 text-sm outline-none focus:ring-2 ring-primary/20"
                                        placeholder="+57 300 0000000"
                                    />
                                </div>
                            </div>

                            {/* A quién quedó ligada: el cliente que ya existía o su ficha de cliente potencial, sin duplicar datos. */}
                            <p className="text-xs leading-5 text-zinc-500" data-quotation-party={party?.kind || 'NONE'}>
                                {party ? (
                                    <>
                                        {party.kind === 'CLIENTE' ? 'Ligada a la ficha del cliente ' : 'Cliente potencial: '}
                                        <span className="font-semibold text-zinc-800 dark:text-zinc-100">{party.name}</span>
                                        {' · '}
                                        <Link to={`/crm/oportunidades/${party.leadId}`} state={originState()} className="font-medium text-primary underline-offset-2 hover:underline">{party.leadCode} en el CRM</Link>
                                    </>
                                ) : 'Al guardar, la cotización se liga con su cliente si ya existe; si no, queda como cliente potencial en el CRM y en Terceros.'}
                            </p>

                            <div className="space-y-3 border-t border-zinc-100 pt-6 dark:border-zinc-800">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div>
                                        <label className="text-xs font-medium text-zinc-500">Tipo de cotización</label>
                                        <p className="mt-1 text-xs text-zinc-400">Usa escenarios cuando el cliente deba elegir una sola alternativa.</p>
                                    </div>
                                    <div className="flex rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800">
                                        <button type="button" onClick={disableScenarioMode} className={cn('rounded-lg px-3 py-2 text-xs font-bold', quotationMode === 'STANDARD' ? 'bg-white shadow-sm dark:bg-zinc-700' : 'text-zinc-500')}>Estándar</button>
                                        <button type="button" onClick={enableScenarioMode} className={cn('rounded-lg px-3 py-2 text-xs font-bold', quotationMode === 'SCENARIOS' ? 'bg-white text-primary shadow-sm dark:bg-zinc-700' : 'text-zinc-500')}>Por escenarios</button>
                                    </div>
                                </div>
                                {quotationMode === 'SCENARIOS' && (
                                    <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
                                        <div className="flex gap-2 overflow-x-auto pb-3">
                                            {scenarios.map((scenario, index) => (
                                                <button key={scenario.id} type="button" onClick={() => setActiveScenarioId(scenario.id)} className={cn('whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-bold', activeScenarioId === scenario.id ? 'border-primary bg-primary text-white' : 'border-zinc-200 bg-white text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300')}>{index + 1}. {scenario.name}</button>
                                            ))}
                                            <button type="button" onClick={addScenario} className="whitespace-nowrap rounded-lg border border-dashed border-primary/40 px-3 py-2 text-xs font-bold text-primary"><Plus className="mr-1 inline h-3 w-3" />Añadir opción</button>
                                        </div>
                                        {scenarios.filter(({ id: scenarioId }) => scenarioId === activeScenarioId).map((scenario) => (
                                            <div key={scenario.id} className="grid gap-3 md:grid-cols-2">
                                                <input value={scenario.name} onChange={(e) => updateScenario(scenario.id, 'name', e.target.value)} className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm font-bold outline-none dark:border-zinc-700 dark:bg-zinc-900" placeholder="Nombre de la opción" />
                                                <MoneyInput min="0" aria-label="Presupuesto externo" value={scenario.externalBudget} onChange={(value) => updateScenario(scenario.id, 'externalBudget', value)} className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none dark:border-zinc-700 dark:bg-zinc-900" placeholder="Presupuesto externo (opcional)" />
                                                <textarea value={scenario.description} onChange={(e) => updateScenario(scenario.id, 'description', e.target.value)} className="min-h-[70px] rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none dark:border-zinc-700 dark:bg-zinc-900" placeholder="Descripción de esta alternativa" />
                                                <textarea value={scenario.externalBudgetNote} onChange={(e) => updateScenario(scenario.id, 'externalBudgetNote', e.target.value)} className="min-h-[70px] rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none dark:border-zinc-700 dark:bg-zinc-900" placeholder="Ej: pagado directamente por el cliente a Meta" />
                                                <Select value={scenario.discountType} onChange={(e) => updateScenario(scenario.id, 'discountType', e.target.value)} className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none dark:border-zinc-700 dark:bg-zinc-900">
                                                    <option value="">Sin descuento</option>
                                                    <option value="PERCENTAGE">Descuento porcentual</option>
                                                    <option value="FIXED">Descuento fijo</option>
                                                </Select>
                                                {/* Un porcentaje no es dinero; un descuento fijo sí, y lleva puntos. */}
                                                {scenario.discountType === 'PERCENTAGE'
                                                    ? <input type="number" min="0" max={100} value={scenario.discountValue} onChange={(e) => updateScenario(scenario.id, 'discountValue', e.target.value)} className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900" placeholder="Porcentaje (ej. 10)" />
                                                    : <MoneyInput min="0" aria-label="Valor del descuento" value={scenario.discountValue} onChange={(value) => updateScenario(scenario.id, 'discountValue', value)} disabled={!scenario.discountType} className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900" placeholder="Valor del descuento" />}
                                                <input value={scenario.discountLabel} onChange={(e) => updateScenario(scenario.id, 'discountLabel', e.target.value)} disabled={!scenario.discountType} className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 md:col-span-2" placeholder="Etiqueta visible (ej. Descuento de lanzamiento)" />
                                                <div className="md:col-span-2 flex justify-between text-xs">
                                                    <span className="text-zinc-500">Los servicios que agregues ahora pertenecerán a esta opción.</span>
                                                    <div className="flex flex-wrap justify-end gap-3">
                                                        <button type="button" onClick={applyActiveDiscountToAllScenarios} className="font-bold text-primary">Aplicar a todos los escenarios</button>
                                                        <button type="button" onClick={() => removeScenario(scenario.id)} className="font-bold text-destructive hover:text-destructive/80">Eliminar opción</button>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            {/* Service Search */}
                            <div className="space-y-2 relative">
                                <label className="text-xs font-medium text-zinc-500">Buscador de Servicios</label>
                                <div className="relative">
                                    <Search className="absolute left-3 top-3 w-4 h-4 text-zinc-400" />
                                    <input
                                        type="text"
                                        value={searchTerm}
                                        onChange={(e) => setSearchText(e.target.value)}
                                        className="w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl pl-10 pr-4 py-2.5 text-sm outline-none focus:ring-2 ring-primary/20"
                                        placeholder="Escribe para buscar un servicio..."
                                    />
                                </div>
                                {searchTerm && (
                                    <div className="brain-popover-surface absolute z-50 left-0 right-0 top-full mt-2 max-h-60 overflow-y-auto overflow-x-hidden">
                                        {filteredCatalog.map(service => (
                                            <button
                                                key={service.id}
                                                onClick={() => addItem(service)}
                                                className="w-full text-left p-3 hover:bg-zinc-50 dark:hover:bg-zinc-800 border-b border-zinc-100 dark:border-zinc-800 last:border-0"
                                            >
                                                <p className="text-sm font-bold">{service.name}</p>
                                                <div className="flex justify-between items-center mt-1 gap-3">
                                                    <span className="text-xs text-zinc-500 bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded-full">{service.category}</span>
                                                    <span className="text-xs font-semibold text-primary">{service.precio_variable ? 'Valor variable' : `Oficial ${formatCatalogPrice(service.valor_neto)}`}</span>
                                                </div>
                                                <div className="mt-2 flex justify-end gap-3 text-xs text-zinc-400">
                                                    <span>Costo de producción {formatCatalogPrice(service.costo_real_estimado)}</span>
                                                    <span className="text-status-positive-fg">
                                                        Ganancia {service.ganancia_estimada === null ? 'sin costo' : formatCop(service.ganancia_estimada)}
                                                    </span>
                                                </div>
                                            </button>
                                        ))}
                                        <button
                                            type="button"
                                            onClick={() => setIsServiceModalOpen(true)}
                                            className="sticky bottom-0 flex w-full items-center gap-2 border-t border-zinc-200 bg-white p-3 text-left text-sm font-bold text-primary transition-colors hover:bg-primary/5 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-primary/10"
                                        >
                                            <Plus className="h-4 w-4" />
                                            {filteredCatalog.length === 0
                                                ? `Crear “${searchTerm.trim()}” como nuevo servicio`
                                                : 'Crear un nuevo servicio'}
                                        </button>
                                    </div>
                                )}
                            </div>

                            {/* Selected Items */}
                            <Button type="button" variant="outline" onClick={addCustomService}>
                                <Plus className="mr-2 h-4 w-4" />Añadir servicio personalizado
                            </Button>
                            <p className="text-xs text-zinc-500 dark:text-zinc-400">Solo se guarda en esta propuesta, sin crear un producto en el catálogo.</p>
                            <div className="space-y-4">
                                <label className="text-xs font-medium text-zinc-500">Servicios Incluidos</label>
                                {!Array.isArray(selectedItems) || selectedItems.length === 0 ? (
                                    <div className="p-12 border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl text-center">
                                        <FileText className="w-8 h-8 text-zinc-300 mx-auto mb-2" />
                                        <p className="text-xs text-zinc-400">No has seleccionado servicios aún.</p>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        {(selectedItems || []).map((item, idx) => (
                                            quotationMode === 'SCENARIOS' && item.scenarioId !== activeScenarioId ? null :
                                            <div key={idx} className="p-4 bg-zinc-50 dark:bg-zinc-900/50 rounded-2xl border border-zinc-100 dark:border-zinc-800 space-y-3">
                                                {/* Cada campo con su etiqueta y su borde a la vista (Francys, 23 de noviembre de 2026: llenó la
                                                    descripción creyendo que era el nombre, porque el nombre era un campo sin borde ni texto). */}
                                                <div className="flex items-end gap-2">
                                                    <label className="block min-w-0 flex-1 space-y-2 text-sm font-medium">
                                                        <span className="block">Nombre del servicio {idx + 1}</span>
                                                        <input
                                                            aria-label={`Nombre del servicio ${idx + 1}`}
                                                            placeholder="Ej. Manejo de redes"
                                                            aria-invalid={!String(item.name || '').trim() || undefined}
                                                            className={cn(proposalInput, 'font-bold', !String(item.name || '').trim() && 'border-destructive/60 dark:border-destructive/60')}
                                                            value={item.name}
                                                            onChange={(e) => updateItem(idx, 'name', e.target.value)}
                                                            onBlur={() => updateItem(idx, 'name', normalizeQuotationItemTitle(item.name))}
                                                        />
                                                    </label>
                                                    <button type="button" aria-label={`Eliminar servicio ${idx + 1}`} onClick={() => removeItem(idx)} className="brain-danger-button-icon min-h-11 min-w-11 rounded-lg p-1">
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                                <ProposalRichField label={`Descripción del servicio ${idx + 1}`} value={item.descriptionHtml ?? plainTextToProposalHtml(item.description)} onChange={html => updateItem(idx, 'descriptionHtml', html)} />
                                                <details className="py-2"><summary className="cursor-pointer text-xs font-medium text-zinc-500 dark:text-zinc-400">Grupo, duración y horas al mes de este servicio (opcional){item.hoursLimit ? ` · ${formatHoursLimit(Number(item.hoursLimit))}` : ''}</summary><div className="mt-4 space-y-4">
                                                    <label className="block space-y-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300"><span className="block">Grupo</span><input aria-label={`Grupo del servicio ${idx + 1}`} className={proposalInput} placeholder="Ej. Desarrollo 1 · CRM" value={item.group || ''} onChange={e => updateItem(idx, 'group', e.target.value)} /></label>
                                                    <ExecutionEditor label={`Ejecución del servicio ${idx + 1}`} value={item.execution} onChange={execution => updateItem(idx, 'execution', execution)} />
                                                    <label className="block space-y-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300"><span className="block">Tope de horas al mes</span><input aria-label={`Horas al mes del servicio ${idx + 1}`} className={proposalInput} type="number" min="0" step="0.5" inputMode="decimal" placeholder="Sin tope" value={item.hoursLimit ?? ''} onChange={e => updateItem(idx, 'hoursLimit', e.target.value === '' ? null : e.target.value)} /><span className="block font-normal text-zinc-500 dark:text-zinc-400">El cliente verá «Hasta N horas al mes» en este servicio.</span></label>
                                                </div></details>
                                                <div className="space-y-1">
                                                    <label className="block text-sm font-medium">Nota o aclaración sobre este servicio</label>
                                                    <textarea
                                                        placeholder="Ej: Incluye 2 rondas de ajustes..."
                                                        className={cn(proposalInput, 'min-h-[60px]')}
                                                        value={item.note}
                                                        onChange={(e) => updateItem(idx, 'note', e.target.value)}
                                                    />
                                                </div>
                                                <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-zinc-100 dark:border-zinc-800/50">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">Cobro</span>
                                                        <Select
                                                            value={item.billingType || 'MONTHLY'}
                                                            onChange={(e) => updateItem(idx, 'billingType', e.target.value)}
                                                            className="rounded-lg border border-zinc-200 bg-white py-1 pl-2 pr-8 text-xs dark:border-zinc-800 dark:bg-zinc-950"
                                                        >
                                                            <option value="MONTHLY">Pago mensual</option>
                                                            <option value="ONE_TIME">Pago único</option>
                                                        </Select>
                                                    </div>
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">Cant.</span>
                                                        <input
                                                            type="number"
                                                            min="1"
                                                            aria-label={`Cantidad del servicio ${idx + 1}`}
                                                            value={item.quantity}
                                                            onChange={(e) => updateItem(idx, 'quantity', e.target.value)}
                                                            className="w-12 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-2 py-1 text-xs text-center"
                                                        />
                                                    </div>
                                                    <div className="flex-1 flex items-center gap-2 justify-end">
                                                        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">Precio</span>
                                                        <MoneyInput
                                                            aria-label={`Precio de ${item.name || 'el servicio'}`}
                                                            value={item.price}
                                                            onChange={(value) => updateItem(idx, 'price', value)}
                                                            className="w-24 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-2 py-1 text-xs text-right font-medium"
                                                        />
                                                    </div>
                                                </div>
                                                {item.estimatedCost !== null && item.estimatedCost !== undefined && (
                                                    <div className="flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs text-zinc-400">
                                                        <span>Costo estimado {formatCop(Number(item.estimatedCost) * Number(item.quantity || 0))}</span>
                                                        <span className="font-semibold text-status-positive-fg">
                                                            Ganancia {formatCop((((Number(item.price) * (currency === 'USD' ? Number(exchangeRate) : 1)) - Number(item.estimatedCost)) * Number(item.quantity || 0)))}
                                                        </span>
                                                        <span>
                                                            Margen {Number(item.price) > 0 && profitabilityAvailable
                                                                ? ((((Number(item.price) * (currency === 'USD' ? Number(exchangeRate) : 1)) - Number(item.estimatedCost)) / (Number(item.price) * (currency === 'USD' ? Number(exchangeRate) : 1))) * 100).toFixed(1)
                                                                : '0.0'}%
                                                        </span>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}
                                {(selectedItems || []).some(item => quotationMode !== 'SCENARIOS' || item.scenarioId === activeScenarioId) && (
                                    <Button type="button" variant="outline" className="w-full sm:w-auto" data-add-service-below onClick={addCustomService}>
                                        <Plus className="mr-2 h-4 w-4" />Añadir servicio personalizado
                                    </Button>
                                )}
                            </div>

                            <ProposalDetailsEditor value={proposalDetails} onChange={setProposalDetails} totalsByScenario={proposalTotals} currency={currency} />
                            <QuotationAttachments
                                value={draftForm.attachments || []}
                                onChange={value => setDraftForm(current => ({ ...current, attachments: typeof value === 'function' ? value(current.attachments || []) : value }))}
                                onBusyChange={busy => { uploadingAttachmentsRef.current = busy; }}
                            />
                            <QuotationTermsEditor
                                key={`${id || 'new'}:${localDraft.revision}`}
                                paymentPlanEnabled={Boolean(proposalDetails?.paymentPlans?.length)}
                                services={selectedItems}
                                currency={currency}
                                isTaxExempt={effectiveTaxExempt}
                                existingText={contractTermsText}
                                isEditing={isEditing || localDraft.restored}
                                onChange={setContractTermsText}
                            />
                        </div>
                    </Card>

                </div>

                {/* Preview / Settings Column */}
                <div className="space-y-6">
                    <Card className="p-6 space-y-6 sticky top-24">
                        <div className="flex justify-between items-center">
                            <h3 className="font-bold text-sm">Resumen y Ajustes</h3>
                            <CurrencyToggle value={currency} onChange={handleCurrencyChange} ariaLabel="Moneda de la cotización" />
                        </div>

                        {selectedItems.some(item => item.billingType !== 'ONE_TIME') && <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
                            <div>
                                <p className="text-xs font-medium text-zinc-500">Duración de la propuesta</p>
                                <p className="mt-1 text-xs leading-4 text-zinc-400">Periodo de cobro de los servicios mensuales, no plazo de implementación. Vigencia para aceptar: 15 días.</p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {[1, 2, 3, 6].map((months) => (
                                    <button key={months} type="button" onClick={() => setDurationMonths(months)} className={cn('rounded-lg border px-3 py-2 text-xs font-bold', Number(durationMonths) === months ? 'border-primary bg-primary text-white' : 'border-zinc-200 bg-white text-zinc-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300')}>
                                        {months} {months === 1 ? 'mes' : 'meses'}
                                    </button>
                                ))}
                                <label className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-950">
                                    Otro
                                    <input type="number" min="1" max="60" value={durationMonths} onChange={(e) => setDurationMonths(clampQuotationDuration(e.target.value))} className="w-12 bg-transparent text-right font-bold text-zinc-900 outline-none dark:text-zinc-100" aria-label="Meses de duración" />
                                </label>
                            </div>
                        </div>}
                        {quotationMode === 'STANDARD' && (
                            <div className="space-y-3 rounded-xl border border-brand-magenta/20 bg-brand-magenta/5 p-4 dark:border-brand-magenta/30 dark:bg-brand-magenta/10">
                                <p className="text-xs font-medium text-brand-magenta-deep dark:text-brand-magenta-soft">Descuento comercial</p>
                                <div className="grid gap-2 sm:grid-cols-2">
                                    <Select value={discountType} onChange={(e) => { setDiscountType(e.target.value); if (!e.target.value) setDiscountValue(''); }} className="rounded-lg border border-brand-magenta/20 bg-white px-3 py-2 text-xs outline-none dark:border-brand-magenta/30 dark:bg-zinc-950">
                                        <option value="">Sin descuento</option>
                                        <option value="PERCENTAGE">Porcentaje</option>
                                        <option value="FIXED">Valor fijo</option>
                                    </Select>
                                    {discountType === 'PERCENTAGE'
                                        ? <input type="number" min="0" max={100} value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} className="rounded-lg border border-brand-magenta/20 bg-white px-3 py-2 text-right text-xs outline-none disabled:opacity-50 dark:border-brand-magenta/30 dark:bg-zinc-950" placeholder="Porcentaje" />
                                        : <MoneyInput min="0" aria-label="Valor del descuento" value={discountValue} onChange={setDiscountValue} disabled={!discountType} className="rounded-lg border border-brand-magenta/20 bg-white px-3 py-2 text-right text-xs outline-none disabled:opacity-50 dark:border-brand-magenta/30 dark:bg-zinc-950" placeholder="Valor" />}
                                </div>
                                <input value={discountLabel} onChange={(e) => setDiscountLabel(e.target.value)} disabled={!discountType} className="w-full rounded-lg border border-brand-magenta/20 bg-white px-3 py-2 text-xs outline-none disabled:opacity-50 dark:border-brand-magenta/30 dark:bg-zinc-950" placeholder="Etiqueta visible en la propuesta" />
                            </div>
                        )}

                        {currency === 'USD' && (
                            <div className="rounded-lg border border-brand-magenta/20 bg-brand-magenta/5 p-4 dark:border-brand-magenta/30 dark:bg-brand-magenta/10">
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <p className="text-xs font-medium text-brand-magenta-deep dark:text-brand-magenta-soft">Tasa USD/COP</p>
                                        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                                            {exchangeRateSource === 'SUPERFINANCIERA_TRM' ? 'TRM oficial' : 'Tasa manual'}
                                            {exchangeRateDate ? ` · ${new Date(exchangeRateDate).toLocaleDateString('es-CO')}` : ''}
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={loadOfficialExchangeRate}
                                        disabled={isLoadingRate}
                                        title="Actualizar TRM oficial"
                                        aria-label="Actualizar TRM oficial"
                                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-brand-magenta/20 bg-white text-brand-magenta-deep transition-colors hover:bg-brand-magenta/10 disabled:opacity-50 dark:border-brand-magenta/30 dark:bg-zinc-900 dark:text-brand-magenta-soft dark:hover:bg-brand-magenta/20"
                                    >
                                        <RefreshCw className={cn('h-4 w-4', isLoadingRate && 'animate-spin')} />
                                    </button>
                                </div>
                                <div className="mt-3 flex items-center gap-2">
                                    <span className="text-xs font-semibold text-zinc-500">1 USD =</span>
                                    <MoneyInput
                                        min="0.01"
                                        value={exchangeRate}
                                        onChange={(value) => {
                                            setExchangeRate(value);
                                            setExchangeRateSource('MANUAL');
                                            setExchangeRateDate(new Date().toISOString());
                                            setExchangeRateError('');
                                        }}
                                        className="min-w-0 flex-1 rounded-md border border-brand-magenta/20 bg-white px-3 py-2 text-right text-sm font-bold outline-none focus:ring-2 focus:ring-brand-magenta/20 dark:border-brand-magenta/30 dark:bg-zinc-950"
                                    />
                                    <span className="text-xs font-semibold text-zinc-500">COP</span>
                                </div>
                                {exchangeRateError && (
                                    <p className="mt-2 text-xs leading-5 text-destructive">{exchangeRateError}</p>
                                )}
                            </div>
                        )}

                        {calculationIssue && <p role="alert" data-quotation-issue className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs leading-5 text-destructive brain-destructive-text">{calculationIssue}. Corrígelo para ver el valor completo y poder guardar.</p>}

                        {quotationMode === 'SCENARIOS' ? (
                            <div className="space-y-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
                                <p className="text-xs font-medium text-primary">Valor de la opción activa</p>
                                <div className="flex justify-between text-base font-bold"><span>{activeScenario?.name}</span><span className="text-primary">{formatCurrency(activeScenarioTotals.totalAmount)}</span></div>
                                <div className="space-y-2 border-t border-zinc-100 pt-3 text-xs dark:border-zinc-800">
                                    {activeScenarioTotals.monthlySubtotal > 0 && <div className="flex justify-between"><span className="text-zinc-500">Mensual</span><span>{formatCurrency(activeScenarioTotals.monthlySubtotal)}</span></div>}
                                    {activeScenarioTotals.monthlySubtotal > 0 && durationMonths > 1 && <div className="flex justify-between"><span className="text-zinc-500">{durationMonths} meses × mensualidad</span><span>{formatCurrency(activeScenarioTotals.monthlySubtotal * durationMonths)}</span></div>}
                                    {activeScenarioTotals.oneTimeSubtotal > 0 && <div className="flex justify-between"><span className="text-zinc-500">Pagos únicos</span><span>{formatCurrency(activeScenarioTotals.oneTimeSubtotal)}</span></div>}
                                    {activeScenarioTotals.discountAmount > 0 && <div className="flex justify-between text-brand-magenta-deep dark:text-brand-magenta-soft"><span>{activeScenario?.discountLabel || 'Descuento'}</span><span>-{formatCurrency(activeScenarioTotals.discountAmount)}</span></div>}
                                    <div className="flex justify-between font-semibold"><span>Subtotal contractual</span><span>{formatCurrency(activeScenarioTotals.subtotal)}</span></div>
                                    {!effectiveTaxExempt && <div className="flex justify-between"><span className="text-zinc-500">IVA (19%)</span><span>{formatCurrency(activeScenarioTotals.taxAmount)}</span></div>}
                                    {taxLockReason === 'ISSUER' && <p data-quotation-tax-locked="ISSUER" className="text-xs leading-4 text-zinc-500">Exenta de IVA: Francisco Villa emite como persona natural.</p>}
                                </div>
                                <p className="text-xs leading-4 text-zinc-500">La propuesta no mostrará un total general. El valor definitivo se calculará cuando el cliente elija una opción.</p>
                            </div>
                        ) : <div className="space-y-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                            <div className="flex justify-between text-xs">
                                <span className="text-zinc-500">{totals.monthlySubtotal > 0 ? "Inversión mensual" : "Servicios recurrentes"}</span>
                                <span className="font-medium">{totals.monthlySubtotal > 0 ? formatCurrency(totals.monthlySubtotal) : "No incluidos"}</span>
                            </div>
                            {totals.monthlySubtotal > 0 && durationMonths > 1 && <div className="flex justify-between text-xs"><span className="text-zinc-500">{durationMonths} meses × mensualidad</span><span className="font-medium">{formatCurrency(totals.monthlySubtotal * durationMonths)}</span></div>}
                            {totals.oneTimeSubtotal > 0 && <div className="flex justify-between text-xs"><span className="text-zinc-500">Servicios de pago único</span><span className="font-medium">{formatCurrency(totals.oneTimeSubtotal)}</span></div>}
                            {totals.discountAmount > 0 && <div className="flex justify-between text-xs text-brand-magenta-deep dark:text-brand-magenta-soft"><span>{discountLabel || 'Descuento'}</span><span className="font-medium">-{formatCurrency(totals.discountAmount)}</span></div>}
                            <div className="flex justify-between border-t border-zinc-100 pt-3 text-xs dark:border-zinc-800"><span className="text-zinc-500">Subtotal contractual</span><span className="font-medium">{formatCurrency(totals.subtotal)}</span></div>
                            {taxLockReason === 'ISSUER' && (
                                <div className="text-xs" data-quotation-tax-locked="ISSUER">
                                    <div className="flex justify-between items-center">
                                        <span className="text-zinc-500">IVA (19%)</span>
                                        <span className="font-medium text-zinc-500">Exenta</span>
                                    </div>
                                    <p className="mt-1 text-xs leading-4 text-zinc-500">Francisco Villa emite como persona natural.</p>
                                </div>
                            )}
                            {!taxLockReason && (
                                <div className="flex justify-between items-center text-xs">
                                    <div className="flex items-center gap-2">
                                        <span className="text-zinc-500">IVA (19%)</span>
                                        <button
                                            type="button"
                                            aria-label={isTaxExempt ? 'Aplicar IVA' : 'Marcar exenta de IVA'}
                                            aria-pressed={!isTaxExempt}
                                            onClick={() => setIsTaxExempt(!isTaxExempt)}
                                            className={cn(
                                                "w-6 h-3 rounded-full relative transition-colors",
                                                isTaxExempt ? "bg-zinc-200 dark:bg-zinc-700" : "bg-primary"
                                            )}
                                        >
                                            <div className={cn("absolute top-0.5 w-2 h-2 rounded-full bg-white transition-all", isTaxExempt ? "left-0.5" : "right-0.5")} />
                                        </button>
                                    </div>
                                    <span className={cn("font-medium", isTaxExempt && "text-zinc-400 line-through")}>
                                        {formatCurrency(totals.tax)}
                                    </span>
                                </div>
                            )}
                            <div className="flex justify-between text-base font-bold pt-3 border-t border-zinc-100 dark:border-zinc-800">
                                <span>Total</span>
                                <span className="text-primary">{formatCurrency(totals.total)}</span>
                            </div>
                        </div>}

                        {selectedItems.length > 0 && (
                            <div className="rounded-lg border border-brand-green/20 bg-brand-green/5 p-4 dark:border-brand-green/30 dark:bg-brand-green/10">
                                <div className="flex items-center justify-between gap-3">
                                    <div>
                                        <p className="text-xs font-medium text-status-positive-fg">Margen estimado</p>
                                        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{!agency.originalBrand ? 'Solo visible dentro de la agencia' : 'Solo visible dentro de Brainstudio'}</p>
                                    </div>
                                    {profitabilityAvailable && profitability.pricedItems > 0 && (
                                        <span className="text-xl font-semibold text-status-positive-fg">
                                            {profitability.estimatedMargin}%
                                        </span>
                                    )}
                                </div>

                                {profitabilityAvailable && profitability.pricedItems > 0 ? (
                                    <div className="mt-4 space-y-2 border-t border-brand-green/20 pt-3 text-xs dark:border-brand-green/30">
                                        <div className="flex justify-between">
                                            <span className="text-zinc-500">Costo estimado</span>
                                            <span className="font-semibold">{formatCop(profitability.estimatedCost)}</span>
                                        </div>
                                        <div className="flex justify-between">
                                            <span className="text-zinc-500">Ganancia estimada</span>
                                            <span className="font-bold text-status-positive-fg">{formatCop(profitability.estimatedProfit)}</span>
                                        </div>
                                        {!profitability.hasCompleteCostData && (
                                            <p className="pt-1 text-xs leading-relaxed text-amber-700 dark:text-amber-400">
                                                Cálculo parcial: {profitability.pricedItems} de {profitability.totalItems} servicios tienen costo registrado.
                                            </p>
                                        )}
                                    </div>
                                ) : (
                                    <p className="mt-3 border-t border-brand-green/20 pt-3 text-xs leading-relaxed text-amber-700 dark:border-brand-green/30 dark:text-amber-400">
                                        {profitabilityAvailable ? "Sin costos registrados: no se puede estimar el margen de estos servicios." : "Registra una tasa USD/COP para calcular el margen estimado."}
                                    </p>
                                )}
                            </div>
                        )}

                        <div className="grid grid-cols-1 gap-3">
                            <Button
                                variant="outline"
                                className="w-full h-12 rounded-xl border-zinc-200 dark:border-zinc-800"
                                onClick={openPreview}
                                disabled={selectedItems.length === 0}
                                data-quotation-preview-open
                            >
                                <Eye className="mr-2 h-4 w-4" />Ver como el cliente
                            </Button>
                            <Button
                                className="w-full h-12 rounded-xl"
                                onClick={() => handleSubmit('ACTIVA')}
                                disabled={isSaving}
                            >
                                {isSaving ? "Generando..." : (wasExpired ? "Reactivar Propuesta" : "Emitir Propuesta")}
                            </Button>
                            <Button
                                variant="outline"
                                className="w-full h-12 rounded-xl border-zinc-200 dark:border-zinc-800"
                                onClick={() => handleSubmit('BORRADOR')}
                                disabled={isSaving}
                            >
                                {isSaving ? "Guardando..." : "Guardar como Borrador"}
                            </Button>
                        </div>

                        {generatedLink && (
                            <div className="p-4 bg-status-positive/10 border border-status-positive/20 rounded-xl space-y-3">
                                <p className="text-xs font-medium text-status-positive-fg flex items-center gap-2">
                                    <Globe className="w-3 h-3" /> Enlace Público Generado
                                </p>
                                <div className="flex gap-2">
                                    <input
                                        readOnly
                                        value={generatedLink}
                                        className="flex-1 bg-white dark:bg-zinc-950 text-xs border border-status-positive/20 rounded-lg px-2 py-1.5 outline-none"
                                    />
                                    <button
                                        onClick={copyToClipboard}
                                        className="p-1.5 bg-brand-green-deep text-white rounded-lg hover:bg-brand-green-deep/90 transition-colors"
                                    >
                                        <Copy className="w-3.5 h-3.5" />
                                    </button>
                                </div>
                            </div>
                        )}
                    </Card>

                </div>
            </div>
        </div>
    );
};

export default QuotationForm;
