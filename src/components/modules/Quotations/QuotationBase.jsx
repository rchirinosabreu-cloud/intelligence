import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { quotationBaseOptions } from '@/lib/quotationBase';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Layers, Loader2, Search } from '@/components/ui/icons';

/**
 * Usar una propuesta anterior como base (reunión del 2 de diciembre de 2026). Desde el historial, con el botón de
 * cada fila; o al crear una nueva, con «Empezar desde otra propuesta». Siempre abre una propuesta nueva: la original
 * no cambia.
 */
const clientOf = (quotation) => quotation.client_company || quotation.client_name || 'Sin cliente';
const choice = 'min-h-11 rounded-lg px-4 text-sm font-semibold disabled:opacity-50';

export function UseAsBaseButton({ quotation, onOpen }) {
    return (
        <button type="button" onClick={() => onOpen(quotation)} data-quotation-base={quotation.id}
            className="rounded-lg p-2 text-zinc-500 transition-colors hover:bg-zinc-200 dark:hover:bg-zinc-700"
            title="Usar como base de una propuesta nueva" aria-label={`Usar ${quotation.consecutive_formatted} como base de una propuesta nueva`}>
            <Layers className="h-4 w-4" />
        </button>
    );
}

function ForWhom({ quotation, onChoose, onBack }) {
    return (
        <>
            <DialogHeader>
                <DialogTitle>Usar la {quotation.consecutive_formatted} como base</DialogTitle>
                <DialogDescription>
                    Se abre una propuesta nueva con los mismos servicios, precios, textos y condiciones de {clientOf(quotation)}. La {quotation.consecutive_formatted} no cambia.
                </DialogDescription>
            </DialogHeader>
            <DialogFooter className="mt-4 gap-2 sm:flex-wrap">
                <button type="button" className="min-h-11 rounded-lg px-4 text-sm" onClick={onBack}>{onBack.label || 'Cancelar'}</button>
                <button type="button" data-quotation-base-other className={`${choice} border border-zinc-300 text-zinc-800 hover:bg-zinc-100 dark:border-zinc-600 dark:text-zinc-100 dark:hover:bg-zinc-800`} onClick={() => onChoose(false)}>Para otro cliente</button>
                <button type="button" data-quotation-base-same className={`${choice} bg-primary text-primary-foreground`} onClick={() => onChoose(true)}>Para el mismo cliente</button>
            </DialogFooter>
        </>
    );
}

export function UseAsBaseDialog({ quotation, onClose, onChoose }) {
    return (
        <Dialog open onOpenChange={(next) => !next && onClose()}>
            <DialogContent data-quotation-base-dialog className="sm:max-w-md dark:bg-zinc-900">
                <ForWhom quotation={quotation} onBack={onClose} onChoose={(keepClient) => { onChoose({ id: quotation.id, keepClient }); onClose(); }} />
            </DialogContent>
        </Dialog>
    );
}

function BasePicker({ onClose, onStart }) {
    const [search, setSearch] = useState('');
    const [picked, setPicked] = useState(null);
    const { data: quotations = [], isLoading, isError } = useQuery({
        queryKey: ['quotations-list'],
        queryFn: async () => {
            const res = await fetch(`${getApiBaseUrl()}/api/quotations`, { headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` } });
            if (!res.ok) throw new Error('Failed to fetch quotations');
            return await res.json();
        }
    });
    const options = quotationBaseOptions(quotations, search);
    const back = Object.assign(() => setPicked(null), { label: 'Elegir otra' });
    return (
        <Dialog open onOpenChange={(next) => !next && onClose()}>
            <DialogContent data-quotation-base-picker className="sm:max-w-lg dark:bg-zinc-900">
                {picked ? <ForWhom quotation={picked} onBack={back} onChoose={(keepClient) => { onStart({ id: picked.id, keepClient }); onClose(); }} /> : (
                    <div className="min-w-0 space-y-3">
                        <DialogHeader>
                            <DialogTitle>Empezar desde otra propuesta</DialogTitle>
                            <DialogDescription>Elige la propuesta que quieres usar como base. La original no cambia.</DialogDescription>
                        </DialogHeader>
                        <div className="relative">
                            <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-zinc-400" />
                            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Buscar propuesta" placeholder="Buscar por cliente, empresa o consecutivo"
                                className="min-h-11 w-full rounded-xl border border-zinc-200 bg-white pl-9 pr-3 text-base text-zinc-900 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 sm:text-sm" />
                        </div>
                        <ul className="max-h-[50vh] min-w-0 space-y-1 overflow-y-auto">
                            {isLoading && <li className="flex items-center gap-2 px-2 py-3 text-sm text-zinc-500"><Loader2 className="h-4 w-4 animate-spin" />Cargando propuestas…</li>}
                            {isError && <li role="alert" className="brain-destructive-text text-destructive px-2 py-3 text-sm">No pudimos cargar las propuestas.</li>}
                            {!isLoading && !isError && !options.length && <li className="px-2 py-3 text-sm text-zinc-500">No hay propuestas con ese nombre.</li>}
                            {options.map((quotation) => (
                                <li key={quotation.id} className="min-w-0">
                                    <button type="button" data-quotation-base-option={quotation.id} onClick={() => setPicked(quotation)}
                                        className="flex min-h-11 w-full min-w-0 items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800">
                                        <span className="shrink-0 font-semibold text-zinc-900 dark:text-zinc-100">{quotation.consecutive_formatted}</span>
                                        <span className="min-w-0 flex-1 truncate text-zinc-600 dark:text-zinc-300">{clientOf(quotation)}</span>
                                        <span className="shrink-0 text-xs text-zinc-500">{quotation.created_at ? new Date(quotation.created_at).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' }) : ''}</span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}

/** En una propuesta nueva: el enlace que abre el buscador de propuestas anteriores. */
export function StartFromAnother({ onStart, disabled }) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <button type="button" disabled={disabled} onClick={() => setOpen(true)} data-quotation-base-start
                className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-2 hover:underline disabled:opacity-50">
                <Layers className="h-4 w-4" />Empezar desde otra propuesta
            </button>
            {open && <BasePicker onClose={() => setOpen(false)} onStart={onStart} />}
        </>
    );
}
