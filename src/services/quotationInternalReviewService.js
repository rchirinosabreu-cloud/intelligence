import { memberHasArea } from '../lib/teamAreas.js';
import { hasModulePermission } from '../config/security.js';
import { createNotification } from './notificationService.js';

/**
 * Revisión interna de una propuesta (Francisco, 2 de diciembre de 2026, reunión «Revisión cotización clientes»: que
 * Comercial mande propuestas sin que él tenga que perseguirlas, pero con su visto bueno cuando haga falta). Quien
 * cotiza le pide a alguien del equipo que la revise; esa persona responde «Aprobada para enviar» o pide cambios.
 * Es un acuerdo entre personas, no un freno: la propuesta se puede seguir editando, emitiendo y enviando.
 */
export const REVIEW_PENDING = 'PEDIDA', REVIEW_APPROVED = 'APROBADA', REVIEW_CHANGES = 'CAMBIOS';
const REVIEWABLE = ['BORRADOR', 'ACTIVA'];
const NOTICE_TYPE = 'COTIZACION_REVISION';
const CLEARED = {
    review_status: null, review_requested_at: null, review_requested_by_id: null, review_requested_by_name: null,
    review_reviewer_id: null, review_reviewer_name: null, review_note: null, review_answer: null, review_answered_at: null,
    review_edited_after: false
};

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const actorIdOf = (actor) => actor?.userId || actor?.id || null;
const code = (quotation) => `COT-${String(quotation.consecutive).padStart(4, '0')}`;
const clientOf = (quotation) => quotation.client_company || quotation.client_name || 'el cliente';
const clean = (text) => String(text || '').trim().slice(0, 5000);
const first = (name) => String(name || '').trim().split(/\s+/)[0] || 'Alguien del equipo';
const urlOf = (quotation) => `/cotizaciones/editar/${quotation.id}`;

/**
 * A quién se le puede pedir la revisión: toda cuenta activa que entra a Cotizaciones. Dirección va primero.
 * No se exige la ficha de Equipo activa ni enlazada (Rodny, 3 de diciembre de 2026: «Rodny lo tiene, también Camila…
 * es raro eso»): quien puede abrir la propuesta puede revisarla, aunque su ficha de Equipo esté sin enlazar.
 */
export const quotationReviewers = async (db, actor = {}) => {
    const users = await db.user.findMany({
        where: { isActive: true },
        select: { id: true, name: true, role: true, modulePermissions: true, teamMember: { select: { name: true, role: true, areas: true } } }
    });
    const me = actorIdOf(actor);
    return users
        .filter((user) => user.id !== me && hasModulePermission(user, 'cotizaciones'))
        .map((user) => ({ id: user.id, name: user.teamMember?.name || user.name, direction: memberHasArea(user.teamMember, 'DIRECCION') }))
        .sort((a, b) => Number(b.direction) - Number(a.direction) || a.name.localeCompare(b.name, 'es'));
};

const notify = async (notifier, db, data) => {
    try { await notifier({ type: NOTICE_TYPE, ...data }, { db }); } catch (error) { console.error('[Cotizaciones] El aviso de revisión no salió:', error?.message || error); }
};

const load = async (db, id) => {
    const quotation = await db.quotation.findUnique({ where: { id: String(id || '') } });
    if (!quotation) throw fail(404, 'Cotización no encontrada.');
    return quotation;
};
const save = async (db, quotation, data) => {
    const update = await db.quotation.updateMany({ where: { id: quotation.id, status: quotation.status }, data });
    if (!update.count) throw fail(409, 'La cotización cambió mientras tanto. Recarga y vuelve a intentarlo.');
};

export const requestQuotationReview = async (db, id, { reviewerId, note = '' } = {}, actor = {}, { now = new Date(), notifier = createNotification } = {}) => {
    const quotation = await load(db, id);
    if (!REVIEWABLE.includes(quotation.status)) throw fail(409, 'Solo se pide revisión de una propuesta en borrador o emitida.');
    const reviewer = (await quotationReviewers(db, actor)).find((person) => person.id === String(reviewerId || ''));
    if (!reviewer) throw fail(400, 'Elige a quién le pides la revisión.');
    const text = clean(note);
    await save(db, quotation, {
        ...CLEARED, review_status: REVIEW_PENDING, review_requested_at: now, review_requested_by_id: actorIdOf(actor),
        review_requested_by_name: actor?.name || null, review_reviewer_id: reviewer.id, review_reviewer_name: reviewer.name, review_note: text || null
    });
    await notify(notifier, db, {
        userId: reviewer.id, actorId: actorIdOf(actor), relatedId: quotation.id, url: urlOf(quotation),
        message: `${first(actor?.name)} te pide revisar la propuesta ${code(quotation)} de ${clientOf(quotation)}${text ? `: ${text.slice(0, 300)}` : '.'}`
    });
    return { id: quotation.id, code: code(quotation), review_status: REVIEW_PENDING, reviewer: reviewer.name };
};

