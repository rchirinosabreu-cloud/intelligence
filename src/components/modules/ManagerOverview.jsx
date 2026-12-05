import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, ArrowUpRight, CheckCircle2, Clock, RefreshCw } from '@/components/ui/icons';
import BriaPortrait from '@/components/bria/BriaPortrait';
import TeamAvatar from '@/components/ui/TeamAvatar';
import { useNavigateFrom } from '@/components/layout/BackToOrigin';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { askBria } from '@/lib/briaAsk';
import { cn } from '@/lib/utils';

// Manager → Panorama (5 de diciembre de 2026; el jefe de Rodny pidió una «vista de CEO»): una sola pantalla con lo
// urgente, qué delegar y a quién, qué está detenido y por qué, las decisiones que esperan y el recorrido de un cliente
// nuevo. Solo lee: lo que se responde se responde en su pantalla de siempre, y «Pedir a Bria» deja el pedido escrito
// para que la persona lo envíe. La regla vive en `src/lib/ceoOverview.js`.

const card = 'rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950';
const primary = 'inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand-cyan-deep px-3.5 text-sm font-semibold text-white transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan';
const outline = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-sm font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800';
const link = 'inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-brand-cyan-deep hover:bg-brand-cyan/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan dark:text-brand-cyan';
const chipBase = 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium';
const neutralChip = cn(chipBase, 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200');

const KIND = {
  RIESGO: 'Riesgo de entrega', CUENTA: 'Cuenta', PROYECTO: 'Proyecto especial', DECISION: 'Decisión',
  MOVER: 'Mover una tarea', ENCARGAR: 'Encargar', ASIGNAR: 'Asignar',
  APROBACION: 'Aprobación del cliente', DEVUELTAS: 'Tareas devueltas', FORMALIZACION: 'Contrato y anticipo', PROPUESTA: 'Propuesta', ARRANQUE: 'Arranque'
};
const LEVEL = {
  red: { label: 'En rojo', dot: 'bg-brand-coral', bar: 'bg-brand-coral' },
  yellow: { label: 'En amarillo', dot: 'bg-brand-yellow', bar: 'bg-brand-yellow' },
  green: { label: 'En verde', dot: 'bg-brand-green', bar: 'bg-brand-green' },
  gray: { label: 'Sin medir', dot: 'bg-zinc-300 dark:bg-zinc-600', bar: 'bg-zinc-300 dark:bg-zinc-600' }
};
const DECISION_DOT = { alta: 'bg-brand-coral', media: 'bg-brand-yellow', baja: 'bg-zinc-300 dark:bg-zinc-600' };

const DAY = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayWords = (day) => (day ? DAY.format(new Date(`${day}T12:00:00Z`)).replace(',', '') : '');
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const sinceText = (days) => (days == null ? null : days === 0 ? 'Desde hoy' : days === 1 ? 'Hace 1 día' : `Hace ${days} días`);

const useRequest = () => useCallback(async (path) => {
  const token = localStorage.getItem('authToken');
  const response = await fetch(`${getApiBaseUrl()}${path}`, { headers: { Authorization: token ? `Bearer ${token}` : '' } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(payload.message || payload.error || 'No pude armar el panorama de hoy.'), { response: { data: payload } });
  return payload;
}, []);

const Block = ({ title, hint, count, action, children, className, testId }) => (
  <section data-overview-block={testId} className={cn(card, 'flex min-w-0 flex-col p-4 sm:p-5', className)}>
    <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
      <div className="min-w-0">
        <h2 className="brain-type-section">{title}{count != null && <span className="ml-2 font-normal text-zinc-500 dark:text-zinc-400">{count}</span>}</h2>
        {hint && <p className="brain-type-help mt-0.5">{hint}</p>}
      </div>
      {action}
    </header>
    <div className="mt-3 flex min-h-0 flex-1 flex-col">{children}</div>
  </section>
);

const Empty = ({ children }) => (
  <p className="flex items-center gap-2 rounded-xl bg-zinc-50 px-3 py-3 text-sm text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300">
    <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-green" />{children}
  </p>
);

const Stat = ({ value, label, tone, onClick }) => (
  <button type="button" onClick={onClick} className={cn(card, 'min-h-11 px-4 py-3 text-left transition-colors hover:border-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan dark:hover:border-zinc-700')}>
    <span className={cn('block text-2xl font-semibold tabular-nums', tone || 'text-zinc-950 dark:text-zinc-50')}>{value}</span>
    <span className="mt-0.5 block text-xs text-zinc-500 dark:text-zinc-400">{label}</span>
  </button>
);

const Person = ({ name, className }) => (
  <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)}>
    <TeamAvatar member={{ name }} size={20} className="h-5 w-5 shrink-0" />
    <span className="truncate font-medium text-zinc-800 dark:text-zinc-100">{name}</span>
  </span>
);

