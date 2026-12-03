// Avisos importantes (Rodny, 26 de octubre de 2026): lo que sale en la banda de abajo, uno a la vez. Cada aviso es de una
// persona y se queda hasta que decide: «Ya hice seguimiento» registra la gestión en el CRM (y con eso se reinicia la
// cuenta de días), «Recordarme» lo pospone y «Resolver oportunidad» confirma su resultado en el CRM.
// Lo que se atendió por otro lado —una gestión registrada en el CRM, una oportunidad que ya no espera al cliente— sale
// solo de la banda, sin contar como decisión.
//
// Todo eso queda en la trazabilidad de Salud operativa y en los registros de Railway (Rodny, 27 de octubre de 2026): que
// la banda se le mostró a alguien, lo que decidió y lo que salió solo. Una traza que no se guarda nunca deshace la decisión.
import { createHash } from 'node:crypto';
import prisma from '../lib/prisma.js';
import { announcementNoticeState } from './announcementDeliveryService.js';
import * as crmService from './crmService.js';
import { recordOperationalTrace } from './operationalTraceService.js';
import { hasModulePermission } from '../config/security.js';
import { CRM_ACTIVITY_TYPES } from '../lib/crmRules.js';
import { FOLLOW_UP_ALERT_STAGES, followUpRecipients } from '../lib/crmFollowUpAlerts.js';
import { userHasArea, userCanReceiveFinancialNotices } from './teamAreaService.js';
import { collectionStillDue, collectionNoticeReceivableIds } from './collectionState.js';
import { hasCollectionActivitySince, recordCollectionActivity } from './collectionActivityService.js';
import { NOTICE_ARCHIVE_OUTCOME, isFollowUpChannel, isReviewOutcome, pickCurrentNotice, snoozeUntil } from '../lib/importantNotices.js';
import { isPlanNotice, parsePlanSubject, planNoticeText, isClosing, planDigestClients, planDigestUrl } from '../lib/planCloseNotices.js';
import { digestNames } from '../lib/digestNames.js';
import { isCycleNotice, parseCycleSubject, billingPendingNotice, parseRenewalDigestSubject, isBillingDigestSubject, renewalDigestText, renewalDigestUrl } from '../lib/contractCycleAlerts.js';
import { issuedMonthsByClient, clientCycleBilled } from './cycleBillingState.js';
import { isAdNotice } from '../lib/adBudgetNotices.js';
import { clientOperationPlanPath } from '../lib/clientOperationAlerts.js';
import { NOTICE_TRACE_EVENTS, noticeTraceDescription, noticeTraceMetadata } from '../lib/importantNoticeTrace.js';
import { readOperationalNotices, syncOperationalNotices } from './operationalNoticeService.js';
import { isOperationalNotice, operationalNoticeAcknowledges, operationalCycleSubject, isCycleReview, isInformedNotice } from '../lib/clientOperationalNotices.js';
import { assertNoticeResponsePolicy, noticeAllows, noticeResponsePolicy } from '../lib/alertResponsePolicy.js';
import { CRM_NOTICE_KINDS, nextFollowUpPlan, plannedNoticeProjection } from '../lib/crmNextFollowUp.js';
export { readOperationalNotices };

const CONTACT_TYPES = CRM_ACTIVITY_TYPES.filter((type) => type.contact).map((type) => type.value);
// Cuántos avisos ya atendidos se descartan en una sola lectura antes de rendirse (una cola enorme no puede colgar la página).
const MAX_STALE_PER_READ = 25;

const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });

const noticeDecisionTransaction = async (db, work) => {
    try { return await db.$transaction(work, { isolationLevel: 'Serializable' }); }
    catch (error) {
        if (error.code === 'P2034') throw httpError(409, 'El asunto cambió mientras decidías. Actualiza el aviso antes de confirmar.');
        throw error;
    }
};

const serialize = (notice, receivableIds, operation, sourceRevision) => ({
    id: notice.id, kind: notice.kind, level: notice.level, label: notice.label, message: notice.message, url: notice.url || null,
    ...(receivableIds ? { receivableIds } : {}),
    ...(sourceRevision ? { sourceRevision } : {}),
    ...(operation?.continuity ? { continuity: { ...operation.continuity, clientId: operation.clientId } } : {}),
    ...(isOperationalNotice(notice) ? { operational: true, acknowledge: operationalNoticeAcknowledges(notice), informed: isInformedNotice(notice), actionLabel: 'Revisar operación' } : {}),
    ...(parseRenewalDigestSubject(notice.subjectId) ? { actionLabel: 'Ver los clientes' } : isBillingDigestSubject(notice.subjectId) ? { actionLabel: 'Ver sus cuentas' } : {}),
    // El ciclo del aviso del cierre, para que su botón abra la confirmación de ese cierre en la ficha.
    ...(cycleStartOf(notice) ? { cycleStart: cycleStartOf(notice) } : {})
});
const cycleStartOf = (notice) => {
    if (notice?.kind !== 'OPERACION_CICLO') return null;
    const start = String(notice.subjectId || '').split(':')[4];
    return /^\d{4}-\d{2}-\d{2}$/.test(start || '') ? start : null;
};