/** Responde quien recibió el pedido; Dirección y un administrador también pueden, por si esa persona no está. */
export const canAnswerQuotationReview = async (db, quotation, actor = {}) => {
    const me = actorIdOf(actor);
    if (!me) return false;
    if (quotation.review_reviewer_id === me || actor?.role === 'ADMIN') return true;
    if (typeof db.teamMember?.findFirst !== 'function') return false;
    return memberHasArea(await db.teamMember.findFirst({ where: { userId: me }, select: { role: true, areas: true } }), 'DIRECCION');
};

export const answerQuotationReview = async (db, id, { approved, note = '' } = {}, actor = {}, { now = new Date(), notifier = createNotification } = {}) => {
    const quotation = await load(db, id);
    if (quotation.review_status !== REVIEW_PENDING) throw fail(409, 'Esta propuesta no tiene una revisión pendiente.');
    if (!(await canAnswerQuotationReview(db, quotation, actor))) throw fail(403, `La revisión la responde ${quotation.review_reviewer_name || 'quien la recibió'} o Dirección.`);
    const text = clean(note);
    if (!approved && !text) throw fail(400, 'Escribe qué hay que cambiar.');
    const status = approved ? REVIEW_APPROVED : REVIEW_CHANGES;
    await save(db, quotation, { review_status: status, review_answer: text || null, review_answered_at: now, review_reviewer_id: actorIdOf(actor), review_reviewer_name: actor?.name || quotation.review_reviewer_name, review_edited_after: false });
    if (quotation.review_requested_by_id && quotation.review_requested_by_id !== actorIdOf(actor)) {
        await notify(notifier, db, {
            userId: quotation.review_requested_by_id, actorId: actorIdOf(actor), relatedId: quotation.id, url: urlOf(quotation),
            message: approved
                ? `${first(actor?.name)} aprobó para enviar la propuesta ${code(quotation)} de ${clientOf(quotation)}${text ? `: ${text.slice(0, 300)}` : '.'}`
                : `${first(actor?.name)} pide cambios en la propuesta ${code(quotation)} de ${clientOf(quotation)}: ${text.slice(0, 300)}`
        });
    }
    return { id: quotation.id, code: code(quotation), review_status: status };
};

/** Quien la pidió (o Dirección) retira el pedido: la propuesta queda sin revisión. */
export const cancelQuotationReview = async (db, id, actor = {}) => {
    const quotation = await load(db, id);
    if (quotation.review_status !== REVIEW_PENDING) throw fail(409, 'Esta propuesta no tiene una revisión pendiente.');
    if (quotation.review_requested_by_id !== actorIdOf(actor) && !(await canAnswerQuotationReview(db, quotation, actor))) throw fail(403, `El pedido lo retira ${quotation.review_requested_by_name || 'quien lo hizo'}.`);
    await save(db, quotation, CLEARED);
    return { id: quotation.id, code: code(quotation), review_status: null };
};

/** Lo que la pantalla necesita para mostrar la revisión y saber qué puede hacer esta persona. */
export const readQuotationReview = async (db, id, actor = {}) => {
    const quotation = await load(db, id);
    const pending = quotation.review_status === REVIEW_PENDING;
    return {
        id: quotation.id, code: code(quotation), reviewable: REVIEWABLE.includes(quotation.status),
        review: quotation.review_status ? {
            status: quotation.review_status, requestedAt: quotation.review_requested_at, requestedByName: quotation.review_requested_by_name,
            reviewerId: quotation.review_reviewer_id, reviewerName: quotation.review_reviewer_name, note: quotation.review_note,
            answer: quotation.review_answer, answeredAt: quotation.review_answered_at, editedAfter: Boolean(quotation.review_edited_after)
        } : null,
        mine: pending && quotation.review_requested_by_id === actorIdOf(actor),
        canAnswer: pending && await canAnswerQuotationReview(db, quotation, actor)
    };
};

/** Al guardar cambios en una propuesta ya aprobada para enviar, la aprobación sigue pero avisa que cambió después. */
export const reviewAfterEdit = (existing) => existing?.review_status === REVIEW_APPROVED ? { review_edited_after: true } : {};
