import React, { useState } from 'react';
import axios from 'axios';
import { toast } from 'react-hot-toast';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from '@/components/ui/icons';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';

// Los hallazgos de Bria, en la pieza misma (Rodny, 5 de diciembre de 2026: «que se pudiera ver en la pieza misma»). El
// panel de la revisión vive al final de la parrilla y una community publicó una pieza con un hallazgo crítico sin
// haberlo visto. Descartar sigue siendo del panel; corregir el texto se le puede pedir a Bria aquí mismo («¿y corregir
// no podría hacer que Bria lo haga automáticamente?»): ella propone, la persona ve el antes y el después y aplica.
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

const FIXABLE = new Set(['objective', 'copyText', 'captionText']);
export const REVIEW_REFRESH_EVENT = 'bria-review:refresh';
const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` } });
const BUTTON = 'inline-flex min-h-11 items-center justify-center rounded-xl px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-60';
const QUIET = `${BUTTON} border border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800`;

/** «Corregir con Bria»: pide la propuesta, la muestra junto al texto actual y la aplica solo si la persona lo confirma. */
const FindingFix = ({ finding, planId }) => {
  const queryClient = useQueryClient();
  const [state, setState] = useState('idle');
  const [proposal, setProposal] = useState(null);
  const [error, setError] = useState('');
  const base = `${getApiBaseUrl()}/api/content`;

  const run = async (next, work, fallback) => {
    setState(next);
    setError('');
    try { await work(); } catch (requestError) {
      setError(requestError.response?.data?.error || fallback);
      setState(next === 'applying' ? 'proposed' : 'idle');
    }
  };
  const propose = () => run('proposing', async () => {
    const response = await axios.post(`${base}/plans/${planId}/bria-review/findings/${finding.id}/fix`, {}, auth());
    setProposal(response.data);
    setState('proposed');
  }, 'Bria no pudo proponer la corrección en este intento. Puedes corregirlo a mano.');
  const apply = () => run('applying', async () => {
    await axios.patch(`${base}/items/${proposal.itemId}`, { [proposal.field]: proposal.text, expectedPlanId: planId }, auth());
    await axios.patch(`${base}/plans/${planId}/bria-review/findings/${finding.id}`, { action: 'MARK_CORRECTED' }, auth());
    queryClient.invalidateQueries({ queryKey: ['content-plan'] });
    window.dispatchEvent(new Event(REVIEW_REFRESH_EVENT));
    toast.success('Texto corregido. Bria lo verifica en su próxima revisión.');
    setProposal(null);
    setState('idle');
  }, 'No fue posible aplicar la corrección. El texto de la pieza no cambió.');

  return (
    <div data-finding-fix={state} className="mt-2">
      {state !== 'proposed' && state !== 'applying' && (
        <button type="button" onClick={propose} disabled={state === 'proposing'} className={QUIET}>
          {state === 'proposing' ? 'Bria está escribiendo la corrección…' : 'Corregir con Bria'}
        </button>
      )}
      {proposal && (state === 'proposed' || state === 'applying') && (
        <div className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-950">
          {proposal.note && <p className="text-xs leading-5 text-zinc-700 dark:text-zinc-300"><span className="font-semibold">Bria:</span> {proposal.note}</p>}
          <div className="mt-2 grid gap-3 lg:grid-cols-2">
            {[['Como está', proposal.before], ['Como quedaría', proposal.text]].map(([label, text]) => (
              <div key={label} className="min-w-0">
                <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{label}</p>
                <p className="mt-1 max-h-60 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-zinc-50 p-2 text-xs leading-5 text-zinc-900 dark:bg-zinc-900 dark:text-zinc-100">{text || 'Sin texto'}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={apply} disabled={state === 'applying'} className={`${BUTTON} bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200`}>
              {state === 'applying' ? 'Aplicando…' : 'Aplicar a la pieza'}
            </button>
            <button type="button" onClick={() => { setProposal(null); setState('idle'); }} disabled={state === 'applying'} className={QUIET}>No aplicar</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-xs leading-5 text-destructive">{error}</p>}
    </div>
  );
};

const PieceBriaFindings = ({ findings = [], onOpenReview, planId, canFix = true }) => {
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
          <button type="button" onClick={() => onOpenReview(findings[0])} className={QUIET}>Ver en la revisión o descartar</button>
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
            {canFix && planId && finding.id && FIXABLE.has(finding.field) && <FindingFix finding={finding} planId={planId} />}
          </li>
        ))}
      </ul>
    </section>
  );
};

export default PieceBriaFindings;
