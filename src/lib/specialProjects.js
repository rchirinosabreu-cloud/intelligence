// Proyectos Especiales (Rodny, 4 de diciembre de 2026: «entrar a la plataforma y poder identificar rápidamente qué
// proyecto está bien, cuál está atrasado, qué viene próximo y dónde tenemos que intervenir»). Reglas puras: las usan
// el servidor para validar y calcular, y la pantalla para frenar antes de enviar. El estado de un proyecto no se
// escribe a mano: sale de sus hitos, sus bloqueos y la fecha de hoy.

import { agencyTimeZone } from './agencyTime.js';

export const SPECIAL_PROJECT_STATUSES = Object.freeze([
  { value: 'ACTIVO', label: 'En curso' },
  { value: 'EN_PAUSA', label: 'En pausa' },
  { value: 'TERMINADO', label: 'Terminado' },
]);

/** El semáforo. `level` usa los mismos tonos de Operación de clientes (`LEVEL_META`). */
export const SPECIAL_PROJECT_HEALTH = Object.freeze({
  ATRASADO: { label: 'Atrasado', level: 'red', order: 0 },
  EN_RIESGO: { label: 'En riesgo', level: 'yellow', order: 1 },
  SIN_CRONOGRAMA: { label: 'Sin cronograma', level: 'gray', order: 2 },
  AL_DIA: { label: 'Al día', level: 'green', order: 3 },
  EN_PAUSA: { label: 'En pausa', level: 'gray', order: 4 },
  TERMINADO: { label: 'Terminado', level: 'green', order: 5 },
});

/** Cuántos puntos puede ir el avance por debajo del tiempo transcurrido antes de avisar. */
export const PACE_GAP_POINTS = 25;
/** Con cuántos días de anticipación un entregable cuenta como «esta semana». */
export const UPCOMING_DAYS = 7;

const DAY_MS = 86_400_000;
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const problem = (message) => Object.assign(new Error(message), { statusCode: 400 });

export const isDateKey = (value) => typeof value === 'string' && DATE_KEY.test(value)
  && !Number.isNaN(Date.parse(`${value}T12:00:00Z`))
  && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;

const stamp = (key) => Date.parse(`${key}T12:00:00Z`);
/** Días de calendario de `from` a `to` (positivo si `to` es posterior). */
export const daysBetween = (from, to) => Math.round((stamp(to) - stamp(from)) / DAY_MS);

/** El día de la agencia en que cae un instante, como AAAA-MM-DD. Sin instante válido, `null`. */
export const agencyDayKey = (value = new Date()) => {
  const date = value instanceof Date ? value : new Date(value);
  return value == null || Number.isNaN(date.getTime()) ? null : date.toLocaleDateString('en-CA', { timeZone: agencyTimeZone() });
};

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** «12 dic» o, si es de otro año que `today`, «12 dic 2027». */
export const shortDate = (key, today = null) => {
  if (!isDateKey(key)) return '';
  const [year, month, day] = key.split('-').map(Number);
  const sameYear = !today || today.slice(0, 4) === key.slice(0, 4);
  return `${day} ${MONTHS[month - 1]}${sameYear ? '' : ` ${year}`}`;
};

const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

/** «hoy», «mañana», «en 5 días», «hace 3 días». */
export const relativeDay = (key, today) => {
  const days = daysBetween(today, key);
  if (days === 0) return 'hoy';
  if (days === 1) return 'mañana';
  if (days === -1) return 'ayer';
  return days > 0 ? `en ${days} días` : `hace ${-days} días`;
};

const text = (value, max, label, { required = false } = {}) => {
  if (value != null && typeof value !== 'string') throw problem(`${label} debe ser texto.`);
  const result = (value || '').trim();
  if (required && !result) throw problem(`Escribe ${label.toLowerCase()}.`);
  if (result.length > max) throw problem(`${label} admite hasta ${max} caracteres.`);
  return result;
};
const optionalId = (value, label) => {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.length > 80) throw problem(`${label} no es válido.`);
  return value;
};
const dateKey = (value, label, { required = false } = {}) => {
  if (value == null || value === '') {
    if (required) throw problem(`Elige ${label.toLowerCase()}.`);
    return null;
  }
  if (!isDateKey(value)) throw problem(`${label} no es una fecha válida.`);
  return value;
};

