import Select from '@/components/ui/Select';
import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
    Search,
    Plus,
    Copy,
    ExternalLink,
    Calendar,
    Building2,
    User as UserIcon,
    FileText,
    MoreVertical,
    CheckCircle2,
    Clock,
    Download,
    Filter,
    Loader2,
    Pencil,
    MessageCircle,
    Send
} from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { useAgency } from '@/context/AgencyContext';
import { proposalWhatsAppText, whatsAppLink } from '@/lib/quotationDelivery';
import { useNavigate } from 'react-router-dom';
import { useNavigateFrom } from '@/components/layout/BackToOrigin';
import { useNavigationSelection } from '@/hooks/useNavigationSelection';
import { toast } from 'react-hot-toast';
import { QuotationEmailDialog } from './QuotationSendEmail';
import { UseAsBaseButton, UseAsBaseDialog } from './QuotationBase';
import { RejectedBadge, RejectQuotationButton, RejectQuotationDialog, ReopenQuotationButton } from './QuotationReject';
import { QuotationReviewDialog, ReviewBadge, ReviewButton } from './QuotationInternalReview';
import { DeleteQuotationButton, DeleteQuotationDialog, RestoreQuotationButton, useQuotationTrashAccess } from './QuotationTrash';

// Comercial registra la aprobación (punto 3 de la solicitud de Elisa, 29 de octubre de 2026): el cliente aprobó por
// WhatsApp, por correo o en una reunión. Es la misma aprobación que la del enlace y abre la formalización del proyecto.
const quotationScenarios = (quotation) => {
    const seen = new Map();
    for (const item of Array.isArray(quotation?.items) ? quotation.items : []) {
        if (item?.scenarioId && !seen.has(item.scenarioId)) seen.set(item.scenarioId, item.scenarioName || 'Escenario');
    }
    return [...seen].map(([id, name]) => ({ id, name }));
};

