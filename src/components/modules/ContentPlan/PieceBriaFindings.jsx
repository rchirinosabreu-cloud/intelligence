import React from 'react';
import { AlertTriangle } from '@/components/ui/icons';

// Los hallazgos de Bria, en la pieza misma (Rodny, 5 de diciembre de 2026: «que se pudiera ver en la pieza misma»). El
// panel de la revisión vive al final de la parrilla y una community publicó una pieza con un hallazgo crítico sin
// haberlo visto. Aquí solo se muestran y se llega a ellos; corregir o descartar sigue siendo del panel.
const RANK = { CRITICAL: 0, WARNING: 1, INFO: 2 };
const LABEL = { CRITICAL: 'Crítico', WARNING: 'Atención', INFO: 'Mejora' };
const TONE = {
  CRITICAL: 'bg-destructive/10 text-destructive dark:bg-destructive/15',
  WARNING: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-200',
  INFO: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-200'
};
const FIELD = { objective: 'Objetivo', format: 'Formato', copyText: 'Guion o copy', captionText: 'Texto de la publicación', publishDate: 'Fecha' };

/** Los hallazgos vigentes de cada pieza, del más grave al más leve. */
export const findingsByItem = (findings = []) => {
  const map = new Map();
  for (const finding of findings) {
    if (!finding?.itemId || !['OPEN', 'VERIFYING'].includes(finding.status || 'OPEN')) continue;
    map.set(finding.itemId, [...(map.get(finding.itemId) || []), finding]);
  }
  for (const list of map.values()) list.sort((a, b) => (RANK[a.severity] ?? 3) - (RANK[b.severity] ?? 3));
  return map;
};

/** La marca de la lista y del calendario: la gravedad más alta y cuántos hay. */
export const PieceFindingMark = ({ findings = [], className = '' }) => {
  if (!findings.length) return null;
  const top = findings[0].severity;
  const text = `Bria: ${LABEL[top] || 'Mejora'}${findings.length > 1 ? ` · ${findings.length}` : ''}`;
  return (
    <span data-piece-finding-mark={top} title={findings.map((finding) => finding.title).join(' · ')}
      className={`inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[top] || TONE.INFO} ${className}`}>
      <AlertTriangle aria-hidden="true" className="h-3 w-3 shrink-0" />
      <span className="truncate">{text}</span>
    </span>
  );
};

const PieceBriaFindings = ({ findings = [], onOpenReview }) => {
  if (!findings.length) return null;
  const critical = findings.some((finding) => finding.severity === 'CRITICAL');
  return (
    <section data-piece-findings aria-label="Lo que Bria encontró en esta pieza"
      className={`rounded-2xl border p-4 ${critical ? 'border-destructive/30 bg-destructive/5' : 'border-amber-200 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-950/20'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-zinc-900 dark:text-white">
          Bria encontró {findings.length === 1 ? 'algo' : `${findings.length} cosas`} en esta pieza
        </h4>
        {onOpenReview && (
          <button type="button" onClick={() => onOpenReview(findings[0])}
            className="inline-flex min-h-11 items-center rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800">
            Corregir o descartar
          </button>
        )}
      </div>
      <ul className="mt-3 grid gap-3">
        {findings.map((finding) => (
          <li key={finding.id || finding.fingerprint} className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TONE[finding.severity] || TONE.INFO}`}>{LABEL[finding.severity] || 'Mejora'}</span>
              {FIELD[finding.field] && <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{FIELD[finding.field]}</span>}
              <span className="text-sm font-semibold text-zinc-900 dark:text-white">{finding.title}</span>
            </div>
            <p className="mt-1 text-xs leading-5 text-zinc-700 dark:text-zinc-300">{finding.detail}</p>
            {finding.recommendation && (
              <p className="mt-1 text-xs leading-5 text-zinc-900 dark:text-zinc-100"><span className="font-semibold">Recomendación:</span> {finding.recommendation}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

export default PieceBriaFindings;
