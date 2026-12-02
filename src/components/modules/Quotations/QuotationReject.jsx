import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, RotateCcw, ThumbsDown } from '@/components/ui/icons';

/**
 * Rechazada (Francisco, 2 de diciembre de 2026: «si ya un cliente me rechazó … tiene que salir rechazada, para que
 * me pongan otro color»). La cotización sigue en el historial con su motivo; «Reabrir» la devuelve a como estaba.
 */
const request = async (path, body) => {
    const response = await fetch(`${getApiBaseUrl()}/api/quotations/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
        body: JSON.stringify(body || {})
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'No pudimos guardar el cambio.');
    return data;
};

export function RejectedBadge({ quotation }) {
    const detail = [quotation.rejected_reason, quotation.rejected_by_name ? `La registró ${quotation.rejected_by_name}` : ''].filter(Boolean).join(' · ');
    return (
        <span data-quotation-rejected title={detail || undefined}
            className="flex w-fit items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2 py-1 text-xs font-bold text-orange-700 dark:border-orange-900/40 dark:bg-orange-950/30 dark:text-orange-300">
            <ThumbsDown className="h-3 w-3" /> Rechazada
        </span>
    );
}

export function RejectQuotationButton({ quotation, onOpen }) {
    return (
        <button type="button" onClick={() => onOpen(quotation)} data-quotation-reject={quotation.id}
            className="rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-200 dark:hover:bg-zinc-700"
            title="El cliente la rechazó" aria-label={`Marcar ${quotation.consecutive_formatted} como rechazada`}>
            <ThumbsDown className="h-4 w-4" />
        </button>
    );
}

export function ReopenQuotationButton({ quotation }) {
    const queryClient = useQueryClient();
    const [saving, setSaving] = useState(false);
    const reopen = async () => {
        setSaving(true);
        try {
            await request(`${quotation.id}/reopen`);
            await queryClient.invalidateQueries({ queryKey: ['quotations-list'] });
            toast.success(`${quotation.consecutive_formatted} reabierta.`);
        } catch (error) {
            console.error('[Cotizaciones] No se reabrió:', error);
            toast.error(error.message || 'No pudimos reabrir la cotización.');
        } finally {
            setSaving(false);
        }
    };
    return (
        <button type="button" onClick={reopen} disabled={saving} data-quotation-reopen={quotation.id}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-zinc-600 transition-colors hover:bg-zinc-200 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-zinc-700">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}Reabrir
        </button>
    );
}

export function RejectQuotationDialog({ quotation, onClose }) {
    const queryClient = useQueryClient();
    const [reason, setReason] = useState('');
    const [saving, setSaving] = useState(false);
    const [problem, setProblem] = useState('');
    const confirm = async (event) => {
        event.preventDefault();
        setSaving(true);
        try {
            await request(`${quotation.id}/reject`, { reason });
            await queryClient.invalidateQueries({ queryKey: ['quotations-list'] });
            toast.success(`${quotation.consecutive_formatted} quedó como rechazada.`);
            onClose();
        } catch (error) {
            console.error('[Cotizaciones] No se marcó como rechazada:', error);
            setProblem(error.message || 'No pudimos marcar la cotización como rechazada.');
        } finally {
            setSaving(false);
        }
    };
    return (
        <Dialog open onOpenChange={(next) => !next && !saving && onClose()}>
            <DialogContent data-quotation-reject-dialog className="sm:max-w-md dark:bg-zinc-900">
                <form onSubmit={confirm} className="space-y-4">
                    <DialogHeader>
                        <DialogTitle>{quotation.consecutive_formatted}: el cliente la rechazó</DialogTitle>
                        <DialogDescription>
                            La propuesta de {quotation.client_company || quotation.client_name} sigue en el historial como rechazada y su enlace deja de abrir. Si el cliente cambia de opinión, se reabre.
                        </DialogDescription>
                    </DialogHeader>
                    <div>
                        <label htmlFor="quotation-reject-reason" className="mb-1 block text-xs font-medium text-zinc-500 dark:text-zinc-400">Qué dijo el cliente (opcional)</label>
                        <textarea id="quotation-reject-reason" rows={3} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Por ejemplo: decidió no hacerlo este año."
                            className="w-full resize-y rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-base text-zinc-900 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 sm:text-sm" />
                    </div>
                    {problem && <p role="alert" className="brain-destructive-text text-destructive text-sm">{problem}</p>}
                    <DialogFooter>
                        <button type="button" className="min-h-11 rounded-lg px-4 text-sm" onClick={onClose} disabled={saving}>Cancelar</button>
                        <button type="submit" disabled={saving} data-quotation-reject-confirm className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                            {saving ? 'Guardando…' : 'Marcar como rechazada'}
                        </button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
