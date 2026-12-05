// Los tramos del widget «Avance del período»: por dónde va cada pieza, con los colores de su estado en la lista.
const GROUPS = [
  { key: 'published', label: ['publicada', 'publicadas'], tone: 'bg-brand-green', statuses: ['PUBLICADO'] },
  { key: 'scheduled', label: ['programada', 'programadas'], tone: 'bg-brand-magenta', statuses: ['PROGRAMADO'] },
  { key: 'production', label: ['en producción', 'en producción'], tone: 'bg-brand-cyan', statuses: ['APROBADO', 'EN_PRODUCCION', 'REALIZADO'] },
  { key: 'review', label: ['en revisión', 'en revisión'], tone: 'bg-brand-yellow', statuses: ['EN_REVISION'] },
  { key: 'returned', label: ['devuelta', 'devueltas'], tone: 'bg-destructive', statuses: ['DEVUELTO'] },
  { key: 'draft', label: ['borrador', 'borradores'], tone: 'bg-zinc-300 dark:bg-zinc-600', statuses: ['BORRADOR'] }
];

/** Cuántas piezas hay en cada tramo; una pieza con un estado desconocido cuenta como borrador. */
export const planProgress = (items = []) => {
  const known = new Set(GROUPS.flatMap((group) => group.statuses));
  return GROUPS.map((group) => ({ ...group,
    count: items.filter((item) => group.statuses.includes(item.status) || (group.key === 'draft' && !known.has(item.status))).length }));
};
