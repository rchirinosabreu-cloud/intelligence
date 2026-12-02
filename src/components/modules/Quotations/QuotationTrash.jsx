import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, RotateCcw, Trash2 } from '@/components/ui/icons';

/**
 * Papelera de cotizaciones (Francisco, 2 de diciembre de 2026: «como administradora tiene que tener la opción de
 * borrar algo que no está bien»). Dirección y Administración eliminan una cotización que no sirve y la pueden
 * restaurar desde el filtro «Papelera». El consecutivo no se reutiliza.
 */
const request = async (path, method) => {
    const response = await fetch(`${getApiBaseUrl()}/api/quotations/${path}`, { method, headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || '');
    return body;
};

/** Si esta persona puede eliminar y restaurar; mientras se sabe, no se muestran los botones. */
export const useQuotationTrashAccess = () => useQuery({
    queryKey: ['quotations-trash-access'],
    queryFn: async () => Boolean((await request('trash-access', 'GET')).allowed),
    staleTime: 300000
}).data === true;

export function DeleteQuotationButton({ quotation, onOpen }) {
    return (
        <button type="button" onClick={() => onOpen(quotation)} data-quotation-delete={quotation.id} className="p-2 rounded-lg text-destructive transition-colors hover:bg-destructive/10"
            title="Eliminar cotización" aria-label={`Eliminar ${quotation.consecutive_formatted}`}>
            <Trash2 className="w-4 h-4" />
        </button>
    );
}

export function RestoreQuotationButton({ quotation }) {
    const queryClient = useQueryClient();
    const [saving, setSaving] = useState(false);
    const restore = async () => {
        setSaving(true);
        try {
            await request(`${quotation.id}/restore`, 'POST');
            await queryClient.invalidateQueries({ queryKey: ['quotations-list'] });
            toast.success(`${quotation.consecutive_formatted} restaurada.`);
        } catch (error) {
            console.error('[Cotizaciones] No se restauró:', error);
            toast.error(error.message || 'No pudimos restaurar la cotización.');
        } finally {
            setSaving(false);
        }
    };
    return (
        <button type="button" onClick={restore} disabled={saving} data-quotation-restore={quotation.id}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-primary transition-colors hover:bg-primary/5 disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}Restaurar
        </button>
    );
}

export function DeleteQuotationDialog({ quotation, onClose }) {
    const queryClient = useQueryClient();
    const [saving, setSaving] = useState(false);
    const [problem, setProblem] = useState('');
    const confirm = async () => {
        setSaving(true);
        try {
            await request(quotation.id, 'DELETE');
            await queryClient.invalidateQueries({ queryKey: ['quotations-list'] });
            toast.success(`${quotation.consecutive_formatted} eliminada. Está en la papelera.`);
            onClose();
        } catch (error) {
            console.error('[Cotizaciones] No se eliminó:', error);
            setProblem(error.message || 'No pudimos eliminar la cotización.');
        } finally {
            setSaving(false);
        }
    };
    return (
        <Dialog open onOpenChange={(next) => !next && !saving && onClose()}>
            <DialogContent data-quotation-delete-dialog className="sm:max-w-md dark:bg-zinc-900">
                <DialogHeader>
                    <DialogTitle>Eliminar {quotation.consecutive_formatted}</DialogTitle>
                    <DialogDescription>
                        La cotización de {quotation.client_company || quotation.client_name} sale de la lista y su enlace deja de abrir. Queda en la papelera y se puede restaurar.
                        {quotation.status === 'APROBADA' ? ' Está aprobada: su formalización pendiente también sale de la lista; las cuentas por cobrar que ya existan siguen en Cartera.' : ''}
                    </DialogDescription>
                </DialogHeader>
                {problem && <p role="alert" className="brain-destructive-text text-destructive text-sm">{problem}</p>}
                <DialogFooter>
                    <button type="button" className="min-h-11 rounded-lg px-4 text-sm" onClick={onClose} disabled={saving}>Cancelar</button>
                    <button type="button" onClick={confirm} disabled={saving} data-quotation-delete-confirm
                        className="min-h-11 rounded-lg bg-destructive px-4 text-sm font-semibold text-white disabled:opacity-50">
                        {saving ? 'Eliminando…' : 'Eliminar'}
                    </button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