const leadName = (lead) => lead?.company || lead?.contactName || null;
// Los avisos de cartera (28 de octubre de 2026) son de un cliente de fee mensual o de una cuenta de un servicio puntual.
const isCollectionNotice = (notice) => noticeResponsePolicy(notice)?.family === 'COLLECTION';
// De esos, los que hablan del cliente entero; el resto, de una cuenta suelta de un servicio puntual.
const CLIENT_COLLECTION_KINDS = new Set(['CARTERA_MENSUAL', 'CARTERA_SUSPENSION']);
const isClientCollectionNotice = (notice) => CLIENT_COLLECTION_KINDS.has(notice.kind);
// De quién es el aviso, para nombrarlo en la traza: la oportunidad o el cliente.
const readSubjectName = async (db, notice) => {
    if (notice.kind === 'ANUNCIO_GENERAL') return 'Anuncio general';
    try {
        if (isOperationalNotice(notice) || isAdNotice(notice) || isCycleNotice(notice)) return notice.label?.split(' · ').slice(1).join(' · ') || null;
        if (isClientCollectionNotice(notice)) return (await db.client.findUnique({ where: { id: notice.subjectId }, select: { name: true } }))?.name || null;
        if (isCollectionNotice(notice)) return (await db.accountsReceivable.findUnique({ where: { id: notice.subjectId }, select: { client: { select: { name: true } } } }))?.client?.name || null;
        return leadName(await db.crmLead.findUnique({ where: { id: notice.subjectId }, select: { company: true, contactName: true } }));
    } catch {
        return null;
    }
};

/**
 * Deja el evento en la traza y una línea en los registros. `id` fijo hace que un hecho repetido quede una sola vez: en
 * ese caso devuelve false y no escribe la línea. Sin tabla de traza (pruebas, muestras locales) no hace nada.
 */
const traceNotice = async (db, eventType, { notice, subject, actor = null, subjectName = null, extra = {}, id = null, now, log = console.log }) => {
    if (typeof db.operationalTraceEvent?.create !== 'function') return false;
    const metadata = noticeTraceMetadata(notice, subject, extra);
    try {
        await recordOperationalTrace({
            id, eventType, actorId: actor ? (actor.userId || actor.id) : null, subjectUserId: notice.userId, metadata, occurredAt: now, db
        });
    } catch (error) {
        if (id && error?.code === 'P2002') return false;
        console.error('[Avisos importantes] Traza no guardada:', error?.message || error);
        return false;
    }
    log(`[Avisos importantes] ${noticeTraceDescription(eventType, metadata, { actor: actor?.name || 'Alguien', subject: subjectName || actor?.name || 'un miembro del equipo' })}`);
    return true;
};

/** Un aviso nuevo de la misma oportunidad reemplaza al que esa persona tenía abierto: la banda dice siempre lo último. */
export const queueImportantNotice = async (db, data, now = new Date()) => db.$transaction(async (tx) => {
    assertNoticeResponsePolicy(data);
    // El reloj de silencio no reemplaza una acción acordada todavía pendiente.
    if (isCrmNotice(data)) {
        const planned = await tx.importantNotice.findFirst({ where: { userId: data.userId, subjectId: data.subjectId, kind: 'CRM_NEXT_FOLLOW_UP', resolvedAt: null } });
        if (planned) {
            const state = await whyNotNeeded(tx, planned, now);
            if (!state?.reason && state?.plan) return planned;
        }
    }
    // Un recordatorio de cartera actualiza el mismo asunto abierto. Recrearlo borraba «Recordarme», la antigüedad y
    // la decisión de la persona cada vez que cambiaba el saldo o tocaba otro paso del reloj. Una escalada de tipo
    // (por ejemplo, proponer suspensión) mantiene el recorrido explícito de reemplazo.
    if (isCollectionNotice(data)) {
        const existing = await tx.importantNotice.findFirst({
            where: { userId: data.userId, subjectId: data.subjectId, kind: data.kind, resolvedAt: null }
        });
        const clientId = existing && (isClientCollectionNotice(existing) ? existing.subjectId
            : (await tx.accountsReceivable.findUnique({ where: { id: existing.subjectId }, select: { clientId: true } }))?.clientId);
        const handled = existing && typeof tx.collectionActivity?.findFirst === 'function' && (
            await hasCollectionActivitySince(tx, clientId, existing.createdAt)
            || await hasCollectionActivitySince(tx, clientId, existing.createdAt, await collectionNoticeReceivableIds(tx, existing, now))
        );
        if (existing && !handled) return tx.importantNotice.update({
            where: { id: existing.id },
            data: { level: data.level, label: data.label, message: data.message, url: data.url || null,
                notificationId: data.notificationId || existing.notificationId || null }
        });
    }
    await tx.importantNotice.updateMany({
        where: { userId: data.userId, subjectId: data.subjectId, resolvedAt: null },
        data: { resolvedAt: now, resolution: 'REEMPLAZADO' }
    });
    return tx.importantNotice.create({
        data: {
            userId: data.userId, kind: data.kind, level: data.level, subjectId: data.subjectId, label: data.label,
            message: data.message, url: data.url || null, notificationId: data.notificationId || null, createdAt: now
        }
    });
}, isCrmNotice(data) ? { isolationLevel: 'Serializable' } : undefined);

/**
 * Los avisos de parrilla (30 de octubre de 2026) se caen solos en cuanto las piezas quedan publicadas: por eso el
 * community manager y el project manager reciben el mismo aviso y ninguno tiene que avisarle al otro. Se relee con las
 * mismas reglas de Operación —incluidas las hojas de MIO—, así que el aviso y el semáforo nunca dicen cosas distintas.
 * El resumen también relee la fuente actual; compartir asignación no crea un segundo seguimiento.
 */
