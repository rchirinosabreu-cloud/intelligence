// La liga del mes en el servidor (2 de noviembre de 2026). Cada día hábil a las 18:05 de Bogotá se evalúan los cinco
// puntos de cada persona con lo que la plataforma ya registra (`src/lib/leagueDay.js`) y se guardan en la base
// lateral; solo se completan días desde el nuevo inicio persistido. Los extras del día se leen de la traza operativa: la primera huella
// humana desde las 8:00 es «primero en abrir»; «primero en la reunión» se suma desde el registro separado del administrador.
// La copa lee el mes guardado más «hoy» en vivo, la carrera de todo el equipo, la posición y la bondad, y además la
// semana (de lunes a domingo de Bogotá, arranca en cero cada lunes) con quien ganó la anterior. Solo lee y
// cuenta: no cambia nada en la plataforma ni le escribe a nadie.

import prisma from '../lib/prisma.js';
import { bogotaDate, isBusinessDay } from '../lib/colombiaBusinessDays.js';
import { bogotaClock } from '../lib/briaNudges.js';
import { evaluateLeagueDay, isProductionWork, isoWeekKey, isoWeekRange, openWindowOf, previousWeekRange, workRecordFromTrace, withPublicationEffort, withReceivableEffort, RECEIVABLE_EFFORT_UNTIL, withClockHours, cleanClockMs, HOUR_MS, withMovedDates, MOVED_DATES_UNTIL } from '../lib/leagueDay.js';
import { CAMERA_POINTS, KUDOS_WEEKLY, MEETING_POINTS, MEETING_WINNERS_PER_WEEK, RECOGNITION_POINTS, LEAGUE_RECOGNITION_KINDS, recognitionPoints, recognitionPointsById, kudosScore, leagueRank, leaguePodiumGroups, leagueNextStep, leagueScore, leagueWeekLabel, summarizeDays, todayPoints, trackScale } from '../lib/platformLeague.js';
import { getSidecarPool } from '../lib/sidecarPool.js';
import { canUseLeague } from '../lib/leagueVisibility.js';
import { resolveLeagueAvatarKeys } from '../lib/leagueAvatarIdentity.js';
import { hasModulePermission } from '../config/security.js';
import { createDailyReadingRepository } from './dailyReadingRepository.js';
import { createPlatformLeagueRepository } from './platformLeagueRepository.js';
import { createLeagueAreaSources } from './leagueAreaSources.js';
import { closeViewsFor } from './caughtUpAtCloseService.js';
import { CAUGHT_UP_MIN_CLOSED, CAUGHT_UP_POLICY, caughtUpAtClose, dayCloseCutoff, dayCloseLabel } from './recognitionRules.js';
import { insertRecognitionAward, recognitionTransaction } from './recognitionService.js';
import { hasRealContext } from '../lib/leagueAreaChecks.js';
import { memberAreas } from '../lib/teamAreas.js';
import { AD_BUDGET_INCLUDE, describeBudget } from './adBudgetService.js';
import { snapshotOverdueCount } from '../lib/taskDeadlines.js';
import { hasTaskParticipations, taskParticipations } from '../lib/taskParticipation.js';
import { completedTaskParticipationViews, completedTaskParticipationWhere, taskParticipationSelect } from '../lib/taskParticipationMetrics.js';

export const LEAGUE_COMPUTE_MINUTES = 18 * 60 + 5;
export const LEAGUE_CHECK_MS = 10 * 60 * 1000;
/** Una huella humana en la traza operativa: lo que deja una persona al usar la plataforma (nunca un reloj ni una réplica). */
export const PRESENCE_EVENTS = ['SESSION_STARTED', 'TASK_OPENED', 'TASK_LIST_SYNCED', 'TASK_CREATED', 'TASK_ASSIGNED', 'TASK_UPDATED', 'TASK_PARTICIPATION_CHANGED', 'NOTIFICATION_READ', 'PLATFORM_MUTATION'];

