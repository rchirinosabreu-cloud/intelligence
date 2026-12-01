import { isSheetCycle } from '@/lib/externalPlan';
import { useAgency } from '@/context/AgencyContext';
import React, { useEffect, useLayoutEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import { CheckCircle2, CheckSquare, Edit, ExternalLink, FileBarChart, LayoutGrid, Plus, RotateCcw } from '@/components/ui/icons';
import { InstagramLogo } from '@/components/ui/SocialBrandLogos';
import PageHeader from '@/components/ui/PageHeader';
import { Button } from '@/components/ui/button';
import ClientAvatar from '@/components/ui/ClientAvatar';
import TeamAvatar from '@/components/ui/TeamAvatar';
import { ContractContinuitySummary } from './ContractContinuityDecision';
import { cn } from '@/lib/utils';
import {
  clientOperatorLabel, clientSheetOwner, CLIENT_COMPLEXITY, CONTRACT_STATUSES, MONTH_NAMES, OPERATION_STAGES, SERVICE_TYPES,
  canMarkPublished, contractQuota, isMeasured, labelOf, progressPercent, shortDate,
} from '@/lib/clientOperations';
import { LEVEL_META, PIECE_STATUS, STAGE_TONE } from './operationTones';
import CycleBar from './CycleBar';
import ClientObservations from './ClientObservations';
import { CloseDialog, ReportDialog, SuspensionDialog, WorkAuthorizationDialog } from './MonthlyCloseDialogs';
import PiecePeekDialog from './PiecePeekDialog';
import { ContractScopeSummary } from './ClientContractScope';
import { AD_PLATFORMS, formatAdMoney, labelOfAd } from '@/lib/adBudgets';
import { unbackedWork } from '@/lib/unbackedWork';
import { canConfirmClose, closeOpensOn, closeSummaryText, reportStatusLabel } from '@/lib/monthlyClose';
import { deriveClientAlerts } from '@/lib/clientOperationAlerts';
import ProductionDaysSection from './ProductionDaysSection';

// Página completa de un cliente en «Operación» (borrador del 2 de octubre de 2026). Todo lo que la fila
// del Excel tenía de ese cliente, más lo que se trabaja desde aquí: marcar lo publicado por fuera,
// entregar el informe del mes y abrir tareas.

const CARD = 'min-w-0 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-5 dark:border-white/10 dark:bg-zinc-900';
const CARD_TITLE = 'text-sm font-semibold text-zinc-900 dark:text-zinc-50';
const LABEL = 'text-xs text-zinc-500 dark:text-zinc-400';
const TEXT_ACTION = 'inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-brand-cyan-deep hover:bg-brand-cyan/10 dark:text-brand-cyan';

function Field({ label, children }) {
  return <div className="min-w-0"><p className={LABEL}>{label}</p><div className="mt-0.5 text-sm font-medium text-zinc-800 dark:text-zinc-100">{children || <span className="font-normal text-zinc-400">Sin definir</span>}</div></div>;
}

function Person({ role, member }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      {member ? <TeamAvatar member={member} size={28} /> : <span className="h-7 w-7 shrink-0 rounded-full border border-dashed border-zinc-300 dark:border-white/15" />}
      <div className="min-w-0"><p className={LABEL}>{role}</p><p className="truncate text-sm font-medium">{member?.name || 'Sin asignar'}</p></div>
    </div>
  );
}

function Attention({ evaluation, client, onOpenPlan, onReport, onSection }) {
  const [expanded, setExpanded] = useState(false);
  const meta = LEVEL_META[evaluation.level];
  const { primary, contract } = deriveClientAlerts(evaluation);
  const visible = expanded ? primary : primary.slice(0, 4);
  const actionFor = reason => {
    const action = reason.action;
    if (!action) return null;
    if (action.type === 'profile' || action.type === 'tasks') return { label: action.type === 'tasks' ? 'Ver tareas' : 'Ver ficha', run: () => onSection(action.type) };
    if (action.type === 'production') return { label: 'Ver jornadas', run: () => onSection('production') };
    const cycles = [client.cycles?.current, client.cycles?.previous, ...(client.history || [])].filter(Boolean);
    const cycle = cycles.find(item => item.year === action.year && item.month === action.month);
    if (!cycle) return null;
    if (action.type === 'report' && onReport) return { label: 'Revisar informe', run: () => onReport(cycle) };
    if (['current_plan', 'previous_plan'].includes(action.type) && onOpenPlan) return { label: `Revisar ${cycle.label.toLowerCase()}`, run: () => onOpenPlan(cycle) };
    return null;
  };
  return (
    <section className={CARD} aria-label="Qué pide atención">
      <p className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
        <span className={cn('h-2.5 w-2.5 rounded-full', meta.dot)} />{meta.label}
      </p>
      {primary.length > 0 ? (
        <ul className="mt-3 grid gap-2 md:grid-cols-2">
          {visible.map((reason, index) => {
            const action = actionFor(reason);
            return <li key={`${reason.code || reason.text}-${index}`} className="flex items-start gap-2.5 rounded-xl bg-zinc-50 px-3 py-2 text-sm text-zinc-800 dark:bg-white/5 dark:text-zinc-100">
              <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', LEVEL_META[reason.level].dot)} />
              <div className="min-w-0 flex-1"><p>{reason.text}</p>{action && <button type="button" onClick={action.run} className={cn(TEXT_ACTION, '-ml-3 text-xs')}>{action.label}</button>}</div>
            </li>;
          })}
        </ul>
      ) : <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">No hay alertas operativas con los datos registrados.</p>}
      {primary.length > 4 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)} className={cn(TEXT_ACTION, '-ml-3 mt-1')}>{expanded ? 'Ver menos' : `Ver ${primary.length - 4} más`}</button>}
      {contract.length > 0 && <button type="button" onClick={() => onSection('profile')} className={cn(TEXT_ACTION, '-ml-3 mt-2 block text-xs')}>Contrato: {contract.length} {contract.length === 1 ? 'aviso' : 'avisos'} en la ficha operativa</button>}
    </section>
  );
}

