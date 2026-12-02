import { useCallback, useEffect, useRef, useState } from 'react';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';

const SAVE_AFTER_MS = 1_500;
const request = (id, method, body) => fetch(`${getApiBaseUrl()}/api/quotations/${id}/working-copy`, {
    method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken')}` },
    ...(body ? { body: JSON.stringify(body) } : {})
});

/** Lo que alguien dejó escrito sin guardar, o null. Un fallo se trata como «no hay»: nunca impide abrir. */
export const fetchWorkingCopy = async (id, signal) => {
    try {
        const res = await request(id, 'GET');
        if (!res.ok || signal?.aborted) return null;
        return (await res.json()).copy || null;
    } catch { return null; }
};

/**
 * Guardado automático de una cotización ya creada (Rodny, 2 de diciembre de 2026). Mientras la persona tiene el
 * turno y hay cambios sin guardar, el formulario se manda al servidor segundo y medio después de la última tecla;
 * cuando ya no hay cambios (se guardó, se emitió o se descartaron) la copia se borra. El borrador del navegador
 * sigue existiendo debajo como respaldo si no hay conexión.
 */
export function useQuotationWorkingCopy({ id, form, draft, lock }) {
    const [status, setStatus] = useState('idle');
    const [inheritedFrom, setInheritedFrom] = useState(null);
    const pushed = useRef(null);
    const enabled = Boolean(id) && lock.checked && !lock.lockedBy && draft.ready && !draft.conflict;
    const changed = draft.saved || draft.unavailable;
    const json = enabled ? JSON.stringify(form) : '';
    useEffect(() => { pushed.current = null; setStatus('idle'); setInheritedFrom(null); }, [id]);
    useEffect(() => {
        if (!enabled) return undefined;
        if (!changed) {
            if (pushed.current !== null) { pushed.current = null; setInheritedFrom(null); setStatus('idle'); request(id, 'DELETE').catch(() => {}); }
            return undefined;
        }
        if (pushed.current === json) return undefined;
        setStatus('saving');
        const timer = setTimeout(async () => {
            try {
                const res = await request(id, 'PUT', { form: JSON.parse(json) });
                if (res.ok) pushed.current = json;
                setStatus(res.ok ? 'saved' : 'error');
            } catch { setStatus('error'); }
        }, SAVE_AFTER_MS);
        return () => clearTimeout(timer);
    }, [enabled, changed, json, id]);
    /** Al abrir con una copia que dejó otra persona (o uno mismo en otro equipo): se sigue desde ahí. */
    const adopt = useCallback((copy, me) => {
        pushed.current = '';
        setInheritedFrom(copy?.byId && copy.byId !== me ? copy.byName || null : null);
    }, []);
    return { status, inheritedFrom, adopt };
}
