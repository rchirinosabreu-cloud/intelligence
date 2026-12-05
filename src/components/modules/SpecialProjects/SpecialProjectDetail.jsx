import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { AlertTriangle, Check, CheckCircle, Edit, Flag, Loader2, Plus, Trash2, X } from '@/components/ui/icons';
import PageHeader from '@/components/ui/PageHeader';
import TeamAvatar from '@/components/ui/TeamAvatar';
import { Button } from '@/components/ui/button';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useBackToOrigin, useOriginState, usePageLabel } from '@/components/layout/BackToOrigin';
import { agencyDayKey, relativeDay, shortDate, timeSummary } from '@/lib/specialProjects';
import { cn } from '@/lib/utils';
import { HealthPill, ProgressBar, projectIconAction, projectSurface, projectTextAction } from './SpecialProjectParts';
import { BlockerDialog, LinkTaskDialog, MilestoneDialog, SpecialProjectDialog } from './SpecialProjectDialogs';
import { useDeleteBlocker, useSetBlockerResolved, useSetMilestoneDone, useSpecialProject, useUnlinkTask } from './specialProjectsApi';

// La ficha de un proyecto especial: su lectura arriba, el cronograma por etapas, los bloqueos y las tareas de Gestión
// que le pertenecen. Marcar un hito o resolver un bloqueo espera al servidor y vuelve con la lectura recalculada.

const TASK_STATUS = {
  PENDIENTE: { label: 'Pendiente', tone: 'bg-zinc-100 text-zinc-700 dark:bg-white/10 dark:text-zinc-200' },
  EN_CURSO: { label: 'En proceso', tone: 'bg-primary/10 text-brand-cyan-deep dark:text-brand-cyan' },
  DEVUELTA: { label: 'Devuelta', tone: 'bg-status-attention/15 text-status-attention-fg' },
  REALIZADA: { label: 'Realizada', tone: 'bg-status-positive/10 text-status-positive-fg' },
};
const dayOf = agencyDayKey;

function Figure({ label, value, hint, tone }) {
  return (
    <div className="min-w-0">
      <p className="brain-type-label">{label}</p>
      <p className={cn('truncate text-lg font-semibold tabular-nums text-zinc-900 dark:text-white', tone)}>{value}</p>
      {hint && <p className="brain-type-help truncate">{hint}</p>}
    </div>
  );
}

