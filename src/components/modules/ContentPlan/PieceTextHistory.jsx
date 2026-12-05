import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { agencyTimeZone } from '@/lib/agencyTime';
import { FIELD } from './PieceBriaFindings';

// Historial de textos de la pieza (Rodny, 5 de diciembre de 2026: «necesitamos manejar un historial de versiones para
// saber cómo estaba antes»). Cada entrada es el texto que había antes de un cambio; restaurarla vuelve a ponerlo y
// deja en el historial el que estaba, así que nada se pierde.
const SOURCE = { MANUAL: 'edición a mano', BRIA: 'corrección de Bria', RESTAURADA: 'versión restaurada' };
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` } });
const when = (value) => new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: agencyTimeZone() }).format(new Date(value));
const ACTION = 'min-h-11 text-xs';

const PieceTextHistory = ({ itemId, planId, stamp, canRestore = true }) => {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [versions, setVersions] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const response = await axios.get(`${getApiBaseUrl()}/api/content/items/${itemId}/text-versions`, auth());
      setVersions(Array.isArray(response.data) ? response.data : []);
      setError('');
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'No fue posible leer el historial de la pieza.');
    }
  }, [itemId]);

  // `stamp` es la última edición de la pieza: al cambiar un texto, el historial abierto se pone al día.
  useEffect(() => { if (open) load(); }, [open, load, stamp]);
  useEffect(() => { setOpen(false); setVersions(null); }, [itemId]);

  const restore = async (version) => {
    setBusyId(version.id);
    try {
      await axios.patch(`${getApiBaseUrl()}/api/content/items/${itemId}`, { [version.field]: version.text, expectedPlanId: planId, textSource: 'RESTAURADA' }, auth());
      queryClient.invalidateQueries({ queryKey: ['content-plan'] });
      toast.success('Versión restaurada. La que estaba quedó guardada en el historial.');
      await load();
    } catch (requestError) {
      toast.error(requestError.response?.data?.error || 'No fue posible restaurar esta versión.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section data-piece-text-history aria-label="Historial de textos de la pieza" className="-mx-5 -mb-5 mt-4 border-t border-zinc-100 px-5 py-3 dark:border-white/5">
      <Button type="button" variant="ghost" aria-expanded={open} onClick={() => setOpen((value) => !value)} className={`${ACTION} -ml-3`}>
        {open ? 'Ocultar el historial de textos' : 'Ver el historial de textos'}
      </Button>
      {open && error && <p role="alert" className="mt-2 text-xs leading-5 text-destructive">{error}</p>}
      {open && !error && versions === null && <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Cargando el historial…</p>}
      {open && !error && versions?.length === 0 && (
        <p className="mt-2 text-xs leading-5 text-zinc-500 dark:text-zinc-400">Todavía no hay cambios guardados. Desde ahora, cada vez que cambie el objetivo, el guion o el texto de la publicación, aquí queda cómo estaba.</p>
      )}
      {open && !error && versions?.length > 0 && (
        <ol className="mt-3 grid gap-3">
          {versions.map((version) => (
            <li key={version.id} className="min-w-0 rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 text-xs leading-5 text-zinc-600 dark:text-zinc-300">
                  <span className="font-semibold text-zinc-900 dark:text-white">{FIELD[version.field] || 'Texto'}</span>
                  {' · '}así estaba hasta el {when(version.createdAt)}
                  {' · '}lo cambió {version.changedByName || 'alguien del equipo'} ({SOURCE[version.source] || SOURCE.MANUAL})
                </p>
                {canRestore && (
                  <Button type="button" variant="outline" disabled={Boolean(busyId)} onClick={() => restore(version)} className={ACTION}>
                    {busyId === version.id ? 'Restaurando…' : 'Restaurar esta versión'}
                  </Button>
                )}
              </div>
              <p className="mt-2 max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-zinc-50 p-2 text-xs leading-5 text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100">{version.text || 'Sin texto'}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
};

export default PieceTextHistory;
