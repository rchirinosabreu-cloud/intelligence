import { randomUUID } from 'node:crypto';
import { recognitionPointsById } from '../lib/platformLeague.js';
import { dayStartCutoff, recognitionCalendar, recognitionDueDay, taskAwardKinds, planIsApproved, planIsFinished, planCountsForFinished, PLAN_FINISHED_FROM } from './recognitionRules.js';
import { recognitionMessages } from '../lib/recognitionPresentation.js';
import { hasModulePermission } from '../config/security.js';

const identitySelect = { id: true, userId: true, isActive: true };
const failure = (message, statusCode) => Object.assign(new Error(message), { statusCode });

// All recognition-bearing task/content writes acquire this lock BEFORE reading their old state.
// Serializable retries also cover readers whose snapshot began while another writer held the lock.
export async function recognitionTransaction(db, work) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(async tx => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(20260910, 1)`;
        return work(tx);
      }, { isolationLevel: 'Serializable', maxWait: 15000, timeout: 20000 });
    } catch (error) {
      const retryable = error.code === 'P2034'
        || (error.code === 'P2010' && ['40001', '40P01'].includes(error.meta?.code));
      if (!retryable || attempt >= 5) throw error;
      await new Promise(resolve => setTimeout(resolve, 15 * (attempt + 1)));
    }
  }
}

// «Al día» dejó de ganarse al ponerse al día (12 de noviembre de 2026): ya no se lleva la cuenta de vencidas por
// persona. La tabla `RecognitionDebtState` queda en la base, sin escritores, como ClientHealth.
export async function prepareTaskRecognition(tx, taskId) {
  const task = await tx.task.findUnique({ where: { id: taskId }, include: { assignee: { select: identitySelect } } });
  if (!task) return null;
  const calendar = task.completedAt ? recognitionCalendar(task.completedAt) : {};
  const state = await tx.recognitionTaskState.upsert({ where: { taskId }, update: {}, create: {
    taskId, originalDueDate: task.dueDate, firstCompletedAt: task.completedAt,
    recipientId: task.completedAt ? task.assignee?.userId : null, dayKey: calendar.day, weekKey: calendar.week,
  } });
  return { task, state };
}

// La clave de cada insignia: «Al día» sigue siendo una por persona y día, de la regla vieja o de la nueva.
export async function insertRecognitionAward(tx, { kind, recipientId, taskId = null, planId = null, at, evidence, ruleVersion = 1, actorId = null, seenAt = null }) {
  const { day, week } = recognitionCalendar(at);
  const key = kind === 'FIRST_TASK' ? day : kind === 'EARLY_DELIVERY' ? taskId : kind === 'PLAN_APPROVED' || kind === 'PLAN_FINISHED' ? planId : `${recipientId}:${kind === 'WEEKLY_FIFTY' ? week : day}`;
  const id = randomUUID();
  const inserted = await tx.recognitionAward.createMany({ data: [{ id, dedupeKey: `v1:${kind}:${key}`, kind, ruleVersion, recipientId, taskId, planId, occurredAt: at, dayKey: day, weekKey: week, evidence, ...(seenAt ? { seenAt } : {}) }], skipDuplicates: true });
  if (inserted.count) await tx.operationalTraceEvent.create({ data: {
    eventType: 'RECOGNITION_GRANTED', actorId, subjectUserId: recipientId, taskId, occurredAt: at,
    metadata: { recognitionId: id, kind, planId },
  } });
  return inserted.count ? id : null;
}
const insertAward = insertRecognitionAward;

/**
 * Las partes terminadas hoy en tareas compartidas donde la persona es participante y no responsable (Rodny, 30 de
 * noviembre de 2026: «terminó su parte y debe contarle como tarea»). Cuentan para «On fire», solo para eso.
 */
export async function sharedPartsDoneToday(tx, memberId, day) {
  if (!memberId || typeof tx.taskCollaborator?.count !== 'function') return 0;
  return tx.taskCollaborator.count({ where: { memberId, status: 'REALIZADA', completedAt: { gte: new Date(`${day}T05:00:00.000Z`) } } });
}

/** Una persona termina su parte en una tarea compartida: si con eso llega a ocho hoy, recibe «On fire». */
export async function finishSharedPartRecognition(tx, { memberId, userId, taskId, at = new Date() }) {
  if (!memberId || !userId) return null;
  const user = await tx.user.findUnique({ where: { id: userId }, select: { isActive: true } });
  if (!user?.isActive) return null;
  const { day } = recognitionCalendar(at);
  const doneToday = await tx.task.findMany({ where: { assigneeId: memberId, status: 'REALIZADA', completedAt: { gte: new Date(`${day}T05:00:00.000Z`) } }, select: { id: true } });
  const reclosedToday = doneToday.length ? await tx.recognitionTaskState.count({ where: { taskId: { in: doneToday.map(item => item.id) }, firstCompletedAt: { not: null }, dayKey: { not: day } } }) : 0;
  const owned = await tx.recognitionTaskState.count({ where: { recipientId: userId, dayKey: day } });
  const sharedParts = await sharedPartsDoneToday(tx, memberId, day);
  const userDayCount = owned + reclosedToday + sharedParts;
  if (userDayCount !== 8) return null;
  return insertAward(tx, { kind: 'DAILY_EIGHT', recipientId: userId, taskId, at, evidence: { userDayCount, reclosedToday, sharedParts, completedDay: day } });
}

export async function finishTaskRecognition(tx, before, after, at = new Date()) {
  if (!before) return;
  const { task, state } = before;
  const userId = task.assignee?.isActive ? task.assignee.userId : null;
  const user = userId ? await tx.user.findUnique({ where: { id: userId }, select: { isActive: true } }) : null;
  const closing = after?.status === 'REALIZADA' && task.status !== 'REALIZADA';
  const first = closing && !state.firstCompletedAt;
  const sameOwner = closing && after.assigneeId === task.assigneeId && Boolean(user?.isActive);
  const eligible = first && sameOwner;
  // Record the first completion even without an eligible recipient: later assignment cannot invent a completion.
  if (first) {
    const { day, week } = recognitionCalendar(at);
    await tx.recognitionTaskState.update({ where: { taskId: task.id }, data: { firstCompletedAt: at, recipientId: eligible ? userId : null, dayKey: day, weekKey: week } });
  } else if (!state.originalDueDate && after?.dueDate) {
    await tx.recognitionTaskState.update({ where: { taskId: task.id }, data: { originalDueDate: after.dueDate } });
  }
  const { day, week } = recognitionCalendar(at);
  // Una tarea reabierta y vuelta a cerrar en un día distinto al de su primer cierre cuenta para «On fire» de ese día,
  // una vez por día (Rodny, 25 de noviembre de 2026: Melissa cerró nueve y cuatro eran piezas de producción que
  // volvieron con ajustes; la cuenta se quedó en cinco). Solo para «On fire»: lo demás sigue mirando el primer cierre.
  const reclosed = closing && !first && sameOwner && Boolean(state.dayKey) && state.dayKey !== day;
  if (!eligible && !reclosed) return;
  const doneToday = await tx.task.findMany({ where: { assigneeId: task.assigneeId, status: 'REALIZADA', completedAt: { gte: new Date(`${day}T05:00:00.000Z`) } }, select: { id: true } });
  const reclosedToday = await tx.recognitionTaskState.count({ where: { taskId: { in: [...new Set([...doneToday.map(item => item.id), ...(reclosed ? [task.id] : [])])] }, firstCompletedAt: { not: null }, dayKey: { not: day } } });
  const sharedParts = await sharedPartsDoneToday(tx, task.assigneeId, day);
  if (reclosed) {
    const userDayCount = reclosedToday + sharedParts + await tx.recognitionTaskState.count({ where: { recipientId: userId, dayKey: day } });
    if (userDayCount === 8) await insertAward(tx, { kind: 'DAILY_EIGHT', recipientId: userId, taskId: task.id, at, evidence: { userDayCount, reclosedToday, completedDay: day } });
    return;
  }
  // El equipo empieza a contar a las 8:00: antes de esa hora nadie compite por «Buen comienzo» (`dayStartCutoff`).
  const morning = dayStartCutoff(day);
  const [teamDayCount, userDayCount, userWeekCount] = await Promise.all([
    new Date(at) < morning ? 0 : tx.recognitionTaskState.count({ where: { dayKey: day, firstCompletedAt: { gte: morning } } }),
    tx.recognitionTaskState.count({ where: { recipientId: userId, dayKey: day } }).then(count => count + reclosedToday + sharedParts),
    tx.recognitionTaskState.count({ where: { recipientId: userId, weekKey: week } }),
  ]);
  const originalDue = recognitionDueDay(state.originalDueDate);
  const currentDue = recognitionDueDay(after.dueDate);
  const early = Boolean(originalDue && currentDue && day < originalDue && day < currentDue);
  for (const kind of taskAwardKinds({ teamDayCount, userDayCount, userWeekCount, early })) {
    await insertAward(tx, { kind, recipientId: userId, taskId: task.id, at,
      evidence: { teamDayCount, userDayCount, userWeekCount, reclosedToday, originalDue, completedDay: day } });
  }
}

// «Parrilla terminada»: una por parrilla (la clave es la parrilla), sin importar quién movió la última pieza.
export async function recordPlanFinished(tx, plan, at = new Date()) {
  if (!plan || plan.deletedAt || !planCountsForFinished(plan) || !planIsFinished(plan.contentItems)) return null;
  if (!plan.owner?.isActive || !plan.owner.userId) return null;
  const user = await tx.user.findUnique({ where: { id: plan.owner.userId }, select: { isActive: true } });
  if (!user?.isActive) return null;
  return insertAward(tx, { kind: 'PLAN_FINISHED', recipientId: plan.owner.userId, planId: plan.id, at,
    evidence: { itemIds: plan.contentItems.map(item => item.id), ownerId: plan.owner.id, month: plan.month, year: plan.year } });
}
// Repaso de todas las parrillas que cuentan: entrega las ya terminadas (las de noviembre que estaban listas el día en
// que nació el logro) y las que se terminan por un camino que no pasa por `recordPlanRecognition`, como las hojas de MIO.
export async function grantFinishedPlans(db, at = new Date()) {
  const plans = await db.contentPlan.findMany({ where: { deletedAt: null, ownerId: { not: null },
    OR: [{ year: { gt: PLAN_FINISHED_FROM.year } }, { year: PLAN_FINISHED_FROM.year, month: { gte: PLAN_FINISHED_FROM.month } }] },
    include: { owner: { select: identitySelect }, contentItems: { where: { deletedAt: null }, select: { id: true, status: true } } } });
  const done = new Set((await db.recognitionAward.findMany({ where: { kind: { startsWith: 'PLAN_FINISHED' }, planId: { in: plans.map(plan => plan.id) } }, select: { planId: true } })).map(award => award.planId));
  const granted = [];
  for (const plan of plans) {
    if (done.has(plan.id) || !planIsFinished(plan.contentItems)) continue;
    const id = await recognitionTransaction(db, tx => recordPlanFinished(tx, plan, at));
    if (id) granted.push({ id, planId: plan.id, month: plan.month, year: plan.year, ownerId: plan.ownerId, recipientId: plan.owner?.userId });
  }
  return granted;
}
export async function recordPlanRecognition(tx, planId, at = new Date(), { allowAward = true } = {}) {
  const plan = await tx.contentPlan.findUnique({ where: { id: planId }, include: { owner: { select: identitySelect }, contentItems: { where: { deletedAt: null }, select: { id: true, status: true } } } });
  if (!plan || plan.deletedAt) return;
  await recordPlanFinished(tx, plan, at);
  const state = await tx.recognitionPlanState.upsert({ where: { planId }, create: { planId }, update: {} });
  const approvedIds = plan.contentItems.filter(item => item.status === 'APROBADO'
    || (state.approvedIds.includes(item.id) && ['EN_PRODUCCION', 'REALIZADO', 'PROGRAMADO', 'PUBLICADO'].includes(item.status))).map(item => item.id);
  await tx.recognitionPlanState.update({ where: { planId }, data: { approvedIds } });
  if (!allowAward || state.awarded || !plan.owner?.isActive || !plan.owner.userId || !planIsApproved(plan.contentItems, approvedIds)) return;
  const user = await tx.user.findUnique({ where: { id: plan.owner.userId }, select: { isActive: true } });
  if (!user?.isActive) return;
  await insertAward(tx, { kind: 'PLAN_APPROVED', recipientId: plan.owner.userId, planId, at, evidence: { itemIds: approvedIds, ownerId: plan.owner.id } });
  await tx.recognitionPlanState.update({ where: { planId }, data: { awarded: true } });
}

const serialize = award => ({ id: award.id, kind: award.kind, taskId: award.taskId, planId: award.planId,
  recipient: { id: award.recipient.id, name: award.recipient.name }, occurredAt: award.occurredAt,
  description: recognitionMessages[award.kind], personalMessage: recognitionMessages[award.kind] });
export async function attachTaskRecognitions(db, tasks) {
  if (!tasks.length) return tasks;
  const awards = await db.recognitionAward.findMany({ where: { taskId: { in: tasks.map(task => task.id) }, recipient: { isActive: true }, NOT: { kind: { endsWith: '_RETIRADO' } } }, include: { recipient: { select: { id: true, name: true } } }, orderBy: { occurredAt: 'asc' } });
  const byTask = new Map();
  for (const award of awards) { if (!byTask.has(award.taskId)) byTask.set(award.taskId, []); byTask.get(award.taskId).push(award); }
  // «Al día» es de la persona y de su jornada, no de una tarea, así que no salía en «Logros hoy» aunque «On fire» y
  // «Buen comienzo» sí (Rodny, 23 de noviembre de 2026: «a Rodny sí le sale ahí»). Se muestra en la última tarea que la
  // persona cerró ese día; es solo presentación: la fila guardada sigue sin tarea.
  const lastOfDay = new Map();
  for (const task of tasks) {
    if (!task.assignee?.userId || !task.completedAt) continue;
    const key = `${task.assignee.userId}:${recognitionCalendar(task.completedAt).day}`;
    const current = lastOfDay.get(key);
    if (!current || new Date(task.completedAt) > new Date(current.completedAt)) lastOfDay.set(key, task);
  }
  if (lastOfDay.size) {
    const personal = await db.recognitionAward.findMany({ where: { kind: 'CAUGHT_UP', taskId: null, planId: null,
      recipientId: { in: [...new Set([...lastOfDay.values()].map(task => task.assignee.userId))] },
      dayKey: { in: [...new Set([...lastOfDay.keys()].map(key => key.slice(key.lastIndexOf(':') + 1)))] },
      recipient: { isActive: true } }, include: { recipient: { select: { id: true, name: true } } } });
    for (const award of personal) {
      const task = lastOfDay.get(`${award.recipientId}:${award.dayKey}`);
      if (!task) continue;
      if (!byTask.has(task.id)) byTask.set(task.id, []);
      byTask.get(task.id).push({ ...award, taskId: task.id });
    }
  }
  return tasks.map(task => ({ ...task, recognitions: (byTask.get(task.id) || []).filter(award => award.recipientId === task.assignee?.userId).map(serialize) }));
}

async function activeRecipient(tx, userId) {
  const user = await tx.user.findUnique({ where: { id: userId } });
  if (!user?.isActive) throw failure('Usuario no disponible.', 401);
  return user;
}
// «Al día» (y cualquier insignia del día o de la semana) no cuelga de una tarea ni de una parrilla: es de la persona.
// Antes caía en la rama de parrillas con `id: null`, Prisma lanzaba y la celebración nunca salía (18 de noviembre de 2026).
export async function validRecipientResource(tx, award, userId) {
  if (award.taskId) return tx.task.findFirst({ where: { id: award.taskId, status: 'REALIZADA', assignee: { userId, isActive: true } } });
  if (award.planId) return tx.contentPlan.findFirst({ where: { id: award.planId, deletedAt: null, owner: { userId, isActive: true } } });
  return award.recipientId === userId;
}
export async function claimRecognition(db, userId, at = new Date()) {
  return recognitionTransaction(db, async tx => {
    const user = await activeRecipient(tx, userId);
    const recent = await tx.recognitionAward.findFirst({ where: { recipientId: userId, seenAt: { gt: new Date(at.getTime() - 30000) } } });
    if (recent) return null;
    const inFlight = await tx.recognitionAward.findFirst({ where: { recipientId: userId, seenAt: null, leaseUntil: { gt: at } } });
    if (inFlight) return null;
    const kinds = [];
    if (hasModulePermission(user, 'gestion')) kinds.push('FIRST_TASK', 'EARLY_DELIVERY', 'DAILY_EIGHT', 'CAUGHT_UP', 'WEEKLY_FIFTY');
    if (hasModulePermission(user, 'parrillas')) kinds.push('PLAN_APPROVED', 'PLAN_FINISHED');
    const candidates = await tx.recognitionAward.findMany({ where: { recipientId: userId, kind: { in: kinds }, seenAt: null, occurredAt: { gte: new Date(at.getTime() - 86400000), lte: at } }, include: { recipient: { select: { id: true, name: true } } }, orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }], take: 20 });
    for (const award of candidates) {
      const valid = await validRecipientResource(tx, award, userId);
      if (!valid) { await tx.recognitionAward.update({ where: { id: award.id }, data: { seenAt: at } }); continue; }
      const leaseToken = randomUUID();
      await tx.recognitionAward.update({ where: { id: award.id }, data: { leaseToken, leaseUntil: new Date(at.getTime() + 60000) } });
      // La segunda entrega anticipada del día vale menos (`recognitionPointsById`): el aviso dice los puntos de verdad.
      const sameDay = award.kind === 'EARLY_DELIVERY'
        ? await tx.recognitionAward.findMany({ where: { recipientId: userId, kind: 'EARLY_DELIVERY', dayKey: award.dayKey }, select: { id: true, kind: true, recipientId: true, occurredAt: true } })
        : [award];
      return { ...serialize(award), points: recognitionPointsById(sameDay).get(award.id), leaseToken };
    }
    return null;
  });
}
export async function acknowledgeRecognition(db, userId, id, leaseToken, at = new Date()) {
  return recognitionTransaction(db, async tx => {
    const user = await activeRecipient(tx, userId);
    const award = await tx.recognitionAward.findFirst({ where: { id, recipientId: userId } });
    if (!award) throw failure('Reconocimiento no encontrado.', 404);
    if (!hasModulePermission(user, award.planId ? 'parrillas' : 'gestion')) throw failure('Acceso denegado.', 403);
    if (award.leaseToken !== leaseToken || (!award.seenAt && (!award.leaseUntil || award.leaseUntil < at))) throw failure('La reserva del aviso expiró.', 409);
    if (!award.seenAt && !(await validRecipientResource(tx, award, userId))) throw failure('La tarea o parrilla cambió antes de mostrar el reconocimiento.', 409);
    if (!award.seenAt) await tx.recognitionAward.update({ where: { id }, data: { seenAt: at, leaseUntil: null } });
    return { success: true };
  });
}
