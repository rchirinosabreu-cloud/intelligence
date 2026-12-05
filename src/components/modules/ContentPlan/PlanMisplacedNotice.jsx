import React, { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Loader2 } from '@/components/ui/icons';
import { cycleRangeLabel } from '@/lib/publicationPeriod';

/**
 * Piezas de esta parrilla cuya fecha es de otra. Las que no se han publicado se van solas a la suya al abrir la
 * parrilla (Rodny, 5 de diciembre de 2026: «¿por qué aparece este aviso si se supone que eso se mueve
 * automáticamente?»); antes solo pasaba al cambiarles la fecha o al desplegar. El aviso queda para lo que no se mueve
 * solo: una pieza ya publicada, que es historia y la decide una persona, o una que no se pudo mover.
 */
export default function PlanMisplacedNotice({ plan, realign }) {
  const tried = useRef(new Set());
  const misplaced = plan?.misplacedItems || [];
  const statusOf = new Map((plan?.items || []).map(item => [item.id, item.status]));
  const pending = misplaced.filter(row => statusOf.get(row.id) !== 'PUBLICADO').map(row => row.id).sort();
  const key = `${plan?.id}:${pending.join(',')}`;
  const suspended = Boolean(plan?.suspendedReason);

  useEffect(() => {
    if (!pending.length || suspended || realign.isPending || tried.current.has(key)) return;
    tried.current.add(key);
    realign.mutate(pending);
    // `pending` va resumido en `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, suspended, realign.isPending]);

  // Mientras las pendientes se mueven solas no hay nada que pedirle a la persona.
  const moving = pending.length > 0 && !tried.current.has(key);
  if (!misplaced.length || suspended || moving || (realign.isPending && pending.length === misplaced.length)) return null;
  const targets = [...new Map(misplaced.map(row => [`${row.to.year}-${row.to.month}`, row.to])).values()]
    .map(to => `${String(to.label || '').toLowerCase()} ${to.year}${to.mixed ? ` (${cycleRangeLabel(to)})` : ''}`).join(' y ');
  return (
    <div role="status" data-plan-misplaced
      className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-brand-cyan/40 bg-brand-cyan/10 p-4 text-sm text-zinc-800 dark:text-zinc-100">
      <div className="min-w-0">
        <p className="font-semibold">
          {misplaced.length === 1 ? 'Una pieza tiene fecha de otra parrilla' : `${misplaced.length} piezas tienen fecha de otra parrilla`}
        </p>
        <p className="mt-1">
          {plan.cycle?.mixed ? `Esta parrilla va del ${cycleRangeLabel(plan.cycle)}. ` : ''}
          Por el día de corte del contrato {misplaced.length === 1 ? 'pertenece' : 'pertenecen'} a {targets}.
        </p>
      </div>
      <Button type="button" onClick={() => realign.mutate()} disabled={realign.isPending} className="h-11 shrink-0 gap-2">
        {realign.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        {misplaced.length === 1 ? 'Llevarla a su parrilla' : 'Llevarlas a su parrilla'}
      </Button>
    </div>
  );
}