// El informe del mes y su estado (29 de octubre de 2026): solo «Enviado» cuenta como entregado.
function ReportStatus({ report }) {
  const status = report?.status || 'PENDIENTE';
  const sent = status === 'ENVIADO';
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1.5" data-report-status={status}>
      <span className={cn('rounded-md px-2 py-0.5 text-xs font-semibold', sent ? 'bg-status-positive/10 text-status-positive-fg' : 'bg-zinc-100 text-zinc-700 dark:bg-white/5 dark:text-zinc-200')}>{reportStatusLabel(status)}</span>
      {sent && report?.deliveredAt && <span className="text-xs text-zinc-500">el {shortDate(report.deliveredAt)}{report.by ? ` · ${report.by}` : ''}</span>}
      {!sent && report?.updatedAt && <span className="text-xs text-zinc-500">desde el {shortDate(report.updatedAt)}</span>}
      {report?.link && <a href={report.link} target="_blank" rel="noreferrer" className="text-xs font-medium text-brand-cyan-deep hover:underline dark:text-brand-cyan">Ver informe</a>}
    </span>
  );
}

// El cierre del mes, confirmado o por confirmar (29 de octubre de 2026).
function CloseStatus({ cycle, today, onClose, onReopen, compact = false }) {
  if (cycle.close) {
    const summary = closeSummaryText(cycle.close.snapshot);
    return (
      <span className="inline-flex flex-wrap items-center gap-x-1 text-xs text-zinc-600 dark:text-zinc-300" data-close-status="confirmed" title={compact ? summary : undefined}>
        <span>
          Cerrado el {shortDate(cycle.close.closedAt)}{cycle.close.by ? ` · ${cycle.close.by}` : ''}{compact ? '' : `. ${summary}`}
          {!compact && cycle.close.note && <span className="text-zinc-500"> {cycle.close.note}</span>}
        </span>
        {/* Todo es editable (Rodny, 29 de octubre de 2026): un cierre confirmado por error se reabre. */}
        {onReopen && <button type="button" onClick={() => onReopen(cycle)} data-close-reopen className="min-h-9 rounded-md px-1 font-medium text-brand-cyan-deep hover:underline dark:text-brand-cyan">Reabrir</button>}
      </span>
    );
  }
  if (canConfirmClose(cycle, today)) {
    return <button type="button" onClick={() => onClose(cycle)} data-close-open className={cn(TEXT_ACTION, '-ml-3 min-h-9')}><CheckCircle2 className="h-4 w-4" />Confirmar cierre</button>;
  }
  return <span className="text-xs text-zinc-500" data-close-status="later">Se confirma desde el {shortDate(closeOpensOn(cycle))}</span>;
}