const readOverduePlans = async (args) => (await import('./clientOperationsService.js')).clientOperationsService.listOverduePlans(args);
const planStillPending = async (db, notice, overduePlans, now, coveredCycles = new Set()) => {
    const subject = parsePlanSubject(notice.subjectId);
    if (!subject && notice.kind !== 'PARRILLA_RESUMEN') return { reason: 'FUENTE_ACTUALIZADA' };
    if (db.user?.findUnique) {
        const user = await db.user.findUnique({where:{id:notice.userId},select:{isActive:true,role:true,modulePermissions:true,teamMember:{select:{isActive:true}}}});
        if (!user?.isActive || !user.teamMember?.isActive || !hasModulePermission(user, 'parrillas')) return { reason: 'ACCESO_ACTUALIZADO' };
    }
    const rows = (await overduePlans(subject ? {clientId:subject.clientId} : undefined))
        .filter(row => [row.projectManager,row.communityManager].some(person => person?.userId === notice.userId))
        .filter(row => !coveredCycles.has(`${row.clientId}:${row.cycle.year}-${String(row.cycle.month).padStart(2,'0')}`))
        .filter(row => !subject || (row.clientId===subject.clientId && row.cycle?.year===subject.year && row.cycle?.month===subject.month));
    if (!rows.length) return {reason:'FUENTE_ACTUALIZADA'};
    const today = new Date(now.getTime()-5*3600*1000).toISOString().slice(0,10);
    if (subject) return { refresh: {...planNoticeText({...rows[0],closing:isClosing(rows[0].cycle,today)}),url:rows[0].planUrl || clientOperationPlanPath(rows[0],rows[0].cycle)} };
    const clients = planDigestClients(rows);
    return {refresh:{label:'Parrillas · Períodos pendientes',message:`${rows.length === 1 ? '1 período tiene' : `${rows.length} períodos tienen`} piezas que pasaron su fecha y siguen sin publicar: ${digestNames(clients.map(client => client.name))}.`,url:planDigestUrl(clients.map(client => client.id))}};
};

// ¿La oportunidad sigue esperando al cliente y nadie registró una gestión desde que salió el aviso? Si no, por qué.
// En cartera: ¿el cliente sigue con lo vencido? En parrillas: ¿quedan piezas sin publicar?
export const plannedFollowUpStartedAt = async (db, leadId, fallback) => {
    const activity = await db.crmActivity.findFirst({ where: { leadId, type: 'NOTA', requestId: { startsWith: 'notice-plan:' } },
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], select: { occurredAt: true } });
    return activity?.occurredAt || fallback;
};

/**
 * Cierre de mes y renovación en la banda de Administrativa (Elisa, 13 de noviembre de 2026). El aviso se queda hasta que
 * la persona lo revisa o lo pospone; se cae solo cuando el contrato ya no está vigente, el cliente se archivó, se
 * registró el contrato siguiente o se confirmó que no renueva. Nada de eso se infiere de la cartera: emitir la cuenta
 * de cobro es decisión de Administrativa. Un resumen lo decide la persona.
 */
// La facturación se cae sola cuando sale la cuenta de cobro del mes (Rodny, 30 de noviembre de 2026). El aviso de una
// cuenta lee su último paso de facturación; el resumen, los pasos que salieron en el mismo pase que lo creó, y se
// actualiza con las que siguen sin emitir.
const BILLING_PASS_MS = 10 * 60 * 1000;
const billingStillPending = async (db, notice) => {
    if (typeof db.contractCycleAlert?.findMany !== 'function' || typeof db.clientContract?.findMany !== 'function') return null;
    const subject = parseCycleSubject(notice.subjectId);
    const created = new Date(notice.createdAt).getTime();
    const steps = (await db.contractCycleAlert.findMany({
        where: subject ? { contractId: subject.contractId, step: 'FACTURACION' } : { step: 'FACTURACION', sentAt: { gte: new Date(created - BILLING_PASS_MS) } },
        orderBy: { sentAt: 'desc' }, select: { contractId: true, cycleKey: true, sentAt: true }
    })).filter(row => subject || Math.abs(new Date(row.sentAt).getTime() - created) <= BILLING_PASS_MS);
    const rows = subject ? steps.slice(0, 1) : steps;
    if (!rows.length) return null;
    const contracts = await db.clientContract.findMany({ where: { id: { in: rows.map(row => row.contractId) } }, select: { id: true, clientId: true, client: { select: { name: true } } } });
    const byId = new Map(contracts.map(contract => [contract.id, contract]));
    const today = new Date(created - 5 * 3600 * 1000).toISOString().slice(0, 10);
    const issued = await issuedMonthsByClient(db, contracts.map(contract => contract.clientId), today);
    const pending = rows.filter(row => byId.has(row.contractId) && !clientCycleBilled(issued, byId.get(row.contractId).clientId, row.cycleKey));
    if (!pending.length) return { reason: 'FACTURADO', subject: subject ? byId.get(rows[0].contractId)?.client?.name || null : null };
    if (subject) return null;
    // El resumen nombra las que siguen sin emitir y su botón abre Cartera solo con ellas (1 de diciembre de 2026).
    const clients = [...new Map(pending.map(row => byId.get(row.contractId)).map(contract => [contract.clientId, { id: contract.clientId, name: contract.client?.name || 'un cliente' }])).values()]
        .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    const next = billingPendingNotice(clients, today);
    return next.label === notice.label && next.message === notice.message && next.url === notice.url ? null : { refresh: next };
};

// Un proyecto entregado (30 de noviembre de 2026): se cae al deshacer la entrega o al emitir después una cuenta de
// cobro de ese cliente.
const deliveryStillPending = async (db, notice) => {
    const projectId = /^ENTREGA:(.+)$/.exec(String(notice.subjectId || ''))?.[1];
    if (!projectId || typeof db.projectOperation?.findUnique !== 'function') return null;
    const project = await db.projectOperation.findUnique({ where: { id: projectId }, select: { id: true, clientId: true, title: true, deliveredAt: true } });
    if (!project?.deliveredAt) return { reason: 'ENTREGA_DESHECHA', subject: project?.title || null };
    const issued = await db.accountsReceivable.findFirst({ where: { clientId: project.clientId, kind: 'CLIENTE', issuedAt: { gte: new Date(project.deliveredAt) } }, select: { id: true } });
    return issued ? { reason: 'FACTURADO', subject: project.title } : null;
};

