import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2 } from '@/components/ui/icons';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { agencyTimeZone } from '@/lib/agencyTime';

// Traer una propuesta aprobada que nunca tuvo tarjeta (Elisa, 2 de diciembre de 2026, FoobeSpain: el contrato del
// servicio de la COT-0022 no tenía dónde vivir porque se aprobó antes de que existiera Formalización). La tarjeta nace
// habilitada, sin cuentas por cobrar ni avisos: solo es el lugar de su contrato y sus otrosíes.
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` } });
const money = (value, currency = 'COP') => new Intl.NumberFormat('es-CO', { style: 'currency', currency, maximumFractionDigits: currency === 'USD' ? 2 : 0 }).format(Number(value) || 0);
const day = (value) => (value ? new Date(value).toLocaleDateString('es-CO', { timeZone: agencyTimeZone(), day: 'numeric', month: 'short', year: 'numeric' }) : 'sin fecha');

export function AdoptQuotationButton({ group, onOpen }) {
    if (!group.clientId) return null;
    return (
        <button type="button" onClick={() => onOpen(group)} data-formalization-adopt={group.name}
            className="min-h-11 rounded-lg px-1 text-left text-sm font-medium text-primary underline-offset-2 hover:underline">
            ¿Falta una propuesta de este cliente? Traer una aprobada anterior
        </button>
    );
}

export function AdoptQuotationDialog({ group, onClose, onSaved }) {
    const [selected, setSelected] = useState('');
    const [saving, setSaving] = useState(false);
    const [problem, setProblem] = useState('');
    const { data, isLoading, error } = useQuery({
        queryKey: ['financial-formalizations-adoptable', group.clientId],
        queryFn: async () => (await axios.get(`${getApiBaseUrl()}/api/financials/formalizations/adoptable`, { ...auth(), params: { clientId: group.clientId } })).data,
        staleTime: 0
    });
    const items = data?.items || [];
    const confirm = async () => {
        setSaving(true);
        setProblem('');
        try {
            const result = (await axios.post(`${getApiBaseUrl()}/api/financials/formalizations/adopt`, { quotationId: selected, clientId: group.clientId }, auth())).data;
            await onSaved(`${result.code} ya tiene su tarjeta en ${group.name}. Sube ahí su contrato y su otrosí.`);
            onClose();
        } catch (failure) {
            setProblem(failure.response?.data?.error || 'No pudimos traer la propuesta a Formalización.');
        } finally {
            setSaving(false);
        }
    };
    return (
        <Dialog open onOpenChange={(next) => !next && !saving && onClose()}>
            <DialogContent data-formalization-adopt-dialog className="max-h-[90dvh] overflow-y-auto sm:max-w-lg dark:bg-zinc-900">
                <DialogHeader>
                    <DialogTitle>Traer una propuesta aprobada a {group.name}</DialogTitle>
                    <DialogDescription>
                        Para propuestas aprobadas antes de que existiera Formalización. Su tarjeta nace habilitada, no crea cuentas por cobrar ni avisa a nadie: es el lugar para su contrato y sus otrosíes.
                    </DialogDescription>
                </DialogHeader>
                {isLoading && <p className="flex items-center gap-2 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" />Buscando propuestas aprobadas…</p>}
                {error && <p role="alert" className="brain-destructive-text text-destructive text-sm">{error.response?.data?.error || 'No pudimos cargar las propuestas aprobadas.'}</p>}
                {!isLoading && !error && !items.length && <p className="text-sm text-zinc-600 dark:text-zinc-300">Todas las propuestas aprobadas ya tienen su tarjeta.</p>}
                {items.length > 0 && (
                    <ul className="space-y-2" role="radiogroup" aria-label="Propuestas aprobadas sin tarjeta">
                        {items.map((item) => (
                            <li key={item.id}>
                                <label className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm ${selected === item.id ? 'border-primary bg-primary/5' : 'border-zinc-200 dark:border-white/10'}`}>
                                    <input type="radio" name="adopt-quotation" className="mt-1 h-4 w-4 shrink-0 accent-primary" checked={selected === item.id} onChange={() => setSelected(item.id)} data-formalization-adopt-option={item.code} />
                                    <span className="min-w-0">
                                        <span className="block font-semibold text-zinc-900 dark:text-white">{item.code} · {item.company || item.clientName}</span>
                                        <span className="block text-zinc-600 dark:text-zinc-300">Aprobada el {day(item.acceptedAt)} · {money(item.total, item.currency)}{item.sameClient ? '' : ' · a nombre de otro cliente'}</span>
                                    </span>
                                </label>
                            </li>
                        ))}
                    </ul>
                )}
                {problem && <p role="alert" className="brain-destructive-text text-destructive text-sm">{problem}</p>}
                <DialogFooter>
                    <button type="button" className="min-h-11 rounded-lg px-4 text-sm" onClick={onClose} disabled={saving}>Cancelar</button>
                    <button type="button" onClick={confirm} disabled={saving || !selected} data-formalization-adopt-confirm className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">
                        {saving ? 'Trayendo…' : 'Traer a Formalización'}
                    </button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
