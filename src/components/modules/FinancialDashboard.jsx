import { payrollMonthRange } from '@/lib/payrollPeriods';
import { groupPayrollPeople } from '@/lib/payrollPeople';
import TeamAvatar from '@/components/ui/TeamAvatar';
import LegacyOffsetDialog from './financial/LegacyOffsetDialog';
import FinancialBarterDialog from './financial/FinancialBarterDialog';
import Select from '@/components/ui/Select';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { BrainDatePicker, BrainMonthPicker } from '@/components/ui/BrainDatePicker';
import { Card } from '@/components/ui/Card';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle
} from '@/components/ui/dialog';
import PageHeader from '@/components/ui/PageHeader';
import {
    TrendingUp, TrendingDown, DollarSign, Wallet, ShieldCheck, AlertCircle,
    Users, ChevronDown, ChevronUp, Loader2, Sparkles, Calendar, ListCollapse, ListCollapse as ExpandIcon,
    CheckCircle2, Link2, FileText, Download, Trash2, Edit, Archive
} from '@/components/ui/icons';
import ReceivableArchiveDialog from './financial/ReceivableArchiveDialog';
import { cn } from '@/lib/utils';
import { useAuth } from '@/context/AuthContext';
import { Navigate } from 'react-router-dom';
import { useFinancialNavigation } from '@/hooks/useFinancialNavigation';
import { usePageLabel } from '@/components/layout/BackToOrigin';
import FinancialLedger from './financial/FinancialLedger';
import FinancialFilters, { FINANCIAL_MONTHS } from './financial/FinancialFilters';
import ReceivablePaymentDialog from './financial/ReceivablePaymentDialog';
import LoanCorrectionDialog from './financial/LoanCorrectionDialog';
import ReceivableSettlementDialog from './financial/ReceivableSettlementDialog';
import FinancialOffsetDialog from './financial/FinancialOffsetDialog';
import ReceivableLoanDialog from './financial/ReceivableLoanDialog';
import ReceivableAdjustmentsSummary from './financial/ReceivableAdjustmentsSummary';
import ReceivablePaymentEditDialog from './financial/ReceivablePaymentEditDialog';
import ReceivableExternalDocumentDialog from './financial/ReceivableExternalDocumentDialog';
import { isCashPayment, isReceivableClosed, isRetentionPayment, paymentKindLabel, settlementKindLabel } from '@/lib/receivableSettlement';
import { isLoanReceivable, loanCounterpartyLabel } from '@/lib/receivableLoans';
import ClientFinancialStatementDialog from './financial/ClientFinancialStatementDialog';
import PayablesTab from './financial/PayablesTab';
import DebtAgingSummary from './financial/DebtAgingSummary';
import CollectionAlertSettings from './financial/CollectionAlertSettings';
import { CollectionActivityPanel, useCollectionActivities } from './financial/CollectionActivities';
import { RECEIVABLE_COLLECTION_MODES, collectionModeLabel } from '@/lib/receivableCollectionMode';
import { FinancialSectionHeader, FinancialSubTabs } from './financial/FinancialSectionParts';
import { financialTabOfView, viewForFinancialTab, visibleFinancialTabs } from '@/lib/financialTabs';
import { agingBucketLabel, agingBucketOf, agingBucketTone } from '@/lib/debtAging';
import IncomeStatementTab from './financial/IncomeStatementTab';
import ProfitabilityTab from './financial/ProfitabilityTab';
import FormalizationsTab from './financial/FormalizationsTab';
import ChatFilePreview from '@/components/chat/ChatFilePreview';
import { hasFinancialPermission } from '@/utils/financialPermissions';
import { invalidateFinancialQueries } from '@/utils/financialQueryCache';
import { groupFinancialReceivables, financialDebtStatus, formatFinancialPeriod } from '@/utils/financialReceivables';
import { clientOptions } from '@/utils/financialClients';
import { RECEIVABLE_CONCEPT_DEFAULT, RECEIVABLE_DISCOUNT_LABEL_DEFAULT, RECEIVABLE_ITEM_MAX, formatReceivableNumber, receivableConceptToHtml, receivableDocumentFilename } from '@/lib/receivableDocument';
import { formatExchangeRate, formatReceivableMoney, pesosFromRate } from '@/lib/receivableCurrency';
import CurrencyToggle from '@/components/ui/CurrencyToggle';
import MoneyInput from '@/components/ui/MoneyInput';
import FinancialPartiesDirectory from '@/components/modules/financial/FinancialPartiesDirectory';
import UsdToPesosFields from '@/components/modules/financial/UsdToPesosFields';
import { PayrollPaymentDialog, PayrollPaymentList } from '@/components/modules/financial/PayrollPayments';
import { PayrollPeriodsDialog, PayrollDeductionsDialog, PayrollAdditionsDialog } from '@/components/modules/financial/PayrollPeriods';
import { listedAdditionsTotal } from '@/lib/payrollAdditions';
import RecordDocumentsInline from '@/components/modules/financial/RecordDocumentsInline';
import { retentionCertificateApi, uploadRecordDocument } from '@/lib/financialDocumentsClient';
import { payrollDraftNeedsContract } from '@/lib/payrollPeriods';
import { payrollPersonSummary, payrollStatus } from '@/lib/payrollPayments';

// El estado de una liquidación, o el resumen del mes de una persona, con el mismo color en las dos filas.
const PayrollStatusBadge = ({ status }) => (
    <span data-payroll-status={status.key} className={cn(
        "inline-flex rounded-full px-2.5 py-1 text-xs font-medium",
        (status.key === 'NONE' || status.key === 'MIXED') && "bg-zinc-100 text-zinc-600 dark:bg-white/10 dark:text-zinc-300",
        status.key === 'DRAFT' && "bg-brand-yellow/15 text-brand-yellow-deep dark:text-brand-yellow",
        status.key === 'APPROVED' && "bg-brand-cyan/10 text-brand-cyan-deep dark:text-brand-cyan",
        status.key === 'PARTIAL' && "bg-primary/10 text-primary",
        status.key === 'PAID' && "bg-status-positive/10 text-status-positive-fg"
    )}>{status.label}</span>
);
import ClientProfileFields from '@/components/modules/Clients/ClientProfileFields';
import { emptyClientProfile, normalizeClientProfile } from '@/lib/clientProfile';
import RichTextEditor from '@/components/ui/RichTextEditor';
import { PARTY_DOCUMENT_TYPES, dropIncompleteDocument, hasPartyIdentity, normalizePartialPartyIdentity } from '@/lib/partyIdentity';
import { clearReceivableDraft, readReceivableDraft, receivableDraftFingerprint, receivableDraftSlot, saveReceivableDraft } from '@/lib/receivableDraft';

// Un clic fuera de un formulario de cartera no lo cierra (Rodny, 30 de septiembre de 2026:
// «hice click afuera, y se me borró todo»). Se cierra con Cancelar, la X o Escape.
const keepOpenOnOutsideClick = (event) => event.preventDefault();