// El resumen de renovaciones (Elisa, 1 de diciembre de 2026) relee los contratos de su pase: dice cuáles siguen sin
// renovar, su botón abre Operación con esos clientes y se cae solo cuando ya no queda ninguno.
const renewalDigestStillPending = async (db, notice) => {
    const digest = parseRenewalDigestSubject(notice.subjectId);
    if (!digest || typeof db.contractCycleAlert?.findMany !== 'function' || typeof db.clientContract?.findMany !== 'function') return null;
    const created = new Date(notice.createdAt).getTime();
    const rows = (await db.contractCycleAlert.findMany({ where: { step: digest.step, sentAt: { gte: new Date(created - BILLING_PASS_MS) } }, select: { contractId: true, sentAt: true } }))
        .filter(row => Math.abs(new Date(row.sentAt).getTime() - created) <= BILLING_PASS_MS);
    if (!rows.length) return null;
    const contracts = await db.clientContract.findMany({ where: { id: { in: rows.map(row => row.contractId) } },
        select: { id: true, clientId: true, status: true, startDate: true, renewalDecision: true, client: { select: { name: true, isArchived: true } } } });
    const live = contracts.filter(contract => contract.status === 'ACTIVO' && !contract.client?.isArchived && contract.renewalDecision !== 'NO_RENOVAR');
    const later = live.length ? await db.clientContract.findMany({ where: { clientId: { in: live.map(contract => contract.clientId) }, status: 'ACTIVO' }, select: { id: true, clientId: true, startDate: true } }) : [];
    const pending = live.filter(contract => !later.some(next => next.clientId === contract.clientId && next.id !== contract.id && new Date(next.startDate) > new Date(contract.startDate)));
    if (!pending.length) return { reason: 'CONTRATO_ACTUALIZADO', subject: null };
    const clients = pending.map(contract => ({ id: contract.clientId, name: contract.client?.name || 'un cliente' }))
        .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    const next = { label: `Renovaciones · ${clients.length} ${clients.length === 1 ? 'contrato' : 'contratos'}`, message: renewalDigestText(digest.step, clients), url: renewalDigestUrl(clients.map(client => client.id)) };
    return next.label === notice.label && next.message === notice.message && next.url === notice.url ? null : { refresh: next };
};

const cycleStillNeeded = async (db, notice) => {
    if (db.user?.findUnique) {
        const user = await db.user.findUnique({ where: { id: notice.userId }, select: { isActive: true, role: true, modulePermissions: true, teamMember: { select: { isActive: true } } } });
        if (!user?.isActive || !user.teamMember?.isActive || !hasModulePermission(user, 'financiero')) return { reason: 'ACCESO_ACTUALIZADO' };
    }
    if (notice.kind === 'CICLO_FACTURACION') {
        const billing = await billingStillPending(db, notice);
        if (billing) return billing;
    }
    if (notice.kind === 'CICLO_ENTREGA') return deliveryStillPending(db, notice);
    if (parseRenewalDigestSubject(notice.subjectId)) return renewalDigestStillPending(db, notice);
    const subject = parseCycleSubject(notice.subjectId);
    if (!subject || typeof db.clientContract?.findUnique !== 'function') return null;
    const contract = await db.clientContract.findUnique({
        where: { id: subject.contractId },
        select: { id: true, clientId: true, status: true, startDate: true, endDate: true, renewalDecision: true, client: { select: { name: true, isArchived: true } } }
    });
    const name = contract?.client?.name || null;
    if (!contract || contract.status !== 'ACTIVO' || contract.client?.isArchived) return { reason: 'CONTRATO_ACTUALIZADO', subject: name };
    if (subject.renewal) {
        if (contract.renewalDecision === 'NO_RENOVAR') return { reason: 'CONTRATO_ACTUALIZADO', subject: name };
        const next = await db.clientContract.findFirst({ where: { clientId: contract.clientId, status: 'ACTIVO', id: { not: contract.id }, startDate: { gt: contract.startDate } } });
        if (next) return { reason: 'CONTRATO_ACTUALIZADO', subject: name };
    }
    return null;
};

const whyNotNeeded = async (db, notice, now, { overduePlans = readOverduePlans, coveredCycles } = {}) => {
    if (notice.kind === 'ANUNCIO_GENERAL') return announcementNoticeState(db, notice);
    if (isOperationalNotice(notice)) return null; // Revalidado por la proyección autorizada antes de seleccionar.
    if (isPlanNotice(notice)) return planStillPending(db, notice, overduePlans, now, coveredCycles);
    if (isCycleNotice(notice)) return cycleStillNeeded(db, notice);
    if (isAdNotice(notice)) return (await import('./adBudgetNoticeService.js')).adNoticeStillNeeded(db, notice, now);
    if (isCollectionNotice(notice)) return collectionStillDue(db, notice, now);
    if (noticeResponsePolicy(notice)?.family !== 'CRM') return null;
    const contactSince = notice.kind === 'CRM_NEXT_FOLLOW_UP' ? await plannedFollowUpStartedAt(db, notice.subjectId, notice.createdAt) : notice.createdAt;
    const lead = await db.crmLead.findUnique({
        where: { id: notice.subjectId },
        select: {
            company: true, contactName: true, stage: true, archivedAt: true, updatedAt: true, nextAction: true, nextFollowUpAt: true,
            activities: { where: { type: { in: CONTACT_TYPES }, occurredAt: { gt: contactSince } }, select: { id: true }, take: 1 }
        }
    });
    const subject = leadName(lead);
    if (!lead || lead.archivedAt) return { reason: 'INACTIVA', subject };
    if (!FOLLOW_UP_ALERT_STAGES.includes(lead.stage)) return { reason: 'ETAPA', subject };
    if ((lead.activities || []).length) return { reason: 'GESTION', subject };
    return lead.updatedAt ? { sourceRevision: new Date(lead.updatedAt).toISOString(),
        ...(notice.kind === 'CRM_NEXT_FOLLOW_UP' ? { plan: nextFollowUpPlan(lead), projection: plannedNoticeProjection(notice, lead) } : {}) } : null;
};

