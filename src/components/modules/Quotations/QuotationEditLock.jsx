import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import DraftNotice from '@/components/ui/DraftNotice';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { StartFromAnother } from './QuotationBase';
import { QuotationReviewNotice } from './QuotationInternalReview';

// Quien edita renueva su turno cada 8 segundos y ahí se entera de quién mira. Quien mira pregunta cada 3, que es
// lo que tarda en ver un cambio de la otra persona.
const HOLDER_BEAT_MS = 8_000, WATCHER_BEAT_MS = 3_000;
const call = (id, method, body) => fetch(`${getApiBaseUrl()}/api/quotations/${id}/lock`, {
    method, keepalive: method === 'DELETE',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
    ...(body ? { body: JSON.stringify(body) } : {})
});
const firstName = (name) => String(name || '').trim().split(/\s+/)[0];
const listNames = (names) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`;

/**
 * Turno de edición de una cotización (Rodny, 2 de diciembre de 2026, como el bloqueo de WordPress). Mientras otra
 * persona la tiene abierta, `lockedBy` trae su nombre, el formulario queda quieto y `live` cambia cada vez que esa
 * persona escribe o guarda, para volver a leer. Cuando sale, la pantalla se carga de nuevo con el turno propio.
 * A quien edita, `watchers` le dice quién está mirando. Si el servidor no responde no se bloquea nada.
 */
export function useQuotationEditLock(id) {
    const [state, setState] = useState({ checked: !id, lockedBy: null, live: null, watchers: [] });
    const wasLocked = useRef(false);
    const beat = useCallback(async (takeover = false) => {
        try {
            const res = await call(id, 'POST', { takeover });
            if (!res.ok) { setState(previous => ({ ...previous, checked: true })); return; }
            const data = await res.json();
            if ((takeover || wasLocked.current) && !data.locked) { window.location.reload(); return; }
            wasLocked.current = Boolean(data.locked);
            const next = { checked: true, lockedBy: data.locked ? data.by?.name || 'otra persona' : null, live: data.locked ? data.live || null : null, watchers: data.locked ? [] : (data.watchers || []) };
            setState(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
        } catch { setState(previous => ({ ...previous, checked: true })); }
    }, [id]);
    useEffect(() => {
        if (!id) return undefined;
        let timer, stopped = false;
        wasLocked.current = false; setState({ checked: false, lockedBy: null, live: null, watchers: [] });
        const loop = async () => { await beat(); if (!stopped) timer = setTimeout(loop, wasLocked.current ? WATCHER_BEAT_MS : HOLDER_BEAT_MS); };
        loop();
        const leave = () => { if (!wasLocked.current) call(id, 'DELETE').catch(() => {}); };
        window.addEventListener('pagehide', leave);
        return () => { stopped = true; clearTimeout(timer); window.removeEventListener('pagehide', leave); leave(); };
    }, [id, beat]);
    return { id, ...state, takeOver: () => beat(true) };
}

const box = 'sticky top-2 z-30 rounded-xl border px-4 py-3 text-sm leading-6 shadow-sm';
const link = 'min-h-11 underline underline-offset-2 disabled:opacity-50';

/**
 * Los avisos de arriba del formulario: quién la está editando; o, a quien edita, quién mira y que sus cambios se
 * guardan solos sin que el cliente los vea. Una cotización nueva, sin guardar todavía, conserva el aviso del
 * borrador de este navegador.
 */
export function QuotationFormNotices({ lock, draft, disabled }) {
    const confirm = useConfirmDialog();
    const copy = lock.copy || {};
    const review = lock.id ? <QuotationReviewNotice quotationId={lock.id} /> : null;
    if (lock.lockedBy) {
        const first = firstName(lock.lockedBy);
        // Tomar el control sigue desde lo que la otra persona lleva escrito: su trabajo se guarda solo.
        const takeOver = async () => {
            if (await confirm({ title: 'Tomar el control', description: `Vas a seguir desde donde va ${first}, con lo que lleva escrito. Su pantalla quedará bloqueada con tu nombre.`, confirmLabel: 'Tomar el control', tone: 'neutral' })) lock.takeOver();
        };
        return <>{review}<div data-quotation-edit-lock role="status" className={`${box} border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950 dark:text-amber-50`}>
            <p className="font-semibold">No puedes editar esta cotización porque {lock.lockedBy} está trabajando en ella.</p>
            <p className="mt-1">Si quieres continuar editándola, ponte en contacto con {first}.</p>
            <p className="mt-1 flex items-center gap-2 text-xs" data-quotation-live><span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-emerald-500 motion-reduce:animate-none" aria-hidden="true" />Estás viendo en vivo lo que {first} va escribiendo.</p>
            <button type="button" onClick={takeOver} className={`mt-1 ${link}`}>Tomar el control</button>
        </div></>;
    }
    const watching = lock.watchers?.length ? <p data-quotation-watchers role="status" className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300"><span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />{listNames(lock.watchers.map(firstName))} {lock.watchers.length > 1 ? 'están' : 'está'} viendo esta cotización en vivo.</p> : null;
    const autosaved = lock.id && !draft.conflict && (draft.saved || draft.restored) && copy.status !== 'error';
    return <div className="space-y-1">
        {review}
        {watching}
        {autosaved ? <div data-quotation-autosave className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600 dark:text-zinc-300">
            <span role="status">{copy.inheritedFrom ? `Sigues desde donde iba ${firstName(copy.inheritedFrom)}. ` : ''}{copy.status === 'saving' ? 'Guardando…' : 'Cambios guardados automáticamente.'} El cliente no los ve hasta que guardes o emitas.</span>
            <button type="button" disabled={disabled} onClick={draft.discard} className={`${link} text-destructive brain-destructive-text`}>Descartar cambios</button>
        </div> : <DraftNotice draft={draft} disabled={disabled} />}
        {lock.startFrom && !draft.conflict && <StartFromAnother onStart={lock.startFrom} disabled={disabled} />}
    </div>;
}
