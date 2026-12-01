import { agencyTimeZone } from '@/lib/agencyTime';
import { useAgency } from '@/context/AgencyContext';
import { AgencyLogo, agencyBrandAttributes } from '@/components/agency/AgencyBrand';
import './agencyQuotation.css';
import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import {
    AlertCircle,
    Calendar,
    CheckCircle2,
    Clock,
    Download,
    FileText,
    Paperclip,
    Mail,
    MessageCircle,
    ShieldCheck,
    Smartphone
} from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { calculateQuotationTotals, groupQuotationScenarios } from '@/services/quotationDomainService';
import { parseContractTermsText } from '@/services/quotationContractTerms';
import { formatExecution, formatHoursLimit, paymentPlanForScenario } from '@/services/quotationProposalDetails';
import { formatFileSize } from '@/lib/quotationAttachments';
import { ProposalRichText, ProposalPayments, ProposalTimeline, ProposalClosing } from '@/components/modules/Quotations/ProposalContent';

const WHATSAPP_NUMBER = '573004329276';

const agencyContactNumber = (agency, quotation) => agency.originalBrand && !quotation?.emisor_data?.agencyIssuer ? WHATSAPP_NUMBER
    : String(quotation?.emisor_data?.whatsapp || '').replace(/[^0-9]/g, '');

const formatDate = (value) => new Date(value).toLocaleDateString('es-CO', {
    day: 'numeric',
    timeZone: agencyTimeZone(),
    month: 'long',
    year: 'numeric'
});

/**
 * La propuesta tal como la ve el cliente. La usan el enlace público y la vista previa del borrador (Francisco, 28 de
 * noviembre de 2026: «quiero ver la propuesta antes de emitirla»). En la vista previa nada se puede aceptar ni enviar.
 */