/** Lo que se guarda de un proyecto. Lanza un error con `statusCode` 400 y un texto para la persona. */
export const normalizeSpecialProject = (input = {}) => {
  const name = text(input.name, 120, 'El nombre del proyecto', { required: true });
  const startDate = dateKey(input.startDate, 'La fecha de inicio', { required: true });
  const dueDate = dateKey(input.dueDate, 'La fecha prevista de entrega', { required: true });
  if (dueDate < startDate) throw problem('La entrega no puede ser anterior al inicio.');
  const status = input.status == null || input.status === '' ? 'ACTIVO' : input.status;
  if (!SPECIAL_PROJECT_STATUSES.some((item) => item.value === status)) throw problem('Ese estado del proyecto no existe.');
  const clientId = optionalId(input.clientId, 'El cliente');
  return {
    name, startDate, dueDate, status, clientId,
    // Un cliente que no está en la plataforma (o «Interno») se escribe; con cliente elegido, el nombre sale de su ficha.
    clientLabel: clientId ? null : text(input.clientLabel, 120, 'El cliente') || null,
    ownerId: optionalId(input.ownerId, 'El responsable interno'),
    description: text(input.description, 2000, 'La descripción') || null,
  };
};

export const specialProjectProblem = (input) => {
  try { normalizeSpecialProject(input); return ''; } catch (error) { return error.message; }
};

export const normalizeMilestone = (input = {}) => ({
  title: text(input.title, 160, 'El nombre del hito', { required: true }),
  stage: text(input.stage, 80, 'La etapa') || null,
  dueDate: dateKey(input.dueDate, 'La fecha del hito', { required: true }),
  deliverable: input.deliverable === true,
});

export const milestoneProblem = (input) => {
  try { normalizeMilestone(input); return ''; } catch (error) { return error.message; }
};

export const normalizeBlocker = (input = {}) => ({
  text: text(input.text, 500, 'El bloqueo', { required: true }),
  waitingOn: text(input.waitingOn, 120, 'De quién depende') || null,
});

export const blockerProblem = (input) => {
  try { normalizeBlocker(input); return ''; } catch (error) { return error.message; }
};