const KUDOS_NOTE_MAX = 120;
const DAY_MS = 86_400_000;
const dayWindow = (dayKey) => { const start = new Date(`${dayKey}T05:00:00.000Z`); return { start, end: new Date(start.getTime() + DAY_MS) }; };
const monthOf = (dayKey) => dayKey.slice(0, 7);
const daysOfMonthUntil = (monthKey, before) => {
  const [year, month] = monthKey.split('-').map(Number);
  const out = [];
  for (let day = 1; day <= 31; day++) {
    const key = `${monthKey}-${String(day).padStart(2, '0')}`;
    if (new Date(Date.UTC(year, month - 1, day)).getUTCMonth() !== month - 1) break;
    if (key >= before) break;
    out.push(key);
  }
  return out;
};
const lastDayOfMonth = (monthKey) => { const [year, month] = monthKey.split('-').map(Number); return `${monthKey}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, '0')}`; };
const weekdayLabel = (dayKey) => new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${dayKey}T12:00:00Z`));
const fail = (statusCode, message, code) => Object.assign(new Error(message), { statusCode, code });
const firstName = (name = '') => String(name).trim().split(/\s+/)[0] || name;

export const createPlatformLeagueService = ({ db = prisma, repository, snapshots, areaSources, now = () => new Date(), logger = console } = {}) => {
  const repo = repository || createPlatformLeagueRepository({ pool: getSidecarPool() });
  const snaps = snapshots || createDailyReadingRepository({ pool: getSidecarPool() });
  // Una vez por arranque: los días guardados antes del 26 de noviembre suman sus tareas de «Publicar» (`countPublicationEffort`).
  let publicationEffortCounted = !repo.daysWithoutPublicationEffort;
  // Igual con las cuentas de cobro de los días guardados hasta el 26 de noviembre (`countReceivableEffort`).
  let receivableEffortCounted = !repo.daysWithoutReceivableEffort;
  // Y con las horas con reloj de los días guardados antes del 28 de noviembre (`countClockHours`).
  let clockHoursCounted = !repo.daysWithoutClockHours;
  // Y con las fechas movidas, que ya no restan Al día ni A tiempo (`countMovedDates`, días hasta el 30 de noviembre).
  let movedDatesCounted = !repo.daysWithoutMovedDates;
  // Las fuentes de cada área (Rodny, 12 de noviembre de 2026). Parrillas y Pautas se leen con sus reglas de siempre solo
  // con la base real; una base inyectada (las pruebas) nunca cae por defecto a Operación, que lee la base de `.env`.
  const area = areaSources || (db === prisma
    ? createLeagueAreaSources({ db, now, logger, describeBudget, adBudgetInclude: AD_BUDGET_INCLUDE,
      listOverduePlans: async (args) => (await import('./clientOperationsService.js')).clientOperationsService.listOverduePlans(args) })
    : createLeagueAreaSources({ db, now, logger }));
  // Quién ve la liga: la casilla «Liga del mes» de Equipo, persona por persona (también un administrador). Sin ella,
  // 404 y la copa no se dibuja. El cálculo de cada día corre para todo el equipo igual: al encenderla, el mes ya está contado.
  const memberAllowed = async (userId) => {
    const me = await db.teamMember.findUnique({ where: { userId }, select: { id: true, name: true, isActive: true, user: { select: { role: true, isActive: true, modulePermissions: true } } } });
    if (!me || me.isActive === false) throw fail(404, 'Esta cuenta no tiene ficha activa en Equipo.');
    if (!canUseLeague(me.user)) throw fail(404, 'La liga todavía no está activada para esta cuenta.', 'LEAGUE_NOT_OPEN');
    return me;
  };
  // El orden de los carriles es fijo, por nombre, nunca por puntaje: se ordena aquí y no se le fía a la consulta.
  const activeMembers = async () => (await db.teamMember.findMany({
    where: { isActive: true, user: { is: { isActive: true } } },
    select: { id: true, name: true, role: true, areas: true, avatarUrl: true, user: { select: { id: true, role: true, isActive: true } } }
  })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));

  const service = {
    /** Todo lo que hace falta para evaluar un día, leído una sola vez: por persona, sus cierres, relojes, foto y devoluciones. */
    async readDay(dayKey) {
      const startedAt = await repo.startedAt();
      const window = dayWindow(dayKey);
      if (window.end <= startedAt) throw new Error('El día es anterior al inicio de la liga.');
      const start = new Date(Math.max(window.start.getTime(), startedAt.getTime())), end = window.end;
      const launchDay = bogotaDate(startedAt) === dayKey;
      const members = await activeMembers();
      const memberOfUser = new Map(members.map((member) => [member.user.id, member]));
      const open = openWindowOf(dayKey);
      const [closed, daySessions, returned, snapshot, firstTrace, created, traces, productionEvents] = await Promise.all([
        db.task.findMany({ where: completedTaskParticipationWhere({ gte: start, lt: end }), select: {
          id: true, title: true, status: true, assigneeId: true, completedAt: true, dueDate: true, aiCategory: true, ...taskParticipationSelect
        } }),
        db.taskWorkSession.findMany({ where: { OR: [{ endedAt: { gte: start, lt: end } }, { endedAt: null, startedAt: { gte: startedAt, lt: end } }] }, select: { workerId: true, durationMs: true, isOverlapping: true, correctedAt: true, closeReason: true, startedAt: true, endedAt: true } }),
        db.task.findMany({ where: { OR: [
          { returnedAt: { gte: start, lt: end } },
          { assigneeReturnedAt: { gte: start, lt: end } },
          { collaborators: { some: { returnedAt: { gte: start, lt: end } } } }
        ] }, select: { id: true, status: true, assigneeId: true, returnedAt: true, ...taskParticipationSelect } }),
        startedAt > new Date(`${dayKey}T11:00:00Z`) ? null : snaps.snapshot(dayKey).catch((error) => { logger.error('[Liga] Sin la foto de las 6:00:', error?.message || error); return null; }),
        // Primero en abrir: la primera huella humana en la traza operativa desde las 8:00 de Bogotá. Sin lectura, nada se asume.
        db.operationalTraceEvent.findFirst({ where: { occurredAt: { gte: open.start, lt: open.end }, actorId: { in: [...memberOfUser.keys()] }, eventType: { in: PRESENCE_EVENTS } }, orderBy: { occurredAt: 'asc' }, select: { actorId: true, occurredAt: true } })
          .catch((error) => { logger.error('[Liga] Sin lectura de quién abrió primero:', error?.message || error); return undefined; }),
        db.task.findMany({ where: { createdAt: { gte: start, lt: end }, creatorId: { in: [...memberOfUser.keys()] } }, select: {
          id: true, creatorId: true, comments: true, assigneeId: true, contentItemId: true, referenceUrl: true,
          taskComments: { where: { type: 'human', createdAt: { lt: end } }, select: { content: true } },
          taskAttachments: { where: { purgeState: 'ACTIVE', createdAt: { lt: end } }, select: { id: true } }
        } }),
        // Trabajo registrado (Rodny, 9 de noviembre de 2026): cada huella humana del día, para saber quién entró y qué
        // registró en qué módulo (Financiero, CRM, Parrillas, Pautas…). Sin lectura no se afirma ni presencia ni ausencia.
        db.operationalTraceEvent.findMany({ where: { occurredAt: { gte: start, lt: end }, actorId: { in: [...memberOfUser.keys()] }, eventType: { in: PRESENCE_EVENTS } }, select: { actorId: true, eventType: true, metadata: true } })
          .catch((error) => { logger.error('[Liga] Sin lectura de la traza del día:', error?.message || error); return null; }),
        // Jornadas de producción: los eventos de Actividad de tipo producción en que participó la persona ese día.
        db.operationalEvent.findMany({ where: { type: 'PRODUCTION', googleCancelled: false, startAt: { lt: end }, endAt: { gte: start } }, select: { id: true, title: true, memberIds: true } })
          .catch((error) => { logger.error('[Liga] Sin lectura de las jornadas de producción:', error?.message || error); return []; })
      ]);
      // Un primero anterior al reinicio no convierte al segundo en ganador.
      const opener = firstTrace === undefined ? undefined : firstTrace && new Date(firstTrace.occurredAt) >= startedAt ? (() => { const member = memberOfUser.get(firstTrace.actorId); return member ? { memberId: member.id, name: firstName(member.name), at: firstTrace.occurredAt } : null; })() : null;
      const closedIds = closed.map((task) => task.id);
      const [states, taskSessions] = closedIds.length ? await Promise.all([
        db.recognitionTaskState.findMany({ where: { taskId: { in: closedIds } }, select: { taskId: true, originalDueDate: true, firstCompletedAt: true } }),
        db.taskWorkSession.findMany({ where: { taskId: { in: closedIds } }, select: { taskId: true, workerId: true, durationMs: true, closeReason: true, isOverlapping: true } })
      ]) : [[], []];
      const originalDue = new Map(states.map((row) => [row.taskId, row.originalDueDate]));
      const firstClosed = new Map(states.map((row) => [row.taskId, row.firstCompletedAt]));
      const overdueAtDawn = new Map((snapshot?.people || []).map((person) => [person.id, snapshotOverdueCount(person.metrics, dayKey)]));
      const byMember = new Map(members.map((member) => [member.id, { memberId: member.id, closedTasks: [], createdTasks: [], sessions: [], overdueAtDawn: overdueAtDawn.get(member.id) ?? null,
        dawnEvidenceReason: overdueAtDawn.has(member.id) && overdueAtDawn.get(member.id) === null ? 'La foto de la mañana no permite comprobar las fechas de entrega. Este hábito queda sin evaluar.' : null,
        returnedToday: 0, firstOpener: opener, workRecords: [], presence: traces === null ? undefined : false, productionDays: [], areas: memberAreas(member) }]));
      for (const trace of traces || []) {
        const bucket = byMember.get(memberOfUser.get(trace.actorId)?.id);
        if (!bucket) continue;
        bucket.presence = true;
        const record = workRecordFromTrace(trace);
        if (record) bucket.workRecords.push(record);
      }
      for (const event of productionEvents) for (const memberId of event.memberIds || []) byMember.get(memberId)?.productionDays.push({ id: event.id, title: event.title });
      // Documentado: contexto real —veinte letras, un archivo o un enlace— en lo que se le pasa a otra persona.
      for (const task of created) {
        const creator = memberOfUser.get(task.creatorId);
        const bucket = byMember.get(creator?.id);
        if (bucket) bucket.createdTasks.push({ id: task.id, delegated: task.assigneeId !== creator.id, fromPiece: Boolean(task.contentItemId),
          documented: hasRealContext(task.comments) || hasRealContext(task.referenceUrl) || (task.taskComments || []).some(comment => hasRealContext(comment.content)) || (task.taskAttachments || []).length > 0 });
      }
      const occurredToday = value => value && new Date(value) >= start && new Date(value) < end;
      for (const task of closed.flatMap(completedTaskParticipationViews).filter(task => occurredToday(task.completedAt))) {
        const bucket = byMember.get(task.assigneeId);
        if (!bucket) continue;
        const mine = taskSessions.filter((session) => session.taskId === task.id && session.workerId === task.assigneeId);
        const measuredMs = mine.filter((session) => session.closeReason !== 'DECLARED').reduce((sum, session) => sum + Number(session.durationMs || 0), 0);
        const declared = mine.some((session) => session.closeReason === 'DECLARED');
        const clockMs = cleanClockMs(mine);
        bucket.closedTasks.push({ id: task.id, title: task.title, completedAt: task.completedAt, dueDate: task.dueDate, originalDueDate: originalDue.get(task.id) || task.dueDate, firstCompletedAt: firstClosed.get(task.id) || null, measuredMs, clockMs, declared,
          production: isProductionWork({ title: task.title, aiCategory: task.aiCategory }) || bucket.productionDays.length > 0 });
      }
      for (const session of daySessions) {
        const bucket = byMember.get(session.workerId);
        if (!bucket) continue;
        const durationMs = session.endedAt ? Number(session.durationMs || 0) : Math.max(0, Math.min(end.getTime(), now().getTime()) - new Date(session.startedAt).getTime());
        bucket.sessions.push({ durationMs, isOverlapping: session.isOverlapping, correctedAt: session.correctedAt, closeReason: session.closeReason });
      }
      for (const task of returned) {
        const participants = hasTaskParticipations(task) ? taskParticipations(task) : [{ memberId: task.assigneeId, returnedAt: task.returnedAt }];
        for (const participant of participants) {
          const bucket = byMember.get(participant.memberId);
          if (bucket && occurredToday(participant.returnedAt)) bucket.returnedToday += 1;
        }
      }
      // El primer día necesita actividad nueva para no conceder puntos al instante del reinicio.
      if (launchDay) for (const bucket of byMember.values()) {
        if (!bucket.closedTasks.length && !bucket.createdTasks.length && !bucket.sessions.length && !bucket.returnedToday && !bucket.workRecords.length && !bucket.productionDays.length) bucket.returnedToday = null;
      }
      // Hábitos por área: lo de Parrillas, el CRM, Pautas y Financiero. La foto del momento solo vale para hoy.
      const areaChecks = await area.read({ dayKey, isToday: dayKey === bogotaDate(now()), start, end, members })
        .catch((error) => { logger.error('[Liga] Sin lectura de las áreas:', error?.message || error); return new Map(); });
      for (const [memberId, bucket] of byMember) bucket.areaChecks = areaChecks.get(memberId) || null;
      // Al día se juzga al cierre de la jornada (Rodny, 18 de noviembre de 2026), con la misma regla de la insignia: lo que
      // vencía ese día o antes y seguía abierto a las 18:00. Hoy, antes de las 18:00, es lo que queda por cerrar.
      // Sin lectura, el hábito vuelve a la foto de las 6:00.
      const views = await closeViewsFor(db, { day: dayKey, memberIds: members.map((member) => member.id) })
        .catch((error) => { logger.error('[Liga] Sin lectura del cierre de la jornada:', error?.message || error); return null; });
      const dayOpen = now() < dayCloseCutoff(dayKey);
      if (views) for (const [memberId, bucket] of byMember) {
        const { closed, pending, pendingTasks } = caughtUpAtClose({ day: dayKey, views: views.get(memberId) || [] });
        bucket.closeState = { closed, pending, pendingTasks, open: dayOpen, closeLabel: dayCloseLabel(dayKey) };
      }
      return { dayKey, members, byMember };
    },

    async evaluateDay(dayKey) {
      const { members, byMember } = await this.readDay(dayKey);
      return members.map((member) => ({ memberId: member.id, ...evaluateLeagueDay({ day: dayKey, ...byMember.get(member.id) }) }));
    },

    async computeAndSave(dayKey) {
      const rows = await this.evaluateDay(dayKey);
      await repo.saveDays(rows.map((row) => ({ day_key: dayKey, member_id: row.memberId, habits: row.habits, extras: row.extras, evidence: row.evidence })));
      return rows.length;
    },

    /** Cada 10 minutos: desde las 18:05 de un día hábil calcula hoy una vez; siempre completa los días hábiles del mes que falten. */
    /**
     * Rodny, 26 de noviembre de 2026: «necesito que las tareas de publicar sí cuenten, y actualizar entonces los puntos».
     * Suma al esfuerzo de los días ya guardados las tareas de «Publicar» que entonces no contaban; solo eso del día.
     */
    async countPublicationEffort() {
      const rows = await repo.daysWithoutPublicationEffort();
      const updated = rows.map((row) => ({ row, next: withPublicationEffort(row) })).filter((item) => item.next);
      if (!updated.length) return 0;
      await repo.saveDays(updated.map(({ row, next }) => ({ day_key: row.day_key, member_id: row.member_id, habits: row.habits, extras: next.extras, evidence: next.evidence })));
      const added = updated.reduce((sum, { next }) => sum + Number(next.extras.PUBLICAR || 0), 0);
      logger.info(`[Liga] Tareas de publicar sumadas al esfuerzo de ${updated.length} días guardados: ${added} en total.`);
      return added;
    },

    /**
     * Rodny, 27 de noviembre de 2026: «haz el reajuste para que Elisa tenga sus puntos». Suma al esfuerzo de los días ya
     * guardados las cuentas de cobro que cada persona emitió ese día; solo eso del día.
     */
    async countReceivableEffort() {
      const rows = await repo.daysWithoutReceivableEffort(RECEIVABLE_EFFORT_UNTIL);
      if (!rows.length) return 0;
      const days = rows.map((row) => row.day_key).sort();
      const issued = db.accountsReceivable?.findMany ? await db.accountsReceivable.findMany({
        where: { issuedById: { not: null }, issuedAt: { gte: dayWindow(days[0]).start, lt: dayWindow(days.at(-1)).end } },
        select: { issuedById: true, issuedAt: true } }) : [];
      const people = issued.length ? await db.teamMember.findMany({ where: { userId: { in: [...new Set(issued.map((row) => row.issuedById))] } }, select: { id: true, userId: true } }) : [];
      const memberOf = new Map(people.map((member) => [member.userId, member.id]));
      const count = new Map();
      for (const row of issued) {
        const key = `${bogotaDate(row.issuedAt)}:${memberOf.get(row.issuedById)}`;
        count.set(key, (count.get(key) || 0) + 1);
      }
      const updated = rows.map((row) => ({ row, n: count.get(`${row.day_key}:${row.member_id}`) || 0 }))
        .map(({ row, n }) => ({ row, n, next: withReceivableEffort(row, n) })).filter((item) => item.next);
      if (!updated.length) return 0;
      await repo.saveDays(updated.map(({ row, next }) => ({ day_key: row.day_key, member_id: row.member_id, habits: row.habits, extras: next.extras, evidence: next.evidence })));
      const added = updated.reduce((sum, { n }) => sum + n, 0);
      logger.info(`[Liga] Cuentas de cobro sumadas al esfuerzo de ${updated.length} días guardados: ${added} en total.`);
      return added;
    },

    /**
     * Rodny, 28 de noviembre de 2026: las tareas grandes valen más «por tiempo con reloj». Suma al esfuerzo de los días
     * ya guardados una hora por cada hora entera medida con reloj limpio en las tareas que la persona cerró ese día.
     */
    async countClockHours() {
      const rows = await repo.daysWithoutClockHours();
      if (!rows.length) return 0;
      const days = rows.map((row) => row.day_key).sort();
      const tasks = await db.task.findMany({ where: { status: 'REALIZADA', assigneeId: { not: null }, completedAt: { gte: dayWindow(days[0]).start, lt: dayWindow(days.at(-1)).end } }, select: { id: true, assigneeId: true, completedAt: true } });
      const sessions = tasks.length ? await db.taskWorkSession.findMany({ where: { taskId: { in: tasks.map((task) => task.id) } }, select: { taskId: true, workerId: true, durationMs: true, closeReason: true, isOverlapping: true } }) : [];
      const hours = new Map();
      for (const task of tasks) {
        const whole = Math.floor(cleanClockMs(sessions.filter((session) => session.taskId === task.id && session.workerId === task.assigneeId)) / HOUR_MS);
        if (!whole) continue;
        const key = `${bogotaDate(task.completedAt)}:${task.assigneeId}`;
        hours.set(key, (hours.get(key) || 0) + whole);
      }
      const updated = rows.map((row) => ({ row, n: hours.get(`${row.day_key}:${row.member_id}`) || 0 }))
        .map(({ row, n }) => ({ row, n, next: withClockHours(row, n) })).filter((item) => item.next);
      if (!updated.length) return 0;
      await repo.saveDays(updated.map(({ row, next }) => ({ day_key: row.day_key, member_id: row.member_id, habits: row.habits, extras: next.extras, evidence: next.evidence })));
      const added = updated.reduce((sum, { n }) => sum + n, 0);
      logger.info(`[Liga] Horas con reloj sumadas al esfuerzo de ${updated.length} días guardados: ${added} en total.`);
      return added;
    },

    /**
     * Rodny, 30 de noviembre de 2026: «no importa si la fecha se movió … levanta esa restricción y reparte los puntos
     * correspondientes». Vuelve a juzgar Al día y A tiempo de los días ya guardados con la regla nueva y solo sube: lo
     * que ya estaba cumplido se queda, lo que ahora se cumple se paga, y nadie pierde puntos. Quien ahora gana Al día y
     * cumplía la insignia ese día la recibe con la hora del cierre.
     */
    async countMovedDates() {
      const rows = await repo.daysWithoutMovedDates(MOVED_DATES_UNTIL);
      if (!rows.length) return { days: 0, upgraded: 0, awards: 0 };
      const byDay = new Map();
      for (const row of rows) byDay.set(row.day_key, [...(byDay.get(row.day_key) || []), row]);
      const saves = [], caughtUp = [];
      let upgraded = 0;
      for (const [dayKey, dayRows] of byDay) {
        const { members, byMember } = await this.readDay(dayKey);
        const userOf = new Map(members.map((member) => [member.id, member.user]));
        for (const row of dayRows) {
          const bucket = byMember.get(row.member_id);
          const next = withMovedDates(row, bucket ? evaluateLeagueDay({ day: dayKey, ...bucket }) : null);
          if (!next) continue;
          saves.push({ day_key: row.day_key, member_id: row.member_id, habits: next.habits, extras: next.extras, evidence: next.evidence });
          upgraded += next.upgraded.length;
          const user = userOf.get(row.member_id);
          const close = bucket?.closeState;
          if (next.upgraded.includes('AL_DIA') && next.habits.AL_DIA === true && user?.id && hasModulePermission(user, 'gestion')
            && close && Number(close.pending) === 0 && Number(close.closed) >= CAUGHT_UP_MIN_CLOSED) caughtUp.push({ dayKey, userId: user.id, closed: Number(close.closed) });
        }
      }
      if (saves.length) await repo.saveDays(saves);
      let awards = 0;
      if (caughtUp.length && typeof db.$transaction === 'function') await recognitionTransaction(db, async (tx) => {
        for (const item of caughtUp) {
          const cutoff = dayCloseCutoff(item.dayKey);
          const id = await insertRecognitionAward(tx, { kind: 'CAUGHT_UP', recipientId: item.userId, at: cutoff, ruleVersion: 4,
            evidence: { policy: CAUGHT_UP_POLICY, closedToday: item.closed, cutoff: cutoff.toISOString(), reajuste: 'fechas-movidas' } });
          if (id) awards += 1;
        }
      });
      logger.info(`[Liga] Fechas movidas: ${byDay.size} días revisados, ${upgraded} hábitos subidos, ${awards} insignias Al día entregadas.`);
      return { days: byDay.size, upgraded, awards };
    },

    async runAutomatic() {
      if (!publicationEffortCounted) {
        try { await this.countPublicationEffort(); publicationEffortCounted = true; }
        catch (error) { logger.error('[Liga] No se pudieron sumar las tareas de publicar:', error?.message || error); }
      }
      if (!receivableEffortCounted) {
        try { await this.countReceivableEffort(); receivableEffortCounted = true; }
        catch (error) { logger.error('[Liga] No se pudieron sumar las cuentas de cobro:', error?.message || error); }
      }
      if (!clockHoursCounted) {
        try { await this.countClockHours(); clockHoursCounted = true; }
        catch (error) { logger.error('[Liga] No se pudieron sumar las horas con reloj:', error?.message || error); }
      }
      if (!movedDatesCounted) {
        try { await this.countMovedDates(); movedDatesCounted = true; }
        catch (error) { logger.error('[Liga] No se pudo hacer el reajuste de las fechas movidas:', error?.message || error); }
      }
      const at = now();
      const today = bogotaDate(at), monthKey = monthOf(today);
      const firstDay = bogotaDate(await repo.startedAt());
      const computed = new Set(await repo.computedDays(monthKey));
      const backfilled = [];
      for (const dayKey of daysOfMonthUntil(monthKey, today)) {
        if (dayKey < firstDay || !isBusinessDay(dayKey) || computed.has(dayKey)) continue;
        try { await this.computeAndSave(dayKey); backfilled.push(dayKey); }
        catch (error) { logger.error(`[Liga] No se pudo calcular el ${dayKey}:`, error?.message || error); }
      }
      let computedToday = null;
      if (today >= firstDay && isBusinessDay(today) && bogotaClock(at).minutes >= LEAGUE_COMPUTE_MINUTES && !computed.has(today)) {
        try { await this.computeAndSave(today); computedToday = today; }
        catch (error) { logger.error('[Liga] No se pudo calcular hoy:', error?.message || error); }
      }
      return { today: computedToday, backfilled };
    },

    /** La liga de una persona: el mes guardado, hoy en vivo, la carrera con su escala, la posición y la bondad. */
    async leagueFor({ userId }) {
      const at = now();
      const today = bogotaDate(at), monthKey = monthOf(today);
      const me = await memberAllowed(userId);
      const startedAt = await repo.startedAt();
      const weekKey = isoWeekKey(today);
      // La semana arranca en cero cada lunes y convive con el mes (Rodny, 9 de noviembre de 2026); puede cruzar de mes.
      const week = isoWeekRange(today), lastWeek = previousWeekRange(today);
      const [year, monthNumber] = monthKey.split('-').map(Number);
      const before = bogotaDate(dayWindow(today).end);
      const monthStart = new Date(Math.max(Date.parse(`${monthKey}-01T05:00:00Z`), startedAt.getTime())), monthEnd = new Date(Date.UTC(year, monthNumber, 1, 5));
      const awardsFrom = new Date(Math.min(monthStart.getTime(), Math.max(dayWindow(lastWeek.from).start.getTime(), startedAt.getTime())));
      const awardsTo = new Date(Math.max(monthEnd.getTime(), dayWindow(week.to).end.getTime()));
      // Cámara encendida: un repositorio sin esa lectura (los dobles de pruebas anteriores) no suma nada.
      const cameraRows = (read, key) => (typeof repo[read] === 'function' ? repo[read](key) : []);
      const [{ members, byMember }, saved, gifts, given, meetings, awards, weekSaved, weekGifts, weekMeetings, lastWeekSaved, lastWeekGifts, lastWeekMeetings, cameras, weekCameras, lastWeekCameras] = await Promise.all([
        this.readDay(today), repo.daysOfMonth(monthKey, { before }), repo.kudosOfMonth(monthKey), repo.givenInWeek(me.id, weekKey), repo.meetingsOfMonth(monthKey),
        db.recognitionAward.findMany({ where: { kind: { in: LEAGUE_RECOGNITION_KINDS }, occurredAt: { gte: awardsFrom, lt: awardsTo } }, select: { id: true, kind: true, recipientId: true, occurredAt: true } }),
        repo.daysInRange(week.from, week.to, { before }), repo.kudosOfWeek(week.weekKey), repo.meetingsOfWeek(week.weekKey),
        repo.daysInRange(lastWeek.from, lastWeek.to, { before }), repo.kudosOfWeek(lastWeek.weekKey), repo.meetingsOfWeek(lastWeek.weekKey),
        cameraRows('camerasOfMonth', monthKey), cameraRows('camerasOfWeek', week.weekKey), cameraRows('camerasOfWeek', lastWeek.weekKey)
      ]);
      const nameOf = new Map(members.map((member) => [member.id, member.name]));
      const daysByMember = new Map(members.map((member) => [member.id, []]));
      const savedToday = new Map();
      for (const row of saved) {
        const entry = { day: row.day_key, habits: row.habits, extras: row.extras || {}, evidence: row.evidence || {} };
        daysByMember.get(row.member_id)?.push(entry);
        if (row.day_key === today) savedToday.set(row.member_id, entry);
      }
      const todayByMember = new Map();
      for (const member of members) {
        const closed = savedToday.get(member.id);
        const current = closed || evaluateLeagueDay({ day: today, ...(isBusinessDay(today) ? byMember.get(member.id) : {}) });
        todayByMember.set(member.id, { ...current, isProvisional: isBusinessDay(today) && !closed, isConfirmed: Boolean(closed) });
        if (!closed) daysByMember.get(member.id).push(current);
      }
      const receivedBy = new Map();
      for (const gift of gifts) receivedBy.set(gift.receiver_member_id, [...(receivedBy.get(gift.receiver_member_id) || []), gift]);
      const userOfMember = new Map(members.map(member => [member.id, member.user.id]));
      const inMonth = award => new Date(award.occurredAt) >= monthStart && new Date(award.occurredAt) < monthEnd;
      const awardsOf = memberId => awards.filter(award => inMonth(award) && award.recipientId === userOfMember.get(memberId));
      const scoreOf = (memberId) => leagueScore({ days: daysByMember.get(memberId) || [], kudos: receivedBy.get(memberId) || [],
        meetings: meetings.filter(meeting => meeting.member_id === memberId).length, cameras: cameras.filter(camera => camera.member_id === memberId).length,
        recognitionPoints: recognitionPoints(awardsOf(memberId)) }) ?? 0;
      const avatarKeys = resolveLeagueAvatarKeys(members);
      // El puntaje de una semana: sus días guardados (más hoy en vivo si cae en ella), sus regalos, su tráfico y sus reconocimientos.
      const weekScores = ({ range, rows, kudos, awardsWeek, withToday }) => {
        const days = new Map(members.map(member => [member.id, []]));
        for (const row of rows) days.get(row.member_id)?.push({ day: row.day_key, habits: row.habits, extras: row.extras || {} });
        if (withToday) for (const member of members) if (!savedToday.has(member.id)) days.get(member.id).push(todayByMember.get(member.id));
        const inWeek = value => { const day = bogotaDate(value); return day >= range.from && day <= range.to; };
        return members.map(member => ({ id: member.id, name: firstName(member.name), fullName: member.name, avatarUrl: member.avatarUrl || null, pixelAvatarKey: avatarKeys[member.id] || null, isSelf: member.id === me.id,
          score: leagueScore({ days: days.get(member.id), kudos: kudos.filter(gift => gift.receiver_member_id === member.id), meetings: awardsWeek.meetings.filter(meeting => meeting.member_id === member.id).length,
            cameras: awardsWeek.cameras.filter(camera => camera.member_id === member.id).length,
            recognitionPoints: recognitionPoints(awards.filter(award => award.recipientId === member.user.id && inWeek(award.occurredAt))) }) ?? 0 }));
      };
      const weekLanes = weekScores({ range: week, rows: weekSaved, kudos: weekGifts, awardsWeek: { meetings: weekMeetings, cameras: weekCameras }, withToday: true });
      const weekRanked = weekLanes.filter(lane => lane.score > 0).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'es'));
      const lastWeekLanes = lastWeek.to >= bogotaDate(startedAt) ? weekScores({ range: lastWeek, rows: lastWeekSaved, kudos: lastWeekGifts, awardsWeek: { meetings: lastWeekMeetings, cameras: lastWeekCameras }, withToday: false }) : [];
      const lastWeekLeaders = leaguePodiumGroups(lastWeekLanes).find(group => group.rank === 1);
      const lanes = members.map((member) => {
        const score = scoreOf(member.id);
        const current = todayByMember.get(member.id);
        const provisional = current.isProvisional ? summarizeDays([current]).points : 0;
        return { id: member.id, name: firstName(member.name), fullName: member.name, avatarUrl: member.avatarUrl || null, pixelAvatarKey: avatarKeys[member.id] || null, score,
          scoreBreakdown: { confirmed: score - provisional, provisional }, isSelf: member.id === me.id };
      });
      const ranked = lanes.filter((lane) => typeof lane.score === 'number').sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'es'));
      const myDays = daysByMember.get(me.id) || [];
      // Manual meeting awards remain separate from daily snapshots, so a late admin entry counts immediately
      // without rewriting historical habits or adding the award a second time in the month total.
      // Hasta dos personas por reunión (Rodny, 9 de noviembre de 2026): el extra es de quien figure entre ellas.
      const meetingsToday = meetings.filter(meeting => meeting.day_key === today);
      const rawToday = todayByMember.get(me.id);
      const myToday = rawToday ? { ...rawToday, extras: { ...rawToday.extras, PRIMERO_EN_REUNION: meetingsToday.length ? meetingsToday.some(meeting => meeting.member_id === me.id) : null },
        evidence: { ...rawToday.evidence, PRIMERO_EN_REUNION: meetingsToday.length ? `Registrado por un administrador: ${meetingsToday.map(meeting => firstName(nameOf.get(meeting.member_id) || '')).join(' y ')}.` : 'Pendiente de registro del administrador.' } } : null;
      const myPoints = recognitionPointsById(awardsOf(me.id));
      const todayAwardPoints = awardsOf(me.id).filter(award => bogotaDate(award.occurredAt) === today).reduce((sum, award) => sum + (myPoints.get(award.id) || 0), 0);
      const todayGiftPoints = kudosScore((receivedBy.get(me.id) || []).filter(gift => bogotaDate(gift.created_at) === today));
      const todaySummary = todayPoints(myToday);
      const received = (receivedBy.get(me.id) || []).map((gift) => ({ from: firstName(nameOf.get(gift.giver_member_id) || 'Alguien del equipo'), note: gift.note, week: gift.week_key, points: gift.points }));
      const score = scoreOf(me.id);
      const rank = leagueRank(score, ranked);
      const lastDay = lastDayOfMonth(monthKey);
      const myWeek = weekLanes.find(lane => lane.isSelf);
      const weekRank = leagueRank(myWeek?.score ?? 0, weekRanked);
      return {
        month: monthKey,
        week: {
          key: week.weekKey, from: week.from, to: week.to, label: leagueWeekLabel(week.from, week.to),
          score: myWeek?.score ?? 0,
          position: myWeek?.score > 0 && weekRank ? { rank: weekRank, of: weekRanked.length } : null,
          lanes: weekLanes,
          podium: leaguePodiumGroups(weekRanked).flatMap(group => group.people.map(lane => ({ id: lane.id, name: lane.name, avatarUrl: lane.avatarUrl, pixelAvatarKey: lane.pixelAvatarKey, score: lane.score, rank: group.rank }))),
          lastWeek: { key: lastWeek.weekKey, from: lastWeek.from, to: lastWeek.to, label: leagueWeekLabel(lastWeek.from, lastWeek.to),
            leaders: (lastWeekLeaders?.people || []).map(lane => ({ id: lane.id, name: lane.name, avatarUrl: lane.avatarUrl, pixelAvatarKey: lane.pixelAvatarKey, score: lane.score })) }
        },
        startsAt: startedAt.toISOString(),
        closesOn: weekdayLabel(lastDay),
        daysLeft: Math.max(0, Math.round((Date.parse(`${lastDay}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / DAY_MS)),
        score,
        scoreBreakdown: lanes.find(lane => lane.isSelf)?.scoreBreakdown,
        today: myToday ? { ...myToday, ...todaySummary, points: todaySummary.points + todayAwardPoints + todayGiftPoints } : null,
        recognitionPoints: recognitionPoints(awardsOf(me.id)),
        meetings: { canManage: me.user.role === 'ADMIN', minDate: [bogotaDate(startedAt), `${monthKey}-01`].sort().at(-1), maxDate: today,
          entries: meetings.map(meeting => ({ date: meeting.day_key, weekKey: meeting.week_key, memberId: meeting.member_id, name: firstName(nameOf.get(meeting.member_id) || 'Alguien del equipo'), points: MEETING_POINTS })),
          cameraPoints: CAMERA_POINTS,
          cameras: cameras.map(camera => ({ date: camera.day_key, weekKey: camera.week_key, memberId: camera.member_id, name: firstName(nameOf.get(camera.member_id) || 'Alguien del equipo'), points: CAMERA_POINTS })) },
        nextStep: leagueNextStep(myDays),
        streak: { days: summarizeDays(myDays).fullDays, label: 'con todos los hábitos' },
        kudos: { received, score: kudosScore(received), weekKey, givenThisWeek: given ? { id: given.receiver_member_id, name: firstName(nameOf.get(given.receiver_member_id) || 'Alguien del equipo'), note: given.note } : null, weeklyBudget: KUDOS_WEEKLY },
        position: score > 0 && rank ? { rank, of: ranked.length } : null,
        nextStepUrl: '/gestion',
        podium: leaguePodiumGroups(ranked).flatMap(group => group.people.map(lane => ({ id: lane.id, name: lane.name, avatarUrl: lane.avatarUrl, pixelAvatarKey: lane.pixelAvatarKey, score: lane.score, rank: group.rank }))),
        winner: null,
        race: { lanes, track: trackScale(lanes.map((lane) => lane.score)) }
      };
    },

    /** Colección personal del mes. No reclama premios, no los marca vistos y no expone tareas ni clientes. */
    async recognitionsFor({ userId }) {
      const me = await memberAllowed(userId);
      const month = monthOf(bogotaDate(now()));
      const startedAt = await repo.startedAt();
      const [year, monthNumber] = month.split('-').map(Number);
      const kinds = [];
      if (hasModulePermission(me.user, 'gestion')) kinds.push('FIRST_TASK', 'EARLY_DELIVERY', 'DAILY_EIGHT', 'CAUGHT_UP', 'WEEKLY_FIFTY');
      if (hasModulePermission(me.user, 'parrillas')) kinds.push('PLAN_APPROVED', 'PLAN_FINISHED');
      if (!kinds.length) return { month, counts: {}, total: 0, recent: [], hasMore: false };
      const where = { recipientId: userId, kind: { in: kinds }, occurredAt: {
        gte: new Date(Math.max(Date.parse(`${month}-01T05:00:00.000Z`), startedAt.getTime())),
        lt: new Date(Date.UTC(year, monthNumber, 1, 5)),
      } };
      const [groups, rows, early] = await Promise.all([
        db.recognitionAward.groupBy({ by: ['kind'], where, _count: { _all: true } }),
        db.recognitionAward.findMany({ where, select: { id: true, kind: true, occurredAt: true }, orderBy: [{ occurredAt: 'desc' }, { id: 'asc' }], take: 13 }),
        // Las entregas anticipadas del mes, para saber cuál fue la primera de cada día (`recognitionPointsById`).
        kinds.includes('EARLY_DELIVERY')
          ? db.recognitionAward.findMany({ where: { ...where, kind: 'EARLY_DELIVERY' }, select: { id: true, kind: true, recipientId: true, occurredAt: true } })
          : [],
      ]);
      const counts = Object.fromEntries(groups.map((row) => [row.kind, row._count._all]));
      const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
      const earlyPoints = recognitionPointsById(early || []);
      const pointsOf = (row) => earlyPoints.get(row.id) ?? RECOGNITION_POINTS;
      const extraEarly = [...earlyPoints.values()].filter(value => value < RECOGNITION_POINTS);
      const points = total * RECOGNITION_POINTS - extraEarly.reduce((sum, value) => sum + (RECOGNITION_POINTS - value), 0);
      return { month, counts, total, points, recent: rows.slice(0, 12).map(row => ({ ...row, points: pointsOf(row) })), hasMore: rows.length > 12 };
    },

    /** Regalar cinco puntos una vez por semana ISO de Bogotá. */
    async giveKudos({ userId, memberId, note = '' }) {
      const at = now();
      const text = String(note || '').trim();
      if (text.length > KUDOS_NOTE_MAX) throw fail(400, `El motivo va en una línea de hasta ${KUDOS_NOTE_MAX} caracteres.`);
      const giver = await memberAllowed(userId);
      if (!memberId || memberId === giver.id) throw fail(400, 'Los puntos se regalan a otra persona, no a ti.');
      const members = await activeMembers();
      const receiver = members.find((member) => member.id === memberId);
      if (!receiver) throw fail(404, 'Esa persona no está en el equipo activo.');
      const weekKey = isoWeekKey(bogotaDate(at));
      try {
        const saved = await repo.giveKudos({ week_key: weekKey, created_at: at, giver_member_id: giver.id, receiver_member_id: receiver.id, note: text });
        return { id: saved.id, weekKey, points: KUDOS_WEEKLY, to: { id: receiver.id, name: firstName(receiver.name) }, note: text };
      } catch (error) {
        if (error?.code === '23505') throw fail(409, 'Esta semana ya regalaste tus puntos. El lunes tendrás cinco más.', 'LEAGUE_KUDOS_ALREADY');
        throw error;
      }
    },
    /** Cámara encendida en la reunión de tráfico: un administrador marca, después de la reunión, a quienes la tuvieron encendida. */
    async awardCameras({ userId, memberIds, day }) {
      const actor = await memberAllowed(userId);
      if (actor.user.role !== 'ADMIN') throw fail(403, 'Solo un administrador puede registrar la cámara encendida.');
      const today = bogotaDate(now());
      const start = bogotaDate(await repo.startedAt());
      if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(`${day}T12:00:00Z`)) || new Date(`${day}T12:00:00Z`).toISOString().slice(0,10) !== day || day > today || day < start || monthOf(day) !== monthOf(today)) throw fail(400, 'Elige una fecha transcurrida de este mes, desde el inicio de la liga.');
      const chosen = [...new Set(Array.isArray(memberIds) ? memberIds.filter(id => typeof id === 'string' && id) : [])];
      if (!chosen.length) throw fail(400, 'Marca al menos a una persona.');
      const active = await activeMembers();
      if (chosen.some(id => !active.some(member => member.id === id))) throw fail(404, 'Alguna de esas personas no está en el equipo activo.');
      const weekKey = isoWeekKey(day);
      // La cámara es de la misma reunión de tráfico: si la semana ya tiene fecha, por la reunión o por otra cámara, se usa esa.
      const [meetingsWeek, camerasWeek] = await Promise.all([repo.meetingsOfWeek(weekKey), repo.camerasOfWeek(weekKey)]);
      const other = [...meetingsWeek, ...camerasWeek].find(row => row.day_key !== day);
      if (other) throw fail(400, `La reunión de esa semana se registró el ${weekdayLabel(other.day_key)}: usa esa fecha.`, 'LEAGUE_MEETING_OTHER_DAY');
      const added = await repo.awardCameras({ week_key: weekKey, day_key: day, member_ids: chosen, awarded_by: userId });
      return { added: added.length, already: chosen.length - added.length, points: CAMERA_POINTS };
    },
    async awardMeeting({ userId, memberId, day }) {
      const actor = await memberAllowed(userId);
      if (actor.user.role !== 'ADMIN') throw fail(403, 'Solo un administrador puede registrar la reunión de tráfico.');
      const today = bogotaDate(now());
      const start = bogotaDate(await repo.startedAt());
      if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(`${day}T12:00:00Z`)) || new Date(`${day}T12:00:00Z`).toISOString().slice(0,10) !== day || day > today || day < start || monthOf(day) !== monthOf(today)) throw fail(400, 'Elige una fecha transcurrida de este mes, desde el inicio de la liga.');
      const receiver = (await activeMembers()).find(member => member.id === memberId);
      if (!receiver) throw fail(404, 'Esa persona no está en el equipo activo.');
      // Los dos primeros en la reunión reciben los diez puntos (Rodny, 9 de noviembre de 2026): dos personas por semana,
      // de la misma reunión. La base rechaza a la misma persona dos veces y el repositorio no inserta más allá del cupo.
      const weekKey = isoWeekKey(day);
      const existing = await repo.meetingsOfWeek(weekKey);
      if (existing.length && existing.some(meeting => meeting.day_key !== day)) throw fail(400, `La reunión de esa semana se registró el ${weekdayLabel(existing[0].day_key)}: usa esa fecha.`, 'LEAGUE_MEETING_OTHER_DAY');
      try {
        const saved = await repo.awardMeeting({ week_key: weekKey, day_key: day, member_id: memberId, awarded_by: userId, limit: MEETING_WINNERS_PER_WEEK });
        if (!saved) throw fail(409, `Esa semana ya tiene a sus ${MEETING_WINNERS_PER_WEEK} primeros en la reunión.`, 'LEAGUE_MEETING_FULL');
        return { id: saved.id, name: firstName(receiver.name), points: MEETING_POINTS };
      } catch (error) {
        if (error?.code === '23505') throw fail(409, 'Esa persona ya está reconocida en la reunión de esa semana.', 'LEAGUE_MEETING_ALREADY');
        throw error;
      }
    }
  };
  return service;
};

let instance;
export const getPlatformLeagueService = () => instance ||= createPlatformLeagueService();

export const initPlatformLeagueScheduler = ({ service = getPlatformLeagueService, setIntervalFn = setInterval, setTimeoutFn = setTimeout, logger = console } = {}) => {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await (typeof service === 'function' ? service() : service).runAutomatic(); }
    catch (error) { logger.error('[Liga] El cálculo del día falló:', error?.message || error); }
    finally { running = false; }
  };
  setTimeoutFn(tick, 3 * 60 * 1000)?.unref?.();
  setIntervalFn(tick, LEAGUE_CHECK_MS)?.unref?.();
  logger.log('[Liga] Cálculo de la liga programado (días hábiles desde las 18:05, Bogotá; completa los días que falten).');
  return tick;
};
