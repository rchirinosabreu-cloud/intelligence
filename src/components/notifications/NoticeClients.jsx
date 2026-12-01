import React, { useMemo } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';

// Los clientes de un aviso agrupado (Elisa y Rodny, 1 de diciembre de 2026: «las notificaciones no me llevan a ver lo
// que notifican»). El aviso abre la lista con `?clientes=a,b,c`; la lista muestra solo esos y dice cómo ver todo.
export function useNoticeClients() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const ids = useMemo(() => new Set((searchParams.get('clientes') || '').split(',').filter(Boolean)), [searchParams]);
  const clear = () => { const next = new URLSearchParams(searchParams); next.delete('clientes'); setSearchParams(next, { replace: true, state: location.state }); };
  return { ids, active: ids.size > 0, matches: (clientId) => !ids.size || ids.has(clientId), clear };
}

export function NoticeClientsBanner({ notice, noun = ['el cliente del aviso', 'clientes del aviso'], allLabel = 'Ver todos los clientes', missing = 0 }) {
  if (!notice.active) return null;
  const count = notice.ids.size;
  return (
    <div role="status" data-notice-clients className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl border border-brand-cyan/30 bg-brand-cyan/10 px-4 py-2 text-sm text-zinc-800 dark:text-zinc-100">
      <span>
        {count === 1 ? `Estás viendo ${noun[0]}.` : `Estás viendo los ${count} ${noun[1]}.`}
        {missing > 0 && ` ${missing === 1 ? 'Uno no tiene' : `${missing} no tienen`} registros en este periodo.`}
      </span>
      <button type="button" onClick={notice.clear} className="min-h-11 rounded-xl px-1 font-medium text-brand-cyan-deep underline underline-offset-2 dark:text-brand-cyan">{allLabel}</button>
    </div>
  );
}