const byDue = (a, b) => String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999'))
  || (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || String(a.title).localeCompare(String(b.title));

/** Los hitos en el orden del cronograma: por fecha y, a igual fecha, por su orden. */
export const sortMilestones = (milestones = []) => [...milestones].sort(byDue);

/**
 * Las etapas del cronograma, en el orden en que empieza cada una. Un hito sin etapa va en «Hitos».
 * Cada etapa: `{ name, milestones, done, total, from, to }`.
 */
export const groupStages = (milestones = []) => {
  const stages = new Map();
  for (const milestone of sortMilestones(milestones)) {
    const name = milestone.stage || '';
    if (!stages.has(name)) stages.set(name, { name, milestones: [] });
    stages.get(name).milestones.push(milestone);
  }
  return [...stages.values()].map((stage) => ({
    ...stage,
    total: stage.milestones.length,
    done: stage.milestones.filter((item) => item.doneAt).length,
    from: stage.milestones[0]?.dueDate || null,
    to: stage.milestones.at(-1)?.dueDate || null,
  }));
};

/**
 * La lectura de un proyecto a la fecha `today`. No guarda nada.
 * `project`: { startDate, dueDate, status, milestones: [{ dueDate, doneAt, deliverable }], blockers: [{ resolvedAt }] }
 */
export const evaluateSpecialProject = (project, today) => {
  const milestones = sortMilestones(project.milestones || []);
  const pending = milestones.filter((item) => !item.doneAt);
  const done = milestones.length - pending.length;
  const progress = milestones.length ? Math.round((done / milestones.length) * 100) : 0;
  const totalDays = Math.max(daysBetween(project.startDate, project.dueDate) + 1, 1);
  const started = today >= project.startDate;
  const daysElapsed = started ? Math.min(daysBetween(project.startDate, today) + 1, totalDays) : 0;
  const daysRemaining = daysBetween(today, project.dueDate);
  const timePercent = Math.round((daysElapsed / totalDays) * 100);
  const overdue = pending.filter((item) => item.dueDate && item.dueDate < today);
  const openBlockers = (project.blockers || []).filter((item) => !item.resolvedAt);
  const next = pending[0] || null;
  const nextDeliverable = pending.find((item) => item.deliverable) || next;
  const upcoming = pending.filter((item) => item.dueDate && item.dueDate >= today && daysBetween(today, item.dueDate) <= UPCOMING_DAYS);

  const base = {
    progress, done, total: milestones.length, totalDays, daysElapsed, daysRemaining, timePercent, started,
    daysToStart: started ? 0 : daysBetween(today, project.startDate),
    overdueCount: overdue.length, openBlockers: openBlockers.length,
    next: next && { id: next.id, title: next.title, dueDate: next.dueDate, overdue: Boolean(next.dueDate && next.dueDate < today) },
    nextDeliverable: nextDeliverable && {
      id: nextDeliverable.id, title: nextDeliverable.title, dueDate: nextDeliverable.dueDate,
      overdue: Boolean(nextDeliverable.dueDate && nextDeliverable.dueDate < today),
    },
    upcomingCount: upcoming.length,
  };
  const result = (health, reasons) => ({ ...base, health, level: SPECIAL_PROJECT_HEALTH[health].level, label: SPECIAL_PROJECT_HEALTH[health].label, reasons });

  if (project.status === 'TERMINADO') return result('TERMINADO', []);
  if (project.status === 'EN_PAUSA') return result('EN_PAUSA', ['El proyecto está en pausa.']);

  const late = [];
  if (daysRemaining < 0) late.push(`La entrega venció hace ${plural(-daysRemaining, 'día', 'días')}.`);
  if (overdue.length) late.push(overdue.length === 1 ? `«${overdue[0].title}» venció el ${shortDate(overdue[0].dueDate, today)}.` : `${overdue.length} hitos vencidos sin cumplir.`);
  const blockers = openBlockers.length ? [`${plural(openBlockers.length, 'bloqueo abierto', 'bloqueos abiertos')}.`] : [];
  if (late.length) return result('ATRASADO', [...late, ...blockers]);

  const risk = [...blockers];
  if (milestones.length && started && timePercent - progress >= PACE_GAP_POINTS) risk.push(`Va el ${timePercent} % del tiempo y el ${progress} % de los hitos.`);
  if (risk.length) return result('EN_RIESGO', risk);
  if (!milestones.length) return result('SIN_CRONOGRAMA', ['Todavía no tiene hitos: sin cronograma no se puede medir.']);
  return result('AL_DIA', []);
};

/** Primero lo que pide intervenir: atrasados, en riesgo y, a igual estado, lo que entrega antes. */
export const compareSpecialProjects = (a, b) => SPECIAL_PROJECT_HEALTH[a.evaluation.health].order - SPECIAL_PROJECT_HEALTH[b.evaluation.health].order
  || String(a.dueDate).localeCompare(String(b.dueDate)) || String(a.name).localeCompare(String(b.name));

/** «Día 12 de 60 · faltan 48 días». */
export const timeSummary = (evaluation) => {
  if (!evaluation.started) return `Empieza ${evaluation.daysToStart === 1 ? 'mañana' : `en ${evaluation.daysToStart} días`}`;
  const day = `Día ${evaluation.daysElapsed} de ${evaluation.totalDays}`;
  if (evaluation.health === 'TERMINADO') return `${evaluation.totalDays} días de proyecto`;
  if (evaluation.daysRemaining < 0) return `${day} · venció hace ${plural(-evaluation.daysRemaining, 'día', 'días')}`;
  if (evaluation.daysRemaining === 0) return `${day} · entrega hoy`;
  return `${day} · ${evaluation.daysRemaining === 1 ? 'falta 1 día' : `faltan ${evaluation.daysRemaining} días`}`;
};

/** Quién ve todo: dirección y project managers. El resto, con el módulo, ve los proyectos que lleva. */
export const seesAllSpecialProjects = (user) => ['ADMIN', 'PROJECT_MANAGER'].includes(user?.role);
