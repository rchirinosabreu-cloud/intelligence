import React, { useState } from 'react';
import axios from 'axios';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Trash2 } from '@/components/ui/icons';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';

/**
 * «Eliminar esta ficha duplicada» (Francisco, 2 de diciembre de 2026, caso Amedline): pasa la cartera, los movimientos,
 * la formalización y la oportunidad a la ficha elegida y borra esta. El servidor se niega si la ficha tiene trabajo
 * propio (tareas, parrillas, contrato), y lo dice aquí mismo.
 */
export default function DuplicateClientRemoval({ row, target, onRemoved }) {
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [problem, setProblem] = useState('');
    const remove = async () => {
        setSaving(true); setProblem('');
        try {
            const { data } = await axios.delete(`${getApiBaseUrl()}/api/financials/clients/${row.clientId}`, {
                headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` }, data: { targetClientId: target.id }
            });
            setOpen(false);
            await onRemoved(data);
        } catch (error) {
            console.error('[Terceros] Ficha duplicada no eliminada:', error.response?.data || error);
            setProblem(error.response?.data?.message || 'No pudimos eliminar la ficha duplicada.');
        } finally {
            setSaving(false);
        }
    };
    return (
        <>
            <button type="button" disabled={!target} onClick={() => { setProblem(''); setOpen(true); }} data-client-duplicate-remove
                title={target ? undefined : 'Elige primero la ficha que se conserva'}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold text-destructive transition-colors hover:bg-destructive/10 disabled:cursor-not-allowed disabled:opacity-50">
                <Trash2 className="h-4 w-4" />Es un duplicado: pasar todo y eliminar esta ficha
            </button>
            {open && target && (
                <Dialog open onOpenChange={(next) => !next && !saving && setOpen(false)}>
                    <DialogContent data-client-duplicate-dialog className="sm:max-w-md dark:bg-zinc-900">
                        <DialogHeader>
                            <DialogTitle>Eliminar la ficha duplicada {row.name}</DialogTitle>
                            <DialogDescription>
                                Sus cuentas de cobro (con su número), sus pagos, sus movimientos, su formalización y su oportunidad pasan a {target.label}. Después esta ficha se borra y no se puede recuperar.
                            </DialogDescription>
                        </DialogHeader>
                        {problem && <p role="alert" className="brain-destructive-text text-destructive text-sm">{problem}</p>}
                        <DialogFooter>
                            <button type="button" className="min-h-11 rounded-lg px-4 text-sm" onClick={() => setOpen(false)} disabled={saving}>Cancelar</button>
                            <button type="button" onClick={remove} disabled={saving} data-client-duplicate-confirm
                                className="min-h-11 rounded-lg bg-destructive px-4 text-sm font-semibold text-white disabled:opacity-50">
                                {saving ? 'Eliminando…' : 'Pasar todo y eliminar'}
                            </button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
        </>
    );
}
