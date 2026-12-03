import React, { useState } from 'react';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import BriaPortrait from '@/components/bria/BriaPortrait';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertCircle, CheckCircle2, Loader2, Sparkles } from '@/components/ui/icons';

/**
 * «Revisar con Bria» (reunión del 2 de diciembre de 2026). Francisco validaba cada propuesta fuera de la plataforma
 * con la transcripción de la reunión y la propuesta anterior. Aquí Bria lee la propuesta tal como la verá el cliente,
 * las notas que la persona pegue y lo que ya se le propuso al mismo cliente. Solo opina: nada cambia en la propuesta.
 */
const SECTIONS = [
    ['missing', 'Falta según lo hablado', row => [row.point, row.evidence && `Se habló de: ${row.evidence}`]],
    ['overpromises', 'Promete de más', row => [`«${row.quote}»`, row.why]],
    ['priceNotes', 'Precios frente a lo ya propuesto', row => [row.item, row.note]]
];

function ReviewResult({ review }) {
    const ready = review.verdict === 'LISTA';
    const Icon = ready ? CheckCircle2 : AlertCircle;
    return (
        <div data-quotation-review-result={review.verdict} className="min-w-0 space-y-4 text-sm leading-6 text-zinc-800 dark:text-zinc-100">
            <p className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 font-semibold ${ready ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950 dark:text-emerald-50' : 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950 dark:text-amber-50'}`}>
                <Icon className="mt-1 h-4 w-4 shrink-0" /><span className="min-w-0 break-words">{ready ? 'Bria no encontró nada que corregir antes de enviar.' : 'Bria encontró puntos para revisar antes de enviar.'}</span>
            </p>
            {review.summary && <p className="break-words">{review.summary}</p>}
            {SECTIONS.map(([key, title, parts]) => review[key]?.length > 0 && (
                <section key={key} data-quotation-review-section={key} className="min-w-0">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{title}</h3>
                    <ul className="mt-1 space-y-2">
                        {review[key].map((row, index) => { const [main, detail] = parts(row); return (
                            <li key={index} className="min-w-0 break-words border-l-2 border-zinc-200 pl-3 dark:border-zinc-700"><span className="font-medium">{main}</span>{detail && <span className="block text-zinc-600 dark:text-zinc-300">{detail}</span>}</li>
                        ); })}
                    </ul>
                </section>
            ))}
            {review.questions?.length > 0 && (
                <section data-quotation-review-section="questions" className="min-w-0">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Para confirmar antes de enviar</h3>
                    <ul className="mt-1 list-disc space-y-1 pl-5">{review.questions.map((question, index) => <li key={index} className="break-words">{question}</li>)}</ul>
                </section>
            )}
            <p className="text-xs text-zinc-500 dark:text-zinc-400" data-quotation-review-sources>
                {review.usedNotes ? 'Bria leyó las notas de la reunión que pegaste' : 'Sin notas de la reunión, Bria no puede decir si falta algo de lo hablado'}
                {review.previous?.length ? ` y comparó con ${review.previous.map(row => row.consecutive).join(', ')}.` : '. No hay propuestas anteriores a este cliente para comparar precios.'}
                {' '}Bria solo opina: la propuesta no cambió.
            </p>
        </div>
    );
}

function ReviewDialog({ quotation, quotationId, onClose }) {
    const [notes, setNotes] = useState('');
    const [review, setReview] = useState(null);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState('');
    const run = async (event) => {
        event.preventDefault();
        setBusy(true); setProblem('');
        try {
            const { emisor_data: _issuer, attachments: _files, ...content } = quotation;
            const response = await fetch(`${getApiBaseUrl()}/api/quotations/review`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
                body: JSON.stringify({ quotation: content, notes, quotationId: quotationId || null })
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data.error || 'Bria no pudo revisar la propuesta.');
            setReview(data);
        } catch (error) {
            setProblem(error.message || 'Bria no pudo revisar la propuesta.');
        } finally {
            setBusy(false);
        }
    };
    return (
        <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
            <DialogContent data-quotation-review-dialog className="max-h-[90dvh] overflow-y-auto sm:max-w-xl dark:bg-zinc-900">
                <form onSubmit={run} className="min-w-0 space-y-4">
                    <DialogHeader>
                        <div className="flex items-center gap-3">
                            <BriaPortrait className="h-14 w-14 shrink-0" mood={busy ? 'trabajando' : null} />
                            <div className="min-w-0 text-left">
                                <DialogTitle>Revisar con Bria</DialogTitle>
                                <DialogDescription>Bria lee la propuesta como la verá el cliente y te dice qué mirar antes de enviarla.</DialogDescription>
                            </div>
                        </div>
                    </DialogHeader>
                    {review ? <ReviewResult review={review} /> : (
                        <div>
                            <label htmlFor="quotation-review-notes" className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-300">Notas o transcripción de la reunión con el cliente (opcional)</label>
                            <textarea id="quotation-review-notes" rows={7} value={notes} onChange={(event) => setNotes(event.target.value)} disabled={busy}
                                placeholder="Pega aquí lo que se habló con el cliente. Con eso Bria revisa si a la propuesta le falta algo."
                                className="w-full resize-y rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base text-zinc-900 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 sm:text-sm" />
                            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Bria también compara con las propuestas anteriores a este cliente. Si no pegas notas, revisa solo lo que la propuesta promete y sus precios.</p>
                        </div>
                    )}
                    {problem && <p role="alert" className="brain-destructive-text text-destructive text-sm">{problem}</p>}
                    <DialogFooter className="gap-2">
                        <button type="button" className="min-h-11 rounded-lg px-4 text-sm" onClick={onClose} disabled={busy}>{review ? 'Cerrar' : 'Cancelar'}</button>
                        {review
                            ? <button type="button" data-quotation-review-again className="min-h-11 rounded-lg border border-zinc-300 px-4 text-sm font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-zinc-600 dark:text-zinc-100 dark:hover:bg-zinc-800" onClick={() => setReview(null)}>Revisar otra vez</button>
                            : <button type="submit" disabled={busy} data-quotation-review-run className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60">
                                {busy ? <><Loader2 className="h-4 w-4 animate-spin" />Bria está leyendo…</> : 'Revisar'}
                            </button>}
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}

/** El botón de la vista previa: abre la revisión sobre la propuesta que se está viendo. */
export default function QuotationBriaReview({ quotation, quotationId }) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button type="button" onClick={() => setOpen(true)} data-quotation-review-open
                className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90">
                <Sparkles className="h-4 w-4" /><span>Revisar con Bria</span>
            </button>
            {open && <ReviewDialog quotation={quotation} quotationId={quotationId} onClose={() => setOpen(false)} />}
        </>
    );
}
