import React, { useState } from 'react';
import { toast } from 'react-hot-toast';
import Select from '@/components/ui/Select';
import TeamAvatar from '@/components/ui/TeamAvatar';
import { BrainDatePicker } from '@/components/ui/BrainDatePicker';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Loader2, Plus } from '@/components/ui/icons';
import { SPECIAL_PROJECT_STATUSES, blockerProblem, milestoneProblem, specialProjectProblem } from '@/lib/specialProjects';
import { projectField as field } from './SpecialProjectParts';
import {
  useAddBlocker, useDeleteMilestone, useDeleteSpecialProject, useLinkTask, useSaveMilestone, useSaveSpecialProject,
  useSpecialProjectOptions, useSpecialProjectTaskSearch,
} from './specialProjectsApi';

// Los formularios de Proyectos Especiales. Cada uno frena con la misma regla del servidor y solo se cierra cuando el
// servidor respondió.

const optional = <span className="text-zinc-400">(opcional)</span>;
const dangerLink = 'min-h-11 rounded-lg px-2 text-sm font-medium text-destructive brain-destructive-text';
const INTERNAL = '__interno__';
const OTHER = '__otro__';

function Label({ text, children }) {
  return <label className="block space-y-1.5 text-sm text-zinc-700 dark:text-zinc-200"><span className="block">{text}</span>{children}</label>;
}

