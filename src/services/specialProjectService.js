import { randomUUID } from 'node:crypto';
import prisma from '../lib/prisma.js';
import {
  agencyDayKey, compareSpecialProjects, evaluateSpecialProject, groupStages, normalizeBlocker, normalizeMilestone,
  normalizeSpecialProject, seesAllSpecialProjects, sortMilestones,
} from '../lib/specialProjects.js';

// Proyectos Especiales (4 de diciembre de 2026). Un proyecto tiene hitos con fecha, bloqueos y tareas de Gestión
// vinculadas. El semáforo se calcula al leer (`evaluateSpecialProject`); aquí no se guarda ningún estado derivado.
// Quién entra: dirección y project managers ven y editan todo; otra persona con el módulo ve los proyectos que
// lleva, marca sus hitos y anota bloqueos, pero no crea ni borra proyectos.

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const userIdOf = (user) => user?.userId || user?.id || null;

const person = { select: { id: true, name: true, avatarUrl: true, role: true, userId: true } };
const include = {
  client: { select: { id: true, name: true, slug: true } },
  owner: person,
  milestones: true,
  blockers: true,
  tasks: { include: { task: { select: {
    id: true, title: true, status: true, dueDate: true, completedAt: true, isPrivate: true,
    assignee: { select: { id: true, name: true, avatarUrl: true } }, client: { select: { id: true, name: true } },
  } } } },
};

const iso = (value) => (value ? new Date(value).toISOString() : null);
const OPEN_FIRST = { DEVUELTA: 0, EN_CURSO: 1, PENDIENTE: 2, REALIZADA: 3 };

const taskView = (link) => link.task && {
  id: link.task.id, title: link.task.title, status: link.task.status, dueDate: iso(link.task.dueDate),
  completedAt: iso(link.task.completedAt), isPrivate: link.task.isPrivate === true,
  assignee: link.task.assignee ? { id: link.task.assignee.id, name: link.task.assignee.name, avatarUrl: link.task.assignee.avatarUrl || null } : null,
  clientName: link.task.client?.name || null,
};