// Los avisos del CRM son del equipo comercial (Rodny, 28 de octubre de 2026). A quien no lo es la banda no se los
// muestra; el reloj de alertas se los pasa a los comerciales en su siguiente pase.
// Los de cartera, del área Administrativa y contable (Rodny, 28 de octubre de 2026: «esas bandas y decisiones las toma Elisa»).
const isCrmNotice = (notice) => noticeResponsePolicy(notice)?.family === 'CRM';
const seesCrmNotices = async (db, userId) => {
    if (typeof db.user?.findUnique === 'function') {
        const user = await db.user.findUnique({ where: { id: userId }, select: { isActive: true, role: true, modulePermissions: true, teamMember: { select: { isActive: true } } } });
        if (!user?.isActive || !user.teamMember?.isActive || !hasModulePermission(user, 'crm')) return false;
    }
    return userHasArea(db, userId, 'COMERCIAL');
};
const seesCollectionNotices = async (db, userId) => await userHasArea(db, userId, 'ADMINISTRATIVA') && await userCanReceiveFinancialNotices(db, userId);
// Los de cierre de mes y renovación de la banda son también de Administrativa (13 de noviembre de 2026).
const isAdministrativeNotice = (notice) => isCollectionNotice(notice) || isCycleNotice(notice);

/** El aviso que le toca ver a esa persona ahora y cuándo volver a preguntar. `who` nombra a la persona en la traza. */
export const currentImportantNotice = async (db = prisma, userId, now = new Date(), { who = null, log, overduePlans = readOverduePlans, operationalSource = readOperationalNotices } = {}) => {
    let operational = new Map();
    if (db.user?.findUnique && db.client?.findMany && db.importantNotice?.findUnique) {
        try { operational = await syncOperationalNotices(db, userId, now, operationalSource); }
        catch (error) { console.error('[Avisos operativos] No se pudo actualizar la fuente:', error?.code || error?.name); }
    }
    const [pending, lastDecision, commercial, administrative] = await Promise.all([
        db.importantNotice.findMany({ where: { userId, resolvedAt: null } }),
        db.importantNotice.findFirst({ where: { userId, decidedAt: { not: null } }, orderBy: { decidedAt: 'desc' }, select: { decidedAt: true } }),
        seesCrmNotices(db, userId),
        seesCollectionNotices(db, userId)
    ]);
    const coveredCycles = new Set([...operational.values()].map(operationalCycleSubject).filter(Boolean));
    let candidates = pending
        .filter(notice => noticeResponsePolicy(notice))
        .filter(notice => !notice.coveredByOperation && !(notice.kind === 'PARRILLA_SIN_PUBLICAR' && coveredCycles.has(notice.subjectId)))
        .filter(notice => !isOperationalNotice(notice) || operational.has(notice.subjectId))
        .filter((notice) => commercial || !isCrmNotice(notice))
        .filter((notice) => administrative || !isAdministrativeNotice(notice));
    // Leer incluso los programados que aún no vencieron: la ficha puede adelantar o cambiar la fecha.
    const plannedStates = new Map();
    const projected = [];
    for (const notice of candidates) {
        if (notice.kind !== 'CRM_NEXT_FOLLOW_UP') { projected.push(notice); continue; }
        try {
            const state = await whyNotNeeded(db, notice, now);
            plannedStates.set(notice.id, state);
            projected.push(state?.projection || { ...notice, snoozedUntil: null });
        } catch (error) { console.error('[Avisos importantes] No se pudo leer el próximo seguimiento:', error?.code || error?.name); }
    }
    candidates = projected;
    for (let discarded = 0; discarded <= MAX_STALE_PER_READ; discarded += 1) {
        const { notice, nextAt } = pickCurrentNotice(candidates, lastDecision?.decidedAt || null, now);
        if (!notice) return { notice: null, nextAt };
        let cleared;
        try { cleared = plannedStates.has(notice.id) ? plannedStates.get(notice.id) : await whyNotNeeded(db, notice, now, { overduePlans, coveredCycles }); }
        catch (error) {
            // No entregar botones de decisión de una fuente que no se pudo comprobar ni cerrarla por ausencia supuesta.
            console.error('[Avisos importantes] Fuente no disponible:', notice.kind, error?.code || error?.name);
            candidates = candidates.filter(row => row.id !== notice.id);
            continue;
        }
        if (!cleared) return { notice: serialize(notice, undefined, operational.get(notice.subjectId)), nextAt };
        if (cleared.sourceRevision) return { notice: { ...serialize(notice, undefined, undefined, cleared.sourceRevision),
            ...(cleared.plan ? { followUpPlan: { action: cleared.plan.action, date: cleared.plan.date } } : {}) }, nextAt };
        if (cleared.refresh) {
            const refreshed = await db.importantNotice.update({ where: { id: notice.id }, data: cleared.refresh });
            return { notice: { ...serialize(refreshed, cleared.receivableIds), ...(cleared.announcement ? { announcement: cleared.announcement,
                pendingAnnouncements: candidates.filter(row => row.kind === 'ANUNCIO_GENERAL').length } : {}) }, nextAt };
        }
        if (cleared.receivableIds) return { notice: serialize(notice, cleared.receivableIds), nextAt };
        await db.importantNotice.update({ where: { id: notice.id }, data: { resolvedAt: now, resolution: 'YA_ATENDIDO' } });
        await traceNotice(db, NOTICE_TRACE_EVENTS.CLEARED, { notice, subject: cleared.subject, subjectName: who, extra: { reason: cleared.reason }, now, log });
        candidates = candidates.filter((row) => row.id !== notice.id);
    }
    return { notice: null, nextAt: null };
};

