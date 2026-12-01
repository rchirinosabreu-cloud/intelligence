/**
 * Operación de clientes (2 de octubre de 2026). Rodny: «lo que dice la plataforma es lo que se refleja en
 * la operación». El avance de cada mes se calcula con las parrillas, sus piezas, la programación en Meta y
 * las tareas; nada de eso se escribe a mano. Lo único que este servicio guarda es lo que la plataforma no
 * puede saber sola: la ficha operativa, el contrato y que el informe de un mes se entregó.
 */
import { installedClientOperator } from '../config/clientOperator.js';
import { syncClientPlanOwners } from './planOwnerService.js';
import { Prisma } from '@prisma/client';
import prisma from '../lib/prisma.js';
import { agencyCalendarDay } from '../lib/agencyCalendar.js';
import { CONTRACT_ORDER, orderedContracts, contractAt, selectedContract } from '../lib/clientContractSelection.js';
import {
  cycleForDate, cycleOf, nextCycle, previousCycle, summarizeCycle, evaluateClientOperation, isMeasured,
  normalizeOperationProfile, contractQuota, MONTH_NAMES,
} from '../lib/clientOperations.js';
import { CLOSE_NOTE_MAX, canConfirmClose, closeSnapshot, reportProblem } from '../lib/monthlyClose.js';
import { authorizationProblem } from '../lib/unbackedWork.js';
import { asOperationPiece } from '../lib/externalPlan.js';
import { productionDayState, summarizeProductionDays } from '../lib/productionDays.js';
import { suspensionCandidate } from '../lib/clientSuspension.js';
import { userHasArea } from './teamAreaService.js';
import { openSuspension } from './clientSuspensionGate.js';
import { clientSuspensionService, createClientSuspensionService } from './clientSuspensionService.js';
import { OPEN_CLIENT_RECEIVABLES, RECEIVABLE_FIELDS, readCollectionSettings } from './collectionState.js';
import { canDecideContractContinuity, continuityActorSelect, setContractContinuity } from './contractContinuityService.js';
import { clientOperationPlanPath } from '../lib/clientOperationAlerts.js';
import { normalizeContractAdBudgets } from '../lib/adBudgetApproval.js';
import { adBudgetService } from './adBudgetService.js';
import { auditCuts } from '../lib/cutAudit.js';

const httpError = (status, message, extra = {}) => Object.assign(new Error(message), { status, ...extra });

const OPEN_TASK_STATUSES = ['PENDIENTE', 'EN_CURSO', 'DEVUELTA'];
const ACTIVE_PUBLICATION = new Set(['SCHEDULED', 'PUBLISHING', 'PUBLISHED']);
const HISTORY_MONTHS = 3;
const PERSON = { select: { id: true, name: true, avatarUrl: true } };
// `userId` e `isActive` no salen hacia el navegador (`teamPerson` no los copia): son para saber a quién avisar.
const TEAM_PERSON = { select: { id: true, name: true, avatarUrl: true, role: true, highlightedAction: true, userId: true, isActive: true } };
const OBSERVATION_MAX = 2000;
const OBSERVATIONS_SHOWN = 100;
const contractForMonth = (contracts, year, month) => contracts.find((row) => {
  const cycle = cycleOf(year, month, row.cutDay);
  if (row.startDate > cycle.end || (row.endDate && row.endDate < cycle.start)) return false;
  const atStart = contractAt(contracts, cycle.start);
  return !atStart || (atStart.endDate && atStart.endDate < cycle.start) || atStart.id === row.id;
}) || null;

// Ventana de meses que se leen: la parrilla en curso, la anterior y el historial. Con día de corte la
// parrilla en curso puede ser la del mes pasado, así que se lee un mes más.
function monthWindow(todayKey) {
  const [year, month] = todayKey.split('-').map(Number);
  // Desde el mes siguiente: una parrilla ya armada para el próximo mes también es trabajo en curso.
  return Array.from({ length: HISTORY_MONTHS + 3 }, (_, offset) => {
    const index = year * 12 + (month - 1) + 1 - offset;
    return { year: Math.floor(index / 12), month: (index % 12) + 1 };
  });
}

const clientSelect = (window) => ({
  id: true, name: true, slug: true, logoUrl: true, isArchived: true,
  description: true, instagramUrl: true, agency: true, complexity: true,
  responsible: TEAM_PERSON, projectManager: TEAM_PERSON,
  // Las observaciones del cliente (lo que el Excel guardaba en «Comentario» y «OBSERVACIONES»).
  observations: { orderBy: { createdAt: 'desc' }, take: OBSERVATIONS_SHOWN, select: { id: true, text: true, source: true, sourceLabel: true, authorId: true, createdAt: true } },
  contracts: { orderBy: CONTRACT_ORDER },
  monthlyReports: { where: { OR: window } },
  monthlyCloses: { where: { OR: window } },
  workAuthorizations: { orderBy: { createdAt: 'desc' }, take: 1 },
  externalPlanUrl: true,
  externalPlanSnapshots: { where: { OR: window } },
  contentPlans: {
    where: { deletedAt: null, OR: window },
    select: {
      id: true, year: true, month: true,
      contentItems: {
        where: { deletedAt: null },
        select: {
          id: true, status: true, publishDate: true, format: true, objective: true, copyText: true, captionText: true,
          _count: { select: { finalAssets: true } }, publications: { select: { status: true } }, manualPublish: true,
        },
      },
    },
  },
  // Jornadas de producción ligadas al cliente (10 de noviembre de 2026): las más recientes bastan para el ciclo y el anterior.
  productionDays: {
    orderBy: { date: 'desc' }, take: 40,
    select: { id: true, eventId: true, taskId: true, date: true, title: true, evidenceUrl: true, evidenceNote: true, evidenceAt: true, evidenceByName: true, event: { select: { memberIds: true } }, task: { select: { _count: { select: { deliverables: true } } } } },
  },
  nativeTasks: {
    where: { status: { in: OPEN_TASK_STATUSES } },
    orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, title: true, dueDate: true, status: true, assignee: PERSON },
  },
});