export const specialProjectService = (db = prisma, { clock = () => new Date() } = {}) => {
  const today = () => agencyDayKey(clock());

  const canEditRow = (row, user) => seesAllSpecialProjects(user) || Boolean(row.owner?.userId && row.owner.userId === userIdOf(user));

  const view = (row, user, { detail = false } = {}) => {
    const milestones = sortMilestones(row.milestones || []).map((item) => ({
      id: item.id, title: item.title, stage: item.stage || null, dueDate: item.dueDate, deliverable: item.deliverable === true,
      doneAt: iso(item.doneAt), sortOrder: item.sortOrder ?? 0, overdue: !item.doneAt && item.dueDate < today(),
    }));
    const blockers = [...(row.blockers || [])]
      .sort((a, b) => Number(Boolean(a.resolvedAt)) - Number(Boolean(b.resolvedAt)) || new Date(b.createdAt) - new Date(a.createdAt))
      .map((item) => ({ id: item.id, text: item.text, waitingOn: item.waitingOn || null, createdAt: iso(item.createdAt), createdByName: item.createdByName || null, resolvedAt: iso(item.resolvedAt) }));
    const tasks = (row.tasks || []).map(taskView).filter(Boolean)
      .sort((a, b) => OPEN_FIRST[a.status] - OPEN_FIRST[b.status] || String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')));
    const openBlockers = blockers.filter((item) => !item.resolvedAt);
    const base = {
      id: row.id, name: row.name, status: row.status, startDate: row.startDate, dueDate: row.dueDate,
      description: row.description || null, clientId: row.clientId || null,
      // Lo que se muestra como cliente: su ficha, lo escrito a mano o «Interno».
      clientName: row.client?.name || row.clientLabel || 'Interno', clientLabel: row.clientLabel || null,
      internal: !row.clientId && !row.clientLabel,
      owner: row.owner ? { id: row.owner.id, name: row.owner.name, avatarUrl: row.owner.avatarUrl || null, role: row.owner.role || null } : null,
      evaluation: evaluateSpecialProject({ ...row, milestones, blockers }, today()),
      openBlockers: openBlockers.slice(0, 2),
      taskCounts: { total: tasks.length, open: tasks.filter((task) => task.status !== 'REALIZADA').length },
      canEdit: canEditRow(row, user), updatedAt: iso(row.updatedAt),
    };
    return detail ? { ...base, milestones, stages: groupStages(milestones), blockers, tasks } : base;
  };

  const load = async (id, user, { write = false } = {}) => {
    const row = await db.specialProject.findUnique({ where: { id }, include });
    if (!row) throw fail(404, 'Ese proyecto ya no existe.');
    if (!canEditRow(row, user)) {
      throw fail(write ? 403 : 404, write ? 'Solo dirección, project managers o quien lleva el proyecto pueden cambiarlo.' : 'Ese proyecto ya no existe.');
    }
    return row;
  };
  const requireManager = (user) => {
    if (!seesAllSpecialProjects(user)) throw fail(403, 'Solo dirección y project managers pueden crear, editar o borrar proyectos.');
  };
  const checkReferences = async (data) => {
    if (data.clientId && !(await db.client.findUnique({ where: { id: data.clientId }, select: { id: true } }))) throw fail(400, 'Ese cliente ya no existe.');
    if (data.ownerId && !(await db.teamMember.findUnique({ where: { id: data.ownerId }, select: { id: true } }))) throw fail(400, 'Esa persona ya no está en el equipo.');
  };
  const touch = (id, user) => db.specialProject.update({ where: { id }, data: { updatedById: userIdOf(user) } });
  const detail = async (id, user) => ({ project: view(await load(id, user), user, { detail: true }), today: today(), canManage: seesAllSpecialProjects(user) });
  const ownMilestone = (row, milestoneId) => {
    const milestone = row.milestones.find((item) => item.id === milestoneId);
    if (!milestone) throw fail(404, 'Ese hito ya no existe.');
    return milestone;
  };
  const ownBlocker = (row, blockerId) => {
    const blocker = row.blockers.find((item) => item.id === blockerId);
    if (!blocker) throw fail(404, 'Ese bloqueo ya no existe.');
    return blocker;
  };

  return {
    async list(user, { includeFinished = false } = {}) {
      const rows = await db.specialProject.findMany({ where: includeFinished ? {} : { status: { not: 'TERMINADO' } }, include });
      const projects = rows.filter((row) => canEditRow(row, user)).map((row) => view(row, user)).sort(compareSpecialProjects);
      return { today: today(), canManage: seesAllSpecialProjects(user), projects };
    },

    get: detail,

    async options(user) {
      requireManager(user);
      const [clients, team] = await Promise.all([
        db.client.findMany({ where: { isArchived: false }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
        db.teamMember.findMany({ where: { isActive: true }, select: { id: true, name: true, avatarUrl: true, role: true }, orderBy: { name: 'asc' } }),
      ]);
      return { clients, team };
    },

    async create(input, user) {
      requireManager(user);
      const data = normalizeSpecialProject(input);
      await checkReferences(data);
      const row = await db.specialProject.create({ data: { id: randomUUID(), ...data, finishedAt: data.status === 'TERMINADO' ? clock() : null, createdById: userIdOf(user), updatedById: userIdOf(user) } });
      return detail(row.id, user);
    },

    async update(id, input, user) {
      requireManager(user);
      const current = await load(id, user, { write: true });
      const data = normalizeSpecialProject(input);
      await checkReferences(data);
      const finishedAt = data.status === 'TERMINADO' ? current.finishedAt || clock() : null;
      await db.specialProject.update({ where: { id }, data: { ...data, finishedAt, updatedById: userIdOf(user) } });
      return detail(id, user);
    },

    async remove(id, user) {
      requireManager(user);
      await load(id, user, { write: true });
      // Los hitos, bloqueos y vínculos se van con el proyecto; las tareas de Gestión se quedan como estaban.
      await db.specialProject.delete({ where: { id } });
      return { ok: true };
    },

    async addMilestone(id, input, user) {
      const row = await load(id, user, { write: true });
      const data = normalizeMilestone(input);
      const sortOrder = Math.max(-1, ...row.milestones.map((item) => item.sortOrder ?? 0)) + 1;
      await db.specialProjectMilestone.create({ data: { id: randomUUID(), projectId: id, ...data, sortOrder } });
      await touch(id, user);
      return detail(id, user);
    },

    async updateMilestone(id, milestoneId, input, user) {
      const row = await load(id, user, { write: true });
      ownMilestone(row, milestoneId);
      await db.specialProjectMilestone.update({ where: { id: milestoneId }, data: normalizeMilestone(input) });
      await touch(id, user);
      return detail(id, user);
    },

    /** Marca un hito como cumplido o lo devuelve a pendiente. `done` llega explícito: nunca se alterna a ciegas. */
    async setMilestoneDone(id, milestoneId, done, user) {
      if (typeof done !== 'boolean') throw fail(400, 'Indica si el hito quedó cumplido o pendiente.');
      const row = await load(id, user, { write: true });
      const milestone = ownMilestone(row, milestoneId);
      if (Boolean(milestone.doneAt) !== done) {
        await db.specialProjectMilestone.update({ where: { id: milestoneId }, data: { doneAt: done ? clock() : null, doneById: done ? userIdOf(user) : null } });
        await touch(id, user);
      }
      return detail(id, user);
    },

    async removeMilestone(id, milestoneId, user) {
      const row = await load(id, user, { write: true });
      ownMilestone(row, milestoneId);
      await db.specialProjectMilestone.delete({ where: { id: milestoneId } });
      await touch(id, user);
      return detail(id, user);
    },

    async addBlocker(id, input, user) {
      await load(id, user, { write: true });
      await db.specialProjectBlocker.create({ data: { id: randomUUID(), projectId: id, ...normalizeBlocker(input), createdById: userIdOf(user), createdByName: user?.name || null } });
      await touch(id, user);
      return detail(id, user);
    },

    async setBlockerResolved(id, blockerId, resolved, user) {
      if (typeof resolved !== 'boolean') throw fail(400, 'Indica si el bloqueo quedó resuelto o sigue abierto.');
      const row = await load(id, user, { write: true });
      const blocker = ownBlocker(row, blockerId);
      if (Boolean(blocker.resolvedAt) !== resolved) {
        await db.specialProjectBlocker.update({ where: { id: blockerId }, data: { resolvedAt: resolved ? clock() : null, resolvedById: resolved ? userIdOf(user) : null } });
        await touch(id, user);
      }
      return detail(id, user);
    },

    async removeBlocker(id, blockerId, user) {
      const row = await load(id, user, { write: true });
      ownBlocker(row, blockerId);
      await db.specialProjectBlocker.delete({ where: { id: blockerId } });
      await touch(id, user);
      return detail(id, user);
    },

    /** Tareas de Gestión que se pueden vincular: abiertas, no privadas y sin proyecto. */
    async searchTasks(id, query, user) {
      await load(id, user, { write: true });
      const words = typeof query === 'string' ? query.trim().slice(0, 80) : '';
      if (words.length < 2) return { tasks: [] };
      const rows = await db.task.findMany({
        where: { title: { contains: words, mode: 'insensitive' }, isPrivate: false, status: { not: 'REALIZADA' }, specialProject: null },
        select: include.tasks.include.task.select, orderBy: { updatedAt: 'desc' }, take: 12,
      });
      return { tasks: rows.map((task) => taskView({ task })) };
    },

    async linkTask(id, taskId, user) {
      await load(id, user, { write: true });
      if (typeof taskId !== 'string' || !taskId) throw fail(400, 'Elige la tarea que quieres vincular.');
      const task = await db.task.findUnique({ where: { id: taskId }, select: { id: true, isPrivate: true } });
      if (!task) throw fail(404, 'Esa tarea ya no existe.');
      if (task.isPrivate) throw fail(400, 'Un pendiente privado no se puede vincular a un proyecto.');
      const existing = await db.specialProjectTask.findUnique({ where: { taskId } });
      if (existing && existing.projectId !== id) throw fail(409, 'Esa tarea ya pertenece a otro proyecto. Quítala de allá primero.');
      if (!existing) {
        await db.specialProjectTask.create({ data: { taskId, projectId: id, addedById: userIdOf(user) } });
        await touch(id, user);
      }
      return detail(id, user);
    },

    async unlinkTask(id, taskId, user) {
      await load(id, user, { write: true });
      const existing = await db.specialProjectTask.findUnique({ where: { taskId } });
      if (existing?.projectId === id) {
        await db.specialProjectTask.delete({ where: { taskId } });
        await touch(id, user);
      }
      return detail(id, user);
    },
  };
};