const ownOpenNotice = async (db, id, actor, now = new Date(), { overduePlans = readOverduePlans, action } = {}) => {
    const userId = actor?.userId || actor?.id;
    const notice = await db.importantNotice.findFirst({ where: { id, userId } });
    if (!notice) throw httpError(404, 'Ese aviso ya no está.');
    if (action && !noticeAllows(notice, action)) throw httpError(400, 'Este aviso se atiende en su registro de origen.');
    if (isCrmNotice(notice) && !await seesCrmNotices(db, userId)) throw httpError(403, 'Este aviso requiere acceso al CRM y responsabilidad comercial.');
    if (isAdministrativeNotice(notice) && !await seesCollectionNotices(db, userId)) throw httpError(403, 'Este aviso requiere acceso financiero y responsabilidad administrativa.');
    if (isOperationalNotice(notice)) {
        const wanted = await readOperationalNotices(db, userId, now);
        if (!wanted.some(item => item.subjectId === notice.subjectId)) throw httpError(409, 'Este aviso cambió. Actualiza para revisar la operación actual.');
    }
    if (notice.resolvedAt) throw httpError(409, 'Ese aviso ya se resolvió.');
    if (notice.kind === 'ANUNCIO_GENERAL' && (await announcementNoticeState(db, notice)).reason) throw httpError(409, 'Este anuncio ya fue atendido o archivado.');
    if (isPlanNotice(notice)) {
        const fresh = await planStillPending(db, notice, overduePlans, now);
        if (fresh?.reason) throw httpError(409, 'La parrilla o su asignación cambió. Actualiza el aviso.');
    }
    return notice;
};

/** Programa en la oportunidad y conserva los avisos existentes para la fecha acordada. */
export const scheduleFollowUpNotice = async (db, id, body, actor, { now = new Date(), log } = {}) => noticeDecisionTransaction(db, async tx => {
    const notice = await ownOpenNotice(tx, id, actor, now, { action: 'schedule-follow-up' });
    const state = await whyNotNeeded(tx, notice, now);
    if (state?.reason) throw httpError(409, 'La oportunidad ya cambió o recibió una gestión. Actualiza el aviso.');
    const result = await crmService.scheduleFollowUp(tx, notice.subjectId,
        { ...body, requestId: typeof body.requestId === 'string' ? `notice-plan:${id}:${body.requestId}` : null }, actor, now);
    if (result.replayed) return { ok: true };
    await tx.importantNotice.updateMany({ where: { subjectId: notice.subjectId, kind: { in: CRM_NOTICE_KINDS }, resolvedAt: null },
        data: { kind: 'CRM_NEXT_FOLLOW_UP', snoozedUntil: null } });
    await tx.importantNotice.update({ where: { id }, data: { decidedAt: now } });
    await traceNotice(tx, NOTICE_TRACE_EVENTS.SCHEDULED, { notice, subject: await readSubjectName(tx, notice), actor,
        extra: { nextAction: body.nextAction.trim(), nextFollowUpAt: body.nextFollowUpAt }, now, log });
    return { ok: true };
});

const requireCrm = (actor) => {
    if (!hasModulePermission(actor, 'crm')) throw httpError(403, 'Para registrar la gestión necesitas acceso al CRM.');
};
const requireFinancial = (actor) => {
    if (!hasModulePermission(actor, 'financiero')) throw httpError(403, 'Para registrar la gestión de cobro necesitas acceso a Financiero.');
};

// Decidir cierra el aviso y deja leída su notificación de la campana: es el mismo asunto.
const resolve = async (db, notice, resolution, now) => {
    await db.importantNotice.update({ where: { id: notice.id }, data: { resolvedAt: now, decidedAt: now, resolution } });
    if (notice.notificationId) {
        await db.notification.updateMany({ where: { id: notice.notificationId, userId: notice.userId, isRead: false }, data: { isRead: true, readAt: now } });
    }
    if (isCrmNotice(notice)) {
        // La decisión es compartida; el resto no figura como autor ni como quien tomó una decisión.
        const where = { subjectId: notice.subjectId, kind: { in: CRM_NOTICE_KINDS }, resolvedAt: null };
        const others = await db.importantNotice.findMany({ where, select: { notificationId: true, userId: true } });
        await db.importantNotice.updateMany({ where, data: { resolvedAt: now, resolution: 'YA_ATENDIDO' } });
        for (const other of others) if (other.notificationId) await db.notification.updateMany({
            where: { id: other.notificationId, userId: other.userId, isRead: false }, data: { isRead: true, readAt: now }
        });
    }
};

/**
 * Lo que una persona que no es comercial tenía abierto del CRM pasa al equipo comercial: al responsable si lo es o, si
 * no, a todos los comerciales, con el mismo texto, la misma antigüedad y la misma pausa. A quien ya tenía abierto el
 * aviso de esa oportunidad no se le repite. El original se cierra como `REASIGNADO`, sin contar como decisión, y deja
 * su traza. Sin nadie comercial no se mueve nada: el aviso no se pierde. Devuelve cuántos se movieron.
 */
