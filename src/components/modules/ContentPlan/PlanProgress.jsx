import React from 'react';
import { planProgress } from './planProgressGroups.js';

// Avance del período, el primer widget de la parrilla (Rodny, 5 de diciembre de 2026: «separando con widgets, más
// intuitivo»). Cuenta las piezas por dónde van, con los mismos colores que su estado en la lista.
export const WIDGET = 'min-w-0 rounded-3xl border border-zinc-200 bg-white p-5 dark:border-white/10 dark:bg-zinc-900';
const PlanProgress = ({ items = [] }) => {
  const groups = planProgress(items);
  const published = groups[0].count;
  return (
    <section data-plan-progress aria-label="Avance del período" className={WIDGET}>
      <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">Avance del período</h3>
      <p className="mt-2 text-3xl font-bold leading-none tabular-nums text-zinc-900 dark:text-white">
        {published} <span className="text-base font-semibold text-zinc-500 dark:text-zinc-400">de {items.length} {items.length === 1 ? 'publicada' : 'publicadas'}</span>
      </p>
      <div aria-hidden="true" className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-white/10">
        {groups.filter((group) => group.count).map((group) => <span key={group.key} className={group.tone} style={{ flex: group.count }} />)}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-300">
        {groups.filter((group) => group.count).map((group) => (
          <li key={group.key} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${group.tone}`} />{group.count} {group.label[group.count === 1 ? 0 : 1]}
          </li>
        ))}
        {items.length === 0 && <li>Todavía no hay piezas.</li>}
      </ul>
    </section>
  );
};

export default PlanProgress;