function Section({ title, count, action, children, ...rest }) {
  return (
    <section className={cn(projectSurface, 'min-w-0 p-4')} {...rest}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="brain-type-section">{title}{count != null && <span className="ml-2 font-normal text-zinc-500 dark:text-zinc-400">{count}</span>}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function MilestoneRow({ project, milestone, today, onEdit }) {
  const setDone = useSetMilestoneDone();
  const done = Boolean(milestone.doneAt);
  const toggle = async () => {
    try {
      await setDone.mutateAsync({ projectId: project.id, milestoneId: milestone.id, done: !done });
      toast.success(done ? 'Hito devuelto a pendiente' : 'Hito cumplido');
    } catch (error) {
      toast.error(error.message);
    }
  };
  return (
    <li data-milestone={milestone.id} data-milestone-done={done ? 'true' : 'false'} className="flex items-center gap-1">
      <button type="button" role="checkbox" aria-checked={done} disabled={!project.canEdit || setDone.isPending} onClick={toggle}
        aria-label={done ? `Devolver «${milestone.title}» a pendiente` : `Marcar «${milestone.title}» como cumplido`}
        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg disabled:cursor-default">
        <span className={cn('flex h-5 w-5 items-center justify-center rounded-full border-2',
          done ? 'border-brand-green bg-brand-green text-white' : milestone.overdue ? 'border-destructive' : 'border-zinc-300 dark:border-zinc-600')}>
          {setDone.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : done && <Check className="h-3 w-3" strokeWidth={3} />}
        </span>
      </button>
      <div className="min-w-0 flex-1 py-1.5">
        <p className={cn('break-words text-sm', done ? 'text-zinc-500 line-through dark:text-zinc-400' : 'font-medium text-zinc-900 dark:text-white')}>
          {milestone.title}
          {milestone.deliverable && <span className="ml-2 inline-block rounded-full bg-zinc-100 px-2 py-0.5 align-middle text-xs font-normal text-zinc-600 no-underline dark:bg-white/10 dark:text-zinc-300">Entregable</span>}
        </p>
        <p className={cn('text-xs', milestone.overdue ? 'font-medium text-destructive brain-destructive-text' : 'text-zinc-500 dark:text-zinc-400')}>
          {shortDate(milestone.dueDate, today)}
          {done ? ` · cumplido el ${shortDate(dayOf(milestone.doneAt), today)}` : ` · ${milestone.overdue ? 'venció ' : ''}${relativeDay(milestone.dueDate, today)}`}
        </p>
      </div>
      {project.canEdit && <button type="button" aria-label={`Editar ${milestone.title}`} onClick={() => onEdit(milestone)} className={projectIconAction}><Edit className="h-4 w-4" /></button>}
    </li>
  );
}

function Schedule({ project, today, onAdd, onEdit }) {
  return (
    <Section title="Cronograma" data-project-schedule
      action={project.canEdit && <button type="button" data-milestone-add onClick={onAdd} className={projectTextAction}><Plus className="h-4 w-4" /> Agregar hito</button>}>
      {!project.milestones.length && <p className="brain-type-body">Todavía no tiene hitos. Agrega las fechas clave del proyecto y el avance se calcula solo.</p>}
      <ol className="space-y-5">
        {project.stages.map((stage) => (
          <li key={stage.name || 'sin-etapa'} data-project-stage={stage.name || 'Hitos'}>
            <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-3 border-b border-zinc-100 pb-1.5 dark:border-white/5">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">{stage.name || 'Hitos'}</h3>
              <p className="brain-type-help">
                {stage.done} de {stage.total} · {stage.from === stage.to ? shortDate(stage.from, today) : `${shortDate(stage.from, today)} al ${shortDate(stage.to, today)}`}
              </p>
            </div>
            <ul>{stage.milestones.map((milestone) => <MilestoneRow key={milestone.id} project={project} milestone={milestone} today={today} onEdit={onEdit} />)}</ul>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Blockers({ project, today, onAdd }) {
  const setResolved = useSetBlockerResolved();
  const remove = useDeleteBlocker();
  const confirm = useConfirmDialog();
  const open = project.blockers.filter((item) => !item.resolvedAt);
  const resolved = project.blockers.filter((item) => item.resolvedAt);
  const run = async (work, success) => {
    try { await work(); toast.success(success); } catch (error) { toast.error(error.message); }
  };
  const askRemove = async (blocker) => {
    const accepted = await confirm({ title: 'Borrar bloqueo', confirmLabel: 'Borrar', description: 'Es para lo que se anotó por error. Si ya se resolvió, márcalo como resuelto y queda en la historia.' });
    if (accepted) await run(() => remove.mutateAsync({ projectId: project.id, blockerId: blocker.id }), 'Bloqueo borrado');
  };
  return (
    <Section title="Bloqueos y pendientes importantes" count={open.length || null} data-project-blockers
      action={project.canEdit && <button type="button" data-blocker-add onClick={onAdd} className={projectTextAction}><Plus className="h-4 w-4" /> Anotar</button>}>
      {!open.length && <p className="flex items-center gap-2 brain-type-body"><CheckCircle className="h-4 w-4 shrink-0 text-status-positive-fg" /> Nada frena este proyecto.</p>}
      <ul className="space-y-2">
        {open.map((blocker) => (
          <li key={blocker.id} data-blocker={blocker.id} className="rounded-xl border border-status-attention/30 bg-status-attention/10 p-3">
            <p className="break-words text-sm text-zinc-900 dark:text-white">{blocker.text}</p>
            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
              {blocker.waitingOn && <>Depende de <span className="font-medium">{blocker.waitingOn}</span> · </>}
              {relativeDay(dayOf(blocker.createdAt), today)}{blocker.createdByName && ` · ${blocker.createdByName}`}
            </p>
            {project.canEdit && <div className="mt-1 flex flex-wrap items-center gap-x-1">
              <button type="button" data-blocker-resolve disabled={setResolved.isPending} className={projectTextAction} onClick={() => run(() => setResolved.mutateAsync({ projectId: project.id, blockerId: blocker.id, resolved: true }), 'Bloqueo resuelto')}><Check className="h-4 w-4" /> Marcar resuelto</button>
              <button type="button" aria-label="Borrar bloqueo" className={cn(projectIconAction, 'text-destructive brain-destructive-text dark:text-destructive')} onClick={() => askRemove(blocker)}><Trash2 className="h-4 w-4" /></button>
            </div>}
          </li>
        ))}
      </ul>
      {resolved.length > 0 && (
        <details className="mt-3">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm text-zinc-600 dark:text-zinc-300">Resueltos ({resolved.length})</summary>
          <ul className="space-y-2">
            {resolved.map((blocker) => (
              <li key={blocker.id} data-blocker-resolved={blocker.id} className="rounded-xl border border-zinc-200 p-3 dark:border-white/10">
                <p className="break-words text-sm text-zinc-600 dark:text-zinc-300">{blocker.text}</p>
                <div className="flex flex-wrap items-center justify-between gap-x-2">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">Resuelto el {shortDate(dayOf(blocker.resolvedAt), today)}</p>
                  {project.canEdit && <button type="button" disabled={setResolved.isPending} className={projectTextAction} onClick={() => run(() => setResolved.mutateAsync({ projectId: project.id, blockerId: blocker.id, resolved: false }), 'Bloqueo abierto de nuevo')}>Volver a abrir</button>}
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

function Tasks({ project, today, onLink }) {
  const unlink = useUnlinkTask();
  const originState = useOriginState(`Proyecto · ${project.name}`);
  const remove = async (task) => {
    try {
      await unlink.mutateAsync({ projectId: project.id, taskId: task.id });
      toast.success('Tarea quitada del proyecto');
    } catch (error) {
      toast.error(error.message);
    }
  };
  return (
    <Section title="Tareas de Gestión" count={project.tasks.length ? `${project.taskCounts.open} abiertas de ${project.taskCounts.total}` : null} data-project-tasks
      action={project.canEdit && <button type="button" data-task-link onClick={onLink} className={projectTextAction}><Plus className="h-4 w-4" /> Vincular</button>}>
      {!project.tasks.length && <p className="brain-type-body">Vincula las tareas de Gestión que pertenecen a este proyecto para verlas aquí, aparte del día a día.</p>}
      <ul className="divide-y divide-zinc-100 dark:divide-white/5">
        {project.tasks.map((task) => {
          const status = TASK_STATUS[task.status] || TASK_STATUS.PENDIENTE;
          const due = dayOf(task.dueDate);
          const late = due && due < today && task.status !== 'REALIZADA';
          return (
            <li key={task.id} data-project-task={task.id} className="flex items-center gap-2 py-1.5">
              <div className="min-w-0 flex-1">
                <Link to={`/gestion?taskId=${encodeURIComponent(task.id)}`} state={originState()} className={cn('block truncate text-sm font-medium hover:underline', task.status === 'REALIZADA' ? 'text-zinc-500 dark:text-zinc-400' : 'text-zinc-900 dark:text-white')}>{task.title}</Link>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className={cn('rounded-full px-2 py-0.5', status.tone)}>{status.label}</span>
                  {task.assignee && <span className="flex min-w-0 items-center gap-1"><TeamAvatar member={task.assignee} size={16} className="h-4 w-4" /><span className="truncate">{task.assignee.name}</span></span>}
                  {due && <span className={cn(late && 'font-medium text-destructive brain-destructive-text')}>{late ? 'Venció' : 'Para'} el {shortDate(due, today)}</span>}
                </p>
              </div>
              {project.canEdit && <button type="button" aria-label={`Quitar ${task.title} del proyecto`} disabled={unlink.isPending} onClick={() => remove(task)} className={projectIconAction}><X className="h-4 w-4" /></button>}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export default function SpecialProjectDetail() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { origin } = useBackToOrigin();
  const { data, isLoading, error } = useSpecialProject(projectId);
  const [dialog, setDialog] = useState(null);
  const project = data?.project;
  usePageLabel(project ? `Proyecto · ${project.name}` : null);

  if (isLoading) return <p className="flex items-center gap-2 pt-8 text-sm text-zinc-500 dark:text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" /> Cargando proyecto…</p>;
  if (error || !project) {
    return (
      <div className="mx-auto max-w-xl pt-10 text-center" data-project-missing>
        <p role="alert" className="text-sm text-destructive brain-destructive-text">{error?.message || 'Ese proyecto ya no existe.'}</p>
        <Link to="/proyectos" className={cn(projectTextAction, 'mt-2')}>Ir a Proyectos Especiales</Link>
      </div>
    );
  }

  const { evaluation } = project;
  const { today } = data;
  const close = () => setDialog(null);
  const remaining = evaluation.health === 'TERMINADO' ? '—' : evaluation.daysRemaining < 0 ? `${-evaluation.daysRemaining}` : `${evaluation.daysRemaining}`;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 pb-10" data-special-project={project.id}>
      <PageHeader title={project.name} icon={Flag} subtitle={project.description || undefined}
        breadcrumbs={origin ? [] : [{ label: 'Proyectos Especiales', href: '/proyectos' }, { label: project.name }]}>
        {data.canManage && <Button variant="outline" data-project-edit className="min-h-11" onClick={() => setDialog({ kind: 'edit' })}><Edit className="mr-1 h-4 w-4" /> Editar proyecto</Button>}
      </PageHeader>

      <section className={cn(projectSurface, 'space-y-4 p-4')} data-project-summary aria-label="Cómo va el proyecto">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <HealthPill evaluation={evaluation} className="text-sm" />
          <p className="min-w-0 text-sm text-zinc-700 dark:text-zinc-200">
            <span className="text-zinc-500 dark:text-zinc-400">Cliente</span> <span className="font-medium">{project.clientName}</span>
          </p>
          <p className="flex min-w-0 items-center gap-2 text-sm text-zinc-700 dark:text-zinc-200">
            <span className="text-zinc-500 dark:text-zinc-400">Responsable</span>
            {project.owner ? <><TeamAvatar member={project.owner} size={20} className="h-5 w-5" /><span className="truncate font-medium">{project.owner.name}</span></> : <span className="text-status-attention-fg">Sin responsable</span>}
          </p>
        </div>

        {evaluation.reasons.length > 0 && evaluation.level !== 'green' && (
          <p data-project-reasons className={cn('flex items-start gap-2 rounded-xl border px-3 py-2 text-sm',
            evaluation.level === 'red' ? 'border-destructive/20 bg-destructive/10 text-destructive brain-destructive-text'
              : evaluation.level === 'yellow' ? 'border-status-attention/30 bg-status-attention/15 text-status-attention-fg'
                : 'border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300')}>
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0">{evaluation.reasons.join(' ')}</span>
          </p>
        )}

        <div className="space-y-1.5">
          <div className="flex flex-col gap-x-2 sm:flex-row sm:items-baseline sm:justify-between">
            <p className="text-sm text-zinc-700 dark:text-zinc-200"><span className="text-lg font-semibold tabular-nums text-zinc-900 dark:text-white">{evaluation.total ? `${evaluation.progress} %` : 'Sin medir'}</span>{evaluation.total > 0 && ` · ${evaluation.done} de ${evaluation.total} hitos cumplidos`}</p>
            <p className="brain-type-help sm:text-right">{timeSummary(evaluation)}</p>
          </div>
          <ProgressBar evaluation={evaluation} />
          {evaluation.total > 0 && evaluation.started && !['TERMINADO', 'EN_PAUSA'].includes(evaluation.health) && <p className="brain-type-help">La marca muestra por dónde va el tiempo del proyecto ({evaluation.timePercent} %).</p>}
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-zinc-100 pt-4 dark:border-white/5 sm:grid-cols-3 lg:grid-cols-5">
          <Figure label="Inicio" value={shortDate(project.startDate, today)} hint={project.startDate.slice(0, 4)} />
          <Figure label="Entrega prevista" value={shortDate(project.dueDate, today)} hint={project.dueDate.slice(0, 4)} />
          <Figure label="Días transcurridos" value={evaluation.daysElapsed} hint={`de ${evaluation.totalDays}`} />
          <Figure label={evaluation.daysRemaining < 0 && evaluation.health !== 'TERMINADO' ? 'Días de atraso' : 'Días restantes'} value={remaining}
            tone={evaluation.daysRemaining < 0 && evaluation.health !== 'TERMINADO' ? 'text-destructive brain-destructive-text dark:text-destructive' : undefined}
            hint={evaluation.health === 'TERMINADO' ? 'Terminado' : evaluation.daysRemaining === 0 ? 'Entrega hoy' : undefined} />
          <div className="col-span-2 min-w-0 sm:col-span-2 lg:col-span-1">
            <p className="brain-type-label">Próximo entregable</p>
            {evaluation.nextDeliverable ? <>
              <p className="truncate text-sm font-semibold text-zinc-900 dark:text-white" title={evaluation.nextDeliverable.title}>{evaluation.nextDeliverable.title}</p>
              <p className={cn('text-xs', evaluation.nextDeliverable.overdue ? 'font-medium text-destructive brain-destructive-text' : 'text-zinc-500 dark:text-zinc-400')}>{shortDate(evaluation.nextDeliverable.dueDate, today)} · {relativeDay(evaluation.nextDeliverable.dueDate, today)}</p>
            </> : <p className="text-sm text-zinc-500 dark:text-zinc-400">{evaluation.total ? 'Todo cumplido' : 'Sin hitos'}</p>}
          </div>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="min-w-0 lg:col-span-3">
          <Schedule project={project} today={today} onAdd={() => setDialog({ kind: 'milestone' })} onEdit={(milestone) => setDialog({ kind: 'milestone', milestone })} />
        </div>
        <div className="min-w-0 space-y-5 lg:col-span-2">
          <Blockers project={project} today={today} onAdd={() => setDialog({ kind: 'blocker' })} />
          <Tasks project={project} today={today} onLink={() => setDialog({ kind: 'link' })} />
        </div>
      </div>

      {dialog?.kind === 'edit' && <SpecialProjectDialog project={project} onClose={close} onDeleted={() => navigate('/proyectos', { replace: true })} />}
      {dialog?.kind === 'milestone' && <MilestoneDialog project={project} milestone={dialog.milestone} onClose={close} />}
      {dialog?.kind === 'blocker' && <BlockerDialog project={project} onClose={close} />}
      {dialog?.kind === 'link' && <LinkTaskDialog project={project} onClose={close} />}
    </div>
  );
}