const dayKey = (value) => (value ? new Date(value).toISOString().slice(0, 10) : null);
const person = (member) => (member ? { id: member.id, name: member.name, avatarUrl: member.avatarUrl ?? null } : null);
// PM y CM llevan además su cargo y su «acción destacada», que la pestaña Equipo muestra.
const teamPerson = (member) => (member ? { ...person(member), role: member.role ?? null, highlightedAction: member.highlightedAction ?? null } : null);
const publicObservation = (row, names) => ({
  id: row.id, text: row.text, date: agencyCalendarDay(row.createdAt), by: names.get(row.authorId) || null,
  source: row.source, label: row.sourceLabel ?? null, authorId: row.authorId ?? null,
});

function publicContract(row) {
  if (!row) return null;
  return {
    id: row.id, serviceType: row.serviceType, status: row.status, startDate: row.startDate, endDate: row.endDate ?? null,
    standBySince: row.standBySince ?? null, cutDay: row.cutDay ?? 1, deliverables: Array.isArray(row.deliverables) ? row.deliverables : [],
    storiesPerWeek: row.storiesPerWeek ?? 0, productionDays: row.productionDays ?? 0, monthlyReport: Boolean(row.monthlyReport), notes: row.notes ?? null,
    scopeDetails: row.scopeDetails ?? null,
    adBudgets: Array.isArray(row.adBudgets) ? row.adBudgets : [],
    updatedAt: row.updatedAt ?? null,
    renewalDecision: row.renewalDecision || 'PENDIENTE', renewalDecisionAt: row.renewalDecisionAt ?? null,
    renewalDecisionByName: row.renewalDecisionByName ?? null, renewalDecisionNote: row.renewalDecisionNote ?? null,
  };
}

// La pieza tal como la leen las reglas: la fecha va por el día guardado (mediodía UTC), nunca por la hora local.
function pieceFacts(planId, item) {
  return {
    id: item.id, planId, status: item.status, date: dayKey(item.publishDate), format: item.format, title: item.objective,
    copyText: item.copyText, captionText: item.captionText,
    hasFinalAsset: (item._count?.finalAssets || 0) > 0,
    hasActivePublication: (item.publications || []).some((p) => ACTIVE_PUBLICATION.has(p.status)),
    // Marcada a mano con «Ya se publicó»: se puede deshacer mientras siga publicada.
    markedByHand: item.status === 'PUBLICADO' && Boolean(item.manualPublish?.previousStatus),
  };
}

function cycleSummary(client, cycle, contract, today, reporters) {
  let items = client.contentPlans
    .filter((plan) => plan.year === cycle.year && plan.month === cycle.month)
    .flatMap((plan) => plan.contentItems.map((item) => pieceFacts(plan.id, item)));
  // La hoja de MIO (29 de octubre de 2026), contada con las mismas reglas. Con hoja vinculada y pestaña del mes, la hoja
  // manda aunque haya una parrilla en la plataforma: las que se crearon a mano para Verona y Casa Bella se quedaron
  // congeladas mientras el equipo seguía en la hoja (Rodny: «deja solamente las que están alimentándose del excel»).
  // Después, Rodny: «quedémonos solamente con las hojas … no parrillas nativas»: con hoja vinculada no cuenta ninguna.
  const sheet = (client.externalPlanSnapshots || []).find((row) => row.year === cycle.year && row.month === cycle.month);
  if (client.externalPlanUrl) items = [];
  const external = sheet && (client.externalPlanUrl || !items.length) ? sheet : null;
  if (external) items = (Array.isArray(external.pieces) ? external.pieces : []).map(asOperationPiece);
  const summary = summarizeCycle(cycle, items, { quota: contractQuota(contract), today });
  summary.contractId = contract.id;
  summary.monthlyReport = Boolean(contract.monthlyReport);
  if (external) summary.source = { kind: installedClientOperator() ? 'HOJA_GOOGLE' : 'HOJA_MIO', tab: external.tabName || null, readAt: external.okAt ? agencyCalendarDay(external.okAt) : null, problem: external.problem || null };
  const report = client.monthlyReports.find((r) => r.year === cycle.year && r.month === cycle.month);
  // Solo «enviado» es entregado: `deliveredAt` sigue diciendo cuándo se envió, como antes de los estados.
  const sent = report && (report.status || 'ENVIADO') === 'ENVIADO';
  summary.report = report ? {
    status: report.status || 'ENVIADO',
    deliveredAt: sent ? dayKey(report.deliveredAt) : null,
    by: reporters.get(sent ? report.deliveredById : (report.updatedById || report.deliveredById)) || null,
    link: report.link ?? null,
    note: report.note ?? null,
    updatedAt: report.updatedAt ? agencyCalendarDay(report.updatedAt) : dayKey(report.deliveredAt),
  } : null;
  summary.close = closeOf(client, cycle, reporters);
  return summary;
}

function closeOf(client, cycle, reporters) {
  const close = (client.monthlyCloses || []).find((row) => row.year === cycle.year && row.month === cycle.month);
  return close ? { closedAt: agencyCalendarDay(close.closedAt), by: reporters.get(close.closedById) || null, note: close.note ?? null, snapshot: close.snapshot || null } : null;
}

