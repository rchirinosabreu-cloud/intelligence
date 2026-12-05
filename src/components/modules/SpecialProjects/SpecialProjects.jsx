import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Flag, Loader2, Plus } from '@/components/ui/icons';
import PageHeader from '@/components/ui/PageHeader';
import Select from '@/components/ui/Select';
import TeamAvatar from '@/components/ui/TeamAvatar';
import { Button } from '@/components/ui/button';
import { FinancialSummaryCard } from '@/components/modules/financial/FinancialSectionParts';
import { useNavigateFrom, useOriginState, usePageLabel } from '@/components/layout/BackToOrigin';
import { UPCOMING_DAYS, relativeDay, shortDate, timeSummary } from '@/lib/specialProjects';
import { cn } from '@/lib/utils';
import { HealthPill, ProgressBar, projectSurface } from './SpecialProjectParts';
import { SpecialProjectDialog } from './SpecialProjectDialogs';
import { useSpecialProjects } from './specialProjectsApi';

// Proyectos Especiales (Rodny, 4 de diciembre de 2026): el tablero de dirección y Project Management. Primero lo que
// pide intervenir; cada tarjeta dice cómo va, cuánto falta, qué se entrega después y qué lo frena. Todo lo calculado
// viene del servidor.

const FILTERS = {
  atrasados: (project) => project.evaluation.health === 'ATRASADO',
  riesgo: (project) => project.evaluation.health === 'EN_RIESGO',
  semana: (project) => project.evaluation.upcomingCount > 0 && !['TERMINADO', 'EN_PAUSA'].includes(project.evaluation.health),
  aldia: (project) => project.evaluation.health === 'AL_DIA',
};

function NextDelivery({ evaluation, today }) {
  const next = evaluation.nextDeliverable;
  if (evaluation.health === 'TERMINADO') return <p className="brain-type-body">Proyecto terminado.</p>;
  if (!next) return <p className="brain-type-help">{evaluation.total ? 'Todos los hitos están cumplidos.' : 'Todavía no tiene hitos.'}</p>;
  return (
    <div className="min-w-0">
      <p className="brain-type-label">Próximo entregable</p>
      <p className="truncate text-sm font-medium text-zinc-900 dark:text-white" title={next.title}>{next.title}</p>
      <p className={cn('text-xs', next.overdue ? 'font-medium text-destructive brain-destructive-text' : 'text-zinc-500 dark:text-zinc-400')}>
        {next.overdue ? 'Venció' : 'Para'} el {shortDate(next.dueDate, today)} · {relativeDay(next.dueDate, today)}
      </p>
    </div>
  );
}

