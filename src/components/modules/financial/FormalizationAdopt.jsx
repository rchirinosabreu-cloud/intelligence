import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { agencyTimeZone } from '@/lib/agencyTime';

// Una propuesta aprobada que nunca tuvo tarjeta (Elisa, 2 de diciembre de 2026, FoobeSpain: el contrato del servicio de
// la COT-0022 no tenía dónde vivir porque se aprobó antes de que existiera Formalización). El aviso sale solo en el
// cliente que la tiene, nombrándola (Rodny, ese mismo día: no debe aparecerle a cada cliente). Al traerla, la tarjeta
// nace habilitada, sin cuentas por cobrar ni avisos: es el lugar de su contrato y sus otrosíes.
export const ADOPTABLE_KEY = ['financial-formalizations-adoptable'];
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` } });
const money = (value, currency = 'COP') => new Intl.NumberFormat('es-CO', { style: 'currency', currency, maximumFractionDigits: currency === 'USD' ? 2 : 0 }).format(Number(value) || 0);
const day = (value) => (value ? new Date(value).toLocaleDateString('es-CO', { timeZone: agencyTimeZone(), day: 'numeric', month: 'short', year: 'numeric' }) : 'sin fecha');

/** Las aprobadas sin tarjeta, una sola consulta para toda la pestaña. */
export const useAdoptableQuotations = (enabled) => useQuery({
    queryKey: ADOPTABLE_KEY, enabled,
    queryFn: async () => (await axios.get(`${getApiBaseUrl()}/api/financials/formalizations/adoptable`, auth())).data
}).data?.items || [];

export function AdoptableQuotations({ group, items, onSaved, onError }) {
    const [savingId, setSavingId] = useState(null);
    const mine = items.filter((item) => group.clientId && item.clientId === group.clientId);
    if (!mine.length) return null;
    const adopt = async (item) => {
        setSavingId(item.id);
        try {
            await axios.post(`${getApiBaseUrl()}/api/financials/formalizations/adopt`, { quotationId: item.id, clientId: group.clientId }, auth());
            await onSaved(`${item.code} ya tiene su tarjeta en ${group.name}. Sube ahí su contrato y su otrosí.`);
        } catch (failure) {
            onError(failure.response?.data?.error || 'No pudimos traer la propuesta a Formalización.');
        } finally {
            setSavingId(null);
        }
    };
    return (
        <ul className="space-y-2" data-formalization-adoptable={group.name}>
            {mine.map((item) => (
                <li key={item.id} className="flex flex-col gap-2 rounded-2xl border border-dashed border-zinc-300 bg-white/60 p-3 text-sm sm:flex-row sm:items-center sm:justify-between dark:border-white/15 dark:bg-white/[0.02]">
                    <p className="min-w-0 text-zinc-700 dark:text-zinc-200">
                        <span className="font-semibold text-zinc-900 dark:text-white">{item.code}</span> · aprobada el {day(item.acceptedAt)} · {money(item.total, item.currency)}.
                        {' '}Se aprobó antes de que existiera Formalización y no tiene tarjeta para su contrato.
                    </p>
                    <button type="button" onClick={() => adopt(item)} disabled={Boolean(savingId)} data-formalization-adopt={item.code}
                        className="min-h-11 shrink-0 rounded-lg border border-primary px-4 text-sm font-semibold text-primary hover:bg-primary/5 disabled:opacity-50">
                        {savingId === item.id ? 'Trayendo…' : 'Traerla aquí'}
                    </button>
                </li>
            ))}
        </ul>
    );
}