// El cierre de un cliente de servicios, sin cupo de piezas (Rodny, 1 de diciembre de 2026, con Mio Agencia: «¿cómo se
// confirma el cierre? No hay nada al respecto»). Los mismos meses que mira el aviso del cierre.
function ServiceCloses({ months, today, onClose, onReopen }) {
  if (!months?.length) return null;
  return (
    <section className={CARD} aria-label="Cierre del mes" data-service-closes>
      <h2 className={CARD_TITLE}>Cierre del mes</h2>
      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Sin parrilla contratada, el cierre confirma que el mes quedó revisado: servicios, jornadas y pendientes.</p>
      <ul className="mt-3 divide-y divide-zinc-100 dark:divide-white/5">
        {[...months].reverse().map((cycle) => (
          <li key={cycle.start} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-50">{cycle.label} <span className="font-normal text-zinc-500">· {shortDate(cycle.start)} al {shortDate(cycle.end)}</span></span>
            <CloseStatus cycle={cycle} today={today} onClose={onClose} onReopen={onReopen} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function CurrentCycle({ cycle, next, today, monthlyReport, onReport, onClose, onReopen, externalPlanUrl, onMarkPublished, onUndoPublished, onOpenPlan, onPeek }) {
  // Sin parrilla aquí, el mes sale de la hoja de MIO: sus piezas se leen, no se marcan desde la plataforma.
  const sheetOwner = clientSheetOwner(useAgency());
  const fromSheet = isSheetCycle(cycle);
  return (
    <section className={CARD} aria-label={`Parrilla de ${cycle.label}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">{cycle.label}{cycle.start && !cycle.start.endsWith('-01') && <span className="ml-1.5 text-sm font-normal text-zinc-500">del {shortDate(cycle.start)} al {shortDate(cycle.end)}</span>}</h2>
          <p className={LABEL}>
            {progressPercent(cycle) != null && <span className="mr-1 text-sm font-bold text-zinc-900 dark:text-zinc-50" data-cycle-percent>{progressPercent(cycle)} % de avance ·</span>}
            Día {cycle.day} de {cycle.length} · {cycle.reached.publicada} de {cycle.quota} publicadas
          </p>
          {next && progressPercent(next) != null && (
            <p className={cn(LABEL, 'mt-1')} data-next-cycle>
              Siguiente, {next.label.toLowerCase()}: <span className="font-semibold text-zinc-700 dark:text-zinc-200">{progressPercent(next)} % de avance</span> · {next.created} de {next.quota} piezas creadas
            </p>
          )}
          {fromSheet && (
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400" data-cycle-source={cycle.source.kind}>
              Leído de la hoja de {sheetOwner || 'Google'}{cycle.source.tab ? `, pestaña ${cycle.source.tab}` : ''}{cycle.source.readAt ? ` · ${shortDate(cycle.source.readAt)}` : ''}
              {cycle.source.problem && <span className="text-zinc-600 dark:text-zinc-300"> · {cycle.source.problem}</span>}
            </p>
          )}
        </div>
        {fromSheet && externalPlanUrl
          ? <a href={externalPlanUrl} target="_blank" rel="noreferrer" className={cn(TEXT_ACTION, '-mr-2 -mt-2 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5')}>Abrir la hoja <ExternalLink className="h-4 w-4" /></a>
          : cycle.created > 0 && <button type="button" onClick={() => onOpenPlan(cycle)} className={cn(TEXT_ACTION, '-mr-2 -mt-2 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5')}>Abrir parrilla <ExternalLink className="h-4 w-4" /></button>}
      </div>
      <CycleBar cycle={cycle} className="mt-4 h-2.5" />
      <ul className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {OPERATION_STAGES.map((stage) => {
          const done = cycle.reached[stage.key] || 0;
          return (
            <li key={stage.key} className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-3" title={stage.hint}>
              <span className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300"><span className={cn('h-2 w-2 shrink-0 rounded-full', STAGE_TONE[stage.key])} />{stage.label}</span>
              <span className="h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-white/5"><span className={cn('block h-full rounded-full', STAGE_TONE[stage.key])} style={{ width: `${Math.min(100, (done / (cycle.quota || 1)) * 100)}%` }} /></span>
              <span className="text-right text-xs font-semibold tabular-nums">{done}/{cycle.quota}</span>
            </li>
          );
        })}
      </ul>

      {cycle.pieces?.length ? (
        <div className="mt-6 overflow-hidden rounded-xl border border-zinc-100 dark:border-white/5">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500 dark:bg-white/[0.03]">
              <tr><th className="px-3 py-2 font-medium">Fecha</th><th className="px-3 py-2 font-medium">Pieza</th><th className="px-3 py-2 font-medium">Estado</th><th className="px-3 py-2" /></tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-white/5">
              {cycle.pieces.map((piece) => {
                const late = piece.date < today && piece.status !== 'PUBLICADO';
                const canMark = canMarkPublished(piece, today);
                const status = PIECE_STATUS[piece.status];
                return (
                  <tr key={piece.id} className={cn(late && 'bg-destructive/[0.04]')}>
                    <td className={cn('whitespace-nowrap px-3 py-2.5 tabular-nums', late ? 'font-semibold text-destructive' : 'text-zinc-600 dark:text-zinc-300')}>{shortDate(piece.date)}</td>
                    <td className="px-1 py-1">
                      {/* La pieza se mira aquí mismo, sin cambiar de módulo (Rodny, 30 de octubre de 2026). */}
                      <button type="button" onClick={() => onPeek(piece)} data-piece-peek-open={piece.id} title="Ver la pieza"
                        className="flex min-h-9 w-full min-w-0 items-center rounded-lg px-2 text-left hover:bg-brand-cyan/10 hover:text-brand-cyan-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan dark:hover:text-brand-cyan">
                        <span className="min-w-0"><span className="text-zinc-500">{piece.format} · </span><span className="text-zinc-800 dark:text-zinc-100">{piece.title}</span></span>
                      </button>
                    </td>
                    <td className="px-3 py-2.5"><span className={cn('inline-flex rounded-md px-2 py-0.5 text-xs font-semibold', status.chip)}>{status.label}</span></td>
                    <td className="px-3 py-1 text-right">
                      {canMark && <button type="button" onClick={() => onMarkPublished(piece)} className={cn(TEXT_ACTION, 'min-h-9 text-xs')}><CheckCircle2 className="h-4 w-4" />Ya se publicó</button>}
                      {/* Lo marcado a mano se puede deshacer: vuelve al estado que tenía antes del clic. */}
                      {piece.markedByHand && onUndoPublished && (
                        <button type="button" onClick={() => onUndoPublished(piece)} title="Marcada a mano como publicada: vuelve al estado que tenía"
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/5">
                          <RotateCcw className="h-4 w-4" />Deshacer
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-6 rounded-xl border border-dashed border-zinc-300 p-4 text-sm text-zinc-500 dark:border-white/15">{cycle.label} todavía no tiene parrilla.</p>
      )}

      <div className="mt-5 grid gap-3 border-t border-zinc-100 pt-4 sm:grid-cols-2 dark:border-white/5" data-cycle-close>
        {monthlyReport && (
          <div className="min-w-0">
            <p className={LABEL}>Informe del mes</p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <ReportStatus report={cycle.report} />
              <button type="button" onClick={() => onReport(cycle)} data-report-open className={cn(TEXT_ACTION, 'min-h-9 px-2 text-xs')}>Actualizar</button>
            </div>
          </div>
        )}
        <div className="min-w-0">
          <p className={LABEL}>Cierre del mes</p>
          <div className="mt-1"><CloseStatus cycle={cycle} today={today} onClose={onClose} onReopen={onReopen} /></div>
        </div>
      </div>
    </section>
  );
}

function History({ months, monthlyReport, today, onReport, onClose, onReopen }) {
  const showReports = months.some(month => month.monthlyReport ?? monthlyReport);
  return (
    <section className={CARD} aria-label="Meses anteriores">
      <h2 className={cn(CARD_TITLE, 'mb-3')}>Meses anteriores</h2>
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-zinc-500"><tr><th className="py-2 font-medium">Mes</th><th className="py-2 font-medium">Publicadas</th>{showReports && <th className="py-2 font-medium">Informe</th>}<th className="py-2 font-medium">Cierre</th></tr></thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-white/5">
          {months.map((month) => {
            const closed = month.reached.publicada >= month.quota;
            return (
              <tr key={month.label}>
                <td className="py-2.5 font-medium">{month.label}</td>
                <td className="py-2.5">
                  <span className={cn('inline-flex items-center gap-1.5 tabular-nums', !closed && 'font-semibold text-destructive')}>
                    <span className={cn('h-1.5 w-1.5 rounded-full', closed ? LEVEL_META.green.dot : LEVEL_META.red.dot)} />{month.reached.publicada} de {month.quota}
                  </span>
                </td>
                {showReports && (
                  <td className="py-1" data-history-report={month.label}>
                    {(month.monthlyReport ?? monthlyReport) ? <div className="flex flex-wrap items-center gap-1">
                      <ReportStatus report={month.report} />
                      <button type="button" onClick={() => onReport(month)} aria-label={`Actualizar el informe de ${month.label.toLowerCase()}`}
                        className={cn(TEXT_ACTION, 'min-h-9 px-2 text-xs')}><FileBarChart className="h-4 w-4" />Actualizar</button>
                    </div> : <span className={LABEL}>No contratado</span>}
                  </td>
                )}
                <td className="py-1" data-history-close={month.label}><CloseStatus cycle={month} today={today} onClose={onClose} onReopen={onReopen} compact /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/**
 * Suspensión por cartera (30 de octubre de 2026). Lo ve todo el que entra aquí —el equipo necesita saber que ese mes
 * está congelado—, pero las cifras de la deuda y el botón solo quien puede decidirla. Cuando todavía no está
 * suspendido y ya cumple la condición, se ofrece suspender: la plataforma propone, la persona decide.
 */
function Suspension({ client, onOpen }) {
  const { suspension, suspensionCandidate: candidate, canSuspend } = client;
  if (!suspension && !(canSuspend && candidate)) return null;
  const monthLabel = (cycle) => {
    const [year, month] = String(cycle || '').split('-').map(Number);
    return month ? `${MONTH_NAMES[month - 1].toLowerCase()} de ${year}` : 'el mes siguiente';
  };
  return (
    <div data-client-suspension={suspension ? 'active' : 'candidate'}
      className={cn('mb-4 rounded-xl border p-3 text-sm', suspension
        ? 'border-destructive/40 bg-destructive/10 text-zinc-800 dark:text-zinc-100'
        : 'border-brand-yellow/40 bg-brand-yellow/10 text-zinc-800 dark:text-zinc-100')}>
      <p className="font-semibold">{suspension ? 'Suspensión confirmada' : 'Riesgo administrativo · Sin suspensión aplicada'}</p>
      {suspension ? (
        <>
          <p className="mt-1">
            Desde el {shortDate(suspension.suspendedOn)}, autorizado por {suspension.authorizedBy}: no se trabaja la parrilla de {monthLabel(suspension.fromCycle)} ni su producción.
          </p>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">{suspension.reason}</p>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">Se levanta sola en cuanto se ponga al día.</p>
        </>
      ) : (
        <p className="mt-1">No hay una suspensión registrada. Administración debe revisar la continuidad del próximo período; este aviso no cambia la vigencia del contrato ni detiene el trabajo actual.</p>
      )}
      {canSuspend && onOpen && (
        <button type="button" onClick={onOpen} data-client-suspension-open className={cn(TEXT_ACTION, '-ml-3 mt-1 min-h-9')}>
          {suspension ? 'Levantar la suspensión' : 'Suspender'}
        </button>
      )}
    </div>
  );
}

// Trabajo en curso sin propuesta aprobada (29 de octubre de 2026): qué pasa y, para Dirección o Administración, la
// autorización para seguir. La salida normal es renovar el contrato con «Editar».
function UnbackedWork({ client, today, onAuthorize }) {
  const finding = unbackedWork({ contract: client.contract, work: client.work, authorization: client.workAuthorization }, today);
  if (!finding) return null;
  return (
    <div data-unbacked-work={finding.authorized ? 'authorized' : 'open'}
      className={cn('mb-4 rounded-xl border p-3 text-sm', finding.authorized
        ? 'border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300'
        : 'border-brand-yellow/40 bg-brand-yellow/10 text-zinc-800 dark:text-zinc-100')}>
      <p className="font-semibold">{finding.noRenewal ? 'Pendientes del contrato finalizado' : finding.authorized ? 'Continuidad autorizada' : 'Contrato registrado por revisar'}</p>
      <p className="mt-1">{finding.text}</p>
      {!finding.authorized && !finding.noRenewal && <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">Renueva el contrato con «Editar» o aprueba una cotización nueva.</p>}
      {!finding.noRenewal && client.canAuthorizeWork && onAuthorize && (
        <button type="button" onClick={onAuthorize} data-work-authorization-open className={cn(TEXT_ACTION, '-ml-3 mt-1 min-h-9')}>
          {finding.authorized ? 'Cambiar la autorización' : 'Autorizar seguir'}
        </button>
      )}
    </div>
  );
}

// La parrilla de MIO en su hoja de Google (29 de octubre de 2026): lo leído del mes en curso y del siguiente, que es el
// que ya se está preparando. Solo lectura: lo que se cambia, se cambia en la hoja.
function ExternalPlan({ client, onRefresh }) {
  const sheetOwner = clientSheetOwner(useAgency());
  const [reading, setReading] = useState(false);
  if (!client.externalPlanUrl) return null;
  const refresh = async () => {
    setReading(true);
    try { await onRefresh(); } finally { setReading(false); }
  };
  return (
    <div className="mb-4 rounded-xl border border-zinc-200 p-3 text-sm dark:border-white/10" data-external-plan>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{sheetOwner ? `Parrilla de ${sheetOwner}` : 'Parrilla en hoja de Google'}</p>
        <div className="flex items-center gap-1">
          <a href={client.externalPlanUrl} target="_blank" rel="noreferrer" className={cn(TEXT_ACTION, 'min-h-9 px-2 text-xs')}>Abrir la hoja</a>
          {onRefresh && <button type="button" onClick={refresh} disabled={reading} data-external-plan-refresh className={cn(TEXT_ACTION, 'min-h-9 px-2 text-xs disabled:opacity-50')}>{reading ? 'Leyendo…' : 'Leer ahora'}</button>}
        </div>
      </div>
      <ul className="mt-2 space-y-1.5">
        {(client.externalPlan || []).map((month) => {
          const reached = month.summary?.reached || {};
          return (
            <li key={`${month.year}-${month.month}`} data-external-plan-month={month.label} className="text-xs text-zinc-700 dark:text-zinc-300">
              <span className="font-semibold">{month.label}</span>
              {month.summary?.created
                ? `: ${month.summary.created} piezas · ${reached.disenada || 0} diseñadas · ${reached.aprobada || 0} aprobadas · ${reached.publicada || 0} publicadas`
                : month.readAt ? ': sin piezas en la hoja' : ': todavía no se ha leído'}
              {month.problem && <span className="block text-zinc-500 dark:text-zinc-400">{month.problem}</span>}
            </li>
          );
        })}
      </ul>
      {client.externalPlan?.[0]?.readAt && <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Leída el {shortDate(client.externalPlan[0].readAt)}. Se vuelve a leer cada dos horas.</p>}
    </div>
  );
}

function Profile({ client, evaluation, canManage, onEdit, today, onAuthorizeWork, onSuspension, onRefreshExternalPlan, adBudgetsSection }) {
  const installation = useAgency();
  const { contract } = client;
  const quota = contractQuota(contract);
  const sharedQuota = quota > 0 && contract?.deliverables?.length === 1
    && contract.deliverables[0].format === 'Sin clasificar'
    && contract.scopeDetails?.contentGroups?.some(group => group.rule === 'EXACTA' && group.quantity === quota && group.formats?.length >= 2);
  return (
    <section className={cn(CARD, 'scroll-mt-24 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary')} id="client-operation-profile" tabIndex={-1} aria-label="Ficha operativa">
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 className={CARD_TITLE}>Ficha operativa</h2>
        {canManage && <button type="button" onClick={onEdit} className={cn(TEXT_ACTION, '-mr-2 -mt-2')}><Edit className="h-4 w-4" />Editar</button>}
      </div>
      <Suspension client={client} onOpen={onSuspension} />
      <UnbackedWork client={client} today={today} onAuthorize={onAuthorizeWork} />
      {deriveClientAlerts(evaluation).contract.filter(reason => reason.code !== 'UNBACKED_WORK').map(reason => <p key={reason.code || reason.text} className="mb-4 text-sm text-zinc-700 dark:text-zinc-300">{reason.text}</p>)}
      <ExternalPlan client={client} onRefresh={onRefreshExternalPlan} />
      {client.description && <p className="mb-4 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">{client.description}</p>}
      {client.instagramUrl && (
        <a href={client.instagramUrl} target="_blank" rel="noreferrer" className="mb-4 inline-flex min-h-9 items-center gap-2 text-sm font-medium text-brand-cyan-deep hover:underline dark:text-brand-cyan">
          <InstagramLogo className="h-4 w-4" aria-hidden="true" />{client.instagramUrl.replace(/^https?:\/\/(www\.)?instagram\.com\//, '@').replace(/\/$/, '')}
        </a>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Agencia">{clientOperatorLabel(installation, client.agency)}</Field>
        <Field label="Complejidad">{labelOf(CLIENT_COMPLEXITY, client.complexity)}</Field>
        <Field label="Tipo">{labelOf(SERVICE_TYPES, contract?.serviceType)}</Field>
        <Field label="Estado del contrato">{contract?.status === 'ACTIVO' && contract.renewalDecision === 'NO_RENOVAR'
          ? contract.endDate < today ? 'Finalizado sin renovación' : 'Vigente · no renovará'
          : labelOf(CONTRACT_STATUSES, contract?.status)}</Field>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 border-t border-zinc-100 pt-4 dark:border-white/5">
        <Person role="Project manager" member={client.projectManager} />
        <Person role="Community manager" member={client.communityManager} />
      </div>

      <h3 className={cn(CARD_TITLE, 'mt-6 border-t border-zinc-100 pt-4 dark:border-white/5')}>Contrato</h3>
      {contract ? (
        <div className="mt-3 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Vigencia">{shortDate(contract.startDate, { year: true })} – {contract.endDate ? shortDate(contract.endDate, { year: true }) : 'sin cierre'}</Field>
            <Field label="Ciclo">{contract.cutDay > 1 ? `Del ${contract.cutDay} al ${contract.cutDay - 1}` : 'Mes calendario'}</Field>
          </div>
          {quota > 0 && (
            <div>
              <p className={LABEL}>Piezas al mes</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {!sharedQuota && contract.deliverables.map((row) => <span key={row.format} className="rounded-lg border border-zinc-200 px-2 py-1 text-xs font-medium dark:border-white/10">{row.quantity} {row.format}</span>)}
                <span className="rounded-lg bg-zinc-100 px-2 py-1 text-xs font-semibold dark:bg-white/10">{quota} en total</span>
              </div>
            </div>
          )}
          {contract.adBudgets?.length > 0 && (
            <div data-contract-ad-budgets-summary>
              <p className={LABEL}>Pauta aprobada</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {contract.adBudgets.map((row) => (
                  <span key={`${row.platform}:${row.brand || ''}`} className="rounded-lg border border-zinc-200 px-2 py-1 text-xs font-medium dark:border-white/10">
                    {[labelOfAd(AD_PLATFORMS, row.platform), row.brand].filter(Boolean).join(' · ')} · {formatAdMoney(Math.round(Number(row.amount) * 100), row.currency)}
                  </span>
                ))}
              </div>
            </div>
          )}
          <ContractScopeSummary contract={contract} />
          <ContractContinuitySummary client={client} />
          {contract.notes && <details className="rounded-xl bg-zinc-50 p-3 text-sm text-zinc-700 dark:bg-white/5 dark:text-zinc-300"><summary className="cursor-pointer py-1 font-medium">Notas del contrato</summary><p className="mt-2 whitespace-pre-line">{contract.notes}</p></details>}
        </div>
      ) : <p className="mt-3 rounded-xl border border-dashed border-zinc-300 p-4 text-sm text-zinc-500 dark:border-white/15">Sin contrato no hay contra qué medir. {canManage && 'Cárgalo con «Editar».'}</p>}
      {adBudgetsSection}
    </section>
  );
}

function Tasks({ tasks, onNewTask, onOpenTask }) {
  return (
    <section className={cn(CARD, 'scroll-mt-24 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary')} id="client-operation-tasks" tabIndex={-1} aria-label="Tareas abiertas">
      <div className="flex items-center justify-between gap-3">
        <h2 className={CARD_TITLE}>Tareas abiertas <span className="font-normal text-zinc-400">({tasks.length})</span></h2>
        <button type="button" onClick={onNewTask} className={cn(TEXT_ACTION, '-mr-2')}><Plus className="h-4 w-4" />Nueva tarea</button>
      </div>
      {tasks.length ? (
        <ul className="mt-2 divide-y divide-zinc-100 dark:divide-white/5">
          {tasks.map((task) => (
            <li key={task.id}>
              {/* La tarea se abre en Gestión, en el mismo panel de siempre. */}
              <button type="button" onClick={() => onOpenTask?.(task)} title="Abrir en Gestión"
                className="flex min-h-11 w-full min-w-0 items-center gap-3 py-2.5 text-left hover:text-brand-cyan-deep dark:hover:text-brand-cyan">
                <TeamAvatar member={task.assignee} size={24} />
                <span className="min-w-0 flex-1 text-sm text-zinc-800 dark:text-zinc-100">{task.title}</span>
                <span className={cn('shrink-0 text-xs tabular-nums', task.overdue ? 'font-semibold text-destructive' : 'text-zinc-500')}>{task.overdue ? `Venció ${shortDate(task.dueDate)}` : shortDate(task.dueDate)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 flex items-center gap-2 py-2 text-sm text-zinc-500"><CheckSquare className="h-4 w-4" />Nada pendiente en Gestión.</p>}
    </section>
  );
}

export default function ClientOperationPage({
  client, evaluation, today, canManage, confirmCloseStart = null, onConfirmCloseRequested, currentUserId, isAdmin, projectsSection, adBudgetsSection,
  onEditProfile, onMarkPublished, onUndoPublished, onSaveReport, onConfirmClose, onReopenClose, onRefreshExternalPlan, onAuthorizeWork, onSuspend, onLiftSuspension, onOpenPlan, onOpenPiece, onNewTask, onOpenTask, onOpenWorkspace, onAddObservation, onDeleteObservation,
}) {
  // `canManage` es poder trabajar esta página: quien entra, entra a editar (Rodny, 13 de noviembre de 2026:
  // «necesito que puedan editar la ficha»). Las decisiones que no dependen de esta puerta —suspender por
  // cartera, autorizar trabajo sin propuesta, la no renovación— llegan ya resueltas del servidor
  // (`canSuspend`, `canAuthorizeWork`, `canDecideContinuity`) y se siguen respetando.

  const installation = useAgency();
  const measured = isMeasured(client);
  const { current } = client.cycles || {};
  const history = client.history || [];
  const monthlyReport = Boolean(client.contract?.monthlyReport);
  // El mes cuyo informe o cierre se está editando; el diálogo se cierra solo cuando el servidor confirma.
  const [reportFor, setReportFor] = useState(null);
  const [closeFor, setCloseFor] = useState(null);
  const [authorizing, setAuthorizing] = useState(false);
  const [suspending, setSuspending] = useState(false);
  // La pieza que se está mirando en la vista rápida.
  const [peeking, setPeeking] = useState(null);
  // Entrar a un cliente es entrar a una página: arriba del todo, no donde iba la lista.
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [client.id]);
  // Desde el aviso del cierre: abre la confirmación de ese ciclo si todavía se puede confirmar.
  useEffect(() => {
    if (!confirmCloseStart) return;
    const month = confirmCloseStart.slice(0, 7);
    const cycle = [current, client.cycles?.previous, ...history, ...(client.serviceCloses || [])].find(c => c && (c.start === confirmCloseStart || `${c.year}-${String(c.month).padStart(2, '0')}` === month));
    if (cycle && !cycle.close && canConfirmClose(cycle, today)) setCloseFor(cycle);
    // Nunca un clic que no hace nada: si ya no se puede confirmar, se dice por qué.
    else toast(!cycle ? 'Ese mes ya no está entre los que se pueden cerrar.' : cycle.close ? `El cierre de ${cycle.label.toLowerCase()} ya está confirmado.` : `El cierre de ${cycle.label.toLowerCase()} se confirma desde el ${shortDate(closeOpensOn(cycle))}.`);
    onConfirmCloseRequested?.();
  }, [confirmCloseStart]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 pb-20 animate-in fade-in duration-200">
      <PageHeader
        breadcrumbs={[{ label: 'Clientes', href: '/clientes' }, { label: 'Operación', href: '/clientes?tab=operacion' }, { label: client.name }]}
        title={<span className="flex items-center gap-4"><ClientAvatar client={client} size={48} className="rounded-xl border border-zinc-200 dark:border-white/10" /><span>{client.name}</span></span>}
        subtitle={[clientOperatorLabel(installation, client.agency), labelOf(SERVICE_TYPES, client.contract?.serviceType), client.complexity && `complejidad ${labelOf(CLIENT_COMPLEXITY, client.complexity).toLowerCase()}`].filter(Boolean).join(' · ')}>
        <Button variant="outline" className="min-h-11 rounded-xl" onClick={onOpenWorkspace}><LayoutGrid className="mr-2 h-4 w-4" />Espacio del cliente</Button>
        <Button className="min-h-11 rounded-xl" onClick={onNewTask}><Plus className="mr-2 h-4 w-4" />Nueva tarea</Button>
      </PageHeader>

      <Attention key={`attention-${client.id}`} evaluation={evaluation} client={client} onOpenPlan={onOpenPlan} onReport={onSaveReport ? setReportFor : null}
        onSection={section => { const node = document.getElementById(`client-operation-${section}`); node?.scrollIntoView({ block: 'start', behavior: 'smooth' }); node?.focus({ preventScroll: true }); }} />

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          {projectsSection}
          {measured && current && <CurrentCycle cycle={current} next={client.cycles?.next} today={today} monthlyReport={current.monthlyReport ?? monthlyReport} onReport={setReportFor} onClose={setCloseFor} onReopen={onReopenClose} externalPlanUrl={client.externalPlanUrl}
            onMarkPublished={onMarkPublished} onUndoPublished={onUndoPublished} onOpenPlan={onOpenPlan} onPeek={setPeeking} />}
          <ProductionDaysSection production={client.production} cardClassName={CARD} titleClassName={CARD_TITLE} />
          {!measured && <ServiceCloses months={client.serviceCloses} today={today} onClose={setCloseFor} onReopen={onReopenClose} />}
          {!measured && <Tasks tasks={client.openTasks || []} onNewTask={onNewTask} onOpenTask={onOpenTask} />}
          {measured && history.length > 0 && <History months={history} monthlyReport={monthlyReport} today={today} onReport={setReportFor} onClose={setCloseFor} onReopen={onReopenClose} />}
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Profile client={client} evaluation={evaluation} canManage={canManage} onEdit={onEditProfile} today={today} onAuthorizeWork={onAuthorizeWork ? () => setAuthorizing(true) : null}
            onSuspension={onSuspend || onLiftSuspension ? () => setSuspending(true) : null} onRefreshExternalPlan={onRefreshExternalPlan} adBudgetsSection={adBudgetsSection} />
          {measured && <Tasks tasks={client.openTasks || []} onNewTask={onNewTask} onOpenTask={onOpenTask} />}
        </div>
      </div>
      <ClientObservations key={`observations-${client.id}`} observations={client.observations || []} currentUserId={currentUserId} isAdmin={isAdmin}
        onAdd={onAddObservation} onDelete={onDeleteObservation} />
      {reportFor && <ReportDialog month={reportFor} onClose={() => setReportFor(null)}
        onSave={async (data) => { await onSaveReport(reportFor, data); setReportFor(null); }} />}
      {closeFor && <CloseDialog month={closeFor} monthlyReport={closeFor.monthlyReport ?? monthlyReport} onClose={() => setCloseFor(null)}
        onConfirm={async (note) => { await onConfirmClose(closeFor, note); setCloseFor(null); }} />}
      {peeking && current && <PiecePeekDialog piece={peeking} cycle={current} clientSlug={client.slug} onClose={() => setPeeking(null)}
        onOpenFull={(path) => { setPeeking(null); onOpenPiece?.(path); }} />}
      {authorizing && <WorkAuthorizationDialog clientName={client.name} today={today} onClose={() => setAuthorizing(false)}
        onSave={async (data) => { await onAuthorizeWork(data); setAuthorizing(false); }} />}
      {suspending && <SuspensionDialog clientName={client.name} suspension={client.suspension} candidate={client.suspensionCandidate}
        onClose={() => setSuspending(false)}
        onSave={async (data) => { await (client.suspension ? onLiftSuspension(data) : onSuspend(data)); setSuspending(false); }} />}
    </div>
  );
}
