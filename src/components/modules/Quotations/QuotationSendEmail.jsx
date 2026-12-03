import React, { useEffect, useState } from 'react';
import { ReviewSendReminder } from './QuotationInternalReview';
import { toast } from 'react-hot-toast';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, Send } from '@/components/ui/icons';

// El correo de la propuesta, a la vista antes de salir (Francisco, 2 de diciembre de 2026: «emitir una propuesta no es
// lo mismo que enviarla … quiero tener control del correo que se envía al cliente»). Emitir ya no envía nada: la persona
// revisa a quién va, el asunto y el mensaje, los cambia si quiere, y entonces lo manda.

const request = async (path, options = {}) => {
    const response = await fetch(`${getApiBaseUrl()}/api/quotations/${path}`, {
        ...options,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'No pudimos preparar el correo.');
    return data;
};

const field = 'w-full rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base text-zinc-900 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 sm:text-sm';
const label = 'mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400';

export function QuotationEmailForm({ quotationId, onSent, onCancel }) {
    const [draft, setDraft] = useState(null);
    const [problem, setProblem] = useState('');
    const [sending, setSending] = useState(false);

    useEffect(() => {
        let alive = true;
        setDraft(null);
        setProblem('');
        request(`${quotationId}/email-draft`)
            .then(data => alive && setDraft({ to: data.to || '', subject: data.subject || '', message: data.message || '' }))
            .catch(error => alive && setProblem(error.message));
        return () => { alive = false; };
    }, [quotationId]);

    const change = (key) => (event) => setDraft(current => ({ ...current, [key]: event.target.value }));
    const send = async (event) => {
        event.preventDefault();
        if (!draft.to.trim()) { setProblem('Escribe el correo del cliente.'); return; }
        setSending(true);
        setProblem('');
        try {
            const result = await request(`${quotationId}/send`, { method: 'POST', body: JSON.stringify({ channel: 'CORREO', to: draft.to.trim(), subject: draft.subject, message: draft.message }) });
            if (!result.sent) { setProblem(result.message || 'El correo no salió.'); return; }
            toast.success(result.message || 'Propuesta enviada por correo al cliente');
            onSent?.(result);
        } catch (error) {
            console.error('[Cotizaciones] Correo no enviado:', error);
            setProblem(error.message || 'El correo no salió.');
        } finally {
            setSending(false);
        }
    };

    if (!draft) {
        return problem
            ? <p role="alert" className="brain-destructive-text text-destructive text-sm">{problem}</p>
            : <p className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" />Preparando el correo…</p>;
    }
    return (
        <form onSubmit={send} data-quotation-email-form className="space-y-3">
            <div>
                <label className={label} htmlFor="quotation-email-to">Para</label>
                <input id="quotation-email-to" type="email" inputMode="email" autoComplete="off" className={field} value={draft.to} onChange={change('to')} placeholder="correo@cliente.com" />
            </div>
            <div>
                <label className={label} htmlFor="quotation-email-subject">Asunto</label>
                <input id="quotation-email-subject" type="text" className={field} value={draft.subject} onChange={change('subject')} />
            </div>
            <div>
                <label className={label} htmlFor="quotation-email-message">Mensaje</label>
                <textarea id="quotation-email-message" rows={6} className={`${field} resize-y`} value={draft.message} onChange={change('message')} />
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Debajo de tu mensaje van el botón para ver y aceptar la propuesta, el PDF adjunto y la firma.</p>
            </div>
            {problem && <p role="alert" className="brain-destructive-text text-destructive text-sm">{problem}</p>}
            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                {onCancel && <button type="button" onClick={onCancel} disabled={sending} className="min-h-11 rounded-xl px-4 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">Ahora no</button>}
                <button type="submit" disabled={sending} data-quotation-email-send className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{sending ? 'Enviando…' : 'Enviar correo'}
                </button>
            </div>
        </form>
    );
}

export function QuotationEmailDialog({ quotation, onClose }) {
    return (
        <Dialog open onOpenChange={(next) => !next && onClose()}>
            <DialogContent data-quotation-email-dialog className="max-h-[90dvh] overflow-y-auto sm:max-w-lg dark:bg-zinc-900">
                <DialogHeader>
                    <DialogTitle>Enviar {quotation.consecutive_formatted} por correo</DialogTitle>
                    <DialogDescription>Revisa a quién va y qué dice. Nada sale hasta que lo envíes.</DialogDescription>
                </DialogHeader>
                <ReviewSendReminder quotation={quotation} />
                <QuotationEmailForm quotationId={quotation.id} onSent={onClose} onCancel={onClose} />
            </DialogContent>
        </Dialog>
    );
}
