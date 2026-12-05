import React from 'react';
import { LEVEL_META } from '@/components/modules/Clients/operations/operationTones';
import { cn } from '@/lib/utils';

// Piezas compartidas entre el tablero y la ficha de un proyecto especial. Los tonos son los de Operación de clientes.

const FILL = { red: 'bg-destructive', yellow: 'bg-brand-yellow', green: 'bg-brand-green', gray: 'bg-zinc-300 dark:bg-zinc-600' };

/** La píldora del semáforo: punto de color y el estado en palabras. */
export function HealthPill({ evaluation, className }) {
  const tone = LEVEL_META[evaluation.level] || LEVEL_META.gray;
  return (
    <span data-project-health={evaluation.health} className={cn('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium', tone.soft, tone.text, className)}>
      <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', tone.dot)} />
      {evaluation.label}
    </span>
  );
}

/** La barra: los hitos cumplidos, y una marca de dónde va el tiempo del proyecto. */
export function ProgressBar({ evaluation, className }) {
  const measured = evaluation.total > 0;
  const showMark = measured && evaluation.started && !['TERMINADO', 'EN_PAUSA'].includes(evaluation.health);
  return (
    <div className={cn('relative h-2 rounded-full bg-zinc-100 dark:bg-white/10', className)} role="img"
      aria-label={measured ? `${evaluation.progress} % de los hitos cumplidos; va el ${evaluation.timePercent} % del tiempo` : 'Sin hitos todavía'}>
      <div className={cn('h-2 rounded-full', FILL[evaluation.level])} style={{ width: `${Math.min(evaluation.progress, 100)}%` }} />
      {showMark && <span data-project-time-mark className="absolute -top-1 h-4 w-0.5 rounded bg-zinc-700 dark:bg-zinc-200" style={{ left: `${Math.min(evaluation.timePercent, 100)}%` }} />}
    </div>
  );
}

export const projectField = 'min-h-11 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 disabled:opacity-70 dark:border-white/10 dark:bg-zinc-950 dark:text-white';
export const projectSurface = 'rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-white/10 dark:bg-zinc-900';
export const projectTextAction = 'inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-brand-cyan-deep dark:text-brand-cyan';
export const projectIconAction = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-white/5';
