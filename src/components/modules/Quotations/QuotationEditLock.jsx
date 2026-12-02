import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import DraftNotice from '@/components/ui/DraftNotice';

const BEAT_MS = 30_000;
const call = (id, method, body) => fetch(`${getApiBaseUrl()}/api/quotations/${id}/lock`, {
    method, keepalive: method === 'DELETE',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
    ...(body ? { body: JSON.stringify(body) } : {})
});

/**
 * Turno de edición de una cotización (Rodny, 2 de diciembre de 2026, como el bloqueo de WordPress). Mientras otra
 * persona la tiene abierta, `lockedBy` trae su nombre y el formulario queda quieto. Cuando esa persona sale, la
 * pantalla se vuelve a cargar con lo último guardado. Si el servidor no responde no se bloquea nada.
 */
export function useQuotationEditLock(id) {
    const [lockedBy, setLockedBy] = useState(null);
    const wasLocked = useRef(false);
    const beat = useCallback(async (takeover = false) => {
        try {
            const res = await call(id, 'POST', { takeover });
            if (!res.ok) return;
            const data = await res.json();
            if ((takeover || wasLocked.current) && !data.locked) { window.location.reload(); return; }
            wasLocked.current = Boolean(data.locked);
            setLockedBy(data.locked ? data.by?.name || 'otra persona' : null);
        } catch { /* sin conexión: se intenta en el siguiente latido */ }
    }, [id]);
    useEffect(() => {
        if (!id) return undefined;
        wasLocked.current = false; setLockedBy(null); beat();
        const timer = setInterval(() => beat(), BEAT_MS);
        const leave = () => { if (!wasLocked.current) call(id, 'DELETE').catch(() => {}); };
        window.addEventListener('pagehide', leave);
        return () => { clearInterval(timer); window.removeEventListener('pagehide', leave); leave(); };
    }, [id, beat]);
    return { lockedBy, takeOver: () => beat(true) };
}

/** Los avisos de arriba del formulario: quién la está editando o, si nadie, el del borrador de este navegador. */
export function QuotationFormNotices({ lock, draft, disabled }) {
    if (!lock.lockedBy) return <DraftNotice draft={draft} disabled={disabled} />;
    return <div data-quotation-edit-lock role="status" className="sticky top-2 z-30 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950 shadow-sm dark:border-amber-500/40 dark:bg-amber-950 dark:text-amber-50">
        <p className="font-semibold">No puedes editar esta cotización porque {lock.lockedBy} está trabajando en ella.</p>
        <p className="mt-1">Si quieres continuar editándola, ponte en contacto con {lock.lockedBy}. Cuando salga, esta pantalla se actualiza sola.</p>
        <button type="button" onClick={lock.takeOver} className="mt-1 min-h-11 underline underline-offset-2">Tomar el control</button>
    </div>;
}
