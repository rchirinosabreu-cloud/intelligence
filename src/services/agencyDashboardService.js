import prisma from '../lib/prisma.js';
import { dashboardAccess } from '../lib/dashboardAccess.js';
import { addCivilDays, agencyCalendarDay, startOfAgencyDay } from '../lib/agencyCalendar.js';
import { isTaskOverdue, taskDueDay } from '../lib/taskDeadlines.js';
import { taskForMember, completedTaskParticipationWhere } from '../lib/taskParticipationMetrics.js';
import { activeTaskSourceWhere } from '../lib/taskRetirement.js';
import { assertPersonalDashboardAccess, loadDashboardMeetings } from './personalDashboardService.js';

const directoryFields = { id: true, slug: true, name: true, logoUrl: true };
const activeStatuses = ['PENDIENTE', 'EN_CURSO'];
const activeMember = userId => ({ userId, isActive: true, user: { is: { isActive: true } } });

async function personalTasks({ db, member, viewerId, access, now }) {
  const today = agencyCalendarDay(now);
  const window = { gte: new Date(startOfAgencyDay(today)), lt: new Date(startOfAgencyDay(addCivilDays(today, 1))) };
  const archivedToday = { memberId: member.id, status: 'REALIZADA', completedAt: window };
  const rows = await db.task.findMany({
    where: { AND: [
      access.plans ? activeTaskSourceWhere : { contentItemId: null, client: { is: { isArchived: false } } },
      ...(!access.activity ? [{ productionDay: { is: null } }] : []),
      { OR: [
        { assigneeId: member.id }, { collaborators: { some: { memberId: member.id } } },
        { creatorId: member.userId, status: 'DEVUELTA' }, { participationArchives: { some: archivedToday } }
      ] },
      { OR: [{ status: { in: [...activeStatuses, 'DEVUELTA'] } }, completedTaskParticipationWhere(window)] },
      // Un administrador con Equipo puede elegir a otra persona. Su cargo no abre tareas privadas.
      { OR: [
        { isPrivate: false }, { creatorId: viewerId }, { assignee: { is: { userId: viewerId } } },
        { collaborators: { some: { member: { userId: viewerId } } } }, { viewers: { some: { userId: viewerId } } }
      ] }
    ] },
    select: {
      id: true, title: true, status: true, creatorId: true, dueDate: true, focusDeadlineAt: true,
      isPriority: true, priority: true, completedAt: true, startedAt: true, sharedProgress: true,
      assigneeId: true, assigneeStatus: true, assigneeCompletedAt: true,
      _count: { select: { collaborators: true } },
      collaborators: { where: { memberId: member.id }, select: { memberId: true, status: true, completedAt: true } },
      workSessions: { where: { workerId: member.id, endedAt: null }, select: { workerId: true, endedAt: true } },
      participationArchives: { where: archivedToday, select: { id: true } },
      ...(access.clients ? { client: { select: directoryFields } } : {})
    },
    orderBy: [{ dueDate: 'asc' }, { id: 'asc' }]
  });
  const stats = { active: 0, overdue: 0, returned: 0, priority: 0, dueToday: 0, completedToday: 0 };
  const upcomingTasks = [];
  for (const row of rows) {
    const assigned = row.assigneeId === member.id || row.collaborators.some(c => c.memberId === member.id);
    const task = assigned ? taskForMember({ ...row, sharedProgress: row.sharedProgress || row._count.collaborators > 0 }, member.id) : null;
    const active = task && activeStatuses.includes(task.status);
    const returned = row.status === 'DEVUELTA' && row.creatorId === member.userId;
    stats.completedToday += row.participationArchives.length;
    if (task?.status === 'REALIZADA' && agencyCalendarDay(task.completedAt) === today) stats.completedToday++;
    if (returned) stats.returned++;
    if (!active && !returned) continue;
    stats.active++;
    if (row.isPriority || ['URGENTE', 'ALTA'].includes(row.priority)) stats.priority++;
    if (!active) continue;
    const overdue = isTaskOverdue(task, now);
    const day = taskDueDay(task.dueDate);
    if (overdue) stats.overdue++;
    if (day === today) stats.dueToday++;
    if (!overdue && day > today && upcomingTasks.length < 8) {
      upcomingTasks.push({
        id: task.id, title: task.title, status: task.status, dueDate: task.dueDate,
        priority: task.priority, isPriority: task.isPriority, ...(access.clients ? { client: task.client } : {})
      });
    }
  }
  return { stats, upcomingTasks };
}

export async function getAgencyDashboard({ requester, targetUserId, modules, db = prisma, now = new Date() }) {
  const viewerId = requester?.userId || requester?.id;
  if (!viewerId) throw Object.assign(new Error('Inicia sesión.'), { statusCode: 401 });
  targetUserId ||= viewerId;
  assertPersonalDashboardAccess({ requester: { ...requester, userId: viewerId }, targetUserId });
  const viewerAccess = dashboardAccess(modules, requester);
  const self = targetUserId === viewerId;
  if (!self && !viewerAccess.team) throw Object.assign(new Error('Se necesita acceso a Equipo para consultar otro perfil.'), { statusCode: 403 });

  const target = await db.teamMember.findFirst({
    where: activeMember(targetUserId),
    select: { id: true, userId: true, name: true, role: true, avatarUrl: true,
      ...(viewerAccess.activity ? { email: true } : {}),
      user: { select: { role: true, modulePermissions: true, ...(viewerAccess.activity ? { email: true } : {}) } } }
  });
  if (!target) throw Object.assign(new Error('Colaborador activo no encontrado.'), { statusCode: 404 });
  const targetAccess = dashboardAccess(modules, target.user);
  const access = Object.fromEntries(Object.keys(viewerAccess).map(key => [key, viewerAccess[key] && targetAccess[key]]));
  const { id, userId, name, role, avatarUrl } = target;
  const member = { id, userId, name, role, avatarUrl, isCommunityManager: role.toLowerCase().includes('community manager') };
  const dashboard = { member, access, moduleCounts: {} };

  const [tasks, clients, clientCount, teamCount, planCount] = await Promise.all([
    access.tasks && personalTasks({ db, member, viewerId, access, now }),
    access.clients && db.client.findMany({
      where: { responsibleId: id, isArchived: false }, select: directoryFields, orderBy: [{ name: 'asc' }, { id: 'asc' }]
    }),
    access.clients && db.client.count({ where: { isArchived: false } }),
    access.team && db.teamMember.count({ where: { isActive: true } }),
    access.plans && db.contentPlan.count({ where: { deletedAt: null, client: { is: { isArchived: false } } } })
  ]);
  if (access.tasks) Object.assign(dashboard, tasks);
  if (access.clients) {
    dashboard.clients = clients;
    dashboard.moduleCounts.clientes = clientCount;
  }
  if (access.team) dashboard.moduleCounts.equipo = teamCount;
  if (access.plans) dashboard.moduleCounts.parrillas = planCount;
  if (access.activity) {
    const viewer = self ? target : await db.teamMember.findFirst({
      where: activeMember(viewerId), select: { id: true, email: true, user: { select: { email: true } } }
    });
    dashboard.meetings = viewer ? await loadDashboardMeetings({
      member: target, now, db, viewer: self ? undefined : viewer, calendarDay: agencyCalendarDay
    }) : [];
  }
  return dashboard;
}
