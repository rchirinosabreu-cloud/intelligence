import prisma from '../lib/prisma.js';
import { activeTaskSourceWhere } from '../lib/taskRetirement.js';
import { addCivilDays, agencyCalendarDay, startOfAgencyDay } from '../lib/agencyCalendar.js';
import { expandOperationalEventOccurrences, getOperationalEvents } from './operationalEventService.js';
import { isVisibleOperationalEvent } from './operationalEventVisibility.js';
import { taskForMember, taskParticipationSelect } from '../lib/taskParticipationMetrics.js';
import { activityPlace, officeState } from '../lib/activityOffice.js';
import { resolveLeagueAvatarKeys } from '../lib/leagueAvatarIdentity.js';
import { parseWorkSchedule } from '../lib/workSchedule.js';
import { RHYTHM_LIMITS } from '../lib/teamRhythm.js';

/** El horario de la oficina: el mismo que Bria usa para medir las horas fuera de horario. */
export const getOfficeState = ({ now = new Date(), env = process.env } = {}) =>
  officeState({ now, schedule: parseWorkSchedule(env.BRIA_WORK_SCHEDULE) });

/**
 * Quién tiene un cronómetro corriendo ahora. Es la única señal de que alguien trabaja fuera de horario: una tarea
 * «en curso» puede llevar días así. Un reloj de ocho horas o más es un reloj olvidado, como en Ritmo.
 */
async function membersWithRunningClock(db, now) {
  if (!db.taskWorkSession) return new Set();
  const sessions = await db.taskWorkSession.findMany({
    where: { endedAt: null, startedAt: { gt: new Date(now.getTime() - RHYTHM_LIMITS.forgottenSessionMs) } },
    select: { workerId: true, task: { select: { assigneeId: true } } }
  });
  return new Set(sessions.map(session => session.workerId || session.task?.assigneeId).filter(Boolean));
}

const activityTaskSelect = {
  id: true, title: true, status: true, assigneeId: true, comments: true, isPrivate: true,
  isPriority: true, isSpecial: true, ...taskParticipationSelect,
  client: { select: { name: true } }
};

/**
 * Calculates the current activity status of all team members.
 * Combines Kanban tasks (EN_CURSO) and Operational Events.
 */
export async function getTeamActivityStatus({ db = prisma, readEvents = getOperationalEvents, now = new Date(), env = process.env } = {}) {
  const members = await db.teamMember.findMany({
    where: { isActive: true },
    select: {
      id: true,
      name: true,
      role: true,
      avatarUrl: true,
      desktopX: true,
      desktopY: true,
      statusMessage: true,
      nativeTasks: {
where: { AND: [activeTaskSourceWhere], OR: [{ assigneeStatus: 'EN_CURSO' }, { assigneeStatus: null, status: 'EN_CURSO' }] },
        select: activityTaskSelect
      },
      collaboratingTasks: {
where: { task: activeTaskSourceWhere, OR: [{ status: 'EN_CURSO' }, { status: null, task: { status: { not: 'REALIZADA' } } }] },
        select: { task: { select: activityTaskSelect } }
      }
    }
  });

  const today = agencyCalendarDay(now);
  const startOfToday = new Date(startOfAgencyDay(today));
  const tomorrow = addCivilDays(today, 1);
  const nextDay = startOfAgencyDay(tomorrow) || startOfAgencyDay(addCivilDays(today, 2));
  const endOfToday = new Date(Date.parse(nextDay) - 1);

  // Share the calendar's recurrence expansion, moved instances and exclusions.
  const [todayEvents, working] = await Promise.all([readEvents(startOfToday, endOfToday), membersWithRunningClock(db, now)]);
  const office = getOfficeState({ now, env });
  const avatarKeys = resolveLeagueAvatarKeys(members);

  return members.map(member => {
    const status = calculateMemberStatus(member, todayEvents, now);
    const isWorking = working.has(member.id);
    return { ...status, working: isWorking, place: activityPlace({ ...status, working: isWorking }, office), pixelAvatarKey: avatarKeys[member.id] || null };
  });
}