// Un cliente de servicios, sin cupo de piezas, también cierra su mes (Rodny, 1 de diciembre de 2026, con Mio Agencia:
// «confirmar cierre no hace nada y ¿cómo se confirma el cierre? No hay nada al respecto»). El aviso del cierre sale para
// todo contrato activo; estos son los mismos dos meses que mira ese aviso, recortados al contrato.
function serviceCloses(client, contract, today, reporters) {
  if (!contract || contract.status !== 'ACTIVO' || contract.startDate > today) return [];
  const current = cycleForDate(today, contract.cutDay || 1);
  return [previousCycle(current, contract.cutDay || 1), current]
    .filter((cycle) => cycle.end >= contract.startDate && (!contract.endDate || cycle.start <= contract.endDate))
    .map((cycle) => ({ ...cycle, end: contract.endDate && contract.endDate < cycle.end ? contract.endDate : cycle.end, services: true, quota: 0, close: closeOf(client, cycle, reporters) }));
}

// Las parrillas con piezas del mes en curso o del siguiente (mes calendario), y las tareas abiertas.
function currentWork(client, today) {
  const [year, month] = today.split('-').map(Number);
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  const plans = (client.contentPlans || [])
    .filter((plan) => (plan.year === year && plan.month === month) || (plan.year === next.year && plan.month === next.month))
    .filter((plan) => (plan.contentItems || []).length > 0)
    .sort((a, b) => a.year - b.year || a.month - b.month)
    .map((plan) => MONTH_NAMES[plan.month - 1].toLowerCase());
  return { openTasks: (client.nativeTasks || []).length, plans: [...new Set(plans)] };
}

// Lo leído de la hoja de MIO para el mes en curso y el siguiente: cuántas piezas y en qué etapa.
function externalPlanMonths(client, today) {
  if (!client.externalPlanUrl) return null;
  const [year, month] = today.split('-').map(Number);
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  return [{ year, month }, next].map(({ year: y, month: m }) => {
    const row = (client.externalPlanSnapshots || []).find((item) => item.year === y && item.month === m);
    return {
      year: y, month: m, label: MONTH_NAMES[m - 1],
      tab: row?.tabName ?? null,
      summary: row?.summary && typeof row.summary === 'object' ? row.summary : null,
      problem: row?.problem ?? null,
      readAt: row?.okAt ? agencyCalendarDay(row.okAt) : null,
    };
  });
}

/**
 * Las jornadas de producción del ciclo en curso frente a las contratadas, y las que ya pasaron sin evidencia en
 * este ciclo o el anterior (10 de noviembre de 2026). Con servicios, sin cupo de piezas, el ciclo es el mes.
 */
function productionOf(client, contract, today) {
  const days = (client.productionDays || []).map((row) => ({
    id: row.id, eventId: row.eventId ?? null, taskId: row.taskId ?? null, date: row.date, title: row.title,
    hasDeliverables: (row.task?._count?.deliverables || 0) > 0,
    evidenceUrl: row.evidenceUrl ?? null, evidenceNote: row.evidenceNote ?? null,
    evidenceAt: row.evidenceAt ? agencyCalendarDay(row.evidenceAt) : null, evidenceBy: row.evidenceByName ?? null,
    memberIds: row.event?.memberIds || [],
  }));
  const contracted = Number(contract?.productionDays) || 0;
  if (!days.length && !contracted) return null;
  const cycle = cycleForDate(today, contract?.cutDay || 1);
  const since = previousCycle(cycle, contract?.cutDay || 1).start;
  const summary = summarizeProductionDays(days, cycle, { contracted, today });
  return {
    label: cycle.label, start: cycle.start, end: cycle.end,
    contracted: summary.contracted, scheduled: summary.scheduled, done: summary.done, items: summary.items,
    missingEvidence: days
      .filter((day) => day.date >= since && productionDayState(day, today) === 'SIN_EVIDENCIA')
      .map((day) => ({ id: day.id, eventId: day.eventId, date: day.date, title: day.title })),
  };
}

const publicAuthorization = (row) => (row ? {
  until: row.until, reason: row.reason, byName: row.authorizedByName ?? null, at: row.createdAt ? agencyCalendarDay(row.createdAt) : null,
} : null);

