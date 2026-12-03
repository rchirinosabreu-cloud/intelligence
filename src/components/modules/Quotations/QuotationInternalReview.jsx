import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import Select from '@/components/ui/Select';
import { CheckCircle2, Clock, Loader2, MessageCircle, UserCheck } from '@/components/ui/icons';

/**
 * Revisión interna (Francisco, 2 de diciembre de 2026): quien cotiza le pide a alguien del equipo que revise la
 * propuesta antes de enviarla, y esa persona responde «Aprobada para enviar» o pide cambios. No frena nada: es la
 * forma de dejar por escrito un visto bueno que antes se pedía por chat.
 */
const api = async (path, method = 'GET', body) => {
    const response = await fetch(`${getApiBaseUrl()}/api/quotations/${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
        ...(body ? { body: JSON.stringify(body) } : {})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'No pudimos guardar el cambio.');
    return data;
};
const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'alguien del equipo';
const day = (value) => value ? new Date(value).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) : '';
const REVIEWABLE = ['BORRADOR', 'ACTIVA'];
const TONES = {
    PEDIDA: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900/40 dark:bg-sky-950/30 dark:text-sky-300',
    APROBADA: 'border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900/40 dark:bg-teal-950/30 dark:text-teal-300',
    CAMBIOS: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-300'
};
const ICONS = { PEDIDA: Clock, APROBADA: CheckCircle2, CAMBIOS: MessageCircle };

/** El texto corto del estado, igual en el historial y arriba del formulario. */
const reviewLabel = ({ status, reviewerName, editedAfter }) => status === 'PEDIDA' ? `En revisión: ${firstName(reviewerName)}`
    : status === 'APROBADA' ? `Aprobada para enviar${editedAfter ? ', cambió después' : ''}`
    : status === 'CAMBIOS' ? 'Con cambios pedidos' : '';

const fromRow = (quotation) => ({ status: quotation.review_status, reviewerName: quotation.review_reviewer_name, editedAfter: quotation.review_edited_after });

export function ReviewBadge({ quotation }) {
    if (!quotation.review_status || !REVIEWABLE.includes(quotation.status)) return null;
    const Icon = ICONS[quotation.review_status] || Clock;
    return (
        <span data-quotation-review-badge={quotation.review_status} className={`mt-1 flex w-fit items-center gap-1 rounded-full border px-2 py-1 text-xs font-bold ${TONES[quotation.review_status] || TONES.PEDIDA}`}>
            <Icon className="h-3 w-3" /> {reviewLabel(fromRow(quotation))}
        </span>
    );
}

export function ReviewButton({ quotation, onOpen }) {
    if (!REVIEWABLE.includes(quotation.status)) return null;
    return (
        <button type="button" onClick={() => onOpen(quotation)} data-quotation-review-open={quotation.id}
            className="rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-200 dark:hover:bg-zinc-700"
            title="Revisión interna antes de enviar" aria-label={`Revisión interna de ${quotation.consecutive_formatted}`}>
            <UserCheck className="h-4 w-4" />
        </button>
    );
}

const useReview = (quotationId) => useQuery({
    queryKey: ['quotation-internal-review', quotationId],
    queryFn: () => api(`${quotationId}/internal-review`),
    enabled: Boolean(quotationId), staleTime: 15_000
});

const field = 'w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base text-zinc-900 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 sm:text-sm';
const label = 'mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400';
const primary = 'min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50';
const secondary = 'min-h-11 rounded-lg border border-zinc-200 px-4 text-sm font-semibold text-zinc-700 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200';
const quote = 'whitespace-pre-wrap rounded-xl bg-zinc-100 px-3 py-2 text-sm text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200';

function RequestForm({ quotationId, previous, run, saving }) {
    const { data, isLoading } = useQuery({ queryKey: ['quotation-reviewers'], queryFn: () => api('reviewers'), staleTime: 60_000 });
    const reviewers = useMemo(() => data?.reviewers || [], [data]);
    const [reviewerId, setReviewerId] = useState('');
    const [note, setNote] = useState('');
    useEffect(() => {
        if (reviewerId || !reviewers.length) return;
        setReviewerId((reviewers.find((person) => person.id === previous?.reviewerId) || reviewers[0]).id);
    }, [reviewers, reviewerId, previous]);
    const submit = (event) => {
        event.preventDefault();
        const name = firstName(reviewers.find((person) => person.id === reviewerId)?.name);
        run(() => api(`${quotationId}/internal-review`, 'POST', { reviewerId, note }), `Revisión pedida a ${name}.`, true);
    };
    if (isLoading) return <p className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" />Cargando…</p>;
    if (!reviewers.length) return <p className="text-sm text-zinc-600 dark:text-zinc-300">Nadie más del equipo tiene acceso a Cotizaciones todavía.</p>;
    return (
        <form onSubmit={submit} className="space-y-3" data-quotation-review-request>
            <div>
                <label htmlFor="quotation-review-reviewer" className={label}>A quién se la pides</label>
                <Select id="quotation-review-reviewer" value={reviewerId} onChange={(event) => setReviewerId(event.target.value)} className={`${field} min-h-11`}>
                    {reviewers.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
                </Select>
            </div>
            <div>
                <label htmlFor="quotation-review-note" className={label}>En qué quieres que se fije (opcional)</label>
                <textarea id="quotation-review-note" rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Por ejemplo: revisa el precio del mantenimiento." className={`${field} resize-y`} />
            </div>
            <div className="flex justify-end">
                <button type="submit" disabled={saving || !reviewerId} data-quotation-review-request-confirm className={primary}>{saving ? 'Enviando…' : previous ? 'Pedir revisión de nuevo' : 'Pedir revisión'}</button>
            </div>
        </form>
    );
}

function AnswerForm({ quotationId, run, saving }) {
    const [note, setNote] = useState('');
    const answer = (approved) => run(() => api(`${quotationId}/internal-review/answer`, 'POST', { approved, note }), approved ? 'Aprobada para enviar.' : 'Cambios pedidos.', true);
    return (
        <div className="space-y-3" data-quotation-review-answer>
            <div>
                <label htmlFor="quotation-review-answer" className={label}>Tu comentario (hace falta solo si pides cambios)</label>
                <textarea id="quotation-review-answer" rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Por ejemplo: sube el valor de la administración mensual." className={`${field} resize-y`} />
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" disabled={saving || !note.trim()} onClick={() => answer(false)} data-quotation-review-changes className={secondary}>Pedir cambios</button>
                <button type="button" disabled={saving} onClick={() => answer(true)} data-quotation-review-approve className={primary}>Aprobada para enviar</button>
            </div>
        </div>
    );
}

export function QuotationReviewDialog({ quotationId, onClose }) {
    const queryClient = useQueryClient();
    const { data, isLoading, error } = useReview(quotationId);
    const [saving, setSaving] = useState(false);
    const [problem, setProblem] = useState('');
    const run = async (action, done, close = false) => {
        setSaving(true); setProblem('');
        try {
            await action();
            await Promise.all([queryClient.invalidateQueries({ queryKey: ['quotations-list'] }), queryClient.invalidateQueries({ queryKey: ['quotation-internal-review', quotationId] })]);
            toast.success(done);
            if (close) onClose();
        } catch (failure) {
            console.error('[Cotizaciones] Revisión interna:', failure);
            setProblem(failure.message || 'No pudimos guardar el cambio.');
        } finally {
            setSaving(false);
        }
    };
    const review = data?.review || null;
    const pending = review?.status === 'PEDIDA';
    return (
        <Dialog open onOpenChange={(next) => !next && !saving && onClose()}>
            <DialogContent data-quotation-review-dialog className="max-h-[90dvh] overflow-y-auto sm:max-w-md dark:bg-zinc-900">
                <DialogHeader>
                    <DialogTitle>Revisión interna{data?.code ? ` de la ${data.code}` : ''}</DialogTitle>
                    <DialogDescription>{data?.canAnswer && !data.mine ? 'Tu respuesta le llega como aviso a quien te la pidió. La propuesta no se envía sola.' : 'Alguien del equipo la revisa antes de enviarla al cliente. Le llega un aviso, y a ti su respuesta.'}</DialogDescription>
                </DialogHeader>
                {isLoading ? <p className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" />Cargando…</p>
                    : error ? <p role="alert" className="brain-destructive-text text-destructive text-sm">{error.message}</p>
                    : <div className="space-y-4">
                        {pending && <div className="space-y-2">
                            <p className="text-sm text-zinc-800 dark:text-zinc-100">{data.canAnswer && !data.mine
                                ? `${firstName(review.requestedByName)} te pide revisar esta propuesta.`
                                : `En revisión con ${firstName(review.reviewerName)} desde el ${day(review.requestedAt)}.`}</p>
                            {review.note && <p className={quote}>{review.note}</p>}
                        </div>}
                        {review && !pending && <div className="space-y-2" data-quotation-review-result={review.status}>
                            <p className="text-sm text-zinc-800 dark:text-zinc-100">{review.status === 'APROBADA'
                                ? `${firstName(review.reviewerName)} la aprobó para enviar el ${day(review.answeredAt)}.`
                                : `${firstName(review.reviewerName)} pidió cambios el ${day(review.answeredAt)}.`}</p>
                            {review.answer && <p className={quote}>{review.answer}</p>}
                            {review.status === 'APROBADA' && review.editedAfter && <p className="text-sm text-amber-700 dark:text-amber-300">La propuesta cambió después de esa aprobación.</p>}
                        </div>}
                        {pending && data.canAnswer && <AnswerForm quotationId={quotationId} run={run} saving={saving} />}
                        {pending && data.mine && <button type="button" disabled={saving} data-quotation-review-cancel
                            onClick={() => run(() => api(`${quotationId}/internal-review`, 'DELETE'), 'Pedido retirado.', true)}
                            className="min-h-11 text-sm text-zinc-600 underline underline-offset-2 disabled:opacity-50 dark:text-zinc-300">Retirar el pedido de revisión</button>}
                        {!pending && data?.reviewable && <RequestForm quotationId={quotationId} previous={review} run={run} saving={saving} />}
                        {!pending && data && !data.reviewable && !review && <p className="text-sm text-zinc-600 dark:text-zinc-300">Esta propuesta ya no está en borrador ni emitida.</p>}
                        {problem && <p role="alert" className="brain-destructive-text text-destructive text-sm">{problem}</p>}
                    </div>}
            </DialogContent>
        </Dialog>
    );
}

/** Arriba del formulario de una propuesta guardada: cómo va su revisión y el botón para pedirla o responderla. */
export function QuotationReviewNotice({ quotationId }) {
    const { data } = useReview(quotationId);
    const [open, setOpen] = useState(false);
    if (!data || (!data.review && !data.reviewable)) return null;
    const review = data.review;
    const mustAnswer = data.canAnswer && !data.mine;
    const Icon = review ? ICONS[review.status] || Clock : UserCheck;
    const text = !review ? '' : mustAnswer ? `${firstName(review.requestedByName)} te pide revisar esta propuesta.` : review.status === 'CAMBIOS' ? `${firstName(review.reviewerName)} pidió cambios:` : `${reviewLabel(review)}.`;
    const action = !review ? 'Pedir revisión interna' : mustAnswer ? 'Responder' : 'Ver la revisión';
    return (
        <>
            <div data-quotation-review-notice={review?.status || 'NINGUNA'} role={review ? 'status' : undefined}
                className={review ? `flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-4 py-2 text-sm ${TONES[review.status] || TONES.PEDIDA}` : 'flex items-center text-xs text-zinc-600 dark:text-zinc-300'}>
                {review && <span className="flex min-w-0 items-center gap-2 font-semibold"><Icon className="h-4 w-4 shrink-0" />{text}</span>}
                {review?.note && mustAnswer && <span className="min-w-0 basis-full whitespace-pre-wrap font-normal">{review.note}</span>}
                {review?.answer && review.status === 'CAMBIOS' && <span className="min-w-0 basis-full whitespace-pre-wrap font-normal">{review.answer}</span>}
                <button type="button" onClick={() => setOpen(true)} data-quotation-review-notice-open className="inline-flex min-h-11 items-center gap-1.5 underline underline-offset-2">
                    {!review && <UserCheck className="h-4 w-4" />}{action}
                </button>
            </div>
            {open && <QuotationReviewDialog quotationId={quotationId} onClose={() => setOpen(false)} />}
        </>
    );
}

/** En el correo al cliente: recuerda, sin frenar, que la revisión pedida aún no llega o que pidió cambios. */
export function ReviewSendReminder({ quotation }) {
    if (!['PEDIDA', 'CAMBIOS'].includes(quotation.review_status)) return null;
    const who = firstName(quotation.review_reviewer_name);
    return <p data-quotation-review-reminder className={`rounded-xl border px-3 py-2 text-sm ${TONES.CAMBIOS}`}>
        {quotation.review_status === 'PEDIDA' ? `${who} todavía no ha respondido la revisión que le pediste.` : `${who} pidió cambios en esta propuesta.`}
    </p>;
}