function Form({ title, description, onClose, onSubmit, saving, error, submitLabel, children, dataAttr, wide, secondary }) {
  return (
    <Dialog open onOpenChange={(next) => !next && !saving && onClose()}>
      <DialogContent {...{ [dataAttr]: '' }} overlayClassName="z-[80]" className={`z-[81] max-h-[90vh] overflow-y-auto dark:bg-zinc-900 ${wide ? 'sm:max-w-2xl' : 'sm:max-w-lg'}`} onOpenAutoFocus={(event) => { event.preventDefault(); event.currentTarget.focus(); }}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : <DialogDescription className="sr-only">{title}</DialogDescription>}
        </DialogHeader>
        <form onSubmit={(event) => { event.stopPropagation(); onSubmit(event); }} className="space-y-4">
          {children}
          {error && <p role="alert" className="text-sm text-destructive brain-destructive-text">{error}</p>}
          <DialogFooter className="gap-2 sm:items-center">
            {secondary && <div className="sm:mr-auto">{secondary}</div>}
            <button type="button" disabled={saving} className="min-h-11 rounded-lg px-4 text-sm text-zinc-700 dark:text-zinc-200" onClick={onClose}>Cancelar</button>
            {submitLabel && <button type="submit" disabled={saving} className="min-h-11 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">{saving ? 'Guardando…' : submitLabel}</button>}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const clientChoice = (project) => (project.clientId ? project.clientId : project.clientLabel ? OTHER : INTERNAL);

/** Crear o corregir la ficha de un proyecto. El estado «atrasado / en riesgo» no se elige: sale del cronograma. */
export function SpecialProjectDialog({ project, onClose, onCreated, onDeleted }) {
  const { data: options } = useSpecialProjectOptions();
  const save = useSaveSpecialProject();
  const remove = useDeleteSpecialProject();
  const confirm = useConfirmDialog();
  const [form, setForm] = useState(() => (project
    ? { name: project.name, client: clientChoice(project), clientLabel: project.clientLabel || '', ownerId: project.owner?.id || '', startDate: project.startDate, dueDate: project.dueDate, status: project.status, description: project.description || '' }
    : { name: '', client: '', clientLabel: '', ownerId: '', startDate: '', dueDate: '', status: 'ACTIVO', description: '' }));
  const [problem, setProblem] = useState('');
  const set = (patch) => { setProblem(''); setForm((current) => ({ ...current, ...patch })); };

  const submit = async (event) => {
    event.preventDefault();
    if (!form.client) { setProblem('Elige el cliente, o «Interno» si es un proyecto de la agencia.'); return; }
    if (form.client === OTHER && !form.clientLabel.trim()) { setProblem('Escribe el nombre del cliente.'); return; }
    const data = {
      name: form.name, startDate: form.startDate, dueDate: form.dueDate, status: form.status, description: form.description, ownerId: form.ownerId || null,
      clientId: [INTERNAL, OTHER].includes(form.client) ? null : form.client, clientLabel: form.client === OTHER ? form.clientLabel : null,
    };
    const found = specialProjectProblem(data);
    if (found) { setProblem(found); return; }
    try {
      const saved = await save.mutateAsync({ id: project?.id, data });
      toast.success(project ? 'Proyecto actualizado' : 'Proyecto creado');
      onClose();
      if (!project) onCreated?.(saved.project);
    } catch (error) {
      setProblem(error.message);
    }
  };

  const removeProject = async () => {
    const accepted = await confirm({
      title: 'Eliminar proyecto', confirmLabel: 'Eliminar',
      description: `Se borran «${project.name}», sus hitos y sus bloqueos. Las tareas de Gestión se conservan. Si el proyecto solo terminó, márcalo como terminado y conservas la historia.`,
    });
    if (!accepted) return;
    try {
      await remove.mutateAsync(project.id);
      toast.success('Proyecto eliminado');
      onClose();
      onDeleted?.();
    } catch (error) {
      setProblem(error.message);
    }
  };

  return (
    <Form title={project ? 'Editar proyecto' : 'Nuevo proyecto especial'} wide dataAttr="data-project-dialog" onClose={onClose} onSubmit={submit} saving={save.isPending || remove.isPending} error={problem}
      submitLabel={project ? 'Guardar cambios' : 'Crear proyecto'}
      secondary={project && <button type="button" data-project-delete onClick={removeProject} className={dangerLink}>Eliminar proyecto</button>}
      description="Si va al día, en riesgo o atrasado no se escribe: sale de los hitos del cronograma y de los bloqueos.">
      <Label text="Nombre del proyecto"><input data-project-name className={field} value={form.name} maxLength={120} onChange={(event) => set({ name: event.target.value })} placeholder="Brand Kit, campaña, plataforma…" /></Label>
      <div className="grid gap-4 sm:grid-cols-2">
        <Label text="Cliente">
          <Select className={field} value={form.client} onChange={(event) => set({ client: event.target.value })} aria-label="Cliente">
            <option value="">Elige un cliente</option>
            <option value={INTERNAL}>Interno (proyecto de la agencia)</option>
            <option value={OTHER}>Otro (escribir el nombre)</option>
            {(options?.clients || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Select>
        </Label>
        {form.client === OTHER && <Label text="Nombre del cliente"><input data-project-client-label className={field} value={form.clientLabel} maxLength={120} onChange={(event) => set({ clientLabel: event.target.value })} /></Label>}
        <Label text={<>Responsable interno {optional}</>}>
          <Select className={field} value={form.ownerId} onChange={(event) => set({ ownerId: event.target.value })} aria-label="Responsable interno">
            <option value="">Sin responsable</option>
            {(options?.team || []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Select>
        </Label>
        <Label text="Estado">
          <Select className={field} value={form.status} onChange={(event) => set({ status: event.target.value })} aria-label="Estado">
            {SPECIAL_PROJECT_STATUSES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </Select>
        </Label>
        <Label text="Fecha de inicio"><BrainDatePicker value={form.startDate} onChange={(value) => set({ startDate: value || '' })} ariaLabel="Fecha de inicio" /></Label>
        <Label text="Fecha prevista de entrega"><BrainDatePicker value={form.dueDate} min={form.startDate || undefined} onChange={(value) => set({ dueDate: value || '' })} ariaLabel="Fecha prevista de entrega" /></Label>
      </div>
      <Label text={<>De qué se trata {optional}</>}><textarea className={`${field} min-h-20`} value={form.description} maxLength={2000} onChange={(event) => set({ description: event.target.value })} /></Label>
    </Form>
  );
}

/** Un hito del cronograma. La etapa se escribe o se elige entre las que ya tiene el proyecto. */
export function MilestoneDialog({ project, milestone, onClose }) {
  const save = useSaveMilestone();
  const remove = useDeleteMilestone();
  const confirm = useConfirmDialog();
  const stages = project.stages.map((stage) => stage.name).filter(Boolean);
  const [form, setForm] = useState(() => (milestone
    ? { title: milestone.title, stage: milestone.stage || '', dueDate: milestone.dueDate, deliverable: milestone.deliverable }
    : { title: '', stage: stages.at(-1) || '', dueDate: '', deliverable: false }));
  const [problem, setProblem] = useState('');
  const set = (patch) => { setProblem(''); setForm((current) => ({ ...current, ...patch })); };

  const submit = async (event) => {
    event.preventDefault();
    const found = milestoneProblem(form);
    if (found) { setProblem(found); return; }
    try {
      await save.mutateAsync({ projectId: project.id, milestoneId: milestone?.id, data: form });
      toast.success(milestone ? 'Hito actualizado' : 'Hito agregado');
      onClose();
    } catch (error) {
      setProblem(error.message);
    }
  };
  const removeMilestone = async () => {
    const accepted = await confirm({ title: 'Quitar hito', confirmLabel: 'Quitar', description: `«${milestone.title}» sale del cronograma y el avance se vuelve a calcular.` });
    if (!accepted) return;
    try {
      await remove.mutateAsync({ projectId: project.id, milestoneId: milestone.id });
      toast.success('Hito quitado');
      onClose();
    } catch (error) {
      setProblem(error.message);
    }
  };

  return (
    <Form title={milestone ? 'Editar hito' : 'Nuevo hito'} dataAttr="data-milestone-dialog" onClose={onClose} onSubmit={submit} saving={save.isPending || remove.isPending} error={problem}
      submitLabel={milestone ? 'Guardar cambios' : 'Agregar hito'}
      secondary={milestone && <button type="button" data-milestone-delete onClick={removeMilestone} className={dangerLink}>Quitar hito</button>}>
      <Label text="Qué se cumple"><input data-milestone-title className={field} value={form.title} maxLength={160} onChange={(event) => set({ title: event.target.value })} placeholder="Propuesta aprobada, entrega del manual…" /></Label>
      <div className="grid gap-4 sm:grid-cols-2">
        <Label text="Fecha"><BrainDatePicker value={form.dueDate} onChange={(value) => set({ dueDate: value || '' })} ariaLabel="Fecha del hito" /></Label>
        <Label text={<>Etapa {optional}</>}>
          <input data-milestone-stage className={field} value={form.stage} maxLength={80} list="special-project-stages" onChange={(event) => set({ stage: event.target.value })} placeholder="Diseño, Producción…" />
          <datalist id="special-project-stages">{stages.map((name) => <option key={name} value={name} />)}</datalist>
        </Label>
      </div>
      <label className="flex min-h-11 items-center gap-2 text-sm text-zinc-700 dark:text-zinc-200">
        <input type="checkbox" className="h-4 w-4" checked={form.deliverable} onChange={(event) => set({ deliverable: event.target.checked })} /> Es un entregable para el cliente
      </label>
    </Form>
  );
}

export function BlockerDialog({ project, onClose }) {
  const add = useAddBlocker();
  const [form, setForm] = useState({ text: '', waitingOn: '' });
  const [problem, setProblem] = useState('');
  const set = (patch) => { setProblem(''); setForm((current) => ({ ...current, ...patch })); };
  const submit = async (event) => {
    event.preventDefault();
    const found = blockerProblem(form);
    if (found) { setProblem(found); return; }
    try {
      await add.mutateAsync({ projectId: project.id, data: form });
      toast.success('Bloqueo anotado');
      onClose();
    } catch (error) {
      setProblem(error.message);
    }
  };
  return (
    <Form title="Anotar bloqueo" dataAttr="data-blocker-dialog" onClose={onClose} onSubmit={submit} saving={add.isPending} error={problem} submitLabel="Anotar bloqueo"
      description="Lo que frena el proyecto o un pendiente importante. Mientras siga abierto, el proyecto aparece en riesgo.">
      <Label text="Qué está frenando el proyecto"><textarea data-blocker-text className={`${field} min-h-20`} value={form.text} maxLength={500} onChange={(event) => set({ text: event.target.value })} /></Label>
      <Label text={<>De quién depende {optional}</>}><input className={field} value={form.waitingOn} maxLength={120} onChange={(event) => set({ waitingOn: event.target.value })} placeholder="El cliente, Dirección, un proveedor…" /></Label>
    </Form>
  );
}

/** Vincular una tarea que ya existe en Gestión. Las tareas se crean en Gestión, con su panel de siempre. */
export function LinkTaskDialog({ project, onClose }) {
  const [words, setWords] = useState('');
  const [problem, setProblem] = useState('');
  const { data, isFetching } = useSpecialProjectTaskSearch(project.id, words);
  const link = useLinkTask();
  const choose = async (task) => {
    setProblem('');
    try {
      await link.mutateAsync({ projectId: project.id, taskId: task.id });
      toast.success('Tarea vinculada');
    } catch (error) {
      setProblem(error.message);
    }
  };
  const tasks = words.trim().length >= 2 ? data?.tasks || [] : [];
  return (
    <Form title="Vincular tarea de Gestión" dataAttr="data-link-task-dialog" onClose={onClose} onSubmit={(event) => event.preventDefault()} saving={false} error={problem}
      description="Busca una tarea abierta por su título. Sigue viviendo en Gestión; aquí solo se muestra dentro del proyecto.">
      <input type="search" data-link-task-search autoFocus className={field} value={words} onChange={(event) => setWords(event.target.value)} placeholder="Buscar por título" aria-label="Buscar tarea por título" />
      <div className="min-h-24">
        {isFetching && <p className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400"><Loader2 className="h-4 w-4 animate-spin" /> Buscando…</p>}
        {!isFetching && words.trim().length >= 2 && !tasks.length && <p className="text-sm text-zinc-500 dark:text-zinc-400">No hay tareas abiertas y sin proyecto con ese título.</p>}
        {words.trim().length < 2 && <p className="text-sm text-zinc-500 dark:text-zinc-400">Escribe al menos dos letras.</p>}
        <ul className="space-y-2">
          {tasks.map((task) => (
            <li key={task.id} data-link-task-option={task.id} className="flex items-center gap-3 rounded-xl border border-zinc-200 p-2 pl-3 dark:border-white/10">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-zinc-900 dark:text-white">{task.title}</p>
                <p className="flex items-center gap-1.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                  {task.assignee && <TeamAvatar member={task.assignee} size={16} className="h-4 w-4" />}
                  {[task.assignee?.name, task.clientName].filter(Boolean).join(' · ') || 'Sin responsable'}
                </p>
              </div>
              <button type="button" disabled={link.isPending} onClick={() => choose(task)} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-3 text-sm font-medium text-brand-cyan-deep disabled:opacity-50 dark:text-brand-cyan"><Plus className="h-4 w-4" /> Vincular</button>
            </li>
          ))}
        </ul>
      </div>
    </Form>
  );
}