// El concepto de una cuenta de cobro crece con su texto, sin límite de caracteres (Rodny, 27 de noviembre de 2026).
const growToFit = (element) => {
    if (!element) return;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight + 2}px`;
};

const draftSavedTime = (savedAt) => {
    const date = new Date(savedAt);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
};

function ReceivableDraftNotice({ savedAt, onDiscard }) {
    return (
        <div data-receivable-draft-notice role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm text-zinc-700 dark:text-zinc-200">
            <span>Recuperamos lo que estabas escribiendo{savedAt ? ` (${draftSavedTime(savedAt)})` : ''}.</span>
            <button type="button" onClick={onDiscard} className="min-h-11 font-medium text-destructive brain-destructive-text hover:underline">Descartar borrador</button>
        </div>
    );
}

const CATEGORY_LABELS = {
    'MEMBRESIA': 'Membresías',
    'SERVICIO': 'Servicios',
    'PAUTA': 'Pauta',
    'NOMINA': 'Nómina',
    'LOGISTICA': 'Logística',
    'ADMINISTRATIVO': 'Administrativo',
    'TAX': 'Impuestos/Tasas',
    'FINANCIAL': 'Financiero/Banco',
    'OPERATIVO': 'Operativo Varios',
    'DONACION': 'Donaciones',
    'SIEMBRA': 'Siembra',
    'PRESTAMO': 'Préstamo'
};

// El formulario de una cuenta por cobrar nueva (30 de septiembre de 2026): el cliente —uno
// que ya existe, o uno nuevo con su ficha completa— y el valor en pesos o en dólares.
const freshReceivableForm = (period) => ({
    clientId: '',
    isNewClient: false,
    newClient: emptyClientProfile(),
    currency: 'COP',
    collectionMode: '',
    amount: '',
    foreignAmount: '',
    exchangeRate: '',
    exchangeRateSource: null,
    exchangeRateDate: null,
    amountCop: '',
    amountCopEdited: false,
    period,
    dueDate: '',
    comments: ''
});

const FinancialDashboard = () => {
    const { currentUser } = useAuth();
    const queryClient = useQueryClient();

    // 1. React Hook Declarations (Inconditional - at the absolute top)
    const { selectedYear, setSelectedYear, filters, setFilters, activeTab, setActiveTab, linkedMonth } = useFinancialNavigation();
    const [search, setSearch] = useState(filters.q);
    usePageLabel(`Financiero · ${visibleFinancialTabs({ isAdmin: true, canFormalize: true }).flatMap(group => group.views).find(view => view.key === activeTab)?.label || 'Movimientos'}`);
    useEffect(() => { setSearch(filters.q); }, [filters.q]);
    useEffect(() => {
        if (search.trim() === filters.q) return undefined;
        const timer = setTimeout(() => setFilters(current => ({ ...current, q: search.trim() })), 250);
        return () => clearTimeout(timer);
    }, [search, filters.q, setFilters]);
    const searchPending = search.trim() !== filters.q;
    // Cartera y nómina no se clasifican por categoría: pasarles el filtro no los
    // cambiaría y haría creer que sí. Solo lo reciben los indicadores, las gráficas
    // y el libro de movimientos, que son los que leen la categoría del movimiento.
    const filterQuery = useMemo(() => {
        const params = new URLSearchParams({ year: String(selectedYear), scenario: filters.scenario });
        for (const key of ['month', 'type', 'q']) if (filters[key]) params.set(key, filters[key]);
        return params.toString();
    }, [selectedYear, filters]);
    const dashboardQuery = useMemo(() => (
        filters.category ? `${filterQuery}&category=${encodeURIComponent(filters.category)}` : filterQuery
    ), [filterQuery, filters.category]);
    // Pestaña y período viven en la URL, también al abrir otro enlace con Financiero ya montado.
    const [expandedClients, setExpandedClients] = useState({});
    // Filtros de Cuentas por cobrar (23 de octubre de 2026): a quién se le cobra y cuánto lleva esperando.
    const [receivableKind, setReceivableKind] = useState(null);
    const [receivableBucket, setReceivableBucket] = useState(null);
    // Nómina: los pagos de cada persona van plegados y se abren por elección (Rodny, 20 de octubre
    // de 2026: «voy a nómina y veo todo eso enredado. Así como los de cartera»).
    const [expandedPayrollPayments, setExpandedPayrollPayments] = useState({});
    const [payrollPeriods, setPayrollPeriods] = useState(null);
    // Lo que «Generar nómina» no pudo crear solo, por contrato, para decirlo en la fila de cada persona.
    const [payrollGenerationReview, setPayrollGenerationReview] = useState({ key: '', items: [] });
    const [payrollDeductions, setPayrollDeductions] = useState(null);
    const [payrollAdditions, setPayrollAdditions] = useState(null);
    // La conexión con el cliente real vive dentro del panel de cada uno (Rodny, 23 de
    // septiembre de 2026): una lista con un desplegable por fila era ilegible.
    // El aviso de arriba de la pantalla: lo que salió bien o mal de la última acción.
    const [noticeError, setNoticeError] = useState('');
    const [noticeSuccess, setNoticeSuccess] = useState('');
    const [savingReceivableId, setSavingReceivableId] = useState('');
    const [savingClientLinkId, setSavingClientLinkId] = useState('');
    const [clientLinkTargets, setClientLinkTargets] = useState({});
    const [paymentDebt, setPaymentDebt] = useState(null);
    // Saldar sin dinero (Rodny, 20 de octubre de 2026): acuerdo, canje, compensación, condonación.
    const [settlementDebt, setSettlementDebt] = useState(null);
    const [barterPaymentId, setBarterPaymentId] = useState(null);
    const [legacyOffsetId, setLegacyOffsetId] = useState(null);
    const [offsetPaymentId, setOffsetPaymentId] = useState(null);
    const [isSavingSettlement, setIsSavingSettlement] = useState(false);
    // Préstamos a terceros en Cartera (Rodny, 20 de octubre de 2026).
    const [isLoanDialogOpen, setIsLoanDialogOpen] = useState(false);
    const [isSavingLoan, setIsSavingLoan] = useState(false);
    // Corregir un abono sin revertirlo (Rodny, 20 de octubre de 2026).
    const [paymentToEdit, setPaymentToEdit] = useState(null);
    const [isEditingPayment, setIsEditingPayment] = useState(false);
    const [statementClient, setStatementClient] = useState(null);
    const [paymentForm, setPaymentForm] = useState({ amount: '', paidAt: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }), accountId: '', reference: '', notes: '' });
    const [isSavingPayment, setIsSavingPayment] = useState(false);
    // Emitir la cuenta de cobro: los conceptos son «el fee mensual más lo que hayan
    // pedido adicional», y el total del documento pasa a ser el de la obligación.
    const [debtToIssue, setDebtToIssue] = useState(null);
    const [issueForm, setIssueForm] = useState(null);
    const [isIssuing, setIsIssuing] = useState(false);
    // El mismo formulario emite una cuenta nueva o corrige una ya emitida.
    const [isCorrecting, setIsCorrecting] = useState(false);
    // «Ya la emití en Word» (Elisa, 13 de noviembre de 2026): número y fecha de una cuenta de cobro hecha fuera.
    const [externalDocumentDebt, setExternalDocumentDebt] = useState(null);
    const [isRecordingExternalDocument, setIsRecordingExternalDocument] = useState(false);
    const [downloadingDocumentId, setDownloadingDocumentId] = useState(null);
    const [documentPreview, setDocumentPreview] = useState(null);
    // Eliminar una obligación tecleada por error o de prueba: siempre con confirmación
    // que dice qué se pierde, nunca en un clic suelto.
    const [debtToDelete, setDebtToDelete] = useState(null);
    const [deleteReason, setDeleteReason] = useState('');
    const [isDeletingReceivable, setIsDeletingReceivable] = useState(false);
    // Revertir un abono mal registrado: siempre con motivo, nunca en un clic suelto.
    const [paymentToReverse, setPaymentToReverse] = useState(null);
    const [expandedReversals, setExpandedReversals] = useState({});
    const [editingAmountId, setEditingAmountId] = useState('');
    const [loanToCorrect, setLoanToCorrect] = useState(null);
    const [archiveDebt, setArchiveDebt] = useState(null);
    const [amountDraft, setAmountDraft] = useState('');
    const [reversalReason, setReversalReason] = useState('');
    const [isReversingPayment, setIsReversingPayment] = useState(false);
    const [isReceivableEditorOpen, setIsReceivableEditorOpen] = useState(false);
    const [receivableForm, setReceivableForm] = useState(() => freshReceivableForm(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }).slice(0, 7) + '-01'));
    const [isSavingReceivable, setIsSavingReceivable] = useState(false);
    // Borrador de emitir, corregir y nueva cuenta por cobrar (Rodny, 30 de septiembre de
    // 2026). Se guarda mientras se escribe y solo se limpia cuando el servidor confirma.
    const draftStorage = typeof window !== 'undefined' ? window.localStorage : null;
    const draftUserId = currentUser?.id;
    const issueBaselineRef = useRef(null);
    const receivableBaselineRef = useRef(null);
    const [restoredIssueDraft, setRestoredIssueDraft] = useState(null);
    const [restoredReceivableDraft, setRestoredReceivableDraft] = useState(null);
    const issueDraftSlot = debtToIssue ? receivableDraftSlot(isCorrecting ? 'correct' : 'issue', debtToIssue.id) : null;
    useEffect(() => {
        if (!issueForm || !issueDraftSlot || !issueBaselineRef.current) return;
        saveReceivableDraft(draftStorage, draftUserId, issueDraftSlot, {
            form: issueForm, baseline: issueBaselineRef.current, fingerprint: receivableDraftFingerprint(debtToIssue)
        });
    }, [issueForm, issueDraftSlot, debtToIssue, draftStorage, draftUserId]);
    useEffect(() => {
        if (!isReceivableEditorOpen || !receivableBaselineRef.current) return;
        saveReceivableDraft(draftStorage, draftUserId, 'new', { form: receivableForm, baseline: receivableBaselineRef.current });
    }, [receivableForm, isReceivableEditorOpen, draftStorage, draftUserId]);
    const payrollMonth = Number(filters.month) || new Date().getMonth() + 1;
    const [isGeneratingPayroll, setIsGeneratingPayroll] = useState(false);
    const [isPayrollGenerationConfirmOpen, setIsPayrollGenerationConfirmOpen] = useState(false);
    const [savingPayrollTransactionId, setSavingPayrollTransactionId] = useState('');
    const [payrollPayment, setPayrollPayment] = useState(null);
    const [isPayrollContractEditorOpen, setIsPayrollContractEditorOpen] = useState(false);
    const [editingPayrollContract, setEditingPayrollContract] = useState(null);
    const [payrollContractForm, setPayrollContractForm] = useState(() => emptyPayrollContractForm(2026));
    const [isSavingPayrollContract, setIsSavingPayrollContract] = useState(false);
    const canAccessFinancials = hasFinancialPermission(currentUser, 'read');
    const canWriteFinancials = hasFinancialPermission(currentUser, 'write');
    const canApproveFinancials = hasFinancialPermission(currentUser, 'approve');
    const isAdminUser = String(currentUser?.role || '').toUpperCase() === 'ADMIN';
    // Gestiones de cobro de cada cliente, en su tarjeta de Cuentas por cobrar (28 de octubre de 2026).
    const collectionActivities = useCollectionActivities(!!currentUser && canAccessFinancials && activeTab === 'receivables');
    // Quien no administra y llega con el enlace de la revisión del mes ve Movimientos, no una pestaña vacía.
    useEffect(() => { if (activeTab === 'profitability' && currentUser && !isAdminUser) setActiveTab('records'); }, [activeTab, currentUser, isAdminUser]);
    // La formalización de proyectos la ven Dirección y Administrativa y contable (29 de octubre de 2026); lo decide el servidor.
    const { data: formalizationAccess, isFetched: formalizationAccessChecked } = useQuery({
        queryKey: ['financial-formalization-access'],
        enabled: !!(currentUser && canAccessFinancials),
        staleTime: 5 * 60_000,
        queryFn: async () => (await axios.get(`${getApiBaseUrl()}/api/financials/formalizations/access`, { headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` } })).data
    });
    const canFormalize = formalizationAccess?.canManage === true;
    useEffect(() => { if (activeTab === 'formalizations' && formalizationAccessChecked && !canFormalize) setActiveTab('receivables'); }, [activeTab, formalizationAccessChecked, canFormalize]);

    // Fetch analytical aggregation from protected backend endpoint
    const { data, isLoading, isFetching, error, refetch } = useQuery({
        queryKey: ['financials-dashboard-data', dashboardQuery],
        queryFn: async () => {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const url = `${baseUrl}/api/financials/dashboard?${dashboardQuery}`;
            const res = await axios.get(url, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            return res.data;
        },
        enabled: !!(currentUser && canAccessFinancials) // Dynamic safeguard to prevent 401s
    });

    const { data: receivablesLedger, isLoading: isReceivablesLedgerLoading, error: receivablesError, refetch: refetchReceivables } = useQuery({
        queryKey: ['financials-receivables-ledger', filterQuery],
        queryFn: async () => {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const res = await axios.get(`${baseUrl}/api/financials/receivables-ledger?${filterQuery}`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            return res.data;
        },
        enabled: !!(currentUser && canAccessFinancials && activeTab === 'receivables')
    });

    const { data: financialAccounts } = useQuery({
        queryKey: ['financial-accounts'],
        queryFn: async () => {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const res = await axios.get(`${baseUrl}/api/financials/accounts`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            return res.data;
        },
        enabled: !!(currentUser && canAccessFinancials && ['receivables', 'payables', 'payroll'].includes(activeTab))
    });

    const { data: payrollPartyChoices } = useQuery({ queryKey: ['financial-party-choices'], enabled: isPayrollContractEditorOpen, queryFn: async () => (await axios.get(`${getApiBaseUrl()}/api/financials/third-parties`, { headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` }, params: { selection: true } })).data });
    const { data: payrollLedger, isLoading: isPayrollLedgerLoading } = useQuery({
        queryKey: ['financials-payroll-ledger', filterQuery],
        queryFn: async () => {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const res = await axios.get(`${baseUrl}/api/financials/payroll-ledger?${filterQuery}`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            return res.data;
        },
        enabled: !!(currentUser && canAccessFinancials && activeTab === 'payroll')
    });

    const { data: clientReconciliation, isLoading: isClientReconciliationLoading } = useQuery({
        queryKey: ['financials-client-reconciliation', filterQuery],
        queryFn: async () => {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const res = await axios.get(`${baseUrl}/api/financials/client-reconciliation?${filterQuery}`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            return res.data;
        },
        enabled: !!(currentUser && canAccessFinancials && ['parties', 'receivables'].includes(activeTab))
    });
    // Los archivados vienen incluidos y se marcan: una cuenta por cobrar puede
    // apuntar a un cliente que ya no está activo y sigue debiendo.
    const clientTargetChoices = useMemo(() => clientOptions(clientReconciliation?.targets), [clientReconciliation?.targets]);

    const toggleClientExpand = (clientId) => {
        setExpandedClients(prev => ({
            ...prev,
            [clientId]: !prev[clientId]
        }));
    };

    const handleReceivableUpdate = async (debt, patch) => {
        if (!debt?.id) return false;
        setSavingReceivableId(debt.id);
        setNoticeError('');
        setNoticeSuccess('');

        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            await axios.patch(`${baseUrl}/api/financials/receivables/${debt.id}`, patch, {
                headers: { Authorization: `Bearer ${token}` }
            });
            await invalidateFinancialQueries(queryClient);
            setNoticeSuccess('Cartera actualizada.');
            return true;
        } catch (error) {
            console.error('Error updating financial receivable:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || 'No fue posible guardar el cambio de cartera.');
            return false;
        } finally {
            setSavingReceivableId('');
        }
    };

    // Archivar o desarchivar del cobro (11 de noviembre de 2026). El éxito se dice con la respuesta del servidor.
    const handleReceivableArchive = async (debt, { archived, reason }) => {
        if (!debt?.id) return false;
        setSavingReceivableId(debt.id);
        setNoticeError('');
        setNoticeSuccess('');
        try {
            const { data } = await axios.post(`${getApiBaseUrl()}/api/financials/receivables/${debt.id}/collection-archive`, { archived, reason }, {
                headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` }
            });
            await invalidateFinancialQueries(queryClient);
            setNoticeSuccess(data?.message || (archived ? 'Cuenta archivada.' : 'Cuenta desarchivada.'));
            return true;
        } catch (error) {
            console.error('Error archiving financial receivable:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || 'No fue posible archivar la cuenta.');
            return false;
        } finally {
            setSavingReceivableId('');
        }
    };

    const startAmountEdit = (debt) => {
        // Un préstamo y su egreso cambian juntos: valor, fecha y cuenta en un solo cuadro.
        if (isLoanReceivable(debt)) { setNoticeError(''); setLoanToCorrect(debt); return; }
        setEditingAmountId(debt.id);
        setAmountDraft(String(debt.amount ?? ''));
    };

    const saveAmountEdit = async (debt) => {
        const saved = await handleReceivableUpdate(debt, { amount: Number(amountDraft) });
        if (saved) setEditingAmountId('');
    };

    const openReceivablePayment = (debt) => {
        setNoticeError('');
        setPaymentDebt(debt);
        setPaymentForm({
            source: 'NEW',
            category: '',
            requestId: crypto.randomUUID(),
            amount: String(debt.outstanding || ''),
            paidAt: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }),
            accountId: '',
            reference: '',
            notes: '',
            settlesInFull: false,
            retentions: {}
        });
    };

    const handleReceivablePayment = async (event) => {
        event.preventDefault();
        if (!paymentDebt?.id || isSavingPayment || !canWriteFinancials) return;

        setIsSavingPayment(true);
        setNoticeError('');
        setNoticeSuccess('');
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const { file, retentions: retentionDraft, ...paymentPayload } = paymentForm;
            // Las retenciones del cliente viajan con el pago y el servidor las registra en la misma
            // transacción (Elisa, 22 de octubre de 2026).
            const retentions = Object.entries(retentionDraft || {})
                .map(([type, amount]) => ({ type, amount: Number(amount) }))
                .filter((item) => Number.isFinite(item.amount) && item.amount > 0);
            const { data: result } = await axios.post(`${baseUrl}/api/financials/receivables/${paymentDebt.id}/payments`, {
                ...paymentPayload,
                amount: Number(paymentForm.amount),
                ...(retentions.length ? { retentions } : {})
            }, { headers: { Authorization: `Bearer ${token}` } });
            // El comprobante va al ingreso que el servidor acaba de confirmar (Elisa, 5 de octubre de
            // 2026). Si falla, el pago ya quedó guardado: se dice y se sube desde el abono en Cartera.
            // El servidor dice qué quedó registrado: un pago de cartera o el reintegro de un préstamo.
            let message = result?.message || 'Pago de cartera registrado.';
            if (file) {
                try {
                    await uploadRecordDocument(result?.financialRecord?.id, file);
                    message = 'Pago de cartera registrado con su comprobante.';
                } catch (uploadError) {
                    console.error('Error uploading receivable payment document:', uploadError.response?.data || uploadError);
                    message = 'Pago registrado, pero el comprobante no se subió. Súbelo desde el abono.';
                }
            }
            await invalidateFinancialQueries(queryClient);
            setPaymentDebt(null);
            setNoticeSuccess(message);
        } catch (error) {
            console.error('Error registering receivable payment:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || 'No fue posible registrar el pago de cartera.');
        } finally {
            setIsSavingPayment(false);
        }
    };

    const handleCreateLoan = async (payload, onCommitted) => {
        if (isSavingLoan || !canWriteFinancials) return;
        setIsSavingLoan(true);
        setNoticeError('');
        setNoticeSuccess('');
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const { file, ...loanPayload } = payload;
            const { data: result } = await axios.post(`${baseUrl}/api/financials/loans`, loanPayload, { headers: { Authorization: `Bearer ${token}` } });
            onCommitted?.();
            // El comprobante de la transferencia va al egreso del préstamo. Si falla, el préstamo ya quedó: se dice y
            // se sube desde su tarjeta en Cartera.
            let message = result?.message || 'Préstamo registrado en Cuentas por cobrar.';
            if (file) {
                try {
                    await uploadRecordDocument(result?.financialRecord?.id || result?.receivable?.loanRecordId, file);
                    message = 'Préstamo registrado con el comprobante de la transferencia.';
                } catch (uploadError) {
                    console.error('Error uploading loan document:', uploadError.response?.data || uploadError);
                    message = 'Préstamo registrado, pero el comprobante no se subió. Súbelo desde su tarjeta en Cartera.';
                }
            }
            await invalidateFinancialQueries(queryClient);
            setIsLoanDialogOpen(false);
            setNoticeSuccess(message);
        } catch (error) {
            console.error('Error creating loan:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || 'No fue posible registrar el préstamo.');
        } finally {
            setIsSavingLoan(false);
        }
    };

    const handleEditPayment = async (payload) => {
        const payment = paymentToEdit?.payment;
        if (!payment?.id || isEditingPayment || !canWriteFinancials) return;
        setIsEditingPayment(true);
        setNoticeError('');
        setNoticeSuccess('');
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const { data: result } = await axios.patch(`${baseUrl}/api/financials/receivable-payments/${payment.id}`, payload, { headers: { Authorization: `Bearer ${token}` } });
            await invalidateFinancialQueries(queryClient);
            setPaymentToEdit(null);
            setNoticeSuccess(result?.message || 'Abono corregido.');
        } catch (error) {
            console.error('Error editing receivable payment:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || 'No fue posible corregir el abono.');
        } finally {
            setIsEditingPayment(false);
        }
    };

    const handleExternalDocument = async (payload) => {
        const debt = externalDocumentDebt;
        if (!debt?.id || isRecordingExternalDocument || !canWriteFinancials) return;
        setIsRecordingExternalDocument(true);
        setNoticeError('');
        setNoticeSuccess('');
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const { data: result } = await axios.post(`${baseUrl}/api/financials/receivables/${debt.id}/external-document`, payload, { headers: { Authorization: `Bearer ${token}` } });
            await invalidateFinancialQueries(queryClient);
            setExternalDocumentDebt(null);
            setNoticeSuccess(result?.message || 'Cuenta de cobro anotada.');
        } catch (error) {
            console.error('Error recording external receivable document:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || 'No fue posible anotar la cuenta de cobro.');
        } finally {
            setIsRecordingExternalDocument(false);
        }
    };

    const openReceivableSettlement = (debt) => {
        setNoticeError('');
        setSettlementDebt(debt);
    };

    const handleReceivableSettlement = async (payload, onCommitted) => {
        if (!settlementDebt?.id || isSavingSettlement || !canWriteFinancials) return;
        setIsSavingSettlement(true);
        setNoticeError('');
        setNoticeSuccess('');
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const { data: result } = await axios.post(`${baseUrl}/api/financials/receivables/${settlementDebt.id}/settlements`, payload, { headers: { Authorization: `Bearer ${token}` } });
            onCommitted?.();
            await invalidateFinancialQueries(queryClient);
            setSettlementDebt(null);
            setNoticeSuccess(result?.message || 'Ajuste registrado. No se creó ningún ingreso.');
        } catch (error) {
            console.error('Error settling receivable:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || 'No fue posible saldar la cuenta por cobrar.');
        } finally {
            setIsSavingSettlement(false);
        }
    };

    // Abre el formulario con lo que se había escrito si hay borrador de esa misma versión de
    // la cuenta; si no, con los valores de partida, que también son la vara para saber si
    // algo cambió.
    const startIssueForm = (mode, debt, fresh) => {
        issueBaselineRef.current = fresh;
        const draft = readReceivableDraft(draftStorage, draftUserId, receivableDraftSlot(mode, debt.id), { fingerprint: receivableDraftFingerprint(debt) });
        setIssueForm(draft ? draft.form : fresh);
        setRestoredIssueDraft(draft ? draft.savedAt : null);
    };
    const discardIssueDraft = () => {
        if (issueDraftSlot) clearReceivableDraft(draftStorage, draftUserId, issueDraftSlot);
        setIssueForm(issueBaselineRef.current);
        setRestoredIssueDraft(null);
    };
    const openNewReceivable = () => {
        setNoticeError('');
        setRateStatus({ loading: false, error: '' });
        setNewClientErrors({});
        const fresh = freshReceivableForm(`${selectedYear}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`);
        receivableBaselineRef.current = fresh;
        const draft = readReceivableDraft(draftStorage, draftUserId, 'new');
        setReceivableForm(draft ? draft.form : fresh);
        setRestoredReceivableDraft(draft ? draft.savedAt : null);
        setIsReceivableEditorOpen(true);
    };
    const discardReceivableDraft = () => {
        clearReceivableDraft(draftStorage, draftUserId, 'new');
        setNewClientErrors({});
        setReceivableForm(receivableBaselineRef.current);
        setRestoredReceivableDraft(null);
    };

    // Corregir una cuenta ya emitida (Rodny, 30 de septiembre de 2026): el mismo formulario,
    // precargado con lo que dice el documento. Conserva el número y rehace el PDF.
    const openCorrectDialog = (debt) => {
        setNoticeError('');
        setRateStatus({ loading: false, error: '' });
        setIsCorrecting(true);
        setDebtToIssue(debt);
        startIssueForm('correct', debt, {
            // Un concepto viejo en texto plano abre con sus guiones ya convertidos en viñetas.
            concept: receivableConceptToHtml(debt.concept || RECEIVABLE_CONCEPT_DEFAULT),
            servicePeriod: debt.servicePeriod || '',
            issuedAt: debt.issuedAt ? String(debt.issuedAt).slice(0, 10) : new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }),
            items: debt.items?.length
                ? debt.items.map((item) => ({ description: item.description || '', amount: String(item.amount ?? '') }))
                : [{ description: '', amount: String(debt.amount || '') }],
            // El descuento que ya tenía el documento (Elisa, 30 de noviembre de 2026).
            discount: debt.documentDiscount
                ? { open: true, label: debt.documentDiscount.label || '', amount: String(debt.documentDiscount.amount ?? '') }
                : { open: false, label: '', amount: '' },
            reason: '',
            client: { legalName: '', documentType: '', documentNumber: '' },
            ...issueMoneyFrom(debt)
        });
    };

    // Moneda del documento (Rodny, 30 de septiembre de 2026). En dólares la cartera sigue en
    // pesos: el total por la TRM, o el valor en pesos que se escriba a mano. Si el valor
    // guardado no es exactamente el de la TRM, alguien lo ajustó a lo que entró: se respeta.
    const issueMoneyFrom = (debt) => {
        const currency = debt?.currency === 'USD' ? 'USD' : 'COP';
        if (currency !== 'USD') {
            return { currency, exchangeRate: '', exchangeRateSource: null, exchangeRateDate: null, amountCop: '', amountCopEdited: false };
        }
        const computed = pesosFromRate(debt.documentTotal, debt.exchangeRate);
        return {
            currency,
            exchangeRate: debt.exchangeRate ? String(debt.exchangeRate) : '',
            exchangeRateSource: debt.exchangeRateSource || null,
            exchangeRateDate: debt.exchangeRateDate || null,
            amountCop: String(debt.amount ?? ''),
            amountCopEdited: computed === null || Math.abs(computed - Number(debt.amount)) > 0.005
        };
    };

    const [rateStatus, setRateStatus] = useState({ loading: false, error: '' });
    // La TRM oficial para el formulario que la pida: la emisión (`setIssueForm`) o la
    // cuenta por cobrar nueva (`setReceivableForm`). Misma fuente que Cotizaciones.
    const loadOfficialRateInto = async (setForm) => {
        setRateStatus({ loading: true, error: '' });
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const { data } = await axios.get(`${baseUrl}/api/financials/exchange-rate`, { headers: { Authorization: `Bearer ${token}` } });
            setForm((current) => (current ? {
                ...current,
                exchangeRate: String(data.rate),
                exchangeRateSource: data.source || 'SUPERFINANCIERA_TRM',
                exchangeRateDate: data.validFrom ? String(data.validFrom).slice(0, 10) : null
            } : current));
            setRateStatus({ loading: false, error: '' });
        } catch (error) {
            console.error('Error loading the official exchange rate:', error.response?.data || error);
            setRateStatus({ loading: false, error: error.response?.data?.message || 'No fue posible consultar la TRM oficial. Puedes escribir la TRM a mano.' });
        }
    };
    const loadOfficialRate = () => loadOfficialRateInto(setIssueForm);

    const setIssueCurrency = (currency) => {
        setIssueForm((current) => {
            if (!current || current.currency === currency) return current;
            // El valor precargado es el de la obligación en pesos: en otra moneda sería otra
            // cifra. Si nadie lo ha tocado, se vacía para escribirlo en la moneda elegida.
            const prefilled = [debtToIssue?.outstanding, debtToIssue?.amount].map((value) => String(value ?? ''));
            const untouched = current.items.length === 1 && prefilled.includes(String(current.items[0].amount));
            return {
                ...current,
                currency,
                items: untouched ? [{ ...current.items[0], amount: '' }] : current.items,
                amountCop: '',
                amountCopEdited: false
            };
        });
        if (currency === 'USD' && !issueForm?.exchangeRate) loadOfficialRate();
    };

    const openIssueDialog = (debt) => {
        setNoticeError('');
        setRateStatus({ loading: false, error: '' });
        setIsCorrecting(false);
        setDebtToIssue(debt);
        startIssueForm('issue', debt, {
            concept: receivableConceptToHtml(RECEIVABLE_CONCEPT_DEFAULT),
            servicePeriod: '',
            issuedAt: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }),
            // Arranca con el valor causado como un único concepto: lo normal es el fee,
            // y añadir líneas es la excepción de un mes con adicionales.
            // Una cuenta registrada en dólares arranca en dólares, con su valor y su TRM.
            items: [{ description: '', amount: String((debt.currency === 'USD' ? debt.foreignAmount : (debt.outstanding || debt.amount)) || '') }],
            discount: { open: false, label: '', amount: '' },
            // Quién es el deudor en el documento. Solo se pide cuando su ficha todavía
            // no lo tiene, y al emitir queda guardado ahí: se escribe una sola vez.
            client: {
                legalName: debt.clientLegalName || '',
                documentType: debt.clientDocumentType || '',
                documentNumber: debt.clientDocumentNumber || ''
            },
            ...issueMoneyFrom(debt.currency === 'USD' ? debt : null)
        });
    };

    const setIssueItem = (index, patch) => setIssueForm((current) => ({
        ...current,
        items: current.items.map((item, position) => (position === index ? { ...item, ...patch } : item))
    }));

    const setIssueClient = (patch) => setIssueForm((current) => ({ ...current, client: { ...current.client, ...patch } }));

    const issueSubtotal = (issueForm?.items || []).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    // Un descuento debajo de los conceptos, como la comisión de Mio (Elisa, 30 de noviembre de 2026): cada concepto
    // conserva su valor y lo que se cobra es la suma menos el descuento.
    const issueDiscount = issueForm?.discount?.open ? Math.max(Number(issueForm.discount.amount) || 0, 0) : 0;
    const issueTotal = Math.round((issueSubtotal - issueDiscount) * 100) / 100;
    const issueDiscountPayload = () => (issueDiscount > 0
        ? { label: String(issueForm.discount.label || '').trim() || RECEIVABLE_DISCOUNT_LABEL_DEFAULT, amount: issueDiscount }
        : null);
    const setIssueDiscount = (patch) => setIssueForm((current) => ({ ...current, discount: { label: '', amount: '', ...current.discount, open: true, ...patch } }));
    const issueIsUsd = issueForm?.currency === 'USD';
    // Lo que la obligación valdrá en cartera: en pesos es el total; en dólares, el total por
    // la TRM salvo que se haya escrito a mano el valor que de verdad entró.
    const issueCopValue = !issueIsUsd
        ? issueTotal
        : (issueForm?.amountCopEdited ? Number(issueForm.amountCop) || null : pesosFromRate(issueTotal, issueForm?.exchangeRate));
    const issueMoneyReady = !issueIsUsd || (Number(issueForm?.exchangeRate) > 0 && Number(issueCopValue) > 0);
    const issueMoneyPayload = () => (issueIsUsd ? {
        currency: 'USD',
        exchangeRate: Number(issueForm.exchangeRate),
        exchangeRateSource: issueForm.exchangeRateSource || 'MANUAL',
        exchangeRateDate: issueForm.exchangeRateDate || null,
        amountCop: issueCopValue
    } : { currency: 'COP' });
    // La ficha ya identificada no se vuelve a preguntar ni se puede reescribir desde
    // aquí: una cuenta de cobro no cambia la identidad de un tercero por el camino.
    const issueNeedsIdentity = !isCorrecting && !!debtToIssue && !hasPartyIdentity({
        legalName: debtToIssue.clientLegalName,
        documentType: debtToIssue.clientDocumentType,
        documentNumber: debtToIssue.clientDocumentNumber
    });
    // Opcional desde el 30 de septiembre de 2026: lo único que frena es un documento a
    // medias (tipo sin número o al revés), que no se guarda.
    // Un documento a medias no va y no frena la emisión (Rodny tuvo que escribir «00000»
    // para poder emitir). Solo un documento completo pero mal escrito se avisa, junto al
    // campo, nunca apagando el botón sin decir por qué.
    const issueClientPayload = issueForm?.client ? dropIncompleteDocument(issueForm.client) : undefined;
    const issueIdentityCheck = issueNeedsIdentity ? normalizePartialPartyIdentity(issueClientPayload) : { valid: true };
    const issueIdentityReady = issueIdentityCheck.valid;
    const issueIdentityError = issueIdentityCheck.valid ? '' : Object.values(issueIdentityCheck.errors)[0];

    const handleIssueReceivable = async (event) => {
        event.preventDefault();
        if (!debtToIssue?.id || isIssuing || !canWriteFinancials) return;
        setIsIssuing(true);
        setNoticeError('');
        setNoticeSuccess('');
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            if (isCorrecting) {
                const { data: result } = await axios.put(`${baseUrl}/api/financials/receivables/${debtToIssue.id}/document`, {
                    concept: issueForm.concept,
                    servicePeriod: issueForm.servicePeriod,
                    issuedAt: issueForm.issuedAt,
                    reason: issueForm.reason,
                    items: issueForm.items.map((item) => ({ description: item.description, amount: Number(item.amount) })),
                    discount: issueDiscountPayload(),
                    ...issueMoneyPayload()
                }, { headers: { Authorization: `Bearer ${token}` } });
                clearReceivableDraft(draftStorage, draftUserId, issueDraftSlot);
                await invalidateFinancialQueries(queryClient);
                setDebtToIssue(null);
                setIssueForm(null);
                setIsCorrecting(false);
                setNoticeSuccess(result?.message || 'Cuenta de cobro corregida.');
                return;
            }
            const { data: result } = await axios.post(`${baseUrl}/api/financials/receivables/${debtToIssue.id}/issue`, {
                concept: issueForm.concept,
                servicePeriod: issueForm.servicePeriod,
                issuedAt: issueForm.issuedAt,
                items: issueForm.items.map((item) => ({ description: item.description, amount: Number(item.amount) })),
                    discount: issueDiscountPayload(),
                ...issueMoneyPayload(),
                // Solo se manda si la ficha no lo tenía; el servidor tampoco la
                // reescribe cuando ya está identificada.
                client: issueNeedsIdentity ? issueClientPayload : undefined
            }, { headers: { Authorization: `Bearer ${token}` } });
            clearReceivableDraft(draftStorage, draftUserId, issueDraftSlot);
            await invalidateFinancialQueries(queryClient);
            setDebtToIssue(null);
            setIssueForm(null);
            setNoticeSuccess(result?.message || 'Cuenta de cobro emitida.');
        } catch (error) {
            console.error(isCorrecting ? 'Error correcting receivable document:' : 'Error issuing receivable document:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || (isCorrecting ? 'No fue posible corregir la cuenta de cobro.' : 'No fue posible emitir la cuenta de cobro.'));
        } finally {
            setIsIssuing(false);
        }
    };

    const downloadBlobUrl = (objectUrl, name) => {
        const anchor = window.document.createElement('a');
        anchor.href = objectUrl;
        anchor.download = name;
        window.document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
    };

    const closeDocumentPreview = () => setDocumentPreview((current) => {
        if (current) URL.revokeObjectURL(current.url);
        return null;
    });

    // El PDF llega por la API autenticada, nunca por una URL del bucket, y se ve **en la
    // misma ventana** con el visor de la plataforma (Rodny, 23 de septiembre de 2026),
    // el mismo que usan los soportes de un movimiento.
    const openReceivableDocument = async (debt, { download = false } = {}) => {
        if (!debt?.id || downloadingDocumentId) return;
        setDownloadingDocumentId(debt.id);
        setNoticeError('');
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const response = await axios.get(`${baseUrl}/api/financials/receivables/${debt.id}/document`, {
                headers: { Authorization: `Bearer ${token}` },
                responseType: 'blob'
            });
            const blob = response.data instanceof Blob ? response.data : new Blob([response.data], { type: 'application/pdf' });
            const objectUrl = URL.createObjectURL(blob);
            // «Cuenta de Cobro No. 0396 - Fundación Grit - Septiembre 2026»: el mismo nombre
            // que le pone el servidor (Rodny, 30 de septiembre de 2026).
            const name = receivableDocumentFilename({ number: debt.number, clientName: debt.clientName, period: debt.period });
            if (download) {
                downloadBlobUrl(objectUrl, name);
                // El navegador ya tiene los bytes; soltar la referencia evita retener el
                // PDF en memoria durante toda la sesión.
                setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
                return;
            }
            // El visor recibe los bytes, no la URL: la Content-Security-Policy de la
            // página no le deja buscar un `blob:`.
            const data = await blob.arrayBuffer();
            closeDocumentPreview();
            setDocumentPreview({ file: { id: debt.id, name, mimeType: 'application/pdf', size: blob.size }, url: objectUrl, data });
        } catch (error) {
            console.error('Error opening receivable document:', error.response?.data || error);
            setNoticeError('No fue posible abrir la cuenta de cobro.');
        } finally {
            setDownloadingDocumentId(null);
        }
    };

    // El estado de cuenta en PDF (Rodny, 20 de octubre de 2026): el mismo visor y la misma
    // descarga que la cuenta de cobro, a la fecha de corte elegida.
    const openClientStatementDocument = async (client, { cutoff, download = false } = {}) => {
        if (!client?.id || downloadingDocumentId) return;
        setDownloadingDocumentId(`statement:${client.id}`);
        setNoticeError('');
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const response = await axios.get(`${baseUrl}/api/financials/clients/${encodeURIComponent(client.id)}/statement/document`, {
                params: cutoff ? { cutoff } : {},
                headers: { Authorization: `Bearer ${token}` },
                responseType: 'blob'
            });
            const blob = response.data instanceof Blob ? response.data : new Blob([response.data], { type: 'application/pdf' });
            const objectUrl = URL.createObjectURL(blob);
            const disposition = String(response.headers?.['content-disposition'] || '');
            const match = /filename\*=UTF-8''([^;]+)|filename="([^"]+)"/i.exec(disposition);
            const name = match ? decodeURIComponent(match[1] || match[2]) : `Estado de cuenta - ${client.name || 'Cliente'}.pdf`;
            if (download) {
                downloadBlobUrl(objectUrl, name);
                setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
                return;
            }
            const data = await blob.arrayBuffer();
            closeDocumentPreview();
            setDocumentPreview({ file: { id: `statement:${client.id}:${cutoff || ''}`, name, mimeType: 'application/pdf', size: blob.size }, url: objectUrl, data });
        } catch (error) {
            console.error('Error opening client statement document:', error.response?.data || error);
            setNoticeError('No fue posible generar el estado de cuenta.');
        } finally {
            setDownloadingDocumentId(null);
        }
    };

    const handleDeleteReceivable = async () => {
        if (!debtToDelete?.id || isDeletingReceivable || !canWriteFinancials) return;
        setIsDeletingReceivable(true);
        setNoticeError('');
        setNoticeSuccess('');
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const { data: result } = await axios.delete(`${baseUrl}/api/financials/receivables/${debtToDelete.id}`, {
                headers: { Authorization: `Bearer ${token}` },
                data: { reason: deleteReason.trim() || undefined }
            });
            await invalidateFinancialQueries(queryClient);
            setDebtToDelete(null);
            setDeleteReason('');
            setNoticeSuccess(result?.message || 'Cuenta por cobrar eliminada.');
        } catch (error) {
            console.error('Error deleting receivable:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || 'No fue posible eliminar la cuenta por cobrar.');
        } finally {
            setIsDeletingReceivable(false);
        }
    };

    const openPaymentReversal = (debt, payment) => {
        setNoticeError('');
        setReversalReason('');
        setPaymentToReverse({ debt, payment });
    };

    const handleReversePayment = async (event) => {
        event.preventDefault();
        const payment = paymentToReverse?.payment;
        if (!payment?.id || isReversingPayment || !canWriteFinancials || !reversalReason.trim()) return;

        setIsReversingPayment(true);
        setNoticeError('');
        setNoticeSuccess('');
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const { data: result } = await axios.post(`${baseUrl}/api/financials/receivable-payments/${payment.id}/reverse`, {
                reason: reversalReason.trim()
            }, { headers: { Authorization: `Bearer ${token}` } });
            await invalidateFinancialQueries(queryClient);
            setPaymentToReverse(null);
            setReversalReason('');
            setNoticeSuccess(result?.message || 'Abono revertido.');
        } catch (error) {
            console.error('Error reversing receivable payment:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || 'No fue posible revertir el abono.');
        } finally {
            setIsReversingPayment(false);
        }
    };

    // Moneda de la cuenta nueva (30 de septiembre de 2026). En dólares se escribe el valor
    // en dólares y la cartera guarda su valor en pesos: por la TRM, o el escrito a mano.
    const receivableIsUsd = receivableForm.currency === 'USD';
    const receivableCopValue = receivableIsUsd
        ? (receivableForm.amountCopEdited ? Number(receivableForm.amountCop) || null : pesosFromRate(receivableForm.foreignAmount, receivableForm.exchangeRate))
        : Number(receivableForm.amount) || null;
    const [newClientErrors, setNewClientErrors] = useState({});
    const setReceivableCurrency = (currency) => {
        setReceivableForm((current) => (current.currency === currency ? current : { ...current, currency, amountCop: '', amountCopEdited: false }));
        if (currency === 'USD' && !receivableForm.exchangeRate) loadOfficialRateInto(setReceivableForm);
    };

    const handleCreateReceivable = async (event) => {
        event.preventDefault();
        setNoticeError('');
        setNoticeSuccess('');
        // La ficha del cliente nuevo se revisa antes de enviar, con la regla del servidor.
        if (receivableForm.isNewClient) {
            const check = normalizeClientProfile(receivableForm.newClient, { requireName: true });
            if (!check.valid) { setNewClientErrors(check.errors); return; }
        }
        setIsSavingReceivable(true);
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            await axios.post(`${baseUrl}/api/financials/receivables`, {
                clientId: receivableForm.isNewClient ? '' : receivableForm.clientId,
                period: receivableForm.period,
                dueDate: receivableForm.dueDate || null,
                comments: receivableForm.comments,
                currency: receivableForm.currency,
                collectionMode: receivableForm.collectionMode || null,
                ...(receivableIsUsd ? {
                    foreignAmount: Number(receivableForm.foreignAmount),
                    exchangeRate: Number(receivableForm.exchangeRate),
                    exchangeRateSource: receivableForm.exchangeRateSource || 'MANUAL',
                    exchangeRateDate: receivableForm.exchangeRateDate || null,
                    amountCop: receivableCopValue
                } : { amount: Number(receivableForm.amount) }),
                // El servidor crea la ficha completa en la misma transacción que el cobro.
                client: receivableForm.isNewClient ? receivableForm.newClient : undefined
            }, { headers: { Authorization: `Bearer ${token}` } });
            clearReceivableDraft(draftStorage, draftUserId, 'new');
            await invalidateFinancialQueries(queryClient);
            // La ficha nueva también existe fuera de financiero.
            if (receivableForm.isNewClient) {
                await Promise.all(['clients-list', 'clientsDropdown', 'clientsHealth', 'dashboard-assignment-clients', 'financial-record-clients']
                    .map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
            }
            setIsReceivableEditorOpen(false);
            setNoticeSuccess(receivableForm.isNewClient ? 'Cliente y cuenta por cobrar creados.' : 'Cuenta por cobrar registrada.');
        } catch (error) {
            console.error('Error creating receivable:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || 'No fue posible registrar la cuenta por cobrar.');
        } finally {
            setIsSavingReceivable(false);
        }
    };

    const openPayrollContractEditor = (contract = null) => {
        setNoticeError('');
        setEditingPayrollContract(contract);
        setPayrollContractForm(contract ? {
            name: contract.name || '',
            position: contract.position || '',
            baseSalary: String(contract.baseSalary || 0),
            socialSecurity: String(contract.socialSecurity || 0),
            monthlyTotal: String(contract.monthlyTotal || 0),
            startDate: contract.startDate ? String(contract.startDate).slice(0, 10) : `${selectedYear}-01-01`,
            endDate: contract.endDate ? String(contract.endDate).slice(0, 10) : ''
        } : emptyPayrollContractForm(selectedYear));
        setIsPayrollContractEditorOpen(true);
    };

    const handleSavePayrollContract = async (event) => {
        event.preventDefault();
        setIsSavingPayrollContract(true);
        setNoticeError('');
        setNoticeSuccess('');
        const payload = {
            ...payrollContractForm,
            baseSalary: Number(payrollContractForm.baseSalary),
            socialSecurity: Number(payrollContractForm.socialSecurity),
            monthlyTotal: Number(payrollContractForm.baseSalary) + Number(payrollContractForm.socialSecurity),
            endDate: payrollContractForm.endDate || null
        };
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            if (editingPayrollContract) {
                await axios.patch(`${baseUrl}/api/financials/payroll-contracts/${editingPayrollContract.id}`, payload, { headers: { Authorization: `Bearer ${token}` } });
            } else {
                await axios.post(`${baseUrl}/api/financials/payroll-contracts`, payload, { headers: { Authorization: `Bearer ${token}` } });
            }
            await invalidatePayroll();
            setIsPayrollContractEditorOpen(false);
            setNoticeSuccess(editingPayrollContract ? 'Contrato guardado. Revisa la liquidación del mes; los pagos anteriores se conservan.' : 'Contrato creado. Usa Generar nómina para preparar el mes.');
            if (editingPayrollContract) setPayrollPeriods({ ...editingPayrollContract, ...payload, reviewContractChange: true });
        } catch (error) {
            console.error('Error saving payroll contract:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || 'No fue posible guardar el contrato.');
        } finally {
            setIsSavingPayrollContract(false);
        }
    };

    const invalidatePayroll = async () => {
await invalidateFinancialQueries(queryClient);
    };

    const handleGeneratePayroll = async () => {
        setIsGeneratingPayroll(true);
        setNoticeError('');
        setNoticeSuccess('');
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            const { data: generated } = await axios.post(`${baseUrl}/api/financials/payroll/periods`, {
                year: selectedYear,
                month: payrollMonth
            }, { headers: { Authorization: `Bearer ${token}` } });
            await invalidatePayroll();
            const review = generated.requiresPeriodReview || [];
            setPayrollGenerationReview({ key: `${selectedYear}-${payrollMonth}`, items: review });
            // El detalle va en la fila de cada persona; arriba solo se dice cuántas quedaron por revisar.
            if (review.length) setNoticeError(`${review.length === 1 ? `${review[0].name} necesita` : `${review.length} personas necesitan`} revisión: mira el aviso en su fila de Nómina.`);
            setIsPayrollGenerationConfirmOpen(false);
            setNoticeSuccess(generated.createdCount > 0 ? `Se ${generated.createdCount === 1 ? 'creó 1 borrador' : `crearon ${generated.createdCount} borradores`}.` : `No se crearon borradores. ${generated.existingCount || 0} liquidaciones ya están registradas.`);
        } catch (error) {
            console.error('Error generating payroll period:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || 'No fue posible generar la nómina mensual.');
        } finally {
            setIsGeneratingPayroll(false);
        }
    };

    const handleApprovePayroll = async (transaction) => {
        setSavingPayrollTransactionId(transaction.id);
        setNoticeError('');
        setNoticeSuccess('');
        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            await axios.post(`${baseUrl}/api/financials/payroll-transactions/${transaction.id}/approve`, {}, {
                headers: { Authorization: `Bearer ${token}` }
            });
            await invalidatePayroll();
            setNoticeSuccess('Liquidación aprobada.');
        } catch (error) {
            console.error('Error approving payroll transaction:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || 'No fue posible aprobar la liquidación.');
        } finally {
            setSavingPayrollTransactionId('');
        }
    };

    // Pagos de nómina por partes (30 de septiembre de 2026): el diálogo y la lista de pagos
    // hablan con el servidor; aquí solo se refresca todo y se da el aviso, después de confirmar.
    const handlePayrollChanged = async (message) => {
        setNoticeError('');
        await invalidatePayroll();
        setNoticeSuccess(message);
    };

    const handleClientLink = async (sourceClientId) => {
        const targetClientId = clientLinkTargets[sourceClientId];
        if (!sourceClientId || !targetClientId || sourceClientId === targetClientId) return;

        setSavingClientLinkId(sourceClientId);
        setNoticeError('');
        setNoticeSuccess('');

        try {
            const baseUrl = getApiBaseUrl();
            const token = localStorage.getItem('authToken');
            await axios.patch(`${baseUrl}/api/financials/client-links/${encodeURIComponent(sourceClientId)}`, {
                targetClientId
            }, {
                headers: { Authorization: `Bearer ${token}` }
            });
await invalidateFinancialQueries(queryClient);
            setClientLinkTargets(prev => {
                const next = { ...prev };
                delete next[sourceClientId];
                return next;
            });
            setNoticeSuccess('Cliente financiero conciliado.');
        } catch (error) {
            console.error('Error linking financial client:', error.response?.data || error);
            setNoticeError(error.response?.data?.message || 'No fue posible conciliar el cliente financiero.');
        } finally {
            setSavingClientLinkId('');
        }
    };

    // Processing high-precision calculated KPIs from fetched data
    const kpis = useMemo(() => {
        if (!data) return { totalIncome: 0, totalExpense: 0, netFlow: 0, totalReceivable: 0 };

        if (data.sourceSummary?.totals) {
            return {
                totalIncome: data.sourceSummary.totals.income || 0,
                totalExpense: data.sourceSummary.totals.expense || 0,
                netFlow: data.sourceSummary.totals.netFlow || 0,
                totalReceivable: data.sourceSummary.totals.receivable || 0
            };
        }

        const totalIncome = data.cashFlow?.reduce((sum, item) => sum + item.income, 0) || 0;
        const totalExpense = data.cashFlow?.reduce((sum, item) => sum + item.expense, 0) || 0;
        const netFlow = totalIncome - totalExpense;
        const totalReceivable = data.accountsReceivable?.reduce((sum, client) => sum + client.totalOutstanding, 0) || 0;

        return { totalIncome, totalExpense, netFlow, totalReceivable };
    }, [data]);

    // Format numbers dynamically for premium Colombian Peso display
    const formatCurrency = (val) => {
        return new Intl.NumberFormat('es-CO', {
            style: 'currency',
            currency: 'COP',
            maximumFractionDigits: 0
        }).format(val);
    };

    // Rodny, 11 de noviembre de 2026: lo archivado y lo que ya no tiene deuda no van mezclados con lo que se cobra;
    // cada uno en su panel plegado. Una cuenta archivada va a «Cobros archivados» aunque el cliente tenga otras al día.
    const receivableSections = useMemo(() => {
        const visible = (receivablesLedger?.items || []).filter((item) => (
            (!receivableKind || receivableKind === (item.kind || 'CLIENTE'))
            && (!receivableBucket || agingBucketOf(item) === receivableBucket)
        ));
        const groups = groupFinancialReceivables(visible.filter((item) => !item.collectionArchive));
        const pending = (group) => group.totalOutstanding > 0.005 || group.reviewCount > 0;
        return [
            { key: 'PERSONAS', title: 'Cuentas por cobrar por tercero', groups: groups.filter(pending) },
            { key: 'SIN_DEUDA', title: 'Sin deuda pendiente', collapsible: true, groups: groups.filter((group) => !pending(group)) },
            { key: 'ARCHIVADAS', title: 'Cobros archivados', collapsible: true, groups: groupFinancialReceivables(visible.filter((item) => item.collectionArchive)) }
        ].filter((section) => !section.collapsible || section.groups.length);
    }, [receivablesLedger?.items, receivableKind, receivableBucket]);
    const [openReceivableSections, setOpenReceivableSections] = useState({});
    const financialTabs = useMemo(() => visibleFinancialTabs({ isAdmin: isAdminUser, canFormalize }), [isAdminUser, canFormalize]);
    const activeFinancialTab = financialTabOfView(activeTab);
    const activeTabViews = financialTabs.find((group) => group.key === activeFinancialTab)?.views || [];

    const payrollRows = useMemo(() => {
        if (payrollLedger?.items) {
            return payrollLedger.items.flatMap((item) => {
                const transactions = (item.transactions || []).filter(transaction => transaction.year === selectedYear && transaction.month === payrollMonth && !transaction.voidedAt);
                return (transactions.length ? transactions : [null]).map(transaction => ({ ...item, transaction }));
            });
        }
        return data?.payroll?.collaborators || [];
    }, [data?.payroll?.collaborators, payrollLedger?.items, payrollMonth, selectedYear]);

    const payrollPeople = useMemo(() => groupPayrollPeople(payrollRows), [payrollRows,selectedYear,payrollMonth]);
    const [expandedPayrollPeople, setExpandedPayrollPeople] = useState({});

    const editablePayrollTotal = useMemo(() => (
        [...new Map(payrollRows.filter(item => String(item.startDate || '').slice(0,10) <= payrollMonthRange(selectedYear,payrollMonth).end && (!item.endDate || String(item.endDate).slice(0,10) >= payrollMonthRange(selectedYear,payrollMonth).start)).map(item => [item.id || item.contractId, item])).values()].reduce((sum, item) => sum + (Number(item.monthlyTotal ?? item.totalPaid) || 0), 0)
    ), [payrollRows,selectedYear,payrollMonth]);

    // 2. Route Guard Security Check (After ALL Hook Declarations)
    if (!currentUser || !canAccessFinancials) {
        console.warn(`[Financial Guard] User not authorized. Redirecting...`);
        return <Navigate to="/" replace />;
    }

    const indicatorsPending = isLoading || isFetching || searchPending;
    const formatIndicator = value => indicatorsPending || error ? '—' : formatCurrency(value);

    return (
        <div className="min-h-screen bg-zinc-50/50 dark:bg-zinc-950/20 space-y-8 animate-in fade-in duration-500">
            <PageHeader title="Consola de Inteligencia Financiera" subtitle="Flujo de caja, cuentas por cobrar y costos operativos." />
            {error && <div role="alert" className="brain-alert-surface flex flex-wrap items-center justify-between gap-3 rounded-xl p-4 text-sm">
                <p>No fue posible cargar los indicadores financieros. Conservamos tus filtros.</p>
                <button type="button" onClick={() => refetch()} className="min-h-11 px-3 font-semibold underline">Reintentar indicadores</button>
            </div>}
            {noticeError && (
                <div className="brain-alert-surface flex items-start gap-3 rounded-2xl p-4 text-sm">
                    <AlertCircle className="h-5 w-5 shrink-0 text-destructive" />
                    <p>{noticeError}</p>
                </div>
            )}

            {noticeSuccess && (
                <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700 dark:border-emerald-500/20 dark:bg-emerald-950/30 dark:text-emerald-200">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <p>{noticeSuccess}</p>
                </div>
            )}

            {/* --- SECTION 1: 4 HIGH-DENSITY KPI CARDS --- */}
            <div data-financial-kpis className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {/* KPI Card 1: Ingresos del Mes */}
                <Card className="p-6 bg-white dark:bg-zinc-900 border-zinc-200/50 dark:border-white/5 rounded-2xl shadow-sm relative overflow-hidden group">
                    <div className="flex justify-between items-center mb-4">
                        <span className="text-xs font-medium text-zinc-400">Ingresos registrados</span>
                        <div className="p-2 bg-brand-green/10 rounded-xl">
                            <TrendingUp className="w-4 h-4 text-brand-green-deep dark:text-brand-green" />
                        </div>
                    </div>
                    <p className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                        {formatIndicator(kpis.totalIncome)}
                    </p>
                    {/* Un reintegro de préstamo entra en la cuenta pero no es venta (20 de octubre de 2026). */}
                    {data?.sourceSummary?.totals?.loanRepayments > 0 && <p data-loan-repayments className="mt-2 text-xs text-zinc-400">Incluye {formatIndicator(data.sourceSummary.totals.loanRepayments)} de reintegros de préstamos, que no son ventas</p>}
                </Card>

                {/* KPI Card 2: Egresos del Mes */}
                <Card className="p-6 bg-white dark:bg-zinc-900 border-zinc-200/50 dark:border-white/5 rounded-2xl shadow-sm relative overflow-hidden group">
                    <div className="flex justify-between items-center mb-4">
                        <span className="text-xs font-medium text-zinc-400">Egresos registrados</span>
                        <div className="p-2 bg-destructive/10 rounded-xl">
                            <TrendingDown className="w-4 h-4 text-destructive" />
                        </div>
                    </div>
                    <p className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                        {formatIndicator(kpis.totalExpense)}
                    </p>
                </Card>

                {/* KPI Card 3: Flujo Neto (Highest Visual Prominence) */}
                <Card className="p-6 bg-brand-cyan-soft dark:bg-brand-cyan/10 border-brand-cyan/20 rounded-2xl shadow-md relative overflow-hidden group ring-1 ring-brand-cyan/10">
                    <div className="flex justify-between items-center mb-4">
                        <span className="text-xs font-medium text-brand-cyan-deep dark:text-brand-cyan">Resultado neto registrado</span>
                        <div className="p-2 bg-brand-cyan/20 rounded-xl">
                            <Wallet className="w-4 h-4 text-brand-cyan-deep dark:text-brand-cyan" />
                        </div>
                    </div>
                    <p className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                        {formatIndicator(kpis.netFlow)}
                    </p>
                    <div className="flex items-center gap-1.5 mt-2">
                        <span className={cn(
                            "text-xs font-bold px-1.5 py-0.5 rounded",
                            kpis.netFlow >= 0 ? "text-brand-green-deep dark:text-brand-green bg-brand-green/10" : "text-destructive bg-destructive/10"
                        )}>
                            {indicatorsPending || error ? '—' : kpis.netFlow >= 0 ? 'EXCEDENTE' : 'DÉFICIT'}
                        </span>
                        <span className="text-xs text-zinc-600 dark:text-zinc-300">Ingresos menos egresos del periodo</span>
                    </div>
                </Card>

                {/* KPI Card 4: Cartera Pendiente (Alert) */}
                <Card className="p-6 bg-white dark:bg-zinc-900 border-zinc-200/50 dark:border-white/5 rounded-2xl shadow-sm relative overflow-hidden group">
                    <div className="flex justify-between items-center mb-4">
                        <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Saldo por cobrar · {filters.month ? `${FINANCIAL_MONTHS[Number(filters.month) - 1]} ` : ''}{selectedYear}</span>
                        <div className="rounded-xl bg-destructive/10 p-2">
                            <AlertCircle className="h-4 w-4 text-destructive" />
                        </div>
                    </div>
                    <p className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-white">
                        {formatIndicator(kpis.totalReceivable)}
                    </p>
                    <div className="flex items-center gap-1.5 mt-2">
                        <span className="text-xs font-bold text-brand-yellow-deep bg-brand-yellow/10 px-1.5 py-0.5 rounded">
                            {indicatorsPending || error ? '—' : data?.accountsReceivable?.length || 0} deudores
                        </span>
                        <span className="text-xs text-zinc-400">pendiente por cobrar</span>
                    </div>
                </Card>
            </div>

            <FinancialFilters year={selectedYear} onYearChange={setSelectedYear} filters={filters}
                onChange={patch => setFilters(current => ({ ...current, ...patch }))}
                search={search} onSearchChange={setSearch} busy={indicatorsPending} />
            {/* --- SECTION 2: TABS --- */}
            {/* Cuatro pestañas (Elisa, 23 de octubre de 2026): Movimientos, Cuentas por cobrar, Cuentas por
                pagar y Análisis. Cada una abre sus vistas debajo, en el mismo sitio. */}
            <div className="space-y-4">
                <div role="tablist" aria-label="Secciones de Financiero" className="flex items-center overflow-x-auto border-b border-zinc-200 pb-px dark:border-white/5">
                    {financialTabs.map((group) => (
                        <button key={group.key} type="button" role="tab" data-financial-tab={group.key} aria-selected={activeFinancialTab === group.key}
                            onClick={() => setActiveTab(viewForFinancialTab(group.key, activeTab, { isAdmin: isAdminUser, canFormalize }))}
                            className={cn(
                                "mr-2 whitespace-nowrap border-b-2 px-5 py-3 text-sm font-medium transition-all",
                                activeFinancialTab === group.key ? "text-brand-cyan-deep border-brand-cyan dark:text-brand-cyan dark:border-brand-cyan" : "text-zinc-500 border-transparent hover:text-zinc-700 dark:hover:text-zinc-200"
                            )}
                        >
                            {group.label}
                        </button>
                    ))}
                </div>
                <FinancialSubTabs views={activeTabViews} active={activeTab} onChange={setActiveTab} label="Vistas de la sección" />
            </div>

            {/* --- SECTION 3: TAB SCENARIO VIEWS --- */}
            <div className="space-y-6">
                {activeTab === 'records' && (
                    <FinancialLedger selectedYear={selectedYear} filters={filters} searchPending={searchPending} formatCurrency={formatCurrency} />
                )}
                {/* PESTAÑA 1: ESTADO DE RESULTADOS MENSUAL
                    Punto 7 del frente 8 del plan «el negocio primero». La vista vive en
                    financial/IncomeStatementTab.jsx y su regla en src/lib/incomeStatement.js. */}
                {activeTab === 'flow' && (
                    <IncomeStatementTab
                        cashFlow={data?.cashFlow || []}
                        expenseDistribution={data?.categoriesDistribution?.EXPENSE || null}
                        categoryLabel={(name) => CATEGORY_LABELS[name] || name}
                        formatCurrency={formatCurrency}
                        pending={!!(indicatorsPending || error)}
                    />
                )}

                {/* PESTAÑA 2: CARTERA MOROSA */}
                {activeTab === 'receivables' && (
                    <div className="space-y-4 animate-in slide-in-from-left-4 duration-300">
                        <FinancialSectionHeader title="Cuentas por cobrar"
                            description="Lo que les deben a Brain Studio sus clientes y los terceros a quienes les prestó. Los pagos no alteran el valor original.">
                            {isAdminUser && <CollectionAlertSettings />}
                            {canWriteFinancials && <>
                                <button type="button" onClick={() => { setNoticeError(''); setIsLoanDialogOpen(true); }} className="min-h-11 rounded-lg border border-zinc-200 px-4 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5">Registrar préstamo</button>
                                <button type="button" onClick={openNewReceivable} className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Nueva cuenta por cobrar</button>
                            </>}
                        </FinancialSectionHeader>

                        {!receivablesError && !isReceivablesLedgerLoading && <>
                            {/* A quién se le cobra (Elisa, 23 de octubre de 2026): clientes o terceros a quienes se les prestó. */}
                            <FinancialSubTabs label="Clase de cuenta por cobrar" active={receivableKind || 'ALL'}
                                onChange={(key) => setReceivableKind(key === 'ALL' ? null : key)}
                                views={[{ key: 'ALL', label: 'Todas' }, { key: 'CLIENTE', label: 'Clientes' }, { key: 'PRESTAMO', label: 'Préstamos a terceros' }, { key: 'BENEFICIARIO', label: 'Beneficiarios de canjes' }]} />
                            <DebtAgingSummary data-receivable-summary totalLabel="Total por cobrar" formatCurrency={formatCurrency}
                                items={(receivablesLedger?.items || []).filter((item) => !receivableKind || receivableKind === (item.kind || 'CLIENTE'))}
                                partyOf={(item) => item.partyId ? `party:${item.partyId}` : item.clientId ? item.clientId : item.kind === 'BENEFICIARIO' ? `beneficiary:${item.beneficiaryThirdPartyId || item.id}` : `${item.kind === 'PRESTAMO' ? 'loan:' : ''}${item.clientId || item.clientName || item.id}`}
                                bucket={receivableBucket} onBucketChange={setReceivableBucket} />
                        </>}

                        {/* Ajustes de cartera del periodo (Rodny, 20 de octubre de 2026): lo saldado sin dinero
                            y la diferencia en cambio, que no son movimientos y solo se veían cliente por cliente. */}
                        <ReceivableAdjustmentsSummary onOpenBarter={setBarterPaymentId} filterQuery={filterQuery} enabled={!!(currentUser && canAccessFinancials)} />

                        <p className="text-xs text-zinc-500 dark:text-zinc-400">Obligaciones del periodo seleccionado de {selectedYear}{filters.q ? ` · Búsqueda: ${filters.q}` : ''}{receivableBucket ? ` · ${agingBucketLabel(receivableBucket)}` : ''} · saldo actual después de abonos. Una promesa de pago no reduce la deuda.</p>
                        {!!receivablesLedger?.totals?.reviewCount && <p role="alert" className="text-sm text-destructive">Hay registros históricos marcados como pagados sin abonos suficientes vinculados. Su saldo está por verificar y no se suma como deuda confirmada.</p>}
                        {receivablesError ? <div role="alert" className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive">No fue posible cargar la cartera.<button type="button" onClick={() => refetchReceivables()} className="ml-3 min-h-11 underline">Reintentar</button></div> : isReceivablesLedgerLoading ? (
                            <div className="p-10 bg-white dark:bg-zinc-900 border border-zinc-200/50 dark:border-white/5 rounded-2xl text-center">
                                <Loader2 className="w-5 h-5 animate-spin text-primary mx-auto mb-3" />
                                <p className="text-sm font-semibold text-zinc-900 dark:text-white">Cargando cuentas por cobrar…</p>
                            </div>
                        ) : receivableSections.some((section) => section.groups.length) ? (
                            <div className="space-y-6">
                                {receivableSections.map((section) => (
                                <section key={section.key} data-receivable-section={section.key} className="space-y-3">
                                {section.collapsible
                                    ? <button type="button" data-receivable-section-toggle={section.key} aria-expanded={!!openReceivableSections[section.key]}
                                        onClick={() => setOpenReceivableSections((current) => ({ ...current, [section.key]: !current[section.key] }))}
                                        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 text-left text-sm font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-white/5">
                                        <span>{section.title} <span className="font-normal text-zinc-500">· {section.groups.length} {section.groups.length === 1 ? 'tercero' : 'terceros'}{section.key === 'ARCHIVADAS' ? ` · ${formatCurrency(section.groups.reduce((sum, group) => sum + group.totalOutstanding, 0))}` : ''}</span></span>
                                        {openReceivableSections[section.key] ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                                    </button>
                                    : <h3 className="text-sm font-semibold text-zinc-700 dark:text-zinc-200">{section.title}</h3>}
                                {!section.collapsible && !section.groups.length && <p className="text-sm text-zinc-500 dark:text-zinc-400">No hay cuentas pendientes de cobro con estos filtros.</p>}
                                {(!section.collapsible || openReceivableSections[section.key]) && section.groups.map((client) => {
                                    const isExpanded = !!expandedClients[client.clientId];
                                    return (
                                        <Card key={client.clientId} className="p-4 bg-white dark:bg-zinc-900 border-zinc-200/50 dark:border-white/5 rounded-2xl shadow-sm">
                                            <button type="button" aria-expanded={isExpanded}
                                                onClick={() => toggleClientExpand(client.clientId)}
                                                className="flex min-h-11 w-full items-center justify-between gap-3 text-left group"
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div className={cn('grid h-10 w-10 shrink-0 place-items-center rounded-xl text-sm font-semibold', client.kind === 'PRESTAMO' ? 'bg-brand-cyan/10 text-brand-cyan-deep dark:text-brand-cyan' : 'bg-brand-green/10 text-brand-green-deep dark:text-brand-green')}>
                                                        {client.client.name.substring(0, 2).toUpperCase()}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <h4 className="truncate text-sm font-semibold text-zinc-900 transition-colors group-hover:text-primary dark:text-white">
                                                            {client.client.name}
                                                        </h4>
                                                        <p className="text-xs text-zinc-500">
                                                            {client.debts.length} obligaciones · {client.kinds.map(kind => kind === 'PRESTAMO' ? 'Préstamos' : kind === 'BENEFICIARIO' ? 'Canjes' : 'Servicios').join(' · ')}
                                                            {client.oldestBucket && <span data-receivable-oldest={client.oldestBucket} className={cn('ml-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium', agingBucketTone(client.oldestBucket) === 'danger' ? 'bg-destructive/10 text-destructive brain-destructive-text' : agingBucketTone(client.oldestBucket) === 'warning' ? 'bg-brand-yellow/15 text-brand-yellow-deep dark:text-brand-yellow' : 'bg-zinc-100 text-zinc-600 dark:bg-white/10 dark:text-zinc-300')}>{agingBucketLabel(client.oldestBucket)}</span>}
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="flex items-center gap-4">
                                                    <div className="text-right">
                                                        <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                                                            {client.reviewCount > 0 && client.totalOutstanding === 0 ? 'Saldo por verificar' : formatCurrency(client.totalOutstanding)}
                                                        </p>
                                                        <span className={cn('text-xs', client.overdue > 0 ? 'text-destructive' : 'text-zinc-600 dark:text-zinc-300')}>
                                                            {client.overdue > 0 ? `Vencido: ${formatCurrency(client.overdue)}` : client.unknownDue > 0 ? 'Sin vencimiento' : client.totalOutstanding > 0 ? 'Por vencer' : client.reviewCount > 0 ? 'Historial por conciliar' : 'Sin saldo pendiente'}
                                                        </span>
                                                        {client.reviewCount > 0 && <p className="text-xs text-destructive">{client.reviewCount} registro(s) por verificar</p>}
                                                    </div>
                                                    {isExpanded ? <ChevronUp className="w-4 h-4 text-zinc-400" /> : <ChevronDown className="w-4 h-4 text-zinc-400" />}
                                                </div>
                                            </button>

                                            {/* Expandable monthly details */}
                                            {isExpanded && (
                                                <div className="mt-4 pt-4 border-t border-zinc-100 dark:border-white/5 space-y-3 animate-in fade-in duration-300">
                                                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                                                        <p className="text-sm font-semibold text-zinc-600 dark:text-zinc-300">Obligaciones y abonos</p>
                                                        {/* El documento de seguimiento del cliente, desde la propia cartera (20 de octubre de 2026). */}
                                                        {client.customerId && (
                                                            <button type="button" data-receivable-statement onClick={() => setStatementClient({ id: client.customerId, name: client.client.name })}
                                                                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-primary transition hover:bg-primary/5">
                                                                <FileText className="h-3.5 w-3.5" />Estado de cuenta
                                                            </button>
                                                        )}
                                                    </div>
                                                    {client.customerId && (
                                                        <CollectionActivityPanel clientId={client.customerId} items={collectionActivities.byClient.get(client.customerId)} history={collectionActivities} canWrite={canWriteFinancials} />
                                                    )}
                                                    <div className="mb-4 flex flex-wrap gap-3">{client.kinds.map(kind=><div key={kind} className="rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-white/10"><span className="text-zinc-500">{kind==='PRESTAMO'?'Préstamos':kind==='BENEFICIARIO'?'Canjes':'Servicios'}</span><strong className="ml-3 tabular-nums">{formatCurrency(client.debts.filter(d=>(d.kind||'CLIENTE')===kind&&!d.balanceReviewRequired).reduce((sum,d)=>sum+Number(d.outstanding||0),0))}</strong></div>)}</div>
                                                    <div className="grid grid-cols-1 gap-4">
                                                        {client.debts?.map((debt) => (
                                                            <div key={debt.id} data-receivable={debt.id} className="p-3 bg-zinc-50 dark:bg-white/5 rounded-xl border border-zinc-100 dark:border-white/5 flex flex-col justify-between gap-3">
                                                                <div className="flex justify-between items-center mb-2">
                                                                    <span className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                                                                        {isLoanReceivable(debt) ? <span data-receivable-loan>Préstamo a {loanCounterpartyLabel(debt.counterpartyType).toLowerCase()} · {formatFinancialPeriod(debt.period)}</span> : <>{debt.kind === 'BENEFICIARIO' ? 'Canje' : 'Servicio'} · {formatFinancialPeriod(debt.period)}</>}
                                                                    </span>
                                                                    {savingReceivableId === debt.id && <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />}
                                                                </div>
                                                                {/* El comprobante de la transferencia del préstamo, en su egreso (Rodny, 30 de noviembre de 2026:
                                                                    «en la parte de préstamos no se puede cargar los comprobantes de las transferencias»). */}
                                                                {isLoanReceivable(debt) && debt.loanRecordId && debt.loanRecord && (
                                                                    <div data-loan-documents className="-mt-2">
                                                                        <RecordDocumentsInline recordId={debt.loanRecordId} documents={debt.loanRecord.documents || []}
                                                                            canWrite={canWriteFinancials}
                                                                            onChanged={async (message) => { setNoticeError(''); await invalidateFinancialQueries(queryClient); setNoticeSuccess(message); }}
                                                                            onError={(message) => { setNoticeSuccess(''); setNoticeError(message); }} />
                                                                    </div>
                                                                )}
                                                                {!isLoanReceivable(debt) && debt.kind !== 'BENEFICIARIO' && (
                                                                    <div data-receivable-mode>
                                                                        {canWriteFinancials && !debt.collectionModeLocked ? (
                                                                            <label className="block max-w-sm space-y-1 text-xs text-zinc-600 dark:text-zinc-300">
                                                                                <span>Modalidad de cobro</span>
                                                                                <Select aria-label="Modalidad de cobro" value={debt.collectionMode || ''}
                                                                                    disabled={debt.balanceReviewRequired || savingReceivableId === debt.id}
                                                                                    onChange={(event) => handleReceivableUpdate(debt, { collectionMode: event.target.value || null })}
                                                                                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-white/10 dark:bg-zinc-950 dark:text-white">
                                                                                    <option value="">Sin clasificar</option>
                                                                                    {RECEIVABLE_COLLECTION_MODES.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}
                                                                                </Select>
                                                                            </label>
                                                                        ) : <p className="text-xs text-zinc-600 dark:text-zinc-300">{collectionModeLabel(debt.collectionMode)}{debt.collectionModeLocked ? ' · del plan de pagos aprobado' : ''}</p>}
                                                                    </div>
                                                                )}
                                                                <div className={cn('grid gap-2 border-y border-zinc-200 py-3 dark:border-white/10', (debt.settledAmount > 0.005 && debt.retainedAmount > 0.005) ? 'grid-cols-2 sm:grid-cols-5' : (debt.settledAmount > 0.005 || debt.retainedAmount > 0.005) ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3')}>
                                                                    <div data-receivable-amount-editor>
                                                                        <span className="text-xs text-zinc-500 dark:text-zinc-400">Valor original</span>
                                                                        {editingAmountId === debt.id ? (
                                                                            <form className="mt-1 flex flex-wrap items-center gap-1" onSubmit={(event) => { event.preventDefault(); saveAmountEdit(debt); }}>
                                                                                <MoneyInput min="0.01" required autoFocus aria-label={debt.currency === 'USD' ? 'Nuevo valor en pesos' : 'Nuevo valor original'} value={amountDraft} onChange={setAmountDraft} className="w-28 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-xs font-semibold text-zinc-900 outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/20 dark:border-white/10 dark:bg-zinc-950 dark:text-white" />
                                                                                <button type="submit" disabled={savingReceivableId === debt.id} className="rounded-lg bg-primary px-2 py-1 text-xs font-semibold text-primary-foreground disabled:opacity-50">Guardar</button>
                                                                                <button type="button" onClick={() => setEditingAmountId('')} className="rounded-lg px-2 py-1 text-xs font-medium text-zinc-500 hover:bg-zinc-100 dark:hover:bg-white/10">Cancelar</button>
                                                                            </form>
                                                                        ) : (
                                                                            <p className="mt-1 flex items-center gap-1 text-sm font-semibold text-zinc-900 dark:text-white">
                                                                                {formatCurrency(debt.amount || 0)}
                                                                                {/* En una cuenta emitida en pesos el valor es la suma de sus conceptos y
                                                                                    va impreso: el lápiz abre la corrección, que rehace el PDF. En una en
                                                                                    dólares el PDF dice dólares y el lápiz ajusta su valor en pesos al que
                                                                                    de verdad entró (Rodny, 30 de septiembre de 2026). */}
                                                                                {canWriteFinancials && !debt.barterPaymentId && !debt.balanceReviewRequired && (debt.formattedNumber && !debt.externalDocument && debt.currency !== 'USD'
                                                                                    ? <button type="button" title={`Corregir la cuenta de cobro ${debt.formattedNumber}`} aria-label={`Corregir el valor de la cuenta de cobro ${debt.formattedNumber}`} onClick={() => openCorrectDialog(debt)} className="grid h-6 w-6 place-items-center rounded-md text-zinc-400 hover:bg-zinc-100 hover:text-primary dark:hover:bg-white/10"><Edit className="h-3 w-3" /></button>
                                                                                    : <button type="button" data-loan-correct={isLoanReceivable(debt) ? '' : undefined} title={isLoanReceivable(debt) ? 'Corregir préstamo: valor, fecha y cuenta' : debt.currency === 'USD' ? 'Ajustar el valor en pesos al que entró' : 'Editar valor'} aria-label={isLoanReceivable(debt) ? `Corregir el préstamo de ${formatFinancialPeriod(debt.period)}` : debt.currency === 'USD' ? `Editar el valor en pesos de la cuenta de cobro ${debt.formattedNumber || ''}` : `Editar valor de la obligación de ${formatFinancialPeriod(debt.period)}`} onClick={() => startAmountEdit(debt)} className="grid h-6 w-6 place-items-center rounded-md text-zinc-400 hover:bg-zinc-100 hover:text-primary dark:hover:bg-white/10"><Edit className="h-3 w-3" /></button>)}
                                                                            </p>
                                                                        )}
                                                                        {debt.currency === 'USD' && (
                                                                            <p data-receivable-usd-summary className="mt-0.5 text-xs text-zinc-500">
                                                                                Documento en {formatReceivableMoney(debt.documentTotal, 'USD')}{debt.exchangeRate ? ` · ${formatExchangeRate(debt.exchangeRate)}` : ''}
                                                                            </p>
                                                                        )}
                                                                        {/* El valor en pesos se ajustó a lo que de verdad entró (Foobspain, 19 de octubre de 2026). */}
                                                                        {debt.exchangeAdjustments?.length > 0 && (
                                                                            <p data-receivable-exchange-adjustment className="mt-0.5 text-xs text-zinc-500">
                                                                                Ajustado por la tasa del día: de {formatCurrency(debt.exchangeAdjustments[debt.exchangeAdjustments.length - 1].from)} a {formatCurrency(debt.exchangeAdjustments[debt.exchangeAdjustments.length - 1].to)}
                                                                            </p>
                                                                        )}
                                                                    </div>
                                                                    <div><span className="text-xs text-zinc-500 dark:text-zinc-400">Abonos registrados</span><p className="mt-1 text-sm font-semibold text-brand-green-deep dark:text-brand-green">{formatCurrency(debt.paidAmount || 0)}</p></div>
                                                                    {/* Lo saldado sin dinero se dice aparte: no es plata que entró (20 de octubre de 2026). */}
                                                                    {/* Lo que retuvo el cliente también va aparte: lo pagó a la DIAN, no es un descuento (22 de octubre de 2026). */}
                                                                    {debt.retainedAmount > 0.005 && <div data-receivable-retained><span className="text-xs text-zinc-500 dark:text-zinc-400">Retenido por el cliente</span><p className="mt-1 text-sm font-semibold text-brand-cyan-deep dark:text-brand-cyan">{formatCurrency(debt.retainedAmount)}</p></div>}
                                                                    {debt.settledAmount > 0.005 && <div data-receivable-settled><span className="text-xs text-zinc-500 dark:text-zinc-400">{debt.payments?.some(p => p.kind === 'REVERSO_CANJE' && !p.reversedAt) ? 'Anulado por reversión del canje' : 'Saldado sin dinero'}</span><p className="mt-1 text-sm font-semibold text-brand-magenta-deep dark:text-brand-magenta">{formatCurrency(debt.settledAmount)}</p></div>}
                                                                    <div><span className="text-xs text-zinc-500 dark:text-zinc-400">Saldo pendiente</span><p className="mt-1 text-sm font-semibold text-amber-700 dark:text-amber-400">{debt.balanceReviewRequired ? 'Por verificar' : formatCurrency(debt.outstanding || 0)}</p></div>
                                                                </div>
                                                                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
                                                                    <label className="space-y-1">
                                                                        <span className="text-xs text-zinc-500 dark:text-zinc-400">Estado de seguimiento</span>
                                                                        <Select
                                                                            value={debt.status}
                                                                            disabled={!canWriteFinancials || debt.balanceReviewRequired || savingReceivableId === debt.id}
                                                                            onChange={(event) => handleReceivableUpdate(debt, { status: event.target.value })}
                                                                            className="w-full rounded-lg border border-zinc-200 bg-white px-2 py-2 text-sm font-medium text-zinc-900 outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/20 disabled:opacity-50 dark:border-white/10 dark:bg-zinc-950 dark:text-white"
                                                                        >
                                                                            <option value="DEBE">Debe</option>
                                                                            <option value="PROMESADO">Promesado</option>
                                                                            {(debt.status === 'PAGADO' || (debt.outstanding <= 0.005 && !(debt.settledAmount > 0.005))) && <option value="PAGADO">Pagado</option>}
                                                                            {debt.status === 'SALDADO' && <option value="SALDADO">{debt.payments?.some(p => p.kind === 'REVERSO_CANJE' && !p.reversedAt) ? 'Anulada por reversión del canje' : 'Saldada sin dinero'}</option>}
                                                                        </Select>
                                                                    </label>
                                                                    {canWriteFinancials && !isReceivableClosed(debt.status) && debt.outstanding > 0.005 && (
                                                                        <div className="flex flex-wrap items-end gap-2 self-end">
                                                                            <button type="button" onClick={() => openReceivableSettlement(debt)} className="min-h-11 rounded-lg border border-zinc-200 px-3 py-2 text-sm font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5">Saldar de otra forma</button>
                                                                            <button type="button" onClick={() => openReceivablePayment(debt)} className="min-h-11 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground">Registrar pago</button>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                                <p className="text-xs text-zinc-600 dark:text-zinc-300">{financialDebtStatus(debt)}{debt.dueDate ? ` · Vence: ${new Date(debt.dueDate).toLocaleDateString('es-CO', { timeZone: 'UTC' })}` : ''}</p>
                                                                {!isLoanReceivable(debt) && debt.kind !== 'BENEFICIARIO' && debt.clientId && (
                                                                    <CollectionActivityPanel clientId={debt.clientId} receivableId={debt.id}
                                                                        items={collectionActivities.byClient.get(debt.clientId)} history={collectionActivities} canWrite={canWriteFinancials} />
                                                                )}
                                                                {/* Una obligación importada del Excel no tiene documento; emitirla se lo pone. Si la
                                                                    cuenta de cobro ya se mandó desde Word, se anota su número (13 de noviembre de 2026). */}
                                                                <div className="flex flex-wrap items-center gap-2">
                                                                    {debt.formattedNumber && debt.externalDocument ? (<>
                                                                        <span data-receivable-external-document className="inline-flex items-center gap-1.5 rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                                                                            Cuenta de cobro {debt.formattedNumber}
                                                                            <span className="font-normal text-zinc-500">· hecha en Word{debt.issuedAt ? ` · ${new Date(debt.issuedAt).toLocaleDateString('es-CO', { timeZone: 'UTC' })}` : ''}</span>
                                                                        </span>
                                                                        {canWriteFinancials && <button type="button" data-receivable-external-change onClick={() => { setNoticeError(''); setExternalDocumentDebt(debt); }}
                                                                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5">
                                                                            <Edit className="h-3.5 w-3.5" />Cambiar número
                                                                        </button>}
                                                                    </>) : debt.formattedNumber ? (<>
                                                                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                                                                            Cuenta de cobro {debt.formattedNumber}{debt.currency === 'USD' ? ' · USD' : ''}
                                                                            {debt.issuedAt ? <span className="font-normal text-zinc-500">· {new Date(debt.issuedAt).toLocaleDateString('es-CO', { timeZone: 'UTC' })}</span> : null}
                                                                        </span>
                                                                        <button type="button" onClick={() => openReceivableDocument(debt)} disabled={downloadingDocumentId === debt.id}
                                                                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-primary transition hover:bg-primary/5 disabled:opacity-50">
                                                                            {downloadingDocumentId === debt.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}Ver PDF
                                                                        </button>
                                                                        <button type="button" onClick={() => openReceivableDocument(debt, { download: true })} disabled={downloadingDocumentId === debt.id}
                                                                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-white/5">
                                                                            <Download className="h-3.5 w-3.5" />Descargar
                                                                        </button>
                                                                        {canWriteFinancials && <button type="button" data-receivable-correct onClick={() => openCorrectDialog(debt)}
                                                                            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5">
                                                                            <Edit className="h-3.5 w-3.5" />Corregir
                                                                        </button>}
                                                                    </>) : canWriteFinancials && !isLoanReceivable(debt) && debt.kind !== 'BENEFICIARIO' && (<>
                                                                        <button type="button" onClick={() => openIssueDialog(debt)}
                                                                            className="min-h-11 rounded-lg border border-primary/40 px-3 text-xs font-semibold text-primary transition hover:bg-primary/5">
                                                                            Emitir cuenta de cobro
                                                                        </button>
                                                                        <button type="button" data-receivable-external-record onClick={() => { setNoticeError(''); setExternalDocumentDebt(debt); }}
                                                                            className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5">
                                                                            Ya la emití en Word
                                                                        </button>
                                                                    </>)}
                                                                    {/* Archivar del cobro (11 de noviembre de 2026): sigue aquí, sin avisos ni antigüedad. */}
                                                                    {canWriteFinancials && !debt.collectionArchive && !isReceivableClosed(debt.status) && Number(debt.outstanding) > 0.005 && <button type="button" data-receivable-archive
                                                                        onClick={() => { setNoticeError(''); setArchiveDebt(debt); }}
                                                                        className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5">
                                                                        <Archive className="h-3.5 w-3.5" />Archivar
                                                                    </button>}
                                                                    {canWriteFinancials && !debt.barterPaymentId && !debt.payments?.some(p => p.kind === 'CANJE') && <button type="button"
                                                                        onClick={() => { setDeleteReason(''); setNoticeError(''); setDebtToDelete(debt); }}
                                                                        className={`${!debt.collectionArchive && !isReceivableClosed(debt.status) && Number(debt.outstanding) > 0.005 ? '' : 'ml-auto '}inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-zinc-500 transition hover:bg-destructive/10 hover:text-destructive`}>
                                                                        <Trash2 className="h-3.5 w-3.5" />Eliminar
                                                                    </button>}
                                                                </div>
                                                                {debt.collectionArchive && (
                                                                    <div data-receivable-archived className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">
                                                                        <span><strong className="font-semibold text-zinc-800 dark:text-zinc-100">Archivada</strong> · no genera avisos{debt.collectionArchive.reason ? ` · ${debt.collectionArchive.reason}` : ''}{debt.collectionArchive.archivedByName ? ` · ${debt.collectionArchive.archivedByName}` : ''}{debt.collectionArchive.archivedAt ? `, ${new Date(debt.collectionArchive.archivedAt).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })}` : ''}</span>
                                                                        {canWriteFinancials && <button type="button" data-receivable-unarchive disabled={savingReceivableId === debt.id} onClick={() => handleReceivableArchive(debt, { archived: false })} className="min-h-11 rounded-lg px-2 font-semibold text-primary hover:bg-primary/5 disabled:opacity-50">Desarchivar</button>}
                                                                    </div>
                                                                )}
                                                                {debt.barterPaymentId && <button type="button" className="min-h-11 text-sm font-semibold text-brand-cyan-deep dark:text-brand-cyan" onClick={() => setBarterPaymentId(debt.barterPaymentId)}>Ver canje de origen</button>}
                                                                {debt.payments?.length > 0 && (() => {
                                                                    // La vista diaria muestra lo vigente. Lo revertido es historia: sigue
                                                                    // disponible, pero no ensucia la cartera de un cliente real.
                                                                    const reversedCount = debt.payments.filter((payment) => payment.reversedAt).length;
                                                                    const showReversed = !!expandedReversals[debt.id];
                                                                    const visible = showReversed ? debt.payments : debt.payments.filter((payment) => !payment.reversedAt);
                                                                    if (!visible.length && !reversedCount) return null;
                                                                    return (
                                                                    <div className="space-y-2">
                                                                        <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Abonos y ajustes de esta obligación</p>
                                                                        {!visible.length && <p className="text-xs text-zinc-500">Sin abonos vigentes.</p>}
                                                                        <ul className="divide-y divide-zinc-200 dark:divide-white/10">
                                                                            {visible.map((payment) => (
                                                                                <li key={payment.id} data-receivable-payment-kind={payment.kind || 'PAGO'} className="flex flex-wrap items-center justify-between gap-2 py-2">
                                                                                    <div className="min-w-0">
                                                                                        <p className={cn('flex flex-wrap items-center gap-2 text-sm font-semibold', payment.reversedAt ? 'text-zinc-400 line-through' : 'text-zinc-900 dark:text-white')}>
                                                                                            {formatCurrency(payment.amount || 0)}
                                                                                            {/* Un acuerdo, canje, compensación o condonación no es dinero: se rotula (20 de octubre de 2026). */}
                                                                                            {!isCashPayment(payment) && <span data-receivable-payment-label className={cn('rounded-md px-1.5 py-0.5 text-xs font-medium no-underline', isRetentionPayment(payment) ? 'bg-brand-cyan/10 text-brand-cyan-deep dark:text-brand-cyan' : 'bg-brand-magenta/10 text-brand-magenta-deep dark:text-brand-magenta')}>{paymentKindLabel(payment)}</span>}
                                                                                        </p>
                                                                                        <p className="text-xs text-zinc-500">
                                                                                            {new Date(payment.paidAt).toLocaleDateString('es-CO', { timeZone: 'UTC' })}
                                                                                            {payment.account?.name ? ` · ${payment.account.name}` : ''}
                                                                                            {payment.reference ? ` · ${payment.reference}` : ''}
                                                                                            {payment.detail?.authorizedBy ? ` · Autorizó ${payment.detail.authorizedBy}` : ''}
                                                                                            {payment.detail?.certificateNumber ? ` · Certificado ${payment.detail.certificateNumber}` : ''}
                                                                                        </p>
                                                                                        {payment.detail?.goods && <p className="text-xs text-zinc-600 dark:text-zinc-300">Se recibió: {payment.detail.goods}{payment.detail.destination ? ` · Destino: ${payment.detail.destination}` : ''}</p>}
                                                                                        {payment.detail?.offsetAgainst && <p className="text-xs text-zinc-600 dark:text-zinc-300">Compensado contra: {payment.detail.offsetAgainst}</p>}
                                                                                        {/* Lo que se escribió en «Notas» al registrar el pago: es el seguimiento del cobro. */}
                                                                                        {payment.notes && <p data-receivable-payment-note className="mt-1 whitespace-pre-line text-xs text-zinc-600 dark:text-zinc-300">{payment.notes}</p>}
                                                                                        {payment.reversedAt && <p className="text-xs text-destructive">Revertido: {payment.reversalReason || 'sin motivo registrado'}</p>}
                                                                                        {/* Los comprobantes del abono, en su ingreso (Elisa, 5 de octubre de 2026). */}
                                                                                        {!payment.reversedAt && payment.financialRecordId && (
                                                                                            <RecordDocumentsInline className="mt-1.5" recordId={payment.financialRecordId} documents={payment.documents || []}
                                                                                                canWrite={canWriteFinancials}
                                                                                                onChanged={async (message) => { setNoticeError(''); await invalidateFinancialQueries(queryClient); setNoticeSuccess(message); }}
                                                                                                onError={(message) => { setNoticeSuccess(''); setNoticeError(message); }} />
                                                                                        )}
                                                                                        {/* El certificado de una retención, en la propia fila (22 de octubre de 2026). */}
                                                                                        {!payment.reversedAt && isRetentionPayment(payment) && (
                                                                                            <RecordDocumentsInline className="mt-1.5" recordId={payment.id} documents={payment.supportDocuments || []} api={retentionCertificateApi}
                                                                                                canWrite={canWriteFinancials}
                                                                                                onChanged={async (message) => { setNoticeError(''); await invalidateFinancialQueries(queryClient); setNoticeSuccess(message); }}
                                                                                                onError={(message) => { setNoticeSuccess(''); setNoticeError(message); }} />
                                                                                        )}
                                                                                    </div>
                                                                                    {payment.kind === 'COMPENSACION' && !payment.detail?.payrollTransactionId && (payment.detail?.offsetPayableId || (canWriteFinancials && !payment.reversedAt)) && <button type="button" className="min-h-11 rounded-lg border border-zinc-200 px-3 text-xs font-semibold text-brand-cyan-deep dark:border-white/10 dark:text-brand-cyan" onClick={() => payment.detail?.offsetPayableId ? setOffsetPaymentId(payment.id) : setLegacyOffsetId(payment.id)}>{payment.detail?.offsetPayableId ? 'Ver cruce' : 'Completar cruce anterior'}</button>}
                                                                                    {['CANJE', 'REVERSO_CANJE'].includes(payment.kind) && <button type="button" className="min-h-11 rounded-lg border border-zinc-200 px-3 text-xs font-semibold text-brand-cyan-deep dark:border-white/10 dark:text-brand-cyan" onClick={() => setBarterPaymentId(payment.kind === 'CANJE' ? payment.id : payment.detail.barterPaymentId)}>Ver canje</button>}
                                                                                    {payment.detail?.payrollTransactionId && <button type="button" className="min-h-11 rounded-lg border border-zinc-200 px-3 text-xs font-semibold text-brand-cyan-deep dark:border-white/10 dark:text-brand-cyan" onClick={() => setPayrollDeductions({ id: payment.detail.payrollTransactionId, collaboratorName: payment.detail.offsetAgainst || 'Préstamo de colaborador' })}>Ver descuento en Nómina</button>}
                                                                                    {canWriteFinancials && !payment.reversedAt && !payment.detail?.payrollTransactionId && !payment.detail?.offsetPayableId && !['CANJE', 'REVERSO_CANJE'].includes(payment.kind) && (
                                                                                        <div className="flex items-center gap-2">
                                                                                            {/* Corregir sin revertir (Rodny, 20 de octubre de 2026). */}
                                                                                            <button type="button" data-receivable-payment-edit onClick={() => { setNoticeError(''); setPaymentToEdit({ debt, payment }); }}
                                                                                                className="min-h-11 rounded-lg border border-zinc-200 px-3 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5">
                                                                                                Corregir
                                                                                            </button>
                                                                                            <button type="button" onClick={() => openPaymentReversal(debt, payment)}
                                                                                                className="min-h-11 rounded-lg border border-destructive/30 px-3 text-xs font-semibold text-destructive transition hover:bg-destructive/5">
                                                                                                Revertir
                                                                                            </button>
                                                                                        </div>
                                                                                    )}
                                                                                </li>
                                                                            ))}
                                                                        </ul>
                                                                        {reversedCount > 0 && (
                                                                            <button type="button"
                                                                                onClick={() => setExpandedReversals((current) => ({ ...current, [debt.id]: !current[debt.id] }))}
                                                                                className="min-h-11 text-xs font-medium text-zinc-500 underline underline-offset-2 hover:text-zinc-700 dark:hover:text-zinc-300">
                                                                                {showReversed
                                                                                    ? `Ocultar ${reversedCount} abono${reversedCount > 1 ? 's' : ''} revertido${reversedCount > 1 ? 's' : ''}`
                                                                                    : `Ver ${reversedCount} abono${reversedCount > 1 ? 's' : ''} revertido${reversedCount > 1 ? 's' : ''}`}
                                                                            </button>
                                                                        )}
                                                                    </div>
                                                                    );
                                                                })()}
                                                                {/* El seguimiento ya no se escribe aquí (Rodny, 30 de septiembre de 2026):
                                                                    se escribe en «Notas» al registrar el pago y se lee en cada abono.
                                                                    Un comentario que la obligación ya tenía se sigue mostrando, guardado. */}
                                                                {(debt.comments || debt.notes) && (
                                                                    <div data-receivable-saved-comment className="space-y-1">
                                                                        <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Comentario de seguimiento</p>
                                                                        <p className="whitespace-pre-line text-xs text-zinc-700 dark:text-zinc-200">{debt.comments || debt.notes}</p>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </Card>
                                    );
                                })}
                                </section>
                                ))}
                            </div>
                        ) : (
                            <div className="p-10 bg-white dark:bg-zinc-900 border border-zinc-200/50 dark:border-white/5 rounded-2xl text-center flex flex-col items-center justify-center">
                                <ShieldCheck className="mb-3 h-10 w-10 text-brand-green" />
                                <h4 className="text-sm font-semibold text-zinc-900 dark:text-white">No hay cuentas por cobrar con estos filtros</h4>
                                <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mt-1">Este resultado no confirma que no existan deudas de otros periodos o pendientes por registrar.</p>
                            </div>
                        )}
                    </div>
                )}

                {/* PESTAÑA 3: NOMINA OPERATIVA */}
                {/* Cuentas por pagar y terceros (Rodny, 20 de octubre de 2026): el espejo de Cartera. */}
                {activeTab === 'formalizations' && canFormalize && (
                    <FormalizationsTab enabled={!!currentUser} onOpenReceivables={() => setActiveTab('receivables')} />
                )}

                {activeTab === 'profitability' && isAdminUser && (
                    <ProfitabilityTab key={linkedMonth} enabled={!!currentUser} initialMonth={linkedMonth} />
                )}

                {activeTab === 'payables' && (
                    <PayablesTab filterQuery={filterQuery} formatCurrency={formatCurrency} accounts={financialAccounts?.accounts || []} onOpenThirdParties={() => setActiveTab('parties')}
                        canWrite={canWriteFinancials} enabled={!!(currentUser && canAccessFinancials)} />
                )}

                {activeTab === 'payroll' && (
                    <div className="space-y-4 animate-in slide-in-from-bottom-4 duration-300">
                        <FinancialSectionHeader title="Nómina"
                            description={`Liquidación de ${FINANCIAL_MONTHS[payrollMonth - 1].toLowerCase()} (elige el mes en los filtros de arriba). Genera las liquidaciones, apruébalas y registra el pago desde la cuenta que corresponde.`}>
                            <span className="rounded-lg bg-primary/10 px-3 py-2 text-sm font-semibold text-brand-cyan-deep dark:text-brand-cyan" title={`Total contractual: ${formatCurrency(editablePayrollTotal || 0)}`}>
                                Mensual contratado: {formatCurrency(editablePayrollTotal || 0)}
                            </span>
                            {canWriteFinancials && <button type="button" onClick={() => openPayrollContractEditor()} className="min-h-11 rounded-lg border border-zinc-200 px-4 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5">Nuevo contrato</button>}
                            {canWriteFinancials && <button type="button" onClick={() => setIsPayrollGenerationConfirmOpen(true)} disabled={isGeneratingPayroll} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                                {isGeneratingPayroll && <Loader2 className="h-4 w-4 animate-spin" />}
                                Generar nómina
                            </button>}
                        </FinancialSectionHeader>

                        {isPayrollLedgerLoading ? (
                            <div className="p-10 bg-white dark:bg-zinc-900 border border-zinc-200/50 dark:border-white/5 rounded-2xl text-center">
                                <Loader2 className="w-5 h-5 animate-spin text-primary mx-auto mb-3" />
                                <p className="brain-type-body">Cargando nómina…</p>
                            </div>
                        ) : payrollRows.length > 0 ? (
                            <Card className="bg-white dark:bg-zinc-900 border border-zinc-200/50 dark:border-white/5 rounded-2xl shadow-sm overflow-hidden">
                                <div className="overflow-x-auto">
                                    {/* Columnas de ancho fijo (Rodny, 10 de noviembre de 2026): abrir a una persona
                                        movía los títulos, porque el navegador repartía el ancho según lo que hubiera abierto. */}
                                    <table data-payroll-table className="w-full min-w-[960px] table-fixed text-left border-collapse">
                                        <colgroup><col className="w-[25%]" /><col className="w-[12%]" /><col className="w-[13%]" /><col className="w-[15%]" /><col className="w-[12%]" /><col className="w-[23%]" /></colgroup>
                                        <thead>
                                            <tr className="brain-type-label border-b border-zinc-100 dark:border-white/5 bg-zinc-50/50 dark:bg-zinc-900/50">
                                                <th className="p-4 font-normal">Colaborador</th>
                                                <th className="p-4 font-normal">Base del período</th>
                                                <th className="p-4 font-normal">Seguridad social del período</th>
                                                <th className="p-4 font-normal">Estado del período</th>
                                                <th className="p-4 text-right font-normal">Total neto</th>
                                                <th className="p-4 text-right font-normal">Acciones</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-zinc-100 dark:divide-white/5">
                                            {payrollPeople.map(person => { const summary = payrollPersonSummary(person.rows.map(row => row.transaction)); const open = !!expandedPayrollPeople[person.id]; const toggle = () => setExpandedPayrollPeople(current => ({...current,[person.id]:!current[person.id]})); return <React.Fragment key={person.id}>
                                                {/* La fila cerrada ya dice el mes de la persona: base, seguridad social, estado y total. */}
                                                <tr data-payroll-person={person.id} className="cursor-pointer bg-white hover:bg-zinc-50/60 dark:bg-zinc-900 dark:hover:bg-white/[0.03]" onClick={toggle}>
                                                    <td className="p-4"><div className="flex min-h-11 min-w-0 items-center gap-3">
                                                        <TeamAvatar member={person.avatar || { name: person.name }} size={36} className="h-9 w-9 shrink-0" />
                                                        <span className="min-w-0"><span className="brain-type-section block truncate">{person.name}</span><span className="brain-type-help block truncate">{person.contracts.length} contrato{person.contracts.length === 1 ? '' : 's'} · {summary.count} período{summary.count===1?'':'s'} en el mes</span></span>
                                                    </div></td>
                                                    <td className="brain-type-body p-4 tabular-nums">{summary.count ? formatCurrency(summary.base) : '—'}</td>
                                                    <td className="brain-type-body p-4 tabular-nums">{summary.count ? formatCurrency(summary.socialSecurity) : '—'}</td>
                                                    <td className="p-4"><PayrollStatusBadge status={summary.status} /></td>
                                                    <td className="brain-type-value p-4 text-right">
                                                        {summary.count ? formatCurrency(summary.net) : '—'}
                                                        {summary.outstanding > 0.005 && summary.outstanding < summary.net - 0.005 && <p className="brain-type-help mt-0.5 font-normal">Falta {formatCurrency(summary.outstanding)}</p>}
                                                    </td>
                                                    <td className="p-4 text-right"><button type="button" data-payroll-person-toggle aria-expanded={open} aria-label={`${open ? 'Ocultar' : 'Ver'} los períodos de ${person.name}`} onClick={event => { event.stopPropagation(); toggle(); }} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary">
                                                        {open ? 'Ocultar' : 'Ver períodos'}{open ? <ChevronUp className="h-4 w-4"/> : <ChevronDown className="h-4 w-4"/>}
                                                    </button></td>
                                                </tr>
                                                {payrollGenerationReview.key === `${selectedYear}-${payrollMonth}` && payrollGenerationReview.items.filter(item => person.contracts.some(contract => contract.id === item.contractId)).map(item => {
                                                    const contract = person.contracts.find(row => row.id === item.contractId);
                                                    return <tr key={`review-${item.contractId}`} data-payroll-generation-review={item.contractId}><td colSpan={6} className="px-5 pb-3 pt-0">
                                                        <div className="sticky left-5 flex max-w-[calc(100vw-7rem)] flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-yellow/40 bg-brand-yellow/10 px-4 py-3 lg:max-w-none">
                                                            <p className="brain-type-body min-w-0 flex-[1_1_15rem]"><strong className="font-semibold">No se generó.</strong> {item.reason}</p>
                                                            {canWriteFinancials && contract && <button type="button" data-payroll-create-range onClick={() => setPayrollPeriods({ ...contract, ...(item.suggested ? { createRange: item.suggested } : {}) })} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-primary/30 px-3 text-sm font-medium text-primary hover:bg-primary/10">{item.suggested ? 'Crear este tramo' : 'Revisar períodos'}</button>}
                                                        </div>
                                                    </td></tr>;
                                                })}
                                                {expandedPayrollPeople[person.id] && <>
                                                <tr><td colSpan={6} className="bg-zinc-50/60 px-5 py-3 dark:bg-white/[0.02]"><div className="space-y-3">{person.contracts.map(contract=><div key={contract.id} className="flex flex-wrap items-center justify-between gap-3"><div><p className="brain-type-section">Contrato · {new Date(contract.startDate).toLocaleDateString('es-CO',{timeZone:'UTC'})} – {contract.endDate ? new Date(contract.endDate).toLocaleDateString('es-CO',{timeZone:'UTC'}) : 'Sin terminación'}</p><p className="brain-type-help mt-1">Mensual: {formatCurrency(Number(contract.baseSalary)+Number(contract.socialSecurity))}</p></div><div className="flex flex-wrap items-center gap-4"><button className="min-h-11 text-sm font-medium text-primary hover:underline" onClick={()=>setPayrollPeriods(contract)}>Períodos e historial</button>{canWriteFinancials && <button className="min-h-11 text-sm font-medium text-primary hover:underline" onClick={()=>openPayrollContractEditor(contract)}>Editar contrato</button>}</div></div>)}</div></td></tr>
                                                {person.rows.filter(row=>row.transaction || (String(row.startDate||'').slice(0,10)<=payrollMonthRange(selectedYear,payrollMonth).end && (!row.endDate || String(row.endDate).slice(0,10)>=payrollMonthRange(selectedYear,payrollMonth).start))).map((collab) => {
                                                const transaction = collab.transaction;
                                                const netAmount = transaction?.netAmount;
                                                const draftChanged = payrollDraftNeedsContract(transaction, collab);
                                                return (
                                                <React.Fragment key={transaction?.id || collab.id || collab.collaboratorId || collab.userId || collab.contractId || collab.name}>
                                                <tr className="hover:bg-zinc-50/50 dark:hover:bg-zinc-900/20">
                                                    <td className="p-4">
                                                        <p className="brain-type-body">{transaction?.serviceStart ? `${new Date(transaction.serviceStart).toLocaleDateString('es-CO',{timeZone:'UTC'})} – ${new Date(transaction.serviceEnd).toLocaleDateString('es-CO',{timeZone:'UTC'})}` : transaction?.monthlyBasis ? `Mensual registrado · ${FINANCIAL_MONTHS[transaction.month-1]} ${transaction.year}` : transaction ? 'Servicio por identificar en el historial' : 'Sin liquidación para este mes'}</p>
                                                        {!transaction && canWriteFinancials && <button className="mt-2 min-h-11 text-sm font-medium text-primary hover:underline" onClick={()=>setPayrollPeriods(collab)}>Preparar período</button>}
                                                    </td>
                                                    <td className="brain-type-body p-4 tabular-nums">{transaction ? formatCurrency(transaction.baseSalary) : '—'}</td>
                                                    <td className="brain-type-body p-4 tabular-nums">{transaction ? formatCurrency(transaction.socialSecurity) : '—'}</td>
                                                    <td className="p-4">
                                                        <PayrollStatusBadge status={payrollStatus(transaction)} />
                                                        {transaction?.status === 'PAID' && <p className="brain-type-help mt-1">{transaction.paidAt ? new Date(transaction.paidAt).toLocaleDateString('es-CO', { timeZone: 'UTC' }) : 'Registrado'}</p>}
                                                        {transaction?.payments?.length > 0 && (() => {
                                                            const activeCount = transaction.payments.filter((payment) => !payment.reversedAt).length;
                                                            const open = !!expandedPayrollPayments[transaction.id];
                                                            return (
                                                                <button type="button" data-payroll-payments-toggle aria-expanded={open}
                                                                    onClick={() => setExpandedPayrollPayments((prev) => ({ ...prev, [transaction.id]: !prev[transaction.id] }))}
                                                                    className="mt-1.5 flex min-h-8 items-center gap-1 text-xs font-medium text-primary hover:underline">
                                                                    {open ? 'Ocultar pagos' : (activeCount > 0 ? `Ver ${activeCount} pago${activeCount === 1 ? '' : 's'}` : 'Ver pagos')}
                                                                    {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                                                                </button>
                                                            );
                                                        })()}
                                                    </td>
                                                    <td className="brain-type-value p-4 text-right">
                                                        {transaction ? formatCurrency(netAmount) : "—"}
                                                        {listedAdditionsTotal(transaction?.additions) > 0 && <p className="brain-type-help mt-0.5 font-normal">Incluye adicionales {formatCurrency(listedAdditionsTotal(transaction.additions))}</p>}
                                                        {transaction?.status === 'APPROVED' && Number(transaction.paidAmount) > 0 && (
                                                            <p className="brain-type-help mt-0.5 font-normal">Falta {formatCurrency(transaction.outstanding)}</p>
                                                        )}
                                                    </td>
                                                    <td className="p-4 text-right">
                                                        <div className="flex flex-wrap items-center justify-end gap-2" role="group" aria-label={`Acciones de la liquidación de ${collab.name}`}>
                                                            {transaction && (transaction.status !== 'PAID' || transaction.loanDeductions?.length > 0) && <button type="button" aria-label={`Descuentos de ${collab.name}`} title="Descuentos de préstamos" onClick={() => setPayrollDeductions({ ...transaction, collaboratorName: collab.name })} className="brain-button-quiet">Descuentos</button>}
                                                            {transaction && !transaction.voidedAt && (canWriteFinancials || transaction.additions?.length > 0) && <button type="button" aria-label={`Adicionales de ${collab.name}`} title="Bonos, comisiones y otros pagos adicionales" onClick={() => setPayrollAdditions({ ...transaction, collaboratorName: collab.name })} className="brain-button-quiet">Adicionales</button>}
                                                            {draftChanged && canWriteFinancials && <button type="button" onClick={() => setPayrollPeriods(collab)} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-primary/30 px-3 text-sm font-medium text-primary hover:bg-primary/10">Revisar importe</button>}
                                                            {transaction?.status === 'DRAFT' && !draftChanged && canApproveFinancials && <button type="button" disabled={savingPayrollTransactionId === transaction.id} onClick={() => handleApprovePayroll(transaction)} className="inline-flex min-h-11 items-center justify-center rounded-lg border border-primary/30 px-3 text-sm font-medium text-primary hover:bg-primary/10 disabled:opacity-50">Aprobar</button>}
                                                            {transaction?.status === 'APPROVED' && canApproveFinancials && <button type="button" onClick={() => setPayrollPayment({ ...transaction, collaboratorName: collab.name })} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-brand-cyan-deep px-3 text-sm font-semibold text-white hover:bg-brand-cyan-deep/90">{Number(transaction.paidAmount) > 0 ? 'Registrar otro pago' : 'Registrar pago'}</button>}
                                                            {!transaction && <span className="brain-type-help">Pendiente</span>}
                                                        </div>
                                                    </td>
                                                </tr>
                                                {transaction?.payments?.length > 0 && expandedPayrollPayments[transaction.id] && (
                                                    <tr className="bg-zinc-50/60 dark:bg-white/[0.02]">
                                                        <td colSpan={6} className="px-4 pb-4 pt-0">
                                                            <PayrollPaymentList transaction={transaction} accounts={financialAccounts?.accounts || []} formatCurrency={formatCurrency}
                                                                canApprove={canApproveFinancials} canWrite={canWriteFinancials}
                                                                onChanged={handlePayrollChanged} onError={(message) => { setNoticeSuccess(''); setNoticeError(message); }} />
                                                        </td>
                                                    </tr>
                                                )}
                                                </React.Fragment>
                                                );
                                            })}</>}
                                            </React.Fragment>; })}
                                        </tbody>
                                    </table>
                                </div>
                            </Card>
                        ) : (
                            <div className="p-10 bg-white dark:bg-zinc-900 border border-zinc-200/50 dark:border-white/5 rounded-2xl text-center">
                                <Users className="w-12 h-12 text-zinc-300 mb-3 mx-auto" />
                                <h4 className="brain-type-section">Sin transacciones registradas</h4>
                                <p className="brain-type-help max-w-xs mt-1 mx-auto">No hay nóminas validadas ni pagadas en este periodo.</p>
                            </div>
                        )}
                    </div>
                )}

                {activeTab === 'parties' && (
                    <FinancialPartiesDirectory
                        reconciliation={clientReconciliation}
                        isReconciliationLoading={isClientReconciliationLoading}
                        clientTargetChoices={clientTargetChoices}
                        canWriteFinancials={canWriteFinancials}
                        clientLinkTargets={clientLinkTargets}
                        setClientLinkTargets={setClientLinkTargets}
                        savingClientLinkId={savingClientLinkId}
                        onLinkClient={handleClientLink}
                        onOpenStatement={setStatementClient}
                        formatCurrency={formatCurrency}
                        onNotice={(message) => { setNoticeError(''); setNoticeSuccess(message); }}
                    />
                )}

            </div>

            <Dialog open={isPayrollGenerationConfirmOpen} onOpenChange={(open) => !isGeneratingPayroll && setIsPayrollGenerationConfirmOpen(open)}>
                <DialogContent className="sm:max-w-md dark:bg-zinc-900">
                    <DialogHeader>
                        <DialogTitle>Generar nómina mensual</DialogTitle>
                        <DialogDescription>
                            Se crearán las liquidaciones de {['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][payrollMonth - 1]} de {selectedYear} a partir de los contratos activos.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
                        <p>Cada liquidación quedará en estado Borrador para que puedas revisar sus valores antes de aprobarla.</p>
                        <p className="font-medium text-zinc-900 dark:text-zinc-100">No registra pagos ni crea egresos en el libro financiero.</p>
                    </div>
                    <DialogFooter>
                        <button type="button" onClick={() => setIsPayrollGenerationConfirmOpen(false)} disabled={isGeneratingPayroll} className="rounded-lg border border-zinc-200 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5">Cancelar</button>
                        <button type="button" onClick={handleGeneratePayroll} disabled={isGeneratingPayroll} className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-cyan-deep px-4 py-2 text-sm font-semibold text-white hover:bg-brand-cyan-deep/90 disabled:opacity-50">{isGeneratingPayroll && <Loader2 className="h-4 w-4 animate-spin" />}Generar borradores</button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={isReceivableEditorOpen} onOpenChange={(open) => {
                // Cerrar no borra nada: lo escrito queda en el borrador y vuelve al reabrir.
                setIsReceivableEditorOpen(open);
            }}>
                <DialogContent onInteractOutside={keepOpenOnOutsideClick} className="max-h-[90vh] overflow-y-auto sm:max-w-xl dark:bg-zinc-900">
                    <DialogHeader>
                        <DialogTitle>Nueva cuenta por cobrar</DialogTitle>
                        <DialogDescription>Registra el valor causado; los abonos posteriores actualizarán automáticamente el saldo.</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleCreateReceivable} className="space-y-4">
                        {restoredReceivableDraft && <ReceivableDraftNotice savedAt={restoredReceivableDraft} onDiscard={discardReceivableDraft} />}
                        {/* Se puede crear la ficha aquí mismo: registrar el cobro de alguien
                            nuevo no debería obligar a salir a Clientes a crearlo primero. */}
                        <div className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span>Cliente</span>
                                <button type="button" className="min-h-11 text-sm font-medium text-primary underline underline-offset-2"
                                    onClick={() => { setNewClientErrors({}); setReceivableForm((current) => ({ ...current, isNewClient: !current.isNewClient, clientId: '', newClient: emptyClientProfile() })); }}>
                                    {receivableForm.isNewClient ? 'Elegir uno que ya existe' : 'Crear uno nuevo'}
                                </button>
                            </div>
                            {receivableForm.isNewClient ? (
                                // La ficha completa del cliente nuevo, no solo el nombre (Rodny, 30 de
                                // septiembre de 2026). Se crea al guardar la cuenta por cobrar.
                                <div className="space-y-3 rounded-lg border border-zinc-200 p-3 dark:border-white/10" data-new-client-profile>
                                    <p className="text-xs text-zinc-500">Se crea su ficha al guardar la cuenta por cobrar. Solo el nombre es obligatorio; lo demás se puede completar después en Clientes.</p>
                                    <ClientProfileFields value={receivableForm.newClient} errors={newClientErrors} nameAutoFocus
                                        onChange={(patch) => {
                                            setNewClientErrors((current) => { const next = { ...current }; for (const key of Object.keys(patch)) delete next[key]; return next; });
                                            setReceivableForm((current) => ({ ...current, newClient: { ...current.newClient, ...patch } }));
                                        }} />
                                </div>
                            ) : (
                                <Select required value={receivableForm.clientId} aria-label="Cliente de la cuenta por cobrar"
                                    onChange={(event) => setReceivableForm((current) => ({ ...current, clientId: event.target.value }))}
                                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white">
                                    <option value="">Seleccionar...</option>
                                    {clientTargetChoices.map((client) => <option key={client.id} value={client.id}>{client.label}</option>)}
                                </Select>
                            )}
                        </div>
                        {/* `items-end`: el interruptor hace más alta la etiqueta del valor y, sin
                            esto, el campo del periodo queda más arriba que el del valor. */}
                        <div className="grid items-end gap-4 sm:grid-cols-2">
                            {/* Pesos o dólares, con el mismo interruptor de Cotizaciones y de la
                                cuenta de cobro (Rodny, 30 de septiembre de 2026). */}
                            <div className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200" data-receivable-new-value>
                                <span className="flex items-center justify-between gap-2">
                                    <span>{receivableIsUsd ? 'Valor en dólares' : 'Valor'}</span>
                                    <CurrencyToggle bordered value={receivableForm.currency} onChange={setReceivableCurrency} ariaLabel="Moneda de la cuenta por cobrar" />
                                </span>
                                {receivableIsUsd
                                    ? <MoneyInput required min="0.01" aria-label="Valor en dólares" value={receivableForm.foreignAmount} onChange={(foreignAmount) => setReceivableForm((current) => ({ ...current, foreignAmount }))} className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" />
                                    : <MoneyInput required min="0.01" aria-label="Valor" value={receivableForm.amount} onChange={(amount) => setReceivableForm((current) => ({ ...current, amount }))} className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" />}
                            </div>
                            <label className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200"><span className="block">Periodo</span><BrainMonthPicker ariaLabel="Periodo de la cuenta por cobrar" value={receivableForm.period} onChange={(value) => setReceivableForm((current) => ({ ...current, period: value }))} className="rounded-lg py-2.5" /></label>
                            <label className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200 sm:col-span-2"><span className="block">Modalidad de cobro</span>
                                <Select aria-label="Modalidad de cobro" value={receivableForm.collectionMode || ''} onChange={(event) => setReceivableForm((current) => ({ ...current, collectionMode: event.target.value }))}
                                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white">
                                    <option value="">Sin clasificar</option>
                                    {RECEIVABLE_COLLECTION_MODES.map((mode) => <option key={mode.value} value={mode.value}>{mode.label}</option>)}
                                </Select>
                            </label>
                            <label className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200 sm:col-span-2"><span className="block">Fecha de vencimiento</span><BrainDatePicker ariaLabel="Fecha de vencimiento" isClearable placeholder="Opcional" value={receivableForm.dueDate} onChange={(value) => setReceivableForm((current) => ({ ...current, dueDate: value }))} className="rounded-lg py-2.5" /></label>
                        </div>
                        {receivableIsUsd && (
                            <UsdToPesosFields
                                idPrefix="new-receivable-usd"
                                rate={receivableForm.exchangeRate}
                                rateSource={receivableForm.exchangeRateSource}
                                rateDate={receivableForm.exchangeRateDate}
                                rateStatus={rateStatus}
                                onLoadRate={() => loadOfficialRateInto(setReceivableForm)}
                                onRateChange={(exchangeRate) => setReceivableForm((current) => ({ ...current, exchangeRate, exchangeRateSource: 'MANUAL', exchangeRateDate: null }))}
                                copValue={receivableForm.amountCopEdited ? receivableForm.amountCop : (receivableCopValue ?? '')}
                                copEdited={receivableForm.amountCopEdited}
                                onCopChange={(amountCop) => setReceivableForm((current) => ({ ...current, amountCop, amountCopEdited: true }))}
                                onCopReset={() => setReceivableForm((current) => ({ ...current, amountCop: '', amountCopEdited: false }))}
                            />
                        )}
                        <label className="block space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200">Nota<textarea rows={3} value={receivableForm.comments} onChange={(event) => setReceivableForm((current) => ({ ...current, comments: event.target.value }))} className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" placeholder="Factura, compromiso o detalle de seguimiento" /></label>
                        <DialogFooter><button type="button" onClick={() => setIsReceivableEditorOpen(false)} className="rounded-lg border border-zinc-200 px-4 py-2 text-sm dark:border-white/10">Cancelar</button><button type="submit" disabled={isSavingReceivable} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#009EB9] px-4 py-2 text-sm font-semibold text-white hover:bg-[#008CA4] disabled:opacity-50">{isSavingReceivable && <Loader2 className="h-4 w-4 animate-spin" />}Guardar</button></DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            <ReceivablePaymentDialog key={paymentDebt?.id || "closed"} debt={paymentDebt} form={paymentForm} setForm={setPaymentForm} accounts={financialAccounts?.accounts || []} saving={isSavingPayment} error={noticeError} onClose={() => setPaymentDebt(null)} onSubmit={handleReceivablePayment} />
            <ReceivableArchiveDialog key={archiveDebt?.id || "closed-archive"} debt={archiveDebt} saving={savingReceivableId === archiveDebt?.id} error={archiveDebt ? noticeError : ''}
                onClose={() => setArchiveDebt(null)} onConfirm={async (reason) => { if (await handleReceivableArchive(archiveDebt, { archived: true, reason })) setArchiveDebt(null); }} />
            <LoanCorrectionDialog key={loanToCorrect?.id || "closed-loan"} debt={loanToCorrect} accounts={financialAccounts?.accounts || []} onClose={() => setLoanToCorrect(null)} onSaved={async (data) => { setLoanToCorrect(null); await invalidateFinancialQueries(queryClient); setNoticeSuccess(data?.message || 'Préstamo corregido.'); }} />
            {barterPaymentId && <FinancialBarterDialog paymentId={barterPaymentId} onClose={() => setBarterPaymentId(null)} />}
            {legacyOffsetId && <LegacyOffsetDialog paymentId={legacyOffsetId} onClose={() => setLegacyOffsetId(null)} onLinked={id => { setLegacyOffsetId(null); setOffsetPaymentId(id); }} />}
            {offsetPaymentId && <FinancialOffsetDialog paymentId={offsetPaymentId} onClose={() => setOffsetPaymentId(null)} />}
            {settlementDebt && <ReceivableSettlementDialog key={settlementDebt.id} debt={settlementDebt} saving={isSavingSettlement} error={noticeError} onClose={() => setSettlementDebt(null)} onSubmit={handleReceivableSettlement} />}
            {paymentToEdit && <ReceivablePaymentEditDialog key={paymentToEdit.payment.id} debt={paymentToEdit.debt} payment={paymentToEdit.payment} accounts={financialAccounts?.accounts || []} saving={isEditingPayment} error={noticeError} onClose={() => setPaymentToEdit(null)} onSubmit={handleEditPayment} />}
            {externalDocumentDebt && <ReceivableExternalDocumentDialog key={externalDocumentDebt.id} debt={externalDocumentDebt} saving={isRecordingExternalDocument} error={noticeError} onClose={() => setExternalDocumentDebt(null)} onSubmit={handleExternalDocument} />}
            {payrollPeriods && <PayrollPeriodsDialog collaborator={payrollPeriods} year={selectedYear} month={payrollMonth} canWrite={canWriteFinancials} canApprove={canApproveFinancials} onClose={() => setPayrollPeriods(null)} onSaved={handlePayrollChanged} />}
            {payrollDeductions && <PayrollDeductionsDialog transaction={payrollDeductions} canApprove={canApproveFinancials} onClose={() => setPayrollDeductions(null)} onSaved={handlePayrollChanged} />}
            {payrollAdditions && <PayrollAdditionsDialog transaction={payrollAdditions} canWrite={canWriteFinancials} onClose={() => setPayrollAdditions(null)} onSaved={handlePayrollChanged} />}
            {isLoanDialogOpen && <ReceivableLoanDialog open clients={clientTargetChoices} accounts={financialAccounts?.accounts || []} saving={isSavingLoan} error={noticeError} onClose={() => setIsLoanDialogOpen(false)} onSubmit={handleCreateLoan} />}
            {statementClient && <ClientFinancialStatementDialog key={`${statementClient.id}-${selectedYear}`} client={statementClient} year={selectedYear} onClose={() => setStatementClient(null)} onOpenDocument={openClientStatementDocument} openingDocument={downloadingDocumentId === `statement:${statementClient.id}`} />}

            {documentPreview && (
                <ChatFilePreview
                    file={documentPreview.file}
                    url={documentPreview.url}
                    data={documentPreview.data}
                    onClose={closeDocumentPreview}
                    onDownload={() => downloadBlobUrl(documentPreview.url, documentPreview.file.name)}
                />
            )}

            {/* Eliminar dice qué se pierde antes de hacerlo: el importe, el periodo y,
                si ya se emitió, su número —que vuelve a quedar libre para la siguiente—.
                Lo que se mandó al cliente no se borra del almacenamiento. */}
            <Dialog open={!!debtToDelete} onOpenChange={(open) => { if (!open && !isDeletingReceivable) { setDebtToDelete(null); setDeleteReason(''); } }}>
                <DialogContent className="sm:max-w-md dark:bg-zinc-900">
                    <DialogHeader>
                        <DialogTitle>Eliminar la cuenta por cobrar</DialogTitle>
                        <DialogDescription>
                            Se borra {formatCurrency(debtToDelete?.amount || 0)} de {debtToDelete?.clientName} del periodo {formatFinancialPeriod(debtToDelete?.period)}. Queda registrado en la bitácora quién la borró y qué decía.
                        </DialogDescription>
                    </DialogHeader>
                    {debtToDelete?.formattedNumber && (
                        <p className="rounded-lg bg-destructive/10 px-3 py-2.5 text-sm text-destructive">
                            Ya tiene emitida la cuenta de cobro <strong>{debtToDelete.formattedNumber}</strong>. Si se la mandaste al cliente, el documento que recibió deja de existir aquí; su PDF se conserva en el almacenamiento. Ese número volverá a quedar libre para la siguiente cuenta que emitas.
                        </p>
                    )}
                    {debtToDelete?.payments?.some((payment) => payment.reversedAt) && (
                        <p className="text-sm text-zinc-600 dark:text-zinc-300">
                            Se borran también sus abonos revertidos. Su rastro queda en la bitácora.
                        </p>
                    )}
                    <label className="block space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200">
                        <span className="block">Motivo <span className="text-zinc-500">(opcional)</span></span>
                        <input maxLength={300} value={deleteReason} onChange={(event) => setDeleteReason(event.target.value)}
                            placeholder="Fue una prueba"
                            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" />
                    </label>
                    {noticeError && <p role="alert" className="text-sm text-destructive">{noticeError}</p>}
                    <DialogFooter>
                        <button type="button" onClick={() => { setDebtToDelete(null); setDeleteReason(''); }} className="rounded-lg border border-zinc-200 px-4 py-2 text-sm dark:border-white/10">Cancelar</button>
                        <button type="button" onClick={handleDeleteReceivable} disabled={isDeletingReceivable}
                            className="inline-flex items-center justify-center gap-2 rounded-lg bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground transition hover:bg-destructive/90 disabled:opacity-50">
                            {isDeletingReceivable && <Loader2 className="h-4 w-4 animate-spin" />}Eliminar
                        </button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={!!debtToIssue} onOpenChange={(open) => { if (!open && !isIssuing) { setDebtToIssue(null); setIssueForm(null); setIsCorrecting(false); } }}>
                {/* El foco de apertura se queda en el diálogo y no cae en el primer campo:
                    si cae en la fecha, el calendario se abre solo encima del formulario
                    (Rodny, 23 de septiembre de 2026). El diálogo sigue siendo enfocable,
                    así que el lector de pantalla lo anuncia y el tabulador entra al form. */}
                <DialogContent onOpenAutoFocus={(event) => { event.preventDefault(); event.currentTarget.focus(); }}
                    onInteractOutside={keepOpenOnOutsideClick}
                    className="max-h-[90vh] overflow-y-auto sm:max-w-2xl dark:bg-zinc-900">
                    <DialogHeader>
                        <DialogTitle>{isCorrecting ? `Corregir cuenta de cobro ${debtToIssue?.formattedNumber || ''}` : 'Emitir cuenta de cobro'}</DialogTitle>
                        <DialogDescription>
                            {isCorrecting
                                ? 'Conserva su número. Al guardar se rehace el PDF con estos datos y el total pasa a ser el de la obligación. La versión anterior queda en el historial.'
                                : 'Le pone número y congela sus conceptos. El total del documento pasa a ser el de la obligación, para que lo que se manda al cliente y lo que queda en cartera sean la misma cifra.'}
                        </DialogDescription>
                    </DialogHeader>
                    {issueForm && <form onSubmit={handleIssueReceivable} className="space-y-4">
                        {restoredIssueDraft && <ReceivableDraftNotice savedAt={restoredIssueDraft} onDiscard={discardIssueDraft} />}
                        <div className="rounded-lg bg-zinc-50 px-3 py-2.5 text-sm dark:bg-white/5">
                            <p className="font-semibold text-zinc-900 dark:text-white">{debtToIssue?.clientName}</p>
                            <p className="text-xs text-zinc-500">Periodo contable {formatFinancialPeriod(debtToIssue?.period)} · valor causado {formatCurrency(debtToIssue?.amount || 0)}</p>
                        </div>
                        {/* El deudor va impreso con su nombre legal y su documento. Si la
                            ficha no los tiene, se escriben aquí y quedan guardados en ella:
                            el dato se escribe una vez, pero sin salir del documento. */}
                        {issueNeedsIdentity && (
                            <div className="space-y-3 rounded-lg border border-zinc-200 p-3 dark:border-white/10">
                                <div>
                                    <p className="text-sm font-medium text-zinc-900 dark:text-white">Datos del cliente para el documento <span className="font-normal text-zinc-400">(opcional)</span></p>
                                    <p className="text-xs text-zinc-500">La ficha de «{debtToIssue?.clientName}» todavía no los tiene completos. Si los escribes, se guardan en ella; si no, la cuenta sale con el nombre de la ficha y sin documento.</p>
                                </div>
                                <label className="block space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200">
                                    <span className="block">Nombre completo o razón social</span>
                                    <input maxLength={200} value={issueForm.client.legalName}
                                        onChange={(event) => setIssueClient({ legalName: event.target.value })}
                                        placeholder="Corporación Deportiva Los Titanes"
                                        className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" />
                                </label>
                                <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                                    <label className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200">
                                        <span className="block">Documento</span>
                                        <Select value={issueForm.client.documentType} aria-label="Tipo de documento del cliente"
                                            onChange={(event) => setIssueClient({ documentType: event.target.value })}
                                            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white">
                                            <option value="">Sin definir</option>
                                            {PARTY_DOCUMENT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.name}</option>)}
                                        </Select>
                                    </label>
                                    <label className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200">
                                        <span className="block">Número</span>
                                        <input maxLength={30} value={issueForm.client.documentNumber}
                                            autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="901378858"
                                            onChange={(event) => setIssueClient({ documentNumber: event.target.value })}
                                            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" />
                                    </label>
                                </div>
                                {issueIdentityError && <p role="alert" data-issue-identity-error className="text-sm text-destructive brain-destructive-text">{issueIdentityError}</p>}
                            </div>
                        )}
                        <div className="grid gap-4 sm:grid-cols-2">
                            <label className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200">
                                <span className="block">Fecha del documento</span>
                                <BrainDatePicker ariaLabel="Fecha de la cuenta de cobro" value={issueForm.issuedAt}
                                    onChange={(value) => setIssueForm((current) => ({ ...current, issuedAt: value }))} className="rounded-lg py-2.5" />
                            </label>
                            <label className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200">
                                <span className="block">Periodo del servicio</span>
                                <input required maxLength={120} value={issueForm.servicePeriod}
                                    onChange={(event) => setIssueForm((current) => ({ ...current, servicePeriod: event.target.value }))}
                                    placeholder="20 de agosto al 19 de septiembre"
                                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" />
                            </label>
                        </div>
                        {/* La barra de formato de la plataforma (Rodny, 30 de septiembre de 2026):
                            títulos, negrita, cursiva, subrayado y listas salen igual en el PDF.
                            Sin resaltado, porque el PDF no lo dibuja. */}
                        <div className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200" data-receivable-concept-editor>
                            <span className="block" id="receivable-concept-label">Concepto</span>
                            <RichTextEditor
                                value={issueForm.concept}
                                onChange={(html) => setIssueForm((current) => (current ? { ...current, concept: html } : current))}
                                toolbarAlwaysVisible
                                allowHighlight={false}
                                placeholder="Concepto de la cuenta de cobro"
                                // El editor nace para el chat: texto seminegro y palabras partidas en
                                // cualquier letra. Aquí es un documento, así que peso normal (la negrita
                                // tiene que verse como negrita) y cortes solo entre palabras.
                                className="min-h-[160px] pb-3 text-sm !font-normal !break-normal [overflow-wrap:anywhere]"
                            />
                            <span className="block text-xs text-zinc-500">El párrafo viene escrito. Debajo, con la barra, añade lo que incluye el servicio: viñetas, títulos o negritas salen igual en el PDF.</span>
                        </div>
                        <div className="space-y-2">
                            {/* El mismo interruptor COP / USD de Cotizaciones, con el borde de los
                                campos (Rodny, 30 de septiembre de 2026). Va junto a los valores,
                                porque es lo que cambia: en qué moneda se escriben. */}
                            <div className="flex items-center justify-between gap-3">
                                <p className="text-sm text-zinc-700 dark:text-zinc-200">Conceptos y valores{issueIsUsd ? ' en dólares' : ''}</p>
                                <CurrencyToggle bordered value={issueForm.currency || 'COP'} onChange={setIssueCurrency} ariaLabel="Moneda de la cuenta de cobro" />
                            </div>
                            <p className="text-xs text-zinc-500">El fee mensual y, si lo pidieron, lo adicional. Con un solo concepto el documento no lleva tabla.</p>
                            <ul className="space-y-2">
                                {issueForm.items.map((item, index) => (
                                    <li key={index} className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)_auto]">
                                        <textarea required rows={1} value={item.description} aria-label={`Descripción del concepto ${index + 1}`}
                                            ref={growToFit}
                                            onChange={(event) => { growToFit(event.target); setIssueItem(index, { description: event.target.value }); }}
                                            placeholder="Fee mensual"
                                            className="block max-h-72 min-h-[2.75rem] w-full resize-y rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm leading-5 dark:border-white/10 dark:bg-zinc-950 dark:text-white" />
                                        <MoneyInput required min="0.01" value={item.amount} aria-label={`Valor del concepto ${index + 1}`}
                                            onChange={(amount) => setIssueItem(index, { amount })}
                                            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" />
                                        {issueForm.items.length > 1 && <button type="button" aria-label={`Quitar el concepto ${index + 1}`}
                                            onClick={() => setIssueForm((current) => ({ ...current, items: current.items.filter((_, position) => position !== index) }))}
                                            className="min-h-11 rounded-lg border border-zinc-200 px-3 text-sm text-zinc-600 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5">Quitar</button>}
                                    </li>
                                ))}
                            </ul>
                            {issueForm.discount?.open && (
                                <div data-issue-discount className="space-y-1.5 rounded-lg border border-dashed border-zinc-300 p-3 dark:border-white/15">
                                    <p className="text-sm text-zinc-700 dark:text-zinc-200">Descuento</p>
                                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,10rem)_auto]">
                                        <input value={issueForm.discount.label} maxLength={200} aria-label="Motivo del descuento"
                                            onChange={(event) => setIssueDiscount({ label: event.target.value })}
                                            placeholder={RECEIVABLE_DISCOUNT_LABEL_DEFAULT}
                                            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" />
                                        <MoneyInput value={issueForm.discount.amount} aria-label="Valor del descuento"
                                            onChange={(amount) => setIssueDiscount({ amount })}
                                            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" />
                                        <button type="button" aria-label="Quitar el descuento"
                                            onClick={() => setIssueForm((current) => ({ ...current, discount: { open: false, label: '', amount: '' } }))}
                                            className="min-h-11 rounded-lg border border-zinc-200 px-3 text-sm text-zinc-600 hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5">Quitar</button>
                                    </div>
                                    <p className="text-xs text-zinc-500">Los conceptos conservan su valor. El documento muestra el subtotal, el descuento y el total a pagar.</p>
                                    {issueDiscount > 0 && issueTotal <= 0 && <p role="alert" className="text-sm text-destructive brain-destructive-text">El descuento tiene que ser menor que la suma de los conceptos.</p>}
                                </div>
                            )}
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="flex flex-wrap gap-x-4">
                                    {issueForm.items.length < RECEIVABLE_ITEM_MAX && <button type="button"
                                        onClick={() => setIssueForm((current) => ({ ...current, items: [...current.items, { description: '', amount: '' }] }))}
                                        className="min-h-11 text-sm font-medium text-primary underline underline-offset-2">Añadir concepto</button>}
                                    {!issueForm.discount?.open && <button type="button" data-add-discount
                                        onClick={() => setIssueDiscount({ open: true })}
                                        className="min-h-11 text-sm font-medium text-primary underline underline-offset-2">Añadir descuento</button>}
                                </div>
                                <div className="text-right text-sm text-zinc-700 dark:text-zinc-200" data-issue-totals>
                                    {issueDiscount > 0 && (
                                        <>
                                            <p>Subtotal {formatReceivableMoney(issueSubtotal, issueForm.currency)}</p>
                                            <p>Descuento -{formatReceivableMoney(issueDiscount, issueForm.currency)}</p>
                                        </>
                                    )}
                                    <p className={issueDiscount > 0 ? "mt-1" : "leading-[2.75rem]"}>{issueDiscount > 0 ? 'Total a pagar' : 'Total del documento'} <strong className="text-zinc-900 dark:text-white">{formatReceivableMoney(issueTotal, issueForm.currency)}</strong></p>
                                </div>
                            </div>
                        </div>
                        {/* El financiero se lleva en pesos (Rodny, 30 de septiembre de 2026): una
                            cuenta en dólares entra a cartera con su valor en pesos, por la TRM
                            oficial o por el valor exacto que se escriba. */}
                        {issueIsUsd && (
                            <UsdToPesosFields
                                idPrefix="issue-usd"
                                rate={issueForm.exchangeRate}
                                rateSource={issueForm.exchangeRateSource}
                                rateDate={issueForm.exchangeRateDate}
                                rateStatus={rateStatus}
                                onLoadRate={loadOfficialRate}
                                onRateChange={(exchangeRate) => setIssueForm((current) => ({ ...current, exchangeRate, exchangeRateSource: 'MANUAL', exchangeRateDate: null }))}
                                copValue={issueForm.amountCopEdited ? issueForm.amountCop : (issueCopValue ?? '')}
                                copEdited={issueForm.amountCopEdited}
                                onCopChange={(amountCop) => setIssueForm((current) => ({ ...current, amountCop, amountCopEdited: true }))}
                                onCopReset={() => setIssueForm((current) => ({ ...current, amountCop: '', amountCopEdited: false }))}
                            />
                        )}
                        {issueCopValue !== null && Math.abs(Number(issueCopValue) - Number(debtToIssue?.amount || 0)) > 0.005 && (
                            <p className="text-xs text-amber-600 dark:text-amber-400">
                                {isCorrecting
                                    ? `Hoy la cuenta vale ${formatCurrency(debtToIssue?.amount || 0)} en cartera. Al guardar pasará a ${formatCurrency(issueCopValue)}.`
                                    : `El valor causado de la obligación es ${formatCurrency(debtToIssue?.amount || 0)}. Al emitir, la obligación pasará a ${formatCurrency(issueCopValue)}.`}
                            </p>
                        )}
                        {isCorrecting && (
                            <label className="block space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200">
                                <span className="block">Qué se corrigió <span className="text-zinc-400">(opcional)</span></span>
                                <input maxLength={300} value={issueForm.reason || ''}
                                    onChange={(event) => setIssueForm((current) => ({ ...current, reason: event.target.value }))}
                                    placeholder="Ej.: se digitó 120.000, eran 1.200.000."
                                    className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" />
                            </label>
                        )}
                        {noticeError && <p role="alert" className="text-sm text-destructive">{noticeError}</p>}
                        <DialogFooter>
                            <button type="button" onClick={() => { setDebtToIssue(null); setIssueForm(null); setIsCorrecting(false); }} className="rounded-lg border border-zinc-200 px-4 py-2 text-sm dark:border-white/10">Cancelar</button>
                            <button type="submit" disabled={isIssuing || issueTotal <= 0 || !issueIdentityReady || !issueMoneyReady} className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#009EB9] px-4 py-2 text-sm font-semibold text-white hover:bg-[#008CA4] disabled:opacity-50">
                                {isIssuing && <Loader2 className="h-4 w-4 animate-spin" />}{isCorrecting ? 'Guardar y rehacer PDF' : 'Emitir cuenta de cobro'}
                            </button>
                        </DialogFooter>
                    </form>}
                </DialogContent>
            </Dialog>

            <Dialog open={!!paymentToReverse} onOpenChange={(open) => !open && setPaymentToReverse(null)}>
                <DialogContent className="sm:max-w-md dark:bg-zinc-900">
                    <DialogHeader>
                        <DialogTitle>{isCashPayment(paymentToReverse?.payment) ? 'Revertir abono' : 'Revertir ajuste'}</DialogTitle>
                        <DialogDescription>
                            {isCashPayment(paymentToReverse?.payment)
                                ? 'El abono se conserva en la bitácora marcado como revertido y deja de descontar saldo. El ingreso que generó queda anulado; si el abono se aplicó sobre un ingreso que ya estaba registrado, ese ingreso se conserva y vuelve a quedar disponible.'
                                : `${settlementKindLabel(paymentToReverse?.payment?.kind)}: se conserva en la bitácora marcado como revertido y deja de descontar saldo. La deuda vuelve a quedar pendiente por ese valor. No había ingreso que anular.`}
                        </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleReversePayment} className="space-y-4">
                        <div className="rounded-lg bg-zinc-50 px-3 py-2.5 text-sm dark:bg-white/5">
                            <span className="text-zinc-500">{settlementKindLabel(paymentToReverse?.payment?.kind) === 'Pago' ? 'Abono' : settlementKindLabel(paymentToReverse?.payment?.kind)}</span>
                            <strong className="float-right text-zinc-900 dark:text-white">{formatCurrency(paymentToReverse?.payment?.amount || 0)}</strong>
                            <p className="mt-1 text-xs text-zinc-500">
                                {paymentToReverse?.debt?.clientName || ''}
                                {paymentToReverse?.debt?.period ? ` · Periodo ${formatFinancialPeriod(paymentToReverse.debt.period)}` : ''}
                            </p>
                        </div>
                        <label className="block space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200">
                            Motivo
                            <textarea required rows={3} maxLength={300} value={reversalReason}
                                onChange={(event) => setReversalReason(event.target.value)}
                                placeholder="Ej.: el valor se digitó mal, eran 500.000 y quedó en 500."
                                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" />
                        </label>
                        {noticeError && <p role="alert" className="text-sm text-destructive">{noticeError}</p>}
                        <DialogFooter>
                            <button type="button" onClick={() => setPaymentToReverse(null)} className="rounded-lg border border-zinc-200 px-4 py-2 text-sm dark:border-white/10">Cancelar</button>
                            <button type="submit" disabled={isReversingPayment || !reversalReason.trim()} className="inline-flex items-center justify-center gap-2 rounded-lg bg-destructive px-4 py-2 text-sm font-semibold text-white hover:bg-destructive/90 disabled:opacity-50">
                                {isReversingPayment && <Loader2 className="h-4 w-4 animate-spin" />}{isCashPayment(paymentToReverse?.payment) ? 'Revertir abono' : 'Revertir ajuste'}
                            </button>
                        </DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>

            {payrollPayment && (
                <PayrollPaymentDialog transaction={payrollPayment} collaboratorName={payrollPayment.collaboratorName}
                    accounts={financialAccounts?.accounts || []} formatCurrency={formatCurrency}
                    onClose={() => setPayrollPayment(null)}
                    onSaved={async (message) => { setPayrollPayment(null); await handlePayrollChanged(message); }} />
            )}

            <Dialog open={isPayrollContractEditorOpen} onOpenChange={setIsPayrollContractEditorOpen}>
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg dark:bg-zinc-900">
                    <DialogHeader>
                        <DialogTitle>{editingPayrollContract ? 'Editar contrato' : 'Nuevo contrato'}</DialogTitle>
                        <DialogDescription>La vigencia determina en cuáles meses se incluye al colaborador al generar la nómina.</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleSavePayrollContract} className="space-y-4">
                        {noticeError && <p role="alert" className="text-sm text-destructive brain-destructive-text">{noticeError}</p>}
                        <div className="grid gap-4 sm:grid-cols-2">
                            {!editingPayrollContract && <label className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200 sm:col-span-2">Persona de Terceros<Select required aria-label="Persona del contrato" className="w-full min-h-11 rounded-lg border border-zinc-200 px-3 dark:bg-zinc-950" value={payrollContractForm.partySelection || ''} onChange={event => { const choice=payrollPartyChoices?.thirdParties.find(p=>p.id===event.target.value); setPayrollContractForm(current=>({...current,partySelection:event.target.value,name:choice?.name||''})); }}><option value="">Selecciona la persona</option>{payrollPartyChoices?.thirdParties.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</Select><p className="brain-type-help">Si es una persona nueva, crea primero su ficha en Terceros.</p></label>}
                            <label className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200">Colaborador<input required readOnly={!editingPayrollContract || !!editingPayrollContract?.partyId} value={payrollContractForm.name} onChange={(event) => setPayrollContractForm((current) => ({ ...current, name: event.target.value }))} className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" /></label>
                            <label className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200">Cargo<input value={payrollContractForm.position} onChange={(event) => setPayrollContractForm((current) => ({ ...current, position: event.target.value }))} className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" /></label>
                            <label className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200"><span className="block">Inicio</span><BrainDatePicker ariaLabel="Inicio del contrato" value={payrollContractForm.startDate} onChange={(value) => setPayrollContractForm((current) => ({ ...current, startDate: value }))} className="rounded-lg py-2.5" /></label>
                            <label className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200"><span className="block">Terminación</span><BrainDatePicker ariaLabel="Terminación del contrato" isClearable placeholder="Contrato activo" value={payrollContractForm.endDate} onChange={(value) => setPayrollContractForm((current) => ({ ...current, endDate: value }))} className="rounded-lg py-2.5" /></label>
                            <label className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200">Salario base mensual<MoneyInput required min="0" value={payrollContractForm.baseSalary} onChange={(baseSalary) => setPayrollContractForm((current) => ({ ...current, baseSalary }))} className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" /></label>
                            <label className="space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200">Seguridad social<MoneyInput required min="0" value={payrollContractForm.socialSecurity} onChange={(socialSecurity) => setPayrollContractForm((current) => ({ ...current, socialSecurity }))} className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm dark:border-white/10 dark:bg-zinc-950 dark:text-white" /></label>
                            <div className="rounded-lg bg-zinc-50 p-3 sm:col-span-2 dark:bg-white/5"><span className="brain-type-label">Total mensual del contrato</span><p className="brain-type-value mt-1">{formatCurrency(Number(payrollContractForm.baseSalary || 0) + Number(payrollContractForm.socialSecurity || 0))}</p><p className="brain-type-help mt-1">Se aplica al generar nuevos meses. Un borrador existente se revisa antes de actualizarlo; los pagos anteriores se conservan.</p></div>
                        </div>
                        <DialogFooter><button type="button" onClick={() => setIsPayrollContractEditorOpen(false)} className="brain-button-quiet px-4">Cancelar</button><button type="submit" disabled={isSavingPayrollContract} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50">{isSavingPayrollContract && <Loader2 className="h-4 w-4 animate-spin" />}{editingPayrollContract ? 'Guardar y revisar nómina' : 'Guardar contrato'}</button></DialogFooter>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    );
};

const emptyPayrollContractForm = (year) => ({
    name: '',
    position: '',
    baseSalary: '',
    socialSecurity: '0',
    monthlyTotal: '',
    startDate: `${year}-01-01`,
    endDate: ''
});

// Premium pulsing Skeleton Screen component
export default FinancialDashboard;