export const reassignCrmNotices = async (db = prisma, { commercialIds = [], now = new Date(), log } = {}) => {
    if (!commercialIds.length) return 0;
    const stray = (await db.importantNotice.findMany({ where: { resolvedAt: null } }))
        .filter((notice) => isCrmNotice(notice) && !commercialIds.includes(notice.userId));
    let moved = 0;
    for (const notice of stray) {
        const lead = await db.crmLead.findUnique({ where: { id: notice.subjectId }, select: { company: true, contactName: true, owner: { select: { userId: true } } } });
        for (const userId of followUpRecipients(lead?.owner?.userId || null, commercialIds)) {
            const already = await db.importantNotice.findFirst({ where: { userId, subjectId: notice.subjectId, resolvedAt: null } });
            if (already) continue;
            await db.importantNotice.create({
                data: {
                    userId, kind: notice.kind, level: notice.level, subjectId: notice.subjectId, label: notice.label, message: notice.message,
                    url: notice.url || null, notificationId: null, createdAt: notice.createdAt, snoozedUntil: notice.snoozedUntil || null
                }
            });
        }
        await db.importantNotice.update({ where: { id: notice.id }, data: { resolvedAt: now, resolution: 'REASIGNADO' } });
        const holder = typeof db.user?.findUnique === 'function'
            ? await db.user.findUnique({ where: { id: notice.userId }, select: { name: true } }).catch(() => null)
            : null;
        await traceNotice(db, NOTICE_TRACE_EVENTS.CLEARED, { notice, subject: leadName(lead), subjectName: holder?.name, extra: { reason: 'REASIGNADO' }, now, log });
        moved += 1;
    }
    return moved;
};

/**
 * La banda dice que el aviso está a la vista. Una vez por aparición: la primera y cada vuelta después de posponerlo. Que
 * se mostró no prueba que se leyó; lo que la persona hizo queda aparte, con su decisión.
 */
export const markNoticeShown = async (db = prisma, id, actor, { now = new Date(), log, overduePlans } = {}) => {
    const notice = await ownOpenNotice(db, id, actor, now, { overduePlans });
    const planned = notice.kind === 'CRM_NEXT_FOLLOW_UP' ? await whyNotNeeded(db, notice, now) : null;
    if (planned?.reason) throw httpError(409, 'La oportunidad ya fue atendida. Actualiza el aviso.');
    const pause = planned?.projection?.snoozedUntil || notice.snoozedUntil;
    const snoozed = pause ? new Date(pause) : null;
    if (snoozed && snoozed > now) throw httpError(409, 'Ese aviso está pospuesto.');
    const appearance = snoozed ? snoozed.toISOString() : 'inicial';
    const traceId = createHash('sha256').update(`${notice.id}:SHOWN:${appearance}`).digest('hex');
    const subject = await readSubjectName(db, notice);
    const recorded = await traceNotice(db, NOTICE_TRACE_EVENTS.SHOWN, { notice, subject, subjectName: actor?.name, id: traceId, now, log });
    return { ok: true, recorded };
};

/** «Ya hice seguimiento»: la gestión queda en el CRM a nombre de quien la hizo, con la hora de ahora. */
export const followUpNotice = async (db = prisma, id, body = {}, actor, { crm = crmService, now = new Date(), log } = {}) => noticeDecisionTransaction(db, async db => {
    const notice = await ownOpenNotice(db, id, actor, now, { action: 'follow-up' });
    if (!noticeAllows(notice, 'follow-up')) throw httpError(400, 'Este aviso se atiende en su registro de origen.');
    if (!isFollowUpChannel(body.channel)) throw httpError(400, 'Elige cómo hiciste el seguimiento.');
    if (isCrmNotice(notice)) requireCrm(actor);
    const fresh = await whyNotNeeded(db, notice, now);
    if (fresh?.reason) throw httpError(409, 'Este asunto ya cambió o fue atendido. Actualiza el aviso.');
    // En cartera queda como gestión de cobro del cliente (28 de octubre de 2026: «debe haber un registro»), que se ve en
    // Cuentas por cobrar; en el CRM, como gestión de la oportunidad. Las dos, además, en la trazabilidad.
    if (isCollectionNotice(notice)) {
        requireFinancial(actor);
        {
            const oneOff = !isClientCollectionNotice(notice);
            const clientId = oneOff
                ? (await db.accountsReceivable.findUnique({ where: { id: notice.subjectId }, select: { clientId: true } }))?.clientId
                : notice.subjectId;
            if (isClientCollectionNotice(notice)) {
                // El aviso agrupado cobra estas obligaciones, no todas las deudas presentes o futuras del cliente.
                const ids = body.receivableIds;
                if (!Array.isArray(ids) || !ids.length || ids.some((value) => typeof value !== 'string' || !value.trim()) || new Set(ids).size !== ids.length) {
                    throw httpError(409, 'Actualiza el aviso para revisar las obligaciones de esta gestión.');
                }
                {
                    const tx = db;
                    const currentIds = new Set(await collectionNoticeReceivableIds(tx, notice, now));
                    if (ids.length !== currentIds.size || ids.some((receivableId) => !currentIds.has(receivableId))) throw httpError(409, 'La cartera de este aviso cambió. Actualiza para revisar todas las obligaciones vigentes.');
                    for (const receivableId of ids) {
                        await recordCollectionActivity(tx, { clientId, receivableId, channel: body.channel,
                            noticeId: `${notice.id}:${receivableId}`, source: 'AVISO' }, actor, { now });
                    }
                }
            } else {
                await recordCollectionActivity(db, { clientId, receivableId: oneOff ? notice.subjectId : null, channel: body.channel, noticeId: notice.id, source: 'AVISO' }, actor, { now });
            }
        }
    } else {
        requireCrm(actor);
        await crm.addActivity(db, notice.subjectId, { type: body.channel, note: 'Registrado desde el aviso de seguimiento.', requestId: `aviso-${notice.id}` }, actor, now);
    }
    await resolve(db, notice, 'SEGUIMIENTO', now);
    const subject = await readSubjectName(db, notice);
    await traceNotice(db, NOTICE_TRACE_EVENTS.FOLLOWED_UP, { notice, subject, actor, extra: { channel: body.channel }, now, log });
    return { ok: true };
});