function buildOperation(client, { today, reporters, detail }) {
  const observations = (client.observations || []).map((row) => publicObservation(row, reporters));
  const contracts = orderedContracts(client.contracts);
  const contract = publicContract(selectedContract(contracts, today));
  const base = {
    id: client.id, name: client.name, slug: client.slug, logoUrl: client.logoUrl ?? null,
    description: client.description ?? null, instagramUrl: client.instagramUrl ?? null,
    agency: installedClientOperator() ?? client.agency ?? null, complexity: client.complexity ?? null,
    projectManager: teamPerson(client.projectManager), communityManager: teamPerson(client.responsible),
    contract,
    openTasks: (client.nativeTasks || []).map((task) => {
      const due = dayKey(task.dueDate);
      return { id: task.id, title: task.title, dueDate: due, overdue: Boolean(due && due < today), assignee: person(task.assignee) };
    }),
    cycles: {},
    history: [],
    // Lo que se está trabajando, con o sin contrato: tareas abiertas y parrillas del mes en curso o del siguiente.
    work: currentWork(client, today),
    workAuthorization: publicAuthorization(client.workAuthorizations?.[0]),
    // La hoja de MIO y lo último leído de ella, mes a mes (29 de octubre de 2026).
    externalPlanUrl: client.externalPlanUrl ?? null,
    externalPlan: externalPlanMonths(client, today),
    production: productionOf(client, contract, today),
    observations,
    latestObservation: observations[0] ? { text: observations[0].text, date: observations[0].date, by: observations[0].by } : null,
  };
  if (isMeasured(base) && contract.startDate <= today) {
    const startedContracts = contracts.filter((row) => row.startDate <= today);
    const currentCycle = cycleForDate(today, contract.cutDay);
    let cursor = currentCycle;
    const past = [];
    for (let i = 0; i < HISTORY_MONTHS; i += 1) {
      cursor = previousCycle(cursor, contract.cutDay);
      const historical = publicContract(contractForMonth(startedContracts, cursor.year, cursor.month));
      if (!historical) continue;
      if (!isMeasured({ contract: historical })) continue;
      // Cada mes conserva cupo, informe y corte de su contrato. La parrilla mantiene su identidad año/mes.
      // Si un cambio de corte produce dos ciclos en el mismo mes, se conserva el criterio previo del más reciente:
      // no hay vínculo contrato-parrilla para repartir ese mes y no se inventa un prorrateo.
      past.push(cycleSummary(client, cycleOf(cursor.year, cursor.month, historical.cutDay), historical, today, reporters));
    }
    const current = cycleSummary(client, currentCycle, contract, today, reporters);
    // El mes siguiente también se mira (reunión del 10 de noviembre de 2026: «tiene que salir una barra de mes
    // vigente y el mes futuro»): en noviembre ya se trabaja diciembre. Solo si el contrato llega hasta allá.
    const upcoming = nextCycle(currentCycle, contract.cutDay);
    const next = !contract.endDate || contract.endDate >= upcoming.start
      ? (({ pieces: _pieces, ...summary }) => summary)(cycleSummary(client, upcoming, contract, today, reporters))
      : null;
    base.cycles = { current, previous: past[0] || null, next };
    base.history = past.map(({ pieces: _pieces, ...month }) => month);
    if (!detail) {
      delete base.cycles.current.pieces;
      if (base.cycles.previous) base.cycles.previous = base.history[0];
    }
  }
  if (!isMeasured(base)) base.serviceCloses = serviceCloses(client, contract, today, reporters);
  if (!detail) { delete base.history; delete base.observations; if (base.production) delete base.production.items; }
  base.evaluation = evaluateClientOperation(base, { today });
  return base;
}

// «Ya se publicó» pasa por el mismo camino que el selector de estado de la parrilla, con todo lo que este
// hace después (cerrar la parrilla cuando todo salió); nunca por una escritura paralela.
const updateItemThroughContent = async (id, data) => (await import('./contentService.js')).updateContentItem(id, data);
const readThroughExternalPlan = async (...args) => (await import('./externalPlanService.js')).refreshClientExternalPlan(...args);
const cancelThroughPublishing = async (args) => (await import('./socialPublishingService.js')).cancelItemPublications(args);