export function calculateMemberStatus(member, todayEvents, now) {
  const BUFFER_MS = 5 * 60 * 1000;

  const checkEventActive = (event, time) => {
    if (!isVisibleOperationalEvent(event)) return false;
    const eventStart = new Date(event.startAt);
    const eventEnd = new Date(event.endAt);
    const checkTime = time.getTime();
    const isMeeting = event.type === 'MEETING' || event.title?.toLowerCase().includes('sala de juntas');
    const currentBuffer = isMeeting ? 0 : BUFFER_MS;

    if (event.isRecurrenceOccurrence || event.recurrence === 'NONE' || !event.recurrence) {
      return (checkTime >= eventStart.getTime() - currentBuffer) && (checkTime <= eventEnd.getTime() + currentBuffer);
    }
    if (event.recurrence === 'WEEKLY') {
      return expandOperationalEventOccurrences([event], new Date(checkTime - currentBuffer), new Date(checkTime + currentBuffer)).length > 0;
    }
    return false;
  };

  // NEW HIERARCHY (BS-OFFICE-V4-FINAL):
  // 1. MEETING (Active Now) -> Sala de Juntas
  // 2. ABSENCE (Active Now) -> De permiso
  // 3. PRODUCTION (Active Now) -> Producción
  // 4. BREAK / CAFE (Active Now) -> Fuera de oficina (en descanso)
  // 5. WORK_DAY / JORNADA (Active Now) -> Oficina Central
  // 6. DEFAULT -> Libre (Oficina Central)

  let status = 'LIBRE'; // Default: Always visible as Libre
  const work = [...(member.nativeTasks || []), ...(member.collaboratingTasks || []).map(row => row.task)]
    .filter(Boolean).map(task => taskForMember(task, member.id))
    .filter(task => task && (!task.status || task.status === 'EN_CURSO'));
  let currentTask = work[0] || null;
  let prioritizedEvent = null;

  const memberEvents = todayEvents.filter(e => e.memberIds?.includes(member.id));

  // Active Events (Right now)
  const meetingEvent = memberEvents.find(e =>
    (e.type === 'MEETING' || e.title?.toLowerCase().includes('sala de juntas')) &&
    checkEventActive(e, now)
  );
  const workDayEvent = memberEvents.find(e =>
    (e.type === 'WORK_DAY' || e.type === 'JORNADA' || e.title?.toLowerCase().includes('jornada laboral')) &&
    checkEventActive(e, now)
  );
  const breakEvent = memberEvents.find(e =>
    (e.type === 'BREAK' || e.title?.toLowerCase().includes('descanso') || e.title?.toLowerCase().includes('café') || e.title?.toLowerCase().includes('cafe')) &&
    checkEventActive(e, now)
  );
  const absenceEvent = memberEvents.find(e => (e.type === 'ABSENCE' || e.title?.toLowerCase().includes('permiso')) && checkEventActive(e, now));
  const productionEvent = memberEvents.find(e => (e.type === 'PRODUCTION' || e.title?.toLowerCase().includes('producción')) && checkEventActive(e, now));

  // Priority Resolution Logic (BS-OFFICE-V4-FINAL)
  if (meetingEvent) {
    status = 'REUNION';
    prioritizedEvent = meetingEvent;
  } else if (absenceEvent) {
    status = 'AUSENTE';
    prioritizedEvent = absenceEvent;
  } else if (productionEvent) {
    status = 'PRODUCCION';
    prioritizedEvent = productionEvent;
  } else if (breakEvent) {
    status = 'LIBRE'; // En descanso: el mapa la muestra fuera de oficina (`onBreak`)
    prioritizedEvent = breakEvent;
  } else if (workDayEvent) {
    status = currentTask?.isSpecial ? 'ENFOCADO' : 'OCUPADO';
    prioritizedEvent = workDayEvent;
  } else if (currentTask) {
    status = currentTask.isSpecial ? 'ENFOCADO' : 'OCUPADO';
  }

  return {
    id: member.id,
    name: member.name,
    role: member.role,
    avatarUrl: member.avatarUrl,
    desktopX: member.desktopX,
    desktopY: member.desktopY,
    statusMessage: member.statusMessage,
    status,
    onBreak: Boolean(prioritizedEvent) && prioritizedEvent === breakEvent,
    currentTask: currentTask ? {
      id: currentTask.id,
      title: currentTask.title,
      description: currentTask.isPrivate ? null : currentTask.comments,
      clientName: currentTask.client?.name
    } : null,
    currentEvent: prioritizedEvent ? {
      id: prioritizedEvent.id,
      title: prioritizedEvent.title,
      type: prioritizedEvent.type,
      startAt: prioritizedEvent.startAt,
      endAt: prioritizedEvent.endAt,
      isAllDay: Boolean(prioritizedEvent.isAllDay),
      recurrence: prioritizedEvent.recurrence,
      meetingLink: prioritizedEvent.meetingLink,
      description: prioritizedEvent.description
    } : null
  };
}