function ProjectCard({ project, today }) {
  const originState = useOriginState('Proyectos Especiales');
  const { evaluation } = project;
  const reason = evaluation.reasons[0];
  return (
    <Link to={`/proyectos/${project.id}`} state={originState()} data-project-card={project.id} aria-label={`${project.name}, ${evaluation.label}`}
      className={cn(projectSurface, 'flex min-w-0 flex-col gap-4 p-4 transition hover:border-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:border-white/20')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-base font-semibold leading-snug text-zinc-900 dark:text-white">{project.name}</h3>
          <p className="truncate text-sm text-zinc-500 dark:text-zinc-400">{project.clientName}</p>
        </div>
        <HealthPill evaluation={evaluation} />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <p className="brain-type-value">{evaluation.total ? `${evaluation.progress} %` : 'Sin medir'}</p>
          <p className="brain-type-help">{evaluation.total ? `${evaluation.done} de ${evaluation.total} hitos` : 'Agrega el cronograma'}</p>
        </div>
        <ProgressBar evaluation={evaluation} />
        <p className="brain-type-help">{timeSummary(evaluation)}</p>
      </div>

      <NextDelivery evaluation={evaluation} today={today} />

      {reason && (['red', 'yellow'].includes(evaluation.level) || evaluation.health === 'EN_PAUSA') && (
        <p data-project-reason className={cn('flex items-start gap-1.5 text-xs', evaluation.level === 'red' ? 'text-destructive brain-destructive-text' : evaluation.level === 'yellow' ? 'text-status-attention-fg' : 'text-zinc-500 dark:text-zinc-400')}>
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0">{evaluation.reasons.join(' ')}</span>
        </p>
      )}
      {project.openBlockers[0] && (
        <p data-project-blocker className="line-clamp-2 rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-700 dark:bg-white/5 dark:text-zinc-300">
          <span className="font-medium">Bloqueo:</span> {project.openBlockers[0].text}
        </p>
      )}

      <div className="mt-auto flex items-center justify-between gap-3 border-t border-zinc-100 pt-3 text-xs text-zinc-500 dark:border-white/5 dark:text-zinc-400">
        <span className="flex min-w-0 items-center gap-2">
          {project.owner ? <><TeamAvatar member={project.owner} size={20} className="h-5 w-5" /><span className="truncate">{project.owner.name}</span></> : <span className="text-status-attention-fg">Sin responsable</span>}
        </span>
        <span className="shrink-0 whitespace-nowrap">Entrega {shortDate(project.dueDate, today)}</span>
      </div>
    </Link>
  );
}

export default function SpecialProjects() {
  usePageLabel('Proyectos Especiales');
  const navigateFrom = useNavigateFrom();
  const [params, setParams] = useSearchParams();
  const filter = FILTERS[params.get('filtro')] ? params.get('filtro') : null;
  const [owner, setOwner] = useState('');
  const [showFinished, setShowFinished] = useState(false);
  const [creating, setCreating] = useState(false);
  const { data, isLoading, error } = useSpecialProjects({ includeFinished: showFinished });
  const projects = useMemo(() => data?.projects || [], [data]);
  const counts = useMemo(() => Object.fromEntries(Object.entries(FILTERS).map(([key, rule]) => [key, projects.filter(rule).length])), [projects]);
  const people = useMemo(() => [...new Map(projects.filter((project) => project.owner).map((project) => [project.owner.id, project.owner])).values()].sort((a, b) => a.name.localeCompare(b.name)), [projects]);
  const visible = useMemo(() => projects.filter((project) => (!filter || FILTERS[filter](project))
    && (!owner || (owner === 'NINGUNO' ? !project.owner : project.owner?.id === owner))), [projects, filter, owner]);

  const toggleFilter = (key) => {
    const next = new URLSearchParams(params);
    if (filter === key) next.delete('filtro');
    else next.set('filtro', key);
    setParams(next, { replace: true });
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 pb-10" data-special-projects>
      <PageHeader title="Proyectos Especiales" subtitle="Los proyectos de mayor impacto, con seguimiento propio: cómo va cada uno, qué viene y dónde hay que intervenir." icon={Flag}>
        {data?.canManage && <Button data-project-new className="min-h-11" onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" /> Nuevo proyecto</Button>}
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <FinancialSummaryCard label="Atrasados" value={counts.atrasados ?? 0} tone={counts.atrasados ? 'danger' : 'neutral'} hint="Hitos o entrega vencidos" onClick={() => toggleFilter('atrasados')} pressed={filter === 'atrasados'} data-project-filter="atrasados" />
        <FinancialSummaryCard label="En riesgo" value={counts.riesgo ?? 0} tone={counts.riesgo ? 'warning' : 'neutral'} hint="Con bloqueos o avance lento" onClick={() => toggleFilter('riesgo')} pressed={filter === 'riesgo'} data-project-filter="riesgo" />
        <FinancialSummaryCard label="Entregan pronto" value={counts.semana ?? 0} tone="accent" hint={`Algo en los próximos ${UPCOMING_DAYS} días`} onClick={() => toggleFilter('semana')} pressed={filter === 'semana'} data-project-filter="semana" />
        <FinancialSummaryCard label="Al día" value={counts.aldia ?? 0} tone="neutral" hint="Sin vencidos ni bloqueos" onClick={() => toggleFilter('aldia')} pressed={filter === 'aldia'} data-project-filter="aldia" />
      </div>

      {(people.length > 1 || showFinished || projects.length > 0) && (
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          {people.length > 1 && <div className="w-full sm:w-60">
            <Select value={owner} onChange={(event) => setOwner(event.target.value)} aria-label="Filtrar por responsable" className="min-h-11 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-zinc-900 dark:text-white">
              <option value="">Todos los responsables</option>
              <option value="NINGUNO">Sin responsable</option>
              {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </Select>
          </div>}
          <label className="flex min-h-11 items-center gap-2 text-sm text-zinc-600 dark:text-zinc-300">
            <input type="checkbox" className="h-4 w-4" checked={showFinished} onChange={(event) => setShowFinished(event.target.checked)} /> Ver terminados
          </label>
        </div>
      )}

      {isLoading && <p className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" /> Cargando proyectos…</p>}
      {error && <p role="alert" className="text-sm text-destructive brain-destructive-text">No se pudieron cargar los proyectos: {error.message}</p>}
      {!isLoading && !error && !projects.length && (
        <div data-project-empty className="rounded-2xl border border-dashed border-zinc-300 p-8 text-center dark:border-white/15">
          <p className="text-sm font-medium text-zinc-900 dark:text-white">{data?.canManage ? 'Todavía no hay proyectos especiales.' : 'No llevas ningún proyecto especial.'}</p>
          {data?.canManage && <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Crea el primero con sus fechas y luego carga los hitos del cronograma.</p>}
        </div>
      )}
      {!isLoading && !error && projects.length > 0 && !visible.length && <p className="text-sm text-zinc-500 dark:text-zinc-400">Nada coincide con estos filtros.</p>}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visible.map((project) => <ProjectCard key={project.id} project={project} today={data.today} />)}
      </div>

      {creating && <SpecialProjectDialog onClose={() => setCreating(false)} onCreated={(project) => navigateFrom(`/proyectos/${project.id}`, { label: 'Proyectos Especiales' })} />}
    </div>
  );
}