export const createClientOperationsService = ({
  db = prisma,
  now = () => new Date(),
  updateItem = updateItemThroughContent,
  cancelItemPublications = cancelThroughPublishing,
  readExternalPlans = readThroughExternalPlan,
  // Atado a la misma base que el resto del servicio: con un doble en las pruebas, la suspensión también es del doble.
  suspensions = db === prisma ? clientSuspensionService : createClientSuspensionService({ db }),
} = {}) => {
  const todayKey = () => agencyCalendarDay(now());

  const reporterNames = async (clients) => {
    const ids = [...new Set([
      ...clients.flatMap((c) => c.monthlyReports || []).flatMap((r) => [r.deliveredById, r.updatedById]),
      ...clients.flatMap((c) => c.monthlyCloses || []).map((r) => r.closedById),
      ...clients.flatMap((c) => c.observations || []).map((o) => o.authorId),
    ].filter(Boolean))];
    if (!ids.length) return new Map();
    const users = await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    return new Map(users.map((u) => [u.id, u.name]));
  };

  const listOperations = async () => {
    const today = todayKey();
    const clients = await db.client.findMany({ where: { isArchived: false }, orderBy: { name: 'asc' }, select: clientSelect(monthWindow(today)) });
    const reporters = await reporterNames(clients);
    return clients.map((client) => buildOperation(client, { today, reporters, detail: false }));
  };

  /**
   * Las cuentas con piezas que pasaron su fecha y siguen sin publicar, para los avisos de la banda
   * (Rodny, 30 de octubre de 2026). Se lee con las mismas reglas de la pantalla —incluidas las hojas de
   * MIO— para que el aviso y el semáforo nunca digan cosas distintas. `clientId` acota a una sola cuenta,
   * que es lo que la banda comprueba antes de volver a mostrar un aviso. `includeClean` devuelve también las
   * cuentas medidas sin piezas atrasadas (`overdue: 0`): la liga necesita saber quién lleva cuentas, no solo quién debe.
   */
  const listOverduePlans = async ({ clientId = null, includeClean = false } = {}) => {
    const today = todayKey();
    const where = { isArchived: false, ...(clientId ? { id: String(clientId) } : {}) };
    const clients = await db.client.findMany({ where, orderBy: { name: 'asc' }, select: clientSelect(monthWindow(today)) });
    const rows = [];
    for (const client of clients) {
      const contract = publicContract(selectedContract(orderedContracts(client.contracts), today));
      if (!contract || contract.status !== 'ACTIVO') continue;
      if (contract.startDate > today) continue;
      if (!isMeasured({ contract })) continue;
      const cycle = cycleForDate(today, contract.cutDay);
      const summary = cycleSummary(client, cycle, contract, today, new Map());
      if (!summary.overdueItems && !includeClean) continue;
      const member = (person) => (person?.userId && person.isActive !== false ? { userId: person.userId, name: person.name } : null);
      rows.push({
        clientId: client.id, clientName: client.name, slug: client.slug, cycle,
        overdue: summary.overdueItems,
        planUrl: clientOperationPlanPath(client, { ...cycle, ...summary }),
        communityManager: member(client.responsible),
        projectManager: member(client.projectManager),
      });
    }
    return rows;
  };

  /** Lo que sustenta hoy una suspensión: las cuentas vencidas que pasan de dos meses y quince días. */
  const readSuspensionCandidate = async (clientId, today) => {
    if (typeof db.accountsReceivable?.findMany !== 'function') return null;
    const receivables = await db.accountsReceivable.findMany({ where: { clientId, ...OPEN_CLIENT_RECEIVABLES }, select: RECEIVABLE_FIELDS });
    return suspensionCandidate({ receivables, today, settings: await readCollectionSettings(db) });
  };

  // Autorizar trabajo sin propuesta aprobada es de Dirección o Administrativa y contable (29 de octubre de 2026).
  const canAuthorizeWork = async (userId) => {
    if (!userId) return false;
    for (const area of ['DIRECCION', 'ADMINISTRATIVA']) if (await userHasArea(db, userId, area)) return true;
    return false;
  };

  const getOperation = async (slug, { viewerUserId = null } = {}) => {
    const today = todayKey();
    const client = await db.client.findFirst({ where: { slug: String(slug || '') }, select: clientSelect(monthWindow(today)) });
    if (!client) throw httpError(404, 'No encontramos ese cliente.');
    const reporters = await reporterNames([client]);
    const operation = buildOperation(client, { today, reporters, detail: true });
    operation.canDecideContinuity = viewerUserId ? canDecideContractContinuity(
      await db.user.findUnique({ where: { id: viewerUserId }, select: continuityActorSelect }), client) : false;
    if (viewerUserId) operation.canAuthorizeWork = await canAuthorizeWork(viewerUserId);
    // La suspensión por cartera la ve todo el equipo que entra aquí: necesita saber que ese mes está congelado. Las
    // cifras de la deuda, no: solo quien puede decidirla (28 de octubre de 2026, «sin revelar los valores económicos»).
    operation.suspension = await openSuspension(db, client.id);
    operation.canSuspend = viewerUserId ? await suspensions.canSuspend(viewerUserId) : false;
    if (operation.canSuspend) operation.suspensionCandidate = await readSuspensionCandidate(client.id, today);
    return operation;
  };

  /**
   * Autoriza seguir trabajando sin propuesta aprobada hasta una fecha, con motivo. Queda quién y cuándo; una
   * autorización nueva no borra las anteriores.
   */
  const authorizeWork = async ({ clientId, until, reason, actorUserId }) => {
    if (!(await canAuthorizeWork(actorUserId))) throw httpError(403, 'Autorizar trabajo sin propuesta aprobada es de Dirección o Administración.');
    const problem = authorizationProblem({ until, reason }, todayKey());
    if (problem) throw httpError(422, problem);
    const client = await db.client.findFirst({ where: { id: String(clientId || '') }, select: { id: true, slug: true } });
    if (!client) throw httpError(404, 'No encontramos ese cliente.');
    const actor = await db.user.findUnique({ where: { id: actorUserId }, select: { name: true } }).catch(() => null);
    await db.clientWorkAuthorization.create({
      data: { clientId: client.id, until: String(until).trim(), reason: String(reason).trim(), authorizedById: actorUserId, authorizedByName: actor?.name || null },
    });
    return getOperation(client.slug, { viewerUserId: actorUserId });
  };

  /**
   * Suspende o levanta la suspensión por cartera y devuelve la operación actualizada, como autorizar trabajo. Los
   * permisos, el motivo y quién lo autorizó los comprueba el servicio de suspensiones.
   */
  const suspendClient = async ({ clientId, authorizedBy, reason, actorUserId }) => {
    await suspensions.suspendClient({ clientId, authorizedBy, reason, actorUserId, now: now() });
    const client = await db.client.findFirst({ where: { id: String(clientId || '') }, select: { slug: true } });
    return getOperation(client.slug, { viewerUserId: actorUserId });
  };

  const liftSuspension = async ({ clientId, reason, actorUserId }) => {
    await suspensions.liftSuspension({ clientId, reason, actorUserId, now: now() });
    const client = await db.client.findFirst({ where: { id: String(clientId || '') }, select: { slug: true } });
    return getOperation(client.slug, { viewerUserId: actorUserId });
  };

  const saveProfile = async ({ clientId, input = {}, actorUserId }) => {
    const operator = installedClientOperator();
    const check = normalizeOperationProfile(operator ? { ...input, agency: null } : input);
    if (!check.valid) throw httpError(422, 'Revisa los campos marcados.', { code: 'CLIENT_OPERATION_INVALID', errors: check.errors });
    const profile = check.value;
    // La pauta aprobada por el cliente (13 de noviembre de 2026): omitirla conserva la guardada; una lista la reemplaza y
    // llega a sus pautas en Pautas. Un formulario antiguo no la toca.
    let approvals = null;
    if (input.contract && Object.hasOwn(input.contract, 'adBudgets')) {
      const checked = normalizeContractAdBudgets(input.contract.adBudgets);
      if (!checked.valid) throw httpError(422, 'Revisa los campos marcados.', { code: 'CLIENT_OPERATION_INVALID', errors: checked.errors });
      approvals = checked.value;
    }

    const today = todayKey();
    const contractSelection = { orderBy: CONTRACT_ORDER, select: { id: true, startDate: true, endDate: true, createdAt: true, renewalDecision: true } };
    const client = await db.client.findFirst({ where: { id: String(clientId || '') }, select: { id: true, slug: true, projectManagerId: true, responsibleId: true, contracts: contractSelection } });
    if (!client) throw httpError(404, 'No encontramos ese cliente.');

    // Corregir el alcance no reasigna a los responsables existentes. Una asignación nueva sí exige
    // una persona activa; omitir el campo conserva la asignación y null explícito la retira.
    const assignments = [
      { field: 'projectManagerId', id: profile.projectManagerId, current: client.projectManagerId },
      { field: 'communityManagerId', id: profile.communityManagerId, current: client.responsibleId },
    ].filter(({ field, id, current }) => Object.hasOwn(input, field) && id && id !== current);
    const people = assignments.map(({ id }) => id);
    if (people.length) {
      const active = new Set((await db.teamMember.findMany({ where: { id: { in: people }, isActive: true }, select: { id: true } })).map((m) => m.id));
      const errors = {};
      for (const { field, id } of assignments) if (!active.has(id)) errors[field] = 'Esa persona ya no está activa en el equipo.';
      if (Object.keys(errors).length) throw httpError(422, 'Revisa los campos marcados.', { code: 'CLIENT_OPERATION_INVALID', errors });
    }

    await db.$transaction(async (tx) => {
      let current = selectedContract(orderedContracts(client.contracts), today);
      if (profile.contract && input.renew !== true) {
        const fresh = await tx.client.findFirst({ where: { id: client.id }, select: { contracts: contractSelection } });
        const selected = selectedContract(orderedContracts(fresh?.contracts), today);
        if (current?.id !== selected?.id) throw httpError(409, 'El contrato del cliente cambió. Vuelve a abrir la ficha antes de guardar.', { code: 'CLIENT_CONTRACT_CHANGED' });
        current = selected;
        if (current?.renewalDecision === 'NO_RENOVAR' && (profile.contract.endDate !== current.endDate || profile.contract.startDate !== current.startDate)) {
          throw httpError(409, 'Este contrato tiene una decisión de no renovar. Corrige primero esa decisión antes de cambiar su vigencia.');
        }
      }
      await tx.client.update({
        where: { id: client.id },
        data: {
          description: profile.description, instagramUrl: profile.instagramUrl, complexity: profile.complexity,
          ...(!operator ? { agency: profile.agency } : {}),
          ...(Object.hasOwn(input, 'projectManagerId') ? { projectManagerId: profile.projectManagerId } : {}),
          ...(Object.hasOwn(input, 'communityManagerId') ? { responsibleId: profile.communityManagerId } : {}),
          // La hoja de MIO solo cambia si el formulario la manda: quien edita la ficha por otro camino no la borra.
          ...(Object.hasOwn(input, 'externalPlanUrl') ? { externalPlanUrl: profile.externalPlanUrl } : {}),
        },
      });
      // Cambiar el community cambia el responsable de las parrillas abiertas del cliente (19 de noviembre de 2026).
      if (Object.hasOwn(input, 'communityManagerId') && profile.communityManagerId && profile.communityManagerId !== client.responsibleId) {
        await syncClientPlanOwners(tx, client.id, { community: profile.communityManagerId });
      }
      if (profile.contract) {
        const data = { ...profile.contract, ...(approvals ? { adBudgets: approvals } : {}), updatedById: actorUserId || null };
        if (Object.hasOwn(data, 'scopeDetails') && data.scopeDetails === null) data.scopeDetails = Prisma.DbNull;
        if (current && input.renew !== true) await tx.clientContract.update({ where: { id: current.id }, data });
        else await tx.clientContract.create({ data: { ...data, clientId: client.id, createdById: actorUserId || null } });
        if (approvals) await adBudgetService(tx, { clock: now }).applyContractApprovals(tx, { clientId: client.id, approvals, actor: { userId: actorUserId } });
      }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }).catch(error => {
      if (error.code === 'P2034') throw httpError(409, 'El contrato cambió mientras guardabas. Actualiza la ficha antes de confirmar.');
      throw error;
    });
    // Con la hoja de MIO recién puesta, se lee en el acto; si Google falla, la ficha ya quedó guardada.
    if (Object.hasOwn(input, 'externalPlanUrl') && profile.externalPlanUrl) {
      await readExternalPlans(db, { id: client.id, externalPlanUrl: profile.externalPlanUrl }, { now: now() })
        .catch((error) => console.error('[ClientOperations] No se pudo leer la hoja de MIO:', error?.message || error));
    }
    return getOperation(client.slug, { viewerUserId: actorUserId });
  };

  const validMonth = (year, month) => {
    const y = Number(year);
    const m = Number(month);
    if (!Number.isInteger(y) || y < 2020 || y > 2100 || !Number.isInteger(m) || m < 1 || m > 12) throw httpError(400, 'El mes no es válido.');
    return { y, m };
  };

  /**
   * El informe del mes (29 de octubre de 2026): pendiente, en elaboración, en revisión o enviado, con su enlace como
   * soporte y una nota. Pasar a «enviado» fija cuándo y quién lo envió. `delivered` sigue valiendo: true es enviado y
   * false lo devuelve a pendiente, como el botón de antes.
   */
  const setMonthlyReport = async ({ clientId, year, month, delivered, status, link, note, actorUserId }) => {
    const { y, m } = validMonth(year, month);
    const client = await db.client.findFirst({ where: { id: String(clientId || '') }, select: { id: true } });
    if (!client) throw httpError(404, 'No encontramos ese cliente.');
    const label = cycleOf(y, m).label;
    if (status === undefined && delivered === false) {
      await db.clientMonthlyReport.deleteMany({ where: { clientId: client.id, year: y, month: m } });
      return { clientId: client.id, year: y, month: m, status: 'PENDIENTE', delivered: false, label };
    }
    const input = { status: status === undefined ? 'ENVIADO' : status, link, note };
    const problem = reportProblem(input);
    if (problem) throw httpError(422, problem);
    const current = await db.clientMonthlyReport.findFirst({ where: { clientId: client.id, year: y, month: m } });
    const at = now();
    const changes = {
      status: input.status,
      updatedAt: at,
      updatedById: actorUserId || null,
      ...(link !== undefined ? { link: String(link ?? '').trim() || null } : {}),
      ...(note !== undefined ? { note: String(note ?? '').trim() || null } : {}),
    };
    // Enviar fija la fecha y quién; volver a guardarlo enviado no la mueve.
    const sentNow = input.status === 'ENVIADO' && (current?.status || null) !== 'ENVIADO';
    if (sentNow) Object.assign(changes, { deliveredAt: at, deliveredById: actorUserId || null });
    if (current) await db.clientMonthlyReport.update({ where: { id: current.id }, data: changes });
    else await db.clientMonthlyReport.create({ data: { clientId: client.id, year: y, month: m, deliveredById: actorUserId || null, ...changes } });
    return { clientId: client.id, year: y, month: m, status: input.status, delivered: input.status === 'ENVIADO', label };
  };

  // Leer ahora la hoja de MIO del cliente, sin esperar al reloj (29 de octubre de 2026).
  const refreshExternalPlan = async ({ clientId, viewerUserId = null }) => {
    const client = await db.client.findFirst({ where: { id: String(clientId || '') }, select: { id: true, slug: true, name: true, externalPlanUrl: true } });
    if (!client) throw httpError(404, 'No encontramos ese cliente.');
    if (!client.externalPlanUrl) throw httpError(409, 'Este cliente no tiene el enlace de su parrilla en una hoja de Google.');
    await readExternalPlans(db, client, { now: now() });
    return getOperation(client.slug, { viewerUserId });
  };

  // Reabrir un cierre confirmado por error (Rodny, 29 de octubre de 2026: «100 % editable todo»). Se puede volver a
  // confirmar cuando se quiera.
  const reopenMonthlyClose = async ({ clientId, year, month, viewerUserId = null }) => {
    const { y, m } = validMonth(year, month);
    const row = await db.client.findFirst({ where: { id: String(clientId || '') }, select: { id: true, slug: true } });
    if (!row) throw httpError(404, 'No encontramos ese cliente.');
    const { count } = await db.clientMonthlyClose.deleteMany({ where: { clientId: row.id, year: y, month: m } });
    if (!count) throw httpError(404, 'Ese mes no tenía el cierre confirmado.');
    return getOperation(row.slug, { viewerUserId });
  };

  /**
   * El project manager confirma el cierre de un mes (29 de octubre de 2026), desde tres días antes de que termine.
   * Nada se borra: lo que quedó pendiente se guarda en el cierre y sigue perteneciendo a ese mes.
   */
  const confirmMonthlyClose = async ({ clientId, year, month, note, actorUserId }) => {
    const { y, m } = validMonth(year, month);
    if (String(note ?? '').trim().length > CLOSE_NOTE_MAX) throw httpError(422, `La nota admite como máximo ${CLOSE_NOTE_MAX} caracteres.`);
    const row = await db.client.findFirst({ where: { id: String(clientId || '') }, select: { slug: true } });
    if (!row) throw httpError(404, 'No encontramos ese cliente.');
    const operation = await getOperation(row.slug);
    const cycles = [operation.cycles?.current, ...(operation.history || []), ...(operation.serviceCloses || [])].filter(Boolean);
    const cycle = cycles.find((item) => item.year === y && item.month === m);
    if (!cycle) throw httpError(404, 'Ese mes no está entre los que se pueden cerrar.');
    if (cycle.close) throw httpError(409, `El cierre de ${cycle.label.toLowerCase()} ya se confirmó.`);
    if (!canConfirmClose(cycle, todayKey())) throw httpError(409, `El cierre de ${cycle.label.toLowerCase()} se confirma desde tres días antes de que termine.`);
    const snapshot = closeSnapshot(cycle, { monthlyReport: Boolean(cycle.monthlyReport) });
    try {
      await db.clientMonthlyClose.create({
        data: { clientId, year: y, month: m, closedById: actorUserId || null, note: String(note ?? '').trim() || null, snapshot },
      });
    } catch (error) {
      if (error?.code === 'P2002') throw httpError(409, `El cierre de ${cycle.label.toLowerCase()} ya se confirmó.`);
      throw error;
    }
    return getOperation(row.slug);
  };

  const findClientPiece = (clientId, itemId) => db.contentItem.findFirst({
    where: { id: String(itemId || ''), deletedAt: null, plan: { clientId: String(clientId || ''), deletedAt: null } },
    select: { id: true, status: true, manualPublish: true, plan: { select: { id: true, status: true } } },
  });

  // Una pieza que salió por fuera de la plataforma: se marca publicada para que la operación diga la verdad.
  // Se anota cómo estaban la pieza y su parrilla, para poder deshacerlo si el clic fue un error.
  const markPiecePublished = async ({ clientId, itemId, actorUserId }) => {
    const item = await findClientPiece(clientId, itemId);
    if (!item) throw httpError(404, 'Esa pieza no pertenece a este cliente.');
    if (item.status !== 'PUBLICADO') {
      // Si ya salió por fuera, lo que estuviera programado aquí no tiene que salir otra vez (15 de
      // octubre de 2026). Antes la cola quedaba armada y al llegar la hora fallaba sola diciendo que la
      // pieza ya estaba publicada, que es cierto pero no es un error de la pieza.
      await cancelItemPublications({ itemId: item.id, reason: 'Se marcó a mano como ya publicada.' })
        .catch((error) => { console.error('[ClientOperations] No se pudo cancelar la publicación programada:', error?.message || error); });
      await updateItem(item.id, {
        status: 'PUBLICADO',
        manualPublish: { previousStatus: item.status, previousPlanStatus: item.plan?.status || null, at: now().toISOString(), by: actorUserId || null },
      });
    }
    return { id: item.id, status: 'PUBLICADO' };
  };

  // Deshacer «Ya se publicó» (Rodny, 2 de octubre de 2026: «me equivoqué … debería poder hacerlo»): la pieza
  // vuelve al estado que tenía y, si ese clic había cerrado la parrilla, la parrilla vuelve a como estaba.
  // Solo se deshace lo que se marcó a mano; lo que publicó Meta no se toca desde aquí.
  const undoPiecePublished = async ({ clientId, itemId }) => {
    const item = await findClientPiece(clientId, itemId);
    if (!item) throw httpError(404, 'Esa pieza no pertenece a este cliente.');
    const previousStatus = item.manualPublish?.previousStatus;
    if (item.status !== 'PUBLICADO' || !previousStatus) {
      throw httpError(409, 'Esta pieza no se marcó a mano como publicada, así que no hay nada que deshacer aquí.');
    }
    await updateItem(item.id, { status: previousStatus, manualPublish: Prisma.DbNull });
    const previousPlanStatus = item.manualPublish.previousPlanStatus;
    const samePlan = !item.manualPublish.previousPlanId || item.manualPublish.previousPlanId === item.plan?.id;
    if (samePlan && item.plan?.status === 'FINALIZADO' && previousPlanStatus && previousPlanStatus !== 'FINALIZADO') {
      await db.contentPlan.update({ where: { id: item.plan.id }, data: { status: previousPlanStatus } });
    }
    return { id: item.id, status: previousStatus };
  };

  const addObservation = async ({ clientId, text, actorUserId }) => {
    const value = String(text ?? '').trim();
    if (!value) throw httpError(422, 'Escribe la observación antes de guardarla.');
    if (value.length > OBSERVATION_MAX) throw httpError(422, `La observación pasa de ${OBSERVATION_MAX} caracteres; pártela en dos.`);
    const client = await db.client.findFirst({ where: { id: String(clientId || '') }, select: { id: true } });
    if (!client) throw httpError(404, 'No encontramos ese cliente.');
    return db.clientObservation.create({ data: { clientId: client.id, text: value, source: 'MANUAL', authorId: actorUserId || null } });
  };

  // Una observación la borra quien la escribió o un administrador; las del Excel, solo un administrador.
  const deleteObservation = async ({ clientId, observationId, actor }) => {
    const row = await db.clientObservation.findFirst({ where: { id: String(observationId || ''), clientId: String(clientId || '') }, select: { id: true, authorId: true } });
    if (!row) throw httpError(404, 'Esa observación ya no existe.');
    const isAdmin = String(actor?.role || '').toUpperCase() === 'ADMIN';
    if (!isAdmin && (!row.authorId || row.authorId !== actor?.userId)) throw httpError(403, 'Solo quien escribió la observación o un administrador puede borrarla.');
    await db.clientObservation.delete({ where: { id: row.id } });
    return { id: row.id, deleted: true };
  };

  // «Acción destacada» del Excel: qué hace cada persona del equipo, para la pestaña Equipo.
  const setTeamHighlight = async ({ memberId, text }) => {
    const member = await db.teamMember.findFirst({ where: { id: String(memberId || ''), isActive: true }, select: { id: true } });
    if (!member) throw httpError(404, 'Esa persona no está activa en el equipo.');
    const value = String(text ?? '').trim().slice(0, 300) || null;
    return db.teamMember.update({ where: { id: member.id }, data: { highlightedAction: value } });
  };

  const decideContinuity = ({ clientId, input, actorUserId }) => setContractContinuity(db, clientId, input, actorUserId, { now: now() });

  // Arqueo de cortes: por cada cuenta medida, lo que Operación muestra frente a lo contado por fecha. Solo lee.
  const auditClientCuts = async () => {
    const today = todayKey();
    const clients = await db.client.findMany({ where: { isArchived: false }, orderBy: { name: 'asc' }, select: clientSelect(monthWindow(today)) });
    return clients.map((client) => {
      const operation = buildOperation(client, { today, reporters: new Map(), detail: true });
      const cycles = [...(operation.history || []).slice().reverse(), operation.cycles?.current, operation.cycles?.next].filter(Boolean);
      if (!cycles.length) return null;
      return { cliente: client.name, ...auditCuts({ cycles, plans: client.contentPlans || [], contracts: client.contracts || [] }) };
    }).filter(Boolean);
  };
  return { auditClientCuts, decideContinuity, listOperations, listOverduePlans, getOperation, authorizeWork, suspendClient, liftSuspension, saveProfile, setMonthlyReport, confirmMonthlyClose, reopenMonthlyClose, refreshExternalPlan, markPiecePublished, undoPiecePublished, addObservation, deleteObservation, setTeamHighlight };
};

export const clientOperationsService = createClientOperationsService();