function UrgentRow({ item, index, go }) {
  return (
    <li data-overview-urgent={item.key} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start">
      <span aria-hidden="true" className="hidden h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-coral/10 text-sm font-semibold tabular-nums text-brand-coral-deep dark:text-brand-coral sm:inline-flex">{index + 1}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={neutralChip}>{KIND[item.kind]}</span>
          {item.subject && <span className="text-xs text-zinc-500 dark:text-zinc-400">{item.subject}</span>}
        </div>
        <h3 className="mt-1.5 text-base font-semibold leading-6 text-zinc-950 [overflow-wrap:anywhere] dark:text-zinc-50">{item.title}</h3>
        {item.why && <p className="mt-1 text-sm leading-6 text-zinc-600 [overflow-wrap:anywhere] dark:text-zinc-300">{item.why}</p>}
        {item.owner && <p className="mt-2 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">Lo lleva <Person name={item.owner} /></p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 sm:flex-col sm:items-stretch">
        {item.ask && <button type="button" onClick={() => askBria(item.ask)} className={primary}>Pedir a Bria</button>}
        <button type="button" onClick={() => go(item.href)} className={outline}>Abrir<ArrowUpRight className="h-3.5 w-3.5" /></button>
      </div>
    </li>
  );
}

function FlowStage({ stage, last, go }) {
  return (
    <li data-overview-stage={stage.key} className="relative flex min-w-0 flex-col rounded-xl bg-zinc-50 p-3 dark:bg-zinc-900">
      <button type="button" onClick={() => go(stage.href)} title={stage.hint} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan">
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">{stage.label}</span>
          <span className={cn('mt-0.5 block text-xs', stage.stale ? 'font-medium text-brand-coral-deep dark:text-brand-coral' : 'text-zinc-500 dark:text-zinc-400')}>
            {stage.stale ? plural(stage.stale, 'detenido', 'detenidos') : stage.count ? 'Todo se mueve' : 'Nada aquí'}
          </span>
        </span>
        <span className="text-2xl font-semibold tabular-nums text-zinc-950 dark:text-zinc-50">{stage.count}</span>
      </button>
      {stage.items.length > 0 && (
        <ul className="mt-2 space-y-1.5 border-t border-zinc-200 pt-2 dark:border-zinc-800">
          {stage.items.map((item) => (
            <li key={item.id} className="min-w-0 text-xs leading-5">
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className={cn('h-1.5 w-1.5 shrink-0 rounded-full', item.stale ? 'bg-brand-coral' : 'bg-zinc-300 dark:bg-zinc-600')} />
                <span className="truncate font-medium text-zinc-800 dark:text-zinc-100">{item.name}</span>
              </span>
              <span className="block truncate pl-3 text-zinc-500 dark:text-zinc-400">{item.note}</span>
            </li>
          ))}
          {stage.count > stage.items.length && <li className="pl-3 text-xs text-zinc-500 dark:text-zinc-400">y {stage.count - stage.items.length} más</li>}
        </ul>
      )}
      {!last && <ArrowRight aria-hidden="true" className="absolute -right-3 top-6 z-10 hidden h-4 w-4 text-zinc-400 xl:block" />}
    </li>
  );
}

export default function ManagerOverview() {
  const request = useRequest();
  const navigateFrom = useNavigateFrom();
  const go = useCallback((href) => navigateFrom(href, { label: 'Panorama' }), [navigateFrom]);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await request('/api/manager/overview'));
    } catch (requestError) {
      console.error('[ManagerOverview] Error cargando el panorama:', requestError.response?.data || requestError.message);
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [request]);
  useEffect(() => { load(); }, [load]);

  if (loading && !data) {
    return <div className="space-y-4" aria-busy="true">{[0, 1, 2].map((item) => <div key={item} className="h-40 animate-pulse rounded-2xl bg-zinc-200/70 dark:bg-zinc-900" />)}</div>;
  }
  if (error && !data) {
    return (
      <div className="brain-alert-surface rounded-2xl p-4 text-sm">
        <div className="flex items-center gap-2 font-medium"><AlertCircle className="h-4 w-4 text-destructive" />No pude armar el panorama de hoy</div>
        <p className="mt-1 pl-6">{error}</p>
        <button type="button" onClick={load} className={cn(outline, 'ml-6 mt-3')}><RefreshCw className="h-4 w-4" />Reintentar</button>
      </div>
    );
  }

  const { summary, urgent, delegate, stuck, decisions, accounts, team, flow, coverage } = data;
  const counts = summary.counts;
  const maxOpen = Math.max(1, ...team.map((person) => person.open));
  const shownAccounts = accounts.rows.filter((row) => row.level === 'red' || row.level === 'yellow').slice(0, 6);

  return (
    <div data-manager-overview className="space-y-4">
      {/* Bria abre la pantalla con su lectura: un renglón de hechos y, si hoy hubo sesión, su resumen. */}
      <section className="overflow-hidden rounded-2xl bg-bria p-4 text-bria-night sm:p-5">
        <div className="flex items-start gap-3 sm:gap-4">
          <BriaPortrait className="h-16 w-16 shrink-0 sm:h-20 sm:w-20" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium opacity-80 first-letter:uppercase">{dayWords(data.day)}</p>
            <h2 data-overview-headline className="mt-0.5 text-lg font-semibold leading-6 [overflow-wrap:anywhere] sm:text-xl sm:leading-7">{summary.line}</h2>
            {summary.briaSummary && <p className="mt-1.5 max-w-3xl text-sm leading-6 [overflow-wrap:anywhere]">{summary.briaSummary}</p>}
            {summary.question && (
              <button type="button" onClick={() => askBria(summary.question)} className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-bria-night px-3.5 text-left text-sm font-semibold text-white transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                <span className="[overflow-wrap:anywhere]">{summary.question}</span><ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            )}
          </div>
          <button type="button" onClick={load} disabled={loading} aria-label="Actualizar el panorama" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-bria-night hover:bg-white/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bria-night">
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
          </button>
        </div>
      </section>

      {data.failures?.length > 0 && (
        <p role="status" className="flex items-start gap-2 rounded-xl bg-brand-yellow/15 px-3 py-2 text-sm text-zinc-800 dark:text-brand-yellow">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />No pude leer una parte de la plataforma, así que este panorama está incompleto. Actualiza en un momento.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat value={counts.red} label={counts.red === 1 ? 'Cuenta en rojo' : 'Cuentas en rojo'} tone={counts.red ? 'text-brand-coral-deep dark:text-brand-coral' : undefined} onClick={() => go('/clientes')} />
        <Stat value={counts.stuck} label={counts.stuck === 1 ? 'Asunto detenido' : 'Asuntos detenidos'} onClick={() => document.querySelector('[data-overview-block="detenido"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
        <Stat value={counts.decisions} label={counts.decisions === 1 ? 'Decisión te espera' : 'Decisiones te esperan'} onClick={() => go('/manager?tab=decisiones')} />
        <Stat value={flow.reduce((sum, stage) => sum + stage.stale, 0)} label="Clientes nuevos sin avanzar" onClick={() => document.querySelector('[data-overview-block="recorrido"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Block testId="urgente" title="Lo urgente hoy" hint="Lo que conviene atender primero, en orden." className="lg:col-span-2">
          {urgent.length ? <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">{urgent.map((item, index) => <UrgentRow key={item.key} item={item} index={index} go={go} />)}</ul> : <Empty>Nada urgente por ahora.</Empty>}
        </Block>

        <Block testId="decisiones" title="Decisiones que te esperan" count={decisions.total || null}
          action={decisions.total > 0 && <button type="button" onClick={() => go('/manager?tab=decisiones')} className={link}>Responder<ArrowUpRight className="h-3.5 w-3.5" /></button>}>
          {decisions.cards.length ? (
            <ul className="space-y-2">
              {decisions.cards.map((item) => (
                <li key={item.key}>
                  <button type="button" onClick={() => go('/manager?tab=decisiones')} className="w-full rounded-xl bg-zinc-50 p-3 text-left transition-colors hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan dark:bg-zinc-900 dark:hover:bg-zinc-800">
                    <span className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400"><span aria-hidden="true" className={cn('h-2 w-2 rounded-full', DECISION_DOT[item.level] || DECISION_DOT.media)} />{item.subject || 'Agencia'}</span>
                    <span className="mt-1 line-clamp-2 block text-sm font-semibold leading-5 text-zinc-900 dark:text-zinc-100">{item.title}</span>
                    {item.why && <span className="mt-0.5 line-clamp-2 block text-xs leading-5 text-zinc-600 dark:text-zinc-300">{item.why}</span>}
                  </button>
                </li>
              ))}
              {decisions.total > decisions.cards.length && <li className="px-1 text-xs text-zinc-500 dark:text-zinc-400">y {decisions.total - decisions.cards.length} más en Decisiones</li>}
            </ul>
          ) : <Empty>No hay decisiones esperándote.</Empty>}
        </Block>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Block testId="delegar" title="Qué delegar y a quién" hint="Propuestas: nada se mueve hasta que lo confirmes.">
          {delegate.length ? (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
              {delegate.map((item) => (
                <li key={item.key} data-overview-delegate={item.key} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                    <span className={neutralChip}>{KIND[item.kind]}</span>
                    {item.from && <><Person name={item.from} /><ArrowRight aria-hidden="true" className="h-3.5 w-3.5" /></>}
                    {item.to && <Person name={item.to} />}
                  </div>
                  <h3 className="mt-1.5 text-sm font-semibold leading-5 text-zinc-950 [overflow-wrap:anywhere] dark:text-zinc-50">{item.title}</h3>
                  {item.why && <p className="mt-0.5 text-sm leading-6 text-zinc-600 [overflow-wrap:anywhere] dark:text-zinc-300">{item.why}</p>}
                  <button type="button" onClick={() => askBria(item.ask)} className={cn(link, '-ml-2 mt-1')}>Que Bria lo prepare<ArrowUpRight className="h-3.5 w-3.5" /></button>
                </li>
              ))}
            </ul>
          ) : <Empty>Hoy no hay nada que convenga pasarle a otra persona.</Empty>}
        </Block>

        <Block testId="detenido" title="Qué está detenido y por qué" count={data.stuckTotal > stuck.length ? `${stuck.length} de ${data.stuckTotal}` : null} hint="Lo que más tiempo lleva esperando va primero.">
          {stuck.length ? (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
              {stuck.map((item) => (
                <li key={item.key} data-overview-stuck={item.key}>
                  <button type="button" onClick={() => go(item.href)} className="flex w-full items-start gap-3 rounded-lg py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-5 text-zinc-950 [overflow-wrap:anywhere] dark:text-zinc-50">{item.subject}</span>
                      <span className="mt-0.5 block text-sm leading-6 text-zinc-600 [overflow-wrap:anywhere] dark:text-zinc-300">{item.text}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {item.waitingOn && <span className={cn(chipBase, 'bg-brand-yellow/15 text-zinc-800 dark:text-brand-yellow')}>Espera a: {item.waitingOn}</span>}
                        {sinceText(item.days) && <span className={neutralChip}><Clock className="h-3 w-3" />{sinceText(item.days)}</span>}
                      </span>
                    </span>
                    <ArrowUpRight aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-zinc-400" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <Empty>Nada detenido: todo tiene dueño y fecha.</Empty>}
        </Block>
      </div>

      <Block testId="recorrido" title="De cliente nuevo a proyecto en marcha" hint="Cuántos hay en cada paso y cuáles llevan días sin avanzar.">
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {flow.map((stage, index) => <FlowStage key={stage.key} stage={stage} last={index === flow.length - 1} go={go} />)}
        </ol>
      </Block>

      <div className="grid gap-4 lg:grid-cols-3">
        <Block testId="cuentas" title="Cuentas" count={accounts.total || null} action={<button type="button" onClick={() => go('/clientes')} className={link}>Ver todas<ArrowUpRight className="h-3.5 w-3.5" /></button>}>
          {accounts.total > 0 && (
            <>
              <div role="img" aria-label={`${accounts.levels.red} en rojo, ${accounts.levels.yellow} en amarillo, ${accounts.levels.green} en verde, ${accounts.levels.gray} sin medir`} className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
                {['red', 'yellow', 'green', 'gray'].filter((level) => accounts.levels[level]).map((level) => <span key={level} className={LEVEL[level].bar} style={{ flexGrow: accounts.levels[level] }} />)}
              </div>
              <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-600 dark:text-zinc-300">
                {['red', 'yellow', 'green', 'gray'].filter((level) => accounts.levels[level]).map((level) => <li key={level} className="inline-flex items-center gap-1.5"><span aria-hidden="true" className={cn('h-2 w-2 rounded-full', LEVEL[level].dot)} />{accounts.levels[level]} {LEVEL[level].label.toLowerCase()}</li>)}
              </ul>
            </>
          )}
          {shownAccounts.length ? (
            <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-900">
              {shownAccounts.map((row) => (
                <li key={row.id}>
                  <button type="button" onClick={() => go(row.href)} className="flex w-full items-start gap-2 rounded-lg py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan">
                    <span aria-hidden="true" className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', LEVEL[row.level].dot)} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{row.name}</span>
                      <span className="line-clamp-2 block text-xs leading-5 text-zinc-500 dark:text-zinc-400">{row.fact}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <div className="mt-3"><Empty>{accounts.total ? 'Ninguna cuenta en rojo ni en amarillo.' : 'Todavía no hay cuentas medidas hoy.'}</Empty></div>}
        </Block>

        <Block testId="equipo" title="Carga del equipo" hint="Tareas abiertas y vencidas por persona, ahora." action={<button type="button" onClick={() => go('/manager?tab=ritmo')} className={link}>Ritmo<ArrowUpRight className="h-3.5 w-3.5" /></button>}>
          {team.length ? (
            <ul className="space-y-2.5">
              {team.slice(0, 8).map((person) => (
                <li key={person.id} className="min-w-0">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <Person name={person.name} />
                    <span className="shrink-0 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">{person.open} abiertas{person.overdue > 0 && <span className="font-medium text-brand-coral-deep dark:text-brand-coral"> · {person.overdue} vencidas</span>}</span>
                  </div>
                  <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-900" aria-hidden="true">
                    <span className="bg-brand-coral" style={{ width: `${(Math.min(person.overdue, person.open) / maxOpen) * 100}%` }} />
                    <span className="bg-brand-cyan" style={{ width: `${(Math.max(person.open - person.overdue, 0) / maxOpen) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : <Empty>Sin tareas abiertas en el equipo.</Empty>}
        </Block>

        <Block testId="cobertura" title="Lo que falta montar" hint="Cuentas que todavía no viven completas en la plataforma.">
          {data.coverageUnknown ? <p className="text-sm text-zinc-600 dark:text-zinc-300">No pude leer las redes conectadas en este momento.</p> : (
            <div className="space-y-4">
              {[{ key: 'meta', title: 'Sin Facebook ni Instagram conectados', rows: coverage.withoutMeta, done: 'Todas las cuentas tienen Meta conectado.', note: (row) => (row.pm ? `Lo lleva ${row.pm}` : 'Sin project manager') },
                { key: 'parrilla', title: 'Sin parrilla del mes', rows: coverage.withoutPlan, done: 'Todas las cuentas con piezas contratadas tienen parrilla.', note: (row) => `${row.quota} piezas contratadas en ${row.label}` }].map((group) => (
                <div key={group.key} data-overview-coverage={group.key}>
                  <p className="flex items-center justify-between gap-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">{group.title}<span className="tabular-nums text-zinc-500 dark:text-zinc-400">{group.rows.length} de {coverage.clients}</span></p>
                  {group.rows.length ? (
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                      {group.rows.slice(0, 8).map((row) => <li key={row.id}><button type="button" title={group.note(row)} onClick={() => go(row.href)} className={cn(neutralChip, 'min-h-9 hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan dark:hover:bg-zinc-700')}>{row.name}</button></li>)}
                      {group.rows.length > 8 && <li className={cn(neutralChip, 'min-h-9')}>y {group.rows.length - 8} más</li>}
                    </ul>
                  ) : <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400"><CheckCircle2 className="h-3.5 w-3.5 text-brand-green" />{group.done}</p>}
                </div>
              ))}
            </div>
          )}
        </Block>
      </div>
    </div>
  );
}