function RegisterApprovalDialog({ quotation, onClose }) {
    const queryClient = useQueryClient();
    const scenarios = quotationScenarios(quotation);
    const [scenarioId, setScenarioId] = useState(scenarios.length === 1 ? scenarios[0].id : '');
    const [saving, setSaving] = useState(false);
    const [problem, setProblem] = useState('');
    const confirm = async () => {
        if (scenarios.length && !scenarioId) { setProblem('Elige el escenario que aprobó el cliente.'); return; }
        setSaving(true);
        try {
            const response = await fetch(`${getApiBaseUrl()}/api/quotations/${quotation.id}/accept`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
                body: JSON.stringify({ scenarioId: scenarioId || undefined, expectedUpdatedAt: quotation.updated_at })
            });
            const body = await response.json().catch(() => ({}));
            if (!response.ok) {
                console.error('[Cotizaciones] Aprobación no registrada:', body);
                setProblem(body.error || 'No pudimos registrar la aprobación.');
                return;
            }
            await queryClient.invalidateQueries({ queryKey: ['quotations-list'] });
            toast.success('Aprobación registrada. Administración ya tiene la solicitud.');
            onClose();
        } catch (error) {
            console.error('[Cotizaciones] Aprobación no registrada:', error);
            setProblem('No pudimos registrar la aprobación.');
        } finally {
            setSaving(false);
        }
    };
    return (
        <Dialog open onOpenChange={(next) => !next && !saving && onClose()}>
            <DialogContent data-register-approval className="sm:max-w-md dark:bg-zinc-900">
                <DialogHeader>
                    <DialogTitle>Registrar aprobación</DialogTitle>
                    <DialogDescription>
                        {quotation.client_company || quotation.client_name} aprobó la {quotation.consecutive_formatted} por fuera del enlace. Se abre la formalización del proyecto y Administración recibe la solicitud.
                    </DialogDescription>
                </DialogHeader>
                {scenarios.length > 0 && (
                    <label className="block space-y-1.5 text-sm"><span className="block">Escenario aprobado</span>
                        <Select className="min-h-11 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-zinc-950" value={scenarioId}
                            onChange={(event) => { setScenarioId(event.target.value); setProblem(''); }} aria-label="Escenario aprobado">
                            <option value="">Elige el escenario</option>
                            {scenarios.map((scenario) => <option key={scenario.id} value={scenario.id}>{scenario.name}</option>)}
                        </Select>
                    </label>
                )}
                {problem && <p role="alert" className="brain-destructive-text text-destructive text-sm">{problem}</p>}
                <DialogFooter>
                    <button type="button" className="min-h-11 rounded-lg px-4 text-sm" onClick={onClose} disabled={saving}>Cancelar</button>
                    <button type="button" onClick={confirm} disabled={saving} data-register-approval-confirm
                        className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                        {saving ? 'Registrando…' : 'Registrar aprobación'}
                    </button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

const QuotationList = () => {
    const agency = useAgency();
    const navigate = useNavigate();
    const navigateFrom = useNavigateFrom();
    const [navigation, updateNavigation] = useNavigationSelection();
    const searchTerm = navigation.get('q') || '';
    const statusFilter = ['ALL', 'ACTIVA', 'EXPIRADA', 'APROBADA', 'RECHAZADA', 'BORRADOR', 'REEMPLAZADA', 'ELIMINADA'].includes(navigation.get('status')) ? navigation.get('status') : 'ALL';
    const setSearchTerm = q => updateNavigation({ q });
    const setStatusFilter = status => updateNavigation({ status });
    const [downloadingId, setDownloadingId] = useState(null);
    const [approving, setApproving] = useState(null);
    const [deleting, setDeleting] = useState(null);
    const canTrash = useQuotationTrashAccess();

    const { data: quotations = [], isLoading } = useQuery({
        queryKey: ['quotations-list'],
        queryFn: async () => {
            const res = await fetch(`${getApiBaseUrl()}/api/quotations`, {
                headers: {
                    'Authorization': `Bearer ${localStorage.getItem('authToken')}`
                }
            });
            if (!res.ok) throw new Error("Failed to fetch quotations");
            return await res.json();
        }
    });

    const filteredQuotations = quotations.filter(q => {
        const matchesSearch = q.client_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                             q.consecutive_formatted?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                             (q.client_company && q.client_company.toLowerCase().includes(searchTerm.toLowerCase()));
        // Un borrador reemplazado al emitir otra de la misma oportunidad (13 de noviembre de 2026) se conserva,
        // pero no estorba: solo sale con su propio filtro.
        const matchesStatus = statusFilter === 'ALL'
            ? q.status !== 'REEMPLAZADA' && q.status !== 'ELIMINADA'
            : (statusFilter === 'ACTIVA' && q.status === 'ACTIVA' && !q.isExpired)
            || (statusFilter === 'EXPIRADA' && q.isExpired)
            || (statusFilter === 'APROBADA' && q.status === 'APROBADA')
            || (statusFilter === 'RECHAZADA' && q.status === 'RECHAZADA')
            || (statusFilter === 'BORRADOR' && q.status === 'BORRADOR')
            || (statusFilter === 'REEMPLAZADA' && q.status === 'REEMPLAZADA')
            || (statusFilter === 'ELIMINADA' && q.status === 'ELIMINADA');
        return matchesSearch && matchesStatus;
    });

    const downloadPDF = async (id, consecutive) => {
        setDownloadingId(id);
        try {
            const response = await fetch(`${getApiBaseUrl()}/api/quotations/${id}/pdf`, {
                method: 'GET',
                headers: {
                    'Authorization': `Bearer ${localStorage.getItem('authToken')}`
                }
            });

            if (!response.ok) throw new Error("Failed to generate PDF");

            // explicitly get blob to avoid JSON parsing crashes
            const blob = await response.blob();
            if (blob.size === 0) throw new Error("Empty PDF received");

            const url = window.URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', `Propuesta_${consecutive}.pdf`);
            document.body.appendChild(link);
            link.click();

            // Cleanup
            document.body.removeChild(link);
            window.URL.revokeObjectURL(url);

            toast.success("PDF descargado con éxito");
        } catch (error) {
            toast.error("Error al generar PDF");
        } finally {
            setDownloadingId(null);
        }
    };

    const copyLink = (uuid) => {
        const link = `${window.location.origin}/cotizaciones/ver/${uuid}`;
        navigator.clipboard.writeText(link);
        toast.success("Enlace copiado al portapapeles");
    };

    // Enviar la propuesta (reunión del 4 de noviembre de 2026): por correo la manda el servidor con el enlace y el PDF;
    // por WhatsApp la manda la persona desde su teléfono con el mensaje ya escrito, y el servidor solo lo registra.
    const recordSend = async (quotation, channel) => {
        const response = await fetch(`${getApiBaseUrl()}/api/quotations/${quotation.id}/send`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
            body: JSON.stringify({ channel })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'No pudimos enviar la propuesta');
        return data;
    };
    // El correo no sale al tocar el botón: se abre para revisar destinatario, asunto y mensaje (2 de diciembre de 2026).
    const [emailing, setEmailing] = useState(null);
    const [rejecting, setRejecting] = useState(null);
    const [basing, setBasing] = useState(null);
    const [reviewing, setReviewing] = useState(null);
    const whatsAppQuotation = async (quotation) => {
        const link = `${window.location.origin}/cotizaciones/ver/${quotation.uuid_slug}`;
        const url = whatsAppLink(quotation.client_phone, proposalWhatsAppText({ consecutive: quotation.consecutive, clientName: quotation.client_name, clientCompany: quotation.client_company, link, issuerName: !agency.originalBrand ? agency.name : undefined }));
        if (!url) { toast.error('La cotización no tiene un celular del cliente'); return; }
        window.open(url, '_blank', 'noopener');
        try {
            const result = await recordSend(quotation, 'WHATSAPP');
            toast.success(result.recorded ? 'Registrado en el CRM como enviada por WhatsApp' : 'WhatsApp abierto; sin oportunidad en el CRM');
        } catch (error) {
            console.error('[QuotationList] WhatsApp record failed:', error);
            toast.error(error.message);
        }
    };

    const formatCurrency = (val, currency) => {
        return new Intl.NumberFormat('es-CO', {
            style: 'currency',
            currency: currency || 'COP',
            minimumFractionDigits: 0
        }).format(val);
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Historial de Cotizaciones</h1>
                    <p className="text-zinc-500 mt-1 text-sm">Auditoría comercial y gestión de propuestas.</p>
                </div>
                <Button onClick={() => navigateFrom('/cotizaciones/nueva')} className="rounded-xl flex items-center gap-2">
                    <Plus className="w-4 h-4" /> Nueva Cotización
                </Button>
            </div>

            <Card className="p-4 bg-zinc-50/50 dark:bg-zinc-900/50 border-zinc-200 dark:border-zinc-800 flex flex-col md:flex-row gap-4">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-3 w-4 h-4 text-zinc-400" />
                    <input
                        type="text"
                        placeholder="Buscar por cliente, empresa o consecutivo..."
                        className="w-full bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl pl-10 pr-4 py-2 text-sm outline-none focus:ring-2 ring-primary/20"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
                <div className="flex items-center gap-2 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2">
                    <Filter className="w-4 h-4 text-zinc-400" />
                    <Select
                        className="bg-transparent text-sm outline-none font-medium"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                    >
                        <option value="ALL">Todos los Estados</option>
                        <option value="ACTIVA">Emitidas (Activas)</option>
                        <option value="EXPIRADA">Expiradas</option>
                        <option value="APROBADA">Aprobadas</option>
                        <option value="BORRADOR">Borradores</option>
                        <option value="RECHAZADA">Rechazadas</option>
                        <option value="REEMPLAZADA">Reemplazadas</option>
                        {canTrash && <option value="ELIMINADA">Papelera</option>}
                    </Select>
                </div>
            </Card>

            <Card className="overflow-hidden border-zinc-200 dark:border-zinc-800">
                <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                        <thead className="bg-zinc-50 dark:bg-zinc-900/50 border-b border-zinc-200 dark:border-zinc-800">
                            <tr>
                                <th className="px-6 py-4 font-medium text-xs text-zinc-500">Consecutivo</th>
                                <th className="px-6 py-4 font-medium text-xs text-zinc-500">Fecha</th>
                                <th className="px-6 py-4 font-medium text-xs text-zinc-500">Cliente / Empresa</th>
                                <th className="px-6 py-4 font-medium text-xs text-zinc-500">Emisor</th>
                                <th className="px-6 py-4 font-medium text-xs text-zinc-500">Total</th>
                                <th className="px-6 py-4 font-medium text-xs text-zinc-500">Estado</th>
                                <th className="px-6 py-4 font-medium text-xs text-zinc-500 text-right">Acciones</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                            {isLoading ? (
                                <tr>
                                    <td colSpan="7" className="px-6 py-12 text-center text-zinc-400">Cargando cotizaciones...</td>
                                </tr>
                            ) : filteredQuotations.length === 0 ? (
                                <tr>
                                    <td colSpan="7" className="px-6 py-12 text-center text-zinc-400">No se encontraron cotizaciones.</td>
                                </tr>
                            ) : (
                                filteredQuotations.map((q) => (
                                    <tr key={q.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50 transition-colors group">
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <span className="font-bold text-primary">{q.consecutive_formatted}</span>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-zinc-500">
                                            <div className="flex items-center gap-2">
                                                <Calendar className="w-3.5 h-3.5" />
                                                {new Date(q.created_at).toLocaleDateString('es-ES')}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="flex flex-col">
                                                <span className="font-bold">{q.client_company || q.client_name}</span>
                                                {q.client_company && <span className="text-xs text-zinc-500">{q.client_name}</span>}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <span className={cn(
                                                "px-2 py-1 rounded-full text-xs font-medium border",
                                                q.emisor_type === 'BRAIN_STUDIO'
                                                    ? "bg-indigo-50 text-indigo-600 border-indigo-100 dark:bg-indigo-900/20 dark:text-indigo-400 dark:border-indigo-800"
                                                    : "bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:border-zinc-700"
                                            )}>
                                                {q.emisor_type === 'BRAIN_STUDIO' ? (!agency.originalBrand ? agency.name : 'Brain Studio') : (!agency.originalBrand ? 'Persona natural' : 'Francisco Villa')}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap font-bold">
                                            <div className="flex flex-col">
                                                <span>{Array.isArray(q.items) && q.items.some((item) => item?.scenarioId) && q.status !== 'APROBADA'
                                                    ? `${new Set(q.items.map((item) => item.scenarioId).filter(Boolean)).size} escenarios`
                                                    : formatCurrency(q.total_amount, q.currency)}</span>
                                                {q.status === 'APROBADA' && q.items?.find((item) => item.selectedScenario)?.scenarioName && (
                                                    <span className="mt-1 text-xs font-semibold text-[#00859C]">{q.items.find((item) => item.selectedScenario).scenarioName}</span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            {q.status === 'APROBADA' ? (
                                                <span className="flex items-center gap-1 text-violet-600 text-xs font-bold bg-violet-50 dark:bg-violet-950/20 px-2 py-1 rounded-full w-fit border border-violet-100 dark:border-violet-900/30">
                                                    <CheckCircle2 className="w-3 h-3" /> Aprobada
                                                </span>
                                            ) : q.status === 'BORRADOR' ? (
                                                <span className="flex items-center gap-1 text-zinc-400 text-xs font-bold bg-zinc-100 dark:bg-zinc-800 px-2 py-1 rounded-full w-fit">
                                                    <FileText className="w-3 h-3" /> Borrador
                                                </span>
                                            ) : q.status === 'RECHAZADA' ? (
                                                <RejectedBadge quotation={q} />
                                            ) : q.status === 'REEMPLAZADA' ? (
                                                <span data-quotation-replaced className="flex items-center gap-1 text-zinc-400 text-xs font-bold bg-zinc-100 dark:bg-zinc-800 px-2 py-1 rounded-full w-fit">
                                                    <FileText className="w-3 h-3" /> Reemplazada
                                                </span>
                                            ) : q.status === 'ELIMINADA' ? (
                                                <span data-quotation-deleted className="flex items-center gap-1 text-zinc-400 text-xs font-bold bg-zinc-100 dark:bg-zinc-800 px-2 py-1 rounded-full w-fit"
                                                    title={q.deleted_by_name ? `La eliminó ${q.deleted_by_name}` : undefined}>
                                                    <FileText className="w-3 h-3" /> Eliminada
                                                </span>
                                            ) : q.isExpired ? (
                                                <span className="flex items-center gap-1 text-red-500 text-xs font-bold bg-red-50 dark:bg-red-950/20 px-2 py-1 rounded-full w-fit border border-red-100 dark:border-red-900/30">
                                                    <Clock className="w-3 h-3" /> Expirada
                                                </span>
                                            ) : (
                                                <span className="flex items-center gap-1 text-emerald-500 text-xs font-bold bg-emerald-50 dark:bg-emerald-950/20 px-2 py-1 rounded-full w-fit border border-emerald-100 dark:border-emerald-900/30">
                                                    <CheckCircle2 className="w-3 h-3" /> Activa
                                                </span>
                                            )}
                                            <ReviewBadge quotation={q} />
                                        </td>
                                        {/* Las acciones bajan a una segunda línea en vez de empujar la tabla hacia la derecha (Rodny, 4 de
                                            diciembre de 2026: con la revisión interna no veía «Descargar PDF», quedaba fuera de la pantalla). */}
                                        <td className="px-6 py-4 text-right" data-quotation-actions>
                                            {q.status === 'ELIMINADA' ? (
                                                <div className="flex items-center justify-end">{canTrash && <RestoreQuotationButton quotation={q} />}</div>
                                            ) : q.status === 'RECHAZADA' ? (
                                                <div className="flex items-center justify-end gap-2"><ReopenQuotationButton quotation={q} /><UseAsBaseButton quotation={q} onOpen={setBasing} />{canTrash && <DeleteQuotationButton quotation={q} onOpen={setDeleting} />}</div>
                                            ) : (
                                            <div className="ml-auto flex max-w-[14rem] flex-wrap items-center justify-end gap-2">
                                                {q.status === 'ACTIVA' && !q.isExpired && (
                                                    <button
                                                        onClick={() => setApproving(q)}
                                                        data-register-approval-open={q.id}
                                                        className="p-2 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg text-zinc-500 transition-colors"
                                                        title="Registrar aprobación"
                                                        aria-label={`Registrar aprobación de ${q.consecutive_formatted}`}
                                                    >
                                                        <CheckCircle2 className="w-4 h-4" />
                                                    </button>
                                                )}
                                                {q.status !== 'APROBADA' && (
                                                    <button
                                                        onClick={() => navigateFrom(`/cotizaciones/editar/${q.id}`)}
                                                        className="p-2 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg text-zinc-500 transition-colors"
                                                        title="Editar cotización"
                                                    >
                                                        <Pencil className="w-4 h-4" />
                                                    </button>
                                                )}
                                                <button
                                                    onClick={() => downloadPDF(q.id, q.consecutive_formatted)}
                                                    disabled={downloadingId === q.id}
                                                    className="p-2 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg text-zinc-500 transition-colors disabled:opacity-50"
                                                    title="Descargar PDF"
                                                >
                                                    {downloadingId === q.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                                                </button>
                                                <button
                                                    onClick={() => copyLink(q.uuid_slug)}
                                                    className="p-2 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg text-zinc-500 transition-colors"
                                                    title="Copiar enlace público"
                                                >
                                                    <Copy className="w-4 h-4" />
                                                </button>
                                                <UseAsBaseButton quotation={q} onOpen={setBasing} />
                                                <ReviewButton quotation={q} onOpen={setReviewing} />
                                                {['BORRADOR', 'ACTIVA'].includes(q.status) && <RejectQuotationButton quotation={q} onOpen={setRejecting} />}
                                                {!['BORRADOR', 'ELIMINADA'].includes(q.status) && (
                                                    <button
                                                        onClick={() => setEmailing(q)}
                                                        data-quotation-send-email={q.id}
                                                        className="p-2 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg text-zinc-500 transition-colors"
                                                        title="Enviar por correo (revisas el mensaje antes)"
                                                        aria-label={`Enviar ${q.consecutive_formatted} por correo`}
                                                    >
                                                        <Send className="w-4 h-4" />
                                                    </button>
                                                )}
                                                {q.status !== 'BORRADOR' && q.client_phone && (
                                                    <button
                                                        onClick={() => whatsAppQuotation(q)}
                                                        data-quotation-send-whatsapp={q.id}
                                                        className="p-2 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg text-zinc-500 transition-colors"
                                                        title={`Enviar por WhatsApp al ${q.client_phone}`}
                                                        aria-label={`Enviar ${q.consecutive_formatted} por WhatsApp`}
                                                    >
                                                        <MessageCircle className="w-4 h-4" />
                                                    </button>
                                                )}
                                                <button
                                                    onClick={() => navigate(`/cotizaciones/ver/${q.uuid_slug}`)}
                                                    className="p-2 hover:bg-zinc-200 dark:hover:bg-zinc-700 rounded-lg text-zinc-500 transition-colors"
                                                    title="Ver propuesta"
                                                >
                                                    <ExternalLink className="w-4 h-4" />
                                                </button>
                                                {canTrash && <DeleteQuotationButton quotation={q} onOpen={setDeleting} />}
                                            </div>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            </Card>
            {approving && <RegisterApprovalDialog quotation={approving} onClose={() => setApproving(null)} />}
            {basing && <UseAsBaseDialog quotation={basing} onClose={() => setBasing(null)} onChoose={(quotationBase) => navigateFrom('/cotizaciones/nueva', { state: { quotationBase } })} />}
            {reviewing && <QuotationReviewDialog quotationId={reviewing.id} onClose={() => setReviewing(null)} />}
            {rejecting && <RejectQuotationDialog quotation={rejecting} onClose={() => setRejecting(null)} />}
            {emailing && <QuotationEmailDialog quotation={emailing} onClose={() => setEmailing(null)} />}
            {deleting && <DeleteQuotationDialog quotation={deleting} onClose={() => setDeleting(null)} />}
        </div>
    );
};

export default QuotationList;