export const QuotationClientView = ({ quotation, preview = false, onAccept = () => {}, accepting = false, acceptanceError = '', onAcceptanceError = () => {} }) => {
    const agency = useAgency();
    const contactNumber = agencyContactNumber(agency, quotation);
    const contactEmail = quotation?.emisor_data?.agencyIssuer ? quotation.emisor_data.email : null;
    const confirm = useConfirmDialog();
    const [selectedScenarioId, setSelectedScenarioId] = useState('');
    const formatCurrency = (value) => new Intl.NumberFormat('es-CO', {
        style: 'currency',
        currency: quotation?.currency || 'COP',
        minimumFractionDigits: quotation?.currency === 'USD' ? 2 : 0,
        maximumFractionDigits: quotation?.currency === 'USD' ? 2 : 0
    }).format(Number(value) || 0);

    const contactIssuer = (message) => {
        if (preview) return;
        if (contactEmail) {
            window.location.href = `mailto:${contactEmail}?subject=${encodeURIComponent(message)}`;
            return;
        }
        window.open(`https://wa.me/${contactNumber}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
    };

    const handleAccept = async () => {
        if (scenarios.length > 0 && !selectedScenarioId) {
            onAcceptanceError('Selecciona primero uno de los escenarios.');
            return;
        }
        const chosenScenario = scenarios.find(({ id }) => id === selectedScenarioId);
        const accepted = await confirm({
            title: 'Aceptar cotización',
            description: `Confirmas la aprobación de la propuesta ${quotation.consecutive_formatted}${chosenScenario ? ` con la opción “${chosenScenario.name}”` : ''}. ${agency.name} recibirá una notificación para continuar contigo.`,
            confirmLabel: 'Confirmar aceptación',
            cancelLabel: 'Volver',
            tone: 'primary'
        });
        if (!accepted) return;
        onAccept(selectedScenarioId);
    };

    const isBrain = quotation.emisor_type === 'BRAIN_STUDIO';
    const isApproved = quotation.status === 'APROBADA';
    const scenarios = groupQuotationScenarios(quotation.items || []);
    const approvedScenario = scenarios.find(({ selected }) => selected);
    const visibleScenarios = isApproved && approvedScenario ? [approvedScenario] : scenarios;
    const chosenScenario = approvedScenario || scenarios.find(({ id }) => id === selectedScenarioId);
    const chosenAmounts = chosenScenario
        ? calculateQuotationTotals(chosenScenario.items, quotation.is_tax_exempt || quotation.currency === 'USD', {
            durationMonths: quotation.duration_months || 1,
            discountType: chosenScenario.discountType,
            discountValue: chosenScenario.discountValue
        })
        : null;
    const quotationAmounts = calculateQuotationTotals(quotation.items || [], quotation.is_tax_exempt || quotation.currency === 'USD', {
        durationMonths: quotation.duration_months || 1,
        discountType: quotation.discount_type,
        discountValue: quotation.discount_value
    });
    const displayedAmounts = chosenAmounts || quotationAmounts;
    const displayedDiscountLabel = chosenScenario?.discountLabel || quotation.discount_label || 'Descuento';
    const terms = parseContractTermsText(quotation.terms_and_conditions);
    const details = quotation.proposal_details;
    // «Antes / ahora por mes» (Francisco, 28 de noviembre de 2026): sin esto el cliente veía la mensualidad completa y
    // solo el ahorro del año entero.
    const showMonthlyDiscount = displayedAmounts.monthlySubtotal > 0 && displayedAmounts.discountAmount > 0 && displayedAmounts.monthlyAfterDiscount < displayedAmounts.monthlySubtotal;
    const hideItemPrices = Boolean(details?.hideItemPrices);
    const itemRatio = quotationAmounts.discountAmount > 0 && quotationAmounts.grossSubtotal > 0 ? quotationAmounts.subtotal / quotationAmounts.grossSubtotal : 1;
    const heroMonthly = scenarios.length === 0 && quotationAmounts.monthlySubtotal > 0 ? quotationAmounts : null;

    return (
        <div {...agencyBrandAttributes(agency)} className="agency-quotation min-h-screen bg-[#f7f7fa] text-zinc-950 dark:bg-zinc-950 dark:text-white">
            <div className="quotation-stripe h-1 bg-violet-600" />
            {preview && <div role="status" data-quotation-preview-banner className="border-b border-brand-yellow/40 bg-brand-yellow/10 px-5 py-3 text-center text-sm font-medium text-zinc-800 dark:text-zinc-100 sm:px-8">Vista previa: así la verá el cliente. Todavía no se ha enviado.</div>}

            <header className="border-b border-zinc-200 bg-white px-5 py-5 dark:border-zinc-800 dark:bg-zinc-900 sm:px-8">
                <div className="mx-auto flex max-w-6xl items-center justify-between gap-5">
                    <div className="flex min-w-0 items-center gap-3">
                        <AgencyLogo agency={agency} className="h-10 w-auto max-w-16 shrink-0 object-contain sm:max-w-28" fallback={
                            isBrain && agency.originalBrand && !quotation.emisor_data?.agencyIssuer ? (
                                <img src="/brainstudio-logo.png" alt="Brainstudio" className="h-10 w-10 shrink-0 object-contain" />
                            ) : (
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-zinc-950 text-sm font-bold text-white dark:bg-white dark:text-zinc-950">{agency.originalBrand && !quotation.emisor_data?.agencyIssuer ? 'FV' : agency.name.slice(0, 1)}</div>
                            )
                        } />
                        <div className="min-w-0">
                            <p className="truncate text-base font-bold">{isBrain ? agency.name : quotation.emisor_data?.nombre}</p>
                            <p className={quotation.emisor_data?.agencyIssuer ? "break-words text-xs text-zinc-500" : "truncate text-xs text-zinc-500"}>
                                {isBrain ? `${quotation.emisor_data?.razonSocial} · NIT ${quotation.emisor_data?.nit}` : quotation.emisor_data?.identificacion}
                            </p>
                        </div>
                    </div>
                    <div className="shrink-0 text-right">
                        <p className="text-xs font-medium text-zinc-400">Propuesta</p>
                        <p className="mt-0.5 text-sm font-bold text-violet-700 dark:text-violet-300 quotation-accent-ink">{quotation.consecutive_formatted}</p>
                    </div>
                </div>
            </header>

            <main>
                <section className="px-5 py-12 sm:px-8 sm:py-16">
                    <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-end">
                        <div className="max-w-3xl">
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded-md quotation-accent-tint bg-violet-100 px-2.5 py-1 text-xs font-bold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">Propuesta comercial</span>
                                {isApproved && (
                                    <span className="rounded-md bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">Aprobada</span>
                                )}
                            </div>
                            <h1 className="mt-6 text-3xl font-bold leading-tight sm:text-4xl">
                                {quotation.client_company || quotation.client_name}
                            </h1>
                            {details?.title && <h2 className="mt-4 text-xl font-semibold">{details.title}</h2>}
                            {details?.introductionHtml ? <div className="mt-5"><ProposalRichText html={details.introductionHtml} /></div> :
                            <p className="mt-5 max-w-2xl text-base leading-7 text-zinc-600 dark:text-zinc-300 sm:text-lg sm:leading-8">
                                Reunimos los servicios, alcances e inversión necesarios para avanzar con claridad hacia los objetivos acordados.
                            </p>}
                        </div>

                        <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-l-0 border-zinc-200 lg:grid-cols-1 lg:border-l lg:pl-8 dark:border-zinc-800">
                            <div>
                                <dt className="flex items-center gap-2 text-xs font-medium text-zinc-400"><Calendar className="h-4 w-4" /> Emisión</dt>
                                <dd className="mt-1.5 text-sm font-semibold">{formatDate(quotation.issued_at || quotation.created_at)}</dd>
                            </div>
                            <div>
                                <dt className="flex items-center gap-2 text-xs font-medium text-zinc-400"><Clock className="h-4 w-4" /> Vigencia</dt>
                                <dd className="mt-1.5 text-sm font-semibold">{formatDate(quotation.expires_at)}</dd>
                            </div>
                            {heroMonthly && <div data-hero-monthly><dt className="text-xs font-medium text-zinc-400">Inversión mensual</dt><dd className="mt-1.5 text-sm font-semibold">{heroMonthly.discountAmount > 0 && heroMonthly.monthlyAfterDiscount < heroMonthly.monthlySubtotal ? <><span className="mr-2 font-normal text-zinc-400 line-through">{formatCurrency(heroMonthly.monthlySubtotal)}</span><span className="text-brand-green-deep dark:text-brand-green">{formatCurrency(heroMonthly.monthlyAfterDiscount)}</span></> : formatCurrency(heroMonthly.monthlySubtotal)}</dd></div>}
                            {details?.execution && <div><dt className="text-xs font-medium text-zinc-400">Ejecución estimada</dt><dd className="mt-1.5 text-sm font-semibold">{formatExecution(details.execution)}</dd></div>}
                            {(quotation.items || []).some(item => item.billingType !== 'ONE_TIME') && <div><dt className="text-xs font-medium text-zinc-400">Periodo de servicios recurrentes</dt><dd className="mt-1.5 text-sm font-semibold">{quotation.duration_months || 1} meses</dd></div>}
                        </dl>
                    </div>
                </section>

                <section className="border-y border-zinc-200 bg-white px-5 py-12 dark:border-zinc-800 dark:bg-zinc-900 sm:px-8 sm:py-16">
                    <div className="mx-auto max-w-6xl">
                        <div className="space-y-8">
                            <div>
                                <p className="text-xs font-medium text-violet-700 dark:text-violet-300 quotation-accent-ink">Alcance</p>
                                <h2 className="mt-2 text-2xl font-bold">{scenarios.length > 0 ? (isApproved ? 'Escenario seleccionado' : 'Escenarios disponibles') : 'Servicios incluidos'}</h2>
                            </div>
                            {scenarios.length > 0 ? (
                                <div className={visibleScenarios.length === 2 ? 'grid gap-5 lg:grid-cols-2' : 'grid gap-5 lg:grid-cols-3'}>
                                    {visibleScenarios.map((scenario) => {
                                        const amounts = calculateQuotationTotals(scenario.items, quotation.is_tax_exempt || quotation.currency === 'USD', {
                                            durationMonths: quotation.duration_months || 1,
                                            discountType: scenario.discountType,
                                            discountValue: scenario.discountValue
                                        });
                                        const isSelected = selectedScenarioId === scenario.id || scenario.selected;
                                        return (
                                            <article key={scenario.id} className={`flex flex-col rounded-2xl border-2 p-6 transition-all ${isSelected ? 'border-[#00859C] bg-cyan-50/40 shadow-lg dark:bg-cyan-950/10' : 'border-zinc-200 dark:border-zinc-800'}`}>
                                                <p className="text-xs font-medium text-[#00859C]">Opción {scenario.order + 1}</p>
                                                <h3 className="mt-2 text-xl font-bold">{scenario.name}</h3>
                                                {scenario.description && <p className="mt-3 text-sm leading-6 text-zinc-500">{scenario.description}</p>}
                                                <div className="mt-5 space-y-4 border-t border-zinc-200 pt-5 dark:border-zinc-800">
                                                    {scenario.items.map((item, index) => <div key={`${item.name}-${index}`}><div className="flex items-start justify-between gap-3"><p className="min-w-0 text-sm font-bold leading-5">{item.name}</p><span className="shrink-0 text-xs font-medium text-zinc-400">{item.billingType === 'ONE_TIME' ? 'Pago único' : 'Pago mensual'}</span></div>{item.group && <p className="my-2 text-xs font-semibold">{item.group}</p>}{item.descriptionHtml ? <ProposalRichText html={item.descriptionHtml} /> : item.description && <p className="mt-1 text-xs leading-5 text-zinc-500">{item.description}</p>}{item.execution && <p className="mt-2 text-xs text-primary">Ejecución: {formatExecution(item.execution)}</p>}{item.hoursLimit > 0 && <p className="mt-1 text-xs text-primary">{formatHoursLimit(item.hoursLimit)}</p>}{item.note && <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">{item.note}</p>}</div>)}
                                                </div>
                                                <div className="mt-auto pt-6">
                                                    <div className="space-y-1.5 border-t border-zinc-200 pt-3 text-xs dark:border-zinc-800">
                                                        {amounts.monthlySubtotal > 0 && (amounts.discountAmount > 0 && amounts.monthlyAfterDiscount < amounts.monthlySubtotal
                                                            ? <div className="flex flex-wrap justify-between gap-x-3" data-monthly-discount><span className="text-zinc-500">Por mes</span><span><span className="mr-2 text-zinc-400 line-through">{formatCurrency(amounts.monthlySubtotal)}</span><strong className="font-semibold text-brand-green-deep dark:text-brand-green">{formatCurrency(amounts.monthlyAfterDiscount)}</strong></span></div>
                                                            : <div className="flex justify-between"><span className="text-zinc-500">Mensual</span><span>{formatCurrency(amounts.monthlySubtotal)}</span></div>)}
                                                        {amounts.monthlySubtotal > 0 && amounts.durationMonths > 1 && <div className="flex justify-between"><span className="text-zinc-500">{amounts.durationMonths} meses × mensualidad</span><span>{formatCurrency(amounts.monthlySubtotal * amounts.durationMonths)}</span></div>}
                                                        {amounts.oneTimeSubtotal > 0 && <div className="flex justify-between"><span className="text-zinc-500">Pagos únicos</span><span>{formatCurrency(amounts.oneTimeSubtotal)}</span></div>}
                                                        {amounts.discountAmount > 0 && <div className="flex justify-between gap-3 font-semibold text-zinc-500 dark:text-zinc-400"><span>Valor antes del descuento</span><span className="line-through decoration-2">{formatCurrency(amounts.grossSubtotal)}</span></div>}
                                                        {amounts.discountAmount > 0 && <div className="flex justify-between gap-3 rounded-md bg-emerald-100 px-3 py-2 font-bold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300"><span>Ahorro · {scenario.discountLabel || 'Descuento'}</span><span>-{formatCurrency(amounts.discountAmount)}</span></div>}
                                                    </div>
                                                    <div className="mt-4 pt-4">
                                                        <p className="text-xs font-medium text-zinc-400">{amounts.discountAmount > 0 ? 'Valor final con descuento' : 'Valor de esta opción'}</p>
                                                        <p className="mt-1 text-3xl font-semibold">{formatCurrency(amounts.totalAmount)}</p>
                                                    </div>
                                                    {!quotation.is_tax_exempt && quotation.currency !== 'USD' && <p className="mt-1 text-xs text-zinc-500">Incluye IVA del 19%</p>}
                                                    {scenario.externalBudget !== null && <div className="mt-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-950/20 dark:text-amber-300"><strong>Presupuesto externo: {formatCurrency(scenario.externalBudget)}</strong>{scenario.externalBudgetNote && <p className="mt-1 leading-5">{scenario.externalBudgetNote}</p>}</div>}
                                                    {!isApproved && <Button type="button" onClick={() => { setSelectedScenarioId(scenario.id); onAcceptanceError(''); }} variant={isSelected ? 'default' : 'outline'} className="mt-5 w-full rounded-lg">{isSelected ? 'Opción seleccionada' : 'Elegir esta opción'}</Button>}
                                                </div>
                                            </article>
                                        );
                                    })}
                                </div>
                            ) : <div className="space-y-3">
                                {(quotation.items || []).map((item, index) => (
                                    <div key={`${item.name}-${index}`} className="space-y-3">
                                        {item.group && quotation.items[index - 1]?.group !== item.group && <h3 className="pb-2 pt-5 text-lg font-semibold">{item.group}</h3>}
                                        <article className="rounded-lg border border-zinc-200 p-5 dark:border-zinc-800 sm:p-6">
                                            <div className={hideItemPrices ? 'grid gap-4' : 'grid gap-4 sm:grid-cols-[minmax(0,1fr)_180px] sm:items-start'} data-item-prices={hideItemPrices ? 'ocultos' : 'visibles'}>
                                                <div>
                                                    <div className="flex items-start gap-3">
                                                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-zinc-100 text-xs font-bold text-zinc-500 dark:bg-zinc-800 dark:text-zinc-300">{index + 1}</span>
                                                        <div>
                                                            <h3 className="text-base font-bold">{item.name}</h3>
                                                            {item.descriptionHtml ? <div className="mt-3"><ProposalRichText html={item.descriptionHtml} /></div> : item.description && <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-300">{item.description}</p>}
                                                            {item.execution && <p className="mt-3 text-xs font-medium text-primary">Ejecución: {formatExecution(item.execution)}</p>}
                                                            {item.hoursLimit > 0 && <p className="mt-2 text-xs font-medium text-primary" data-hours-limit>{formatHoursLimit(item.hoursLimit)}</p>}
                                                        </div>
                                                    </div>
                                                </div>
                                                {!hideItemPrices && <div className="border-t border-zinc-100 pt-4 text-left sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0 sm:text-right dark:border-zinc-800">
                                                    <p className="text-xs font-medium text-zinc-400">{Number(item.quantity)} {Number(item.quantity) === 1 ? 'unidad' : 'unidades'}</p>
                                                    {/* Con descuento, el valor de cada servicio ya descontado y el de antes tachado (Rodny, 1 de diciembre de 2026). */}
                                                    {itemRatio < 1 && Number(item.price) > 0 ? <p className="mt-1" data-item-discount><span className="block text-xl font-bold text-brand-green-deep dark:text-brand-green">{formatCurrency(Math.round(Number(item.price) * Number(item.quantity) * itemRatio * 100) / 100)}</span><span className="text-xs text-zinc-400 line-through">{formatCurrency(Number(item.price) * Number(item.quantity))}</span></p>
                                                        : <p className="mt-1 text-xl font-bold">{formatCurrency(Number(item.price) * Number(item.quantity))}</p>}
                                                    <p className="mt-1 text-xs font-medium text-zinc-400">{item.billingType === 'ONE_TIME' ? 'Pago único' : 'Pago mensual'}</p>
                                                </div>}
                                            </div>
                                        </article>
                                        {item.note && (
                                            <div className="ml-3 border-l-2 border-violet-300 pl-4 dark:border-violet-700">
                                                <p className="text-xs font-medium text-violet-700 dark:text-violet-300 quotation-accent-ink">Nota adicional</p>
                                                <p className="mt-1 text-sm font-normal leading-6 text-zinc-600 dark:text-zinc-300">{item.note}</p>
                                            </div>
                                        )}
                                        {!hideItemPrices && item.group && !quotation.items.slice(index + 1).some(next => next.group === item.group) && <p className="pb-4 text-right text-sm font-medium">Subtotal del desarrollo: {formatCurrency(calculateQuotationTotals(quotation.items.filter(next => next.group === item.group), true, { durationMonths: quotation.duration_months || 1 }).subtotal)} <span className="text-xs font-normal text-zinc-500">antes de descuentos e impuestos</span></p>}
                                    </div>
                                ))}
                            </div>}
                        </div>
                    </div>
                </section>

                <ProposalTimeline details={details} />
                {(scenarios.length === 0 || chosenScenario) && paymentPlanForScenario(details, chosenScenario?.id) && <section className="mx-auto max-w-6xl px-5 py-10 sm:px-8"><h2 className="mb-5 text-2xl font-semibold">Plan de pagos</h2><ProposalPayments plan={paymentPlanForScenario(details, chosenScenario?.id)} totals={displayedAmounts} currency={quotation.currency} /></section>}
                <section className="px-5 py-12 sm:px-8 sm:py-16">
                    <div className="mx-auto max-w-4xl space-y-8">
                        <div className="space-y-6">
                            <div className="border-t border-zinc-300 pt-4 dark:border-zinc-700">
                                <p className="text-xs font-medium text-zinc-400">Cliente</p>
                                <p className="mt-2 text-lg font-bold">{quotation.client_company || quotation.client_name}</p>
                                {quotation.client_company && <p className="mt-1 text-sm text-zinc-500">Atención: {quotation.client_name}</p>}
                            </div>
                            <div className="border-t border-zinc-300 pt-4 dark:border-zinc-700">
                                <p className="text-xs font-medium text-zinc-400">Contacto</p>
                                <p className="mt-2 flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300"><Mail className="h-4 w-4" /> {quotation.client_email || 'No proporcionado'}</p>
                                {quotation.client_phone && <p className="mt-2 flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300"><Smartphone className="h-4 w-4" /> {quotation.client_phone}</p>}
                            </div>
                        </div>

                        <div className="quotation-investment rounded-lg bg-violet-700 p-6 text-white shadow-xl shadow-violet-950/10 dark:bg-violet-800 sm:p-8">
                            <p className="text-xs font-medium text-violet-200">{scenarios.length > 0 ? (chosenScenario ? chosenScenario.name : 'Selecciona un escenario') : 'Inversión total'}</p>
                            {scenarios.length === 0 || chosenAmounts ? <>
                                <div className="mt-5 space-y-2 border-t border-white/20 pt-5 text-sm">
                                    {showMonthlyDiscount && <div className="rounded-md bg-white/10 px-3 py-3" data-monthly-discount><p className="text-xs font-medium text-violet-100">Inversión mensual con descuento</p><p className="mt-1 flex flex-wrap items-baseline gap-x-3"><span className="text-violet-200 line-through decoration-2">{formatCurrency(displayedAmounts.monthlySubtotal)}</span><span className="text-xl font-bold text-white">{formatCurrency(displayedAmounts.monthlyAfterDiscount)}</span><span className="text-xs text-violet-100">por mes</span></p></div>}
                                    {displayedAmounts.monthlySubtotal > 0 && !showMonthlyDiscount && <div className="flex justify-between gap-4"><span className="text-violet-100">Inversión mensual</span><span>{formatCurrency(displayedAmounts.monthlySubtotal)}</span></div>}
                                    {displayedAmounts.monthlySubtotal > 0 && displayedAmounts.durationMonths > 1 && <div className="flex justify-between gap-4"><span className="text-violet-100">{displayedAmounts.durationMonths} meses × mensualidad</span><span>{formatCurrency(displayedAmounts.monthlySubtotal * displayedAmounts.durationMonths)}</span></div>}
                                    {displayedAmounts.oneTimeSubtotal > 0 && <div className="flex justify-between gap-4"><span className="text-violet-100">Servicios de pago único</span><span>{formatCurrency(displayedAmounts.oneTimeSubtotal)}</span></div>}
                                    {displayedAmounts.discountAmount > 0 && <div className="flex justify-between gap-4 font-semibold text-violet-100"><span>Valor antes del descuento</span><span className="line-through decoration-2">{formatCurrency(displayedAmounts.grossSubtotal)}</span></div>}
                                    {displayedAmounts.discountAmount > 0 && <div className="flex justify-between gap-4 rounded-md bg-emerald-400/20 px-3 py-2 font-bold text-emerald-50"><span>Ahorro · {displayedDiscountLabel}</span><span>-{formatCurrency(displayedAmounts.discountAmount)}</span></div>}
                                    {quotation.currency !== 'USD' && !quotation.is_tax_exempt && <div className="flex justify-between gap-4"><span className="text-violet-100">IVA (19%)</span><span>{formatCurrency(displayedAmounts.taxAmount)}</span></div>}
                                </div>
                                <div className="mt-5 pt-5">
                                    <p className="text-xs font-medium text-emerald-200">{displayedAmounts.discountAmount > 0 ? 'Valor final con descuento' : 'Inversión total'}</p>
                                    <p className="mt-3 text-4xl font-bold leading-none sm:text-5xl">{formatCurrency(displayedAmounts.totalAmount)}</p>
                                </div>
                            </> : <p className="mt-3 text-sm leading-6 text-violet-100">Compara las opciones anteriores y elige la que deseas aprobar.</p>}

                            {isApproved ? (
                                <div className="mt-7 rounded-md bg-white/15 p-4 text-white">
                                    <p className="flex items-center gap-2 font-bold"><CheckCircle2 className="h-5 w-5" /> Propuesta aprobada</p>
                                    <p className="mt-1 text-sm leading-6 opacity-90">Confirmada el {formatDate(quotation.accepted_at)}. Nuestro equipo se pondrá en contacto contigo.</p>
                                </div>
                            ) : (
                                <Button
                                    className="agency-brand-action mt-7 h-12 w-full rounded-md bg-white text-violet-700 hover:bg-violet-50 dark:bg-white dark:text-violet-800 dark:hover:bg-violet-50"
                                    onClick={handleAccept}
                                    disabled={accepting || preview}
                                >
                                    <ShieldCheck className="mr-2 h-5 w-5" />
                                    {accepting ? 'Confirmando...' : 'Aceptar cotización'}
                                </Button>
                            )}

                            {(contactEmail || contactNumber) && <Button
                                variant="outline"
                                disabled={preview}
                                className="mt-3 h-12 w-full rounded-md border-white/30 bg-transparent text-white hover:bg-white/10 dark:border-white/30 dark:text-white dark:hover:bg-white/10"
                                onClick={() => contactIssuer(`Hola, quiero conversar sobre la propuesta ${quotation.consecutive_formatted} para ${quotation.client_name}.`)}
                            >
                                <MessageCircle className="mr-2 h-5 w-5" />
                                {contactEmail ? 'Contactar por correo' : 'Contactar por WhatsApp'}
                            </Button>}

                            {acceptanceError && <p className="mt-3 text-sm font-medium leading-6 text-destructive">{acceptanceError}</p>}
                            {preview && <p className="mt-3 text-xs leading-5 text-violet-100">En la vista previa los botones no funcionan. Cuando la emitas, el cliente podrá aceptarla aquí.</p>}
                        </div>
                    </div>
                </section>

                {/* Adjuntos de la propuesta (27 de noviembre de 2026): el cliente los baja aquí aunque la abra desde WhatsApp. */}
                {Array.isArray(quotation.attachments) && quotation.attachments.length > 0 && (
                    <section className="px-5 pb-12 sm:px-8 sm:pb-16" aria-labelledby="proposal-attachments" data-public-attachments>
                        <div className="mx-auto max-w-4xl">
                            <h2 id="proposal-attachments" className="flex items-center gap-2 text-2xl font-semibold"><Paperclip className="h-5 w-5 text-violet-600 quotation-accent-ink" />Archivos adjuntos</h2>
                            <ul className="mt-5 divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
                                {quotation.attachments.map(file => (
                                    <li key={file.id}>
                                        <a href={preview ? undefined : `${getApiBaseUrl()}${file.url}`} download={preview ? undefined : file.name} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-violet-50 dark:hover:bg-violet-950/30">
                                            <FileText className="h-5 w-5 shrink-0 text-zinc-400" />
                                            <span className="min-w-0 flex-1"><span className="block break-words text-sm font-medium">{file.name}</span><span className="block text-xs text-zinc-500">{formatFileSize(file.size)}</span></span>
                                            <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-violet-700 dark:text-violet-300 quotation-accent-ink"><Download className="h-4 w-4" /><span className="hidden sm:inline">Descargar</span></span>
                                        </a>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </section>
                )}
                <ProposalClosing details={details} agency={!agency.originalBrand || quotation.emisor_data?.agencyIssuer} />
                <section className="border-t border-zinc-200 bg-white px-5 py-12 dark:border-zinc-800 dark:bg-zinc-900 sm:px-8 sm:py-16">
                    <div className="mx-auto max-w-4xl">
                        <div className="flex items-start gap-3">
                            <FileText className="mt-1 h-5 w-5 shrink-0 text-violet-600 quotation-accent-ink" />
                            <div>
                                <p className="text-xs font-medium text-violet-700 dark:text-violet-300 quotation-accent-ink">Información contractual</p>
                                <h2 className="mt-2 text-2xl font-bold">Términos y condiciones</h2>
                            </div>
                        </div>
                        <ol className="mt-8 space-y-5 text-sm leading-7 text-zinc-600 dark:text-zinc-300 sm:text-base">
                            {terms.map((term, index) => (
                                <li key={`${index}-${term.slice(0, 20)}`} className="grid grid-cols-[28px_minmax(0,1fr)] gap-3">
                                    <span className="flex h-7 w-7 items-center justify-center rounded-md quotation-accent-tint bg-violet-50 text-xs font-bold text-violet-700 dark:bg-violet-500/10 dark:text-violet-300">{index + 1}</span>
                                    <p>{term}</p>
                                </li>
                            ))}
                        </ol>
                    </div>
                </section>
            </main>

            <footer className="border-t border-zinc-200 bg-[#f7f7fa] px-5 py-8 text-center dark:border-zinc-800 dark:bg-zinc-950 sm:px-8">
                <p className="text-sm font-semibold">{agency.name}</p>
                <p className="mt-1 text-xs text-zinc-500">{[quotation.emisor_data?.email, quotation.emisor_data?.whatsapp].filter(Boolean).join(' · ')}</p>
            </footer>
        </div>
    );
};

const PublicQuotation = () => {
    const agency = useAgency();
    const { slug } = useParams();
    const queryClient = useQueryClient();
    const [acceptanceError, setAcceptanceError] = useState('');

    const { data: quotation, isLoading, error } = useQuery({
        queryKey: ['public-quotation', slug],
        queryFn: async () => {
            const res = await fetch(`${getApiBaseUrl()}/api/quotations/public/${slug}`);
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'Propuesta no encontrada');
            return data;
        }
    });

    const contactNumber = agencyContactNumber(agency, quotation);
    const contactEmail = quotation?.emisor_data?.agencyIssuer ? quotation.emisor_data.email : null;
    const acceptMutation = useMutation({
        mutationFn: async (scenarioId) => {
            const res = await fetch(`${getApiBaseUrl()}/api/quotations/public/${slug}/accept`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ scenarioId: scenarioId || undefined, expectedUpdatedAt: quotation.updated_at })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || 'No fue posible aceptar la cotización');
            return data;
        },
        onSuccess: (data) => {
            setAcceptanceError('');
            queryClient.setQueryData(['public-quotation', slug], data);
        },
        onError: (mutationError) => {
            console.error('[PublicQuotation] Acceptance failed:', mutationError);
            setAcceptanceError(mutationError.message || 'No fue posible aceptar la cotización');
        }
    });

    const contactIssuer = (message) => {
        if (contactEmail) {
            window.location.href = `mailto:${contactEmail}?subject=${encodeURIComponent(message)}`;
            return;
        }
        window.open(`https://wa.me/${contactNumber}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
    };

    if (isLoading) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6 dark:bg-zinc-950">
                <div className="text-center">
                    <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-violet-600 border-t-transparent" />
                    <p className="mt-4 text-sm font-medium text-zinc-500">Cargando propuesta comercial...</p>
                </div>
            </div>
        );
    }

    if (error || !quotation) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6 dark:bg-zinc-950">
                <div className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-8 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-[#E11D48] dark:bg-rose-500/10">
                        <AlertCircle className="h-6 w-6 text-destructive" />
                    </div>
                    <h1 className="mt-5 text-xl font-bold text-zinc-950 dark:text-white">Propuesta no disponible</h1>
                    <p className="mt-2 text-sm leading-6 text-zinc-500">El enlace no existe o la propuesta todavía no ha sido emitida.</p>
                    <Button variant="outline" className="mt-6 w-full rounded-md" onClick={() => { window.location.href = agency.originalBrand ? 'https://brainstudioagencia.com' : '/'; }}>
                        Ir a {agency.name}
                    </Button>
                </div>
            </div>
        );
    }

    if (quotation.isExpired) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-6 dark:bg-zinc-950">
                <div className="w-full max-w-xl rounded-lg border border-amber-200 bg-white p-8 text-center shadow-sm dark:border-amber-900/60 dark:bg-zinc-900 sm:p-10">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400">
                        <Clock className="h-7 w-7" />
                    </div>
                    <p className="mt-5 text-xs font-medium text-amber-600 dark:text-amber-400">Vigencia finalizada</p>
                    <h1 className="mt-2 text-2xl font-bold text-zinc-950 dark:text-white">Esta propuesta debe actualizarse</h1>
                    <p className="mx-auto mt-3 max-w-md text-base leading-7 text-zinc-600 dark:text-zinc-300">
                        La propuesta superó sus 15 días de vigencia. Escríbenos para confirmar valores y disponibilidad.
                    </p>
                    {(contactEmail || contactNumber) && <Button
                        className="mt-7 h-12 rounded-md px-6"
                        onClick={() => contactIssuer('Hola, mi propuesta comercial expiró y me gustaría actualizarla.')}
                    >
                        <MessageCircle className="mr-2 h-5 w-5" />
                        {contactEmail ? 'Contactar por correo' : 'Contactar por WhatsApp'}
                    </Button>}
                </div>
            </div>
        );
    }

    return (
        <QuotationClientView
            quotation={quotation}
            accepting={acceptMutation.isPending}
            acceptanceError={acceptanceError}
            onAcceptanceError={setAcceptanceError}
            onAccept={(scenarioId) => { setAcceptanceError(''); acceptMutation.mutate(scenarioId); }}
        />
    );
};

export default PublicQuotation;