/**
 * Acuse personal, nunca declaración de cumplimiento ni autorización de trabajo: «Recibido» en una suspensión o
 * reactivación; «Ya la revisé» en la facturación o la renovación de la banda de Administrativa; abrir la revisión de mitad
 * de ciclo o el aviso del cierre del project manager (no el del día del corte, que se resuelve al confirmar el cierre).
 */
export const acknowledgeNotice = async (db, id, actor, { now = new Date(), log } = {}) => noticeDecisionTransaction(db, async db => {
    const notice = await ownOpenNotice(db, id, actor, now, { action: 'acknowledge' });
    if (!operationalNoticeAcknowledges(notice) && !isCycleNotice(notice)) throw httpError(400, 'Este aviso se atiende en su registro de origen.');
    if (isCycleNotice(notice)) {
        requireFinancial(actor);
        const fresh = await whyNotNeeded(db, notice, now);
        if (fresh?.reason) throw httpError(409, 'El contrato cambió. Actualiza el aviso.');
    }
    const outcome = isCycleNotice(notice) || isCycleReview(notice) ? 'REVISADO' : isInformedNotice(notice) ? 'ENTERADO' : 'RECIBIDO';
    await resolve(db, notice, outcome, now);
    await traceNotice(db, NOTICE_TRACE_EVENTS.CLOSED, { notice, actor, subject: await readSubjectName(db, notice), extra: { outcome }, now, log });
    return { ok: true };
});
export const acknowledgeOperationalNotice = acknowledgeNotice;

/** «Recordarme»: no se cierra, vuelve a la hora elegida. */
export const snoozeNotice = async (db = prisma, id, body = {}, actor, { now = new Date(), log, overduePlans } = {}) => {
    const notice = await ownOpenNotice(db, id, actor, now, { overduePlans });
    if (!noticeAllows(notice, 'snooze')) throw httpError(400, 'Este aviso se atiende en su registro de origen.');
    const until = snoozeUntil(body.option, now);
    if (!until) throw httpError(400, 'Elige cuándo te lo recuerdo.');
    await db.importantNotice.update({ where: { id: notice.id }, data: { snoozedUntil: until, decidedAt: now } });
    const subject = await readSubjectName(db, notice);
    await traceNotice(db, NOTICE_TRACE_EVENTS.SNOOZED, { notice, subject, actor, extra: { option: body.option, until: until.toISOString() }, now, log });
    return { ok: true, snoozedUntil: until };
};

// Cómo queda la oportunidad en el CRM según el resultado confirmado. Archivar no es una etapa: la oportunidad
// sale de listas, métricas y avisos con sus datos intactos (reunión del 4 de noviembre de 2026).
const WON_NOTE = 'Ya es cliente: marcada como ganada desde el aviso comercial.';
const CLOSE_STAGES = {
    PERDIDO: { payload: { stage: 'PERDIDO' }, resolution: 'PERDIDA' },
    DESCARTADO: { payload: { stage: 'DESCARTADO' }, resolution: 'DESCARTADA' },
    GANADO: { payload: { stage: 'GANADO', note: WON_NOTE }, resolution: 'GANADA' },
    ARCHIVAR: { archive: true, resolution: 'ARCHIVADA' }
};

/**
 * Todos los avisos comerciales admiten el resultado real. El motivo lo aporta la persona, no se infiere
 * del silencio del cliente. Decisión, actividad y avisos se guardan en la misma transacción nativa.
 */
export const closeReviewNotice = async (db = prisma, id, body = {}, actor, { crm = crmService, now = new Date(), log } = {}) => noticeDecisionTransaction(db, async db => {
    const notice = await ownOpenNotice(db, id, actor, now);
    if (body.outcome === NOTICE_ARCHIVE_OUTCOME) {
        if (!isCrmNotice(notice)) throw httpError(409, 'Solo una oportunidad del CRM se archiva desde el aviso.');
    } else {
        if (!noticeAllows(notice, 'close')) throw httpError(409, 'Este aviso no es una oportunidad del CRM.');
        if (!isReviewOutcome(body.outcome)) throw httpError(400, 'Elige un resultado válido para la oportunidad.');
    }
    requireCrm(actor);
    const cleared = await whyNotNeeded(db, notice, now);
    if (cleared?.reason) throw httpError(409, 'Esta oportunidad cambió o ya fue atendida. Actualiza el aviso antes de decidir.');
    const lead = await db.crmLead.findUnique({ where: { id: notice.subjectId }, select: { updatedAt: true } });
    if (body.confirmed !== true) throw httpError(400, 'Confirma el resultado que quieres registrar en la oportunidad.');
    if (!lead?.updatedAt || new Date(lead.updatedAt).toISOString() !== body.expectedUpdatedAt) throw httpError(409, 'La oportunidad cambió. Vuelve a revisar antes de confirmar.');
    const reason = String(body.reason || '').trim();
    if ((body.outcome === 'PERDIDO' && !reason) || reason.length > 1000) throw httpError(400, 'Indica el motivo de esta decisión (máximo 1000 caracteres).');
    const { payload, archive, resolution } = CLOSE_STAGES[body.outcome];
    if (archive) await crm.archiveLead(db, notice.subjectId, actor, now);
    else await crm.changeStage(db, notice.subjectId, { ...payload,
        ...(body.outcome === 'PERDIDO' ? { lostReason: reason } : body.outcome === 'DESCARTADO' ? { note: reason } : {}) }, actor, now);
    await resolve(db, notice, resolution, now);
    const subject = await readSubjectName(db, notice);
    await traceNotice(db, NOTICE_TRACE_EVENTS.CLOSED, { notice, subject, actor, extra: { outcome: body.outcome }, now, log });
    return { ok: true };
});
