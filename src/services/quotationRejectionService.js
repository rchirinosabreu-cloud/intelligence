/**
 * Propuesta rechazada (Francisco, 2 de diciembre de 2026, reunión «Revisión cotización clientes»: «si ya un cliente me
 * rechazó … tiene que salir rechazada, para que me pongan otro color»). Antes solo se podía dejar como activa o
 * borrarla, y se perdía el rastro de que se cotizó. Rechazar conserva la cotización en el historial con su motivo, su
 * enlace público deja de abrir y, si resulta que el cliente sí la quiere, «Reabrir» la devuelve a como estaba.
 */
export const REJECTED_QUOTATION_STATUS = 'RECHAZADA';
const REJECTABLE = ['BORRADOR', 'ACTIVA'];

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const actorIdOf = (actor) => actor?.userId || actor?.id || null;
const code = (quotation) => `COT-${String(quotation.consecutive).padStart(4, '0')}`;
const who = (actor) => actor?.name || 'Alguien del equipo';

// Que el cliente dijo que no es una respuesta suya: cuenta como gestión y detiene los avisos de «días sin respuesta».
const record = async (db, quotation, type, text, actor, now) => {
    if (!quotation.lead_id || typeof db.crmActivity?.create !== 'function') return;
    try {
        await db.crmActivity.create({ data: { leadId: quotation.lead_id, type, occurredAt: now, authorId: actorIdOf(actor), note: text } });
        if (type === 'RESPUESTA_CLIENTE' && typeof db.crmLead?.updateMany === 'function') await db.crmLead.updateMany({ where: { id: quotation.lead_id }, data: { lastActivityAt: now } });
    } catch (error) {
        console.error('[Cotizaciones] La nota del rechazo no quedó en el CRM:', error?.message || error);
    }
};

export const rejectQuotation = async (db, id, { reason = '' } = {}, actor = {}, { now = new Date() } = {}) => {
    const quotation = await db.quotation.findUnique({ where: { id: String(id || '') } });
    if (!quotation) throw fail(404, 'Cotización no encontrada.');
    if (quotation.status === REJECTED_QUOTATION_STATUS) throw fail(409, 'Esta cotización ya está marcada como rechazada.');
    if (quotation.status === 'APROBADA') throw fail(409, 'Esta cotización ya fue aprobada por el cliente.');
    if (!REJECTABLE.includes(quotation.status)) throw fail(409, 'Esta cotización no se puede marcar como rechazada en su estado actual.');
    const text = String(reason || '').trim().slice(0, 2000);
    const update = await db.quotation.updateMany({
        where: { id: quotation.id, status: quotation.status },
        data: { status: REJECTED_QUOTATION_STATUS, rejected_at: now, rejected_by_name: actor?.name || null, rejected_reason: text || null, rejected_status: quotation.status }
    });
    if (!update.count) throw fail(409, 'La cotización cambió mientras tanto. Recarga y vuelve a intentarlo.');
    await record(db, quotation, 'RESPUESTA_CLIENTE', `El cliente no aceptó la propuesta ${code(quotation)}${text ? `: ${text}` : '.'} La registró ${who(actor)}.`, actor, now);
    return { id: quotation.id, status: REJECTED_QUOTATION_STATUS, code: code(quotation) };
};

export const reopenQuotation = async (db, id, actor = {}, { now = new Date() } = {}) => {
    const quotation = await db.quotation.findUnique({ where: { id: String(id || '') } });
    if (!quotation) throw fail(404, 'Cotización no encontrada.');
    if (quotation.status !== REJECTED_QUOTATION_STATUS) throw fail(409, 'Esta cotización no está marcada como rechazada.');
    const status = REJECTABLE.includes(quotation.rejected_status) ? quotation.rejected_status : 'BORRADOR';
    const update = await db.quotation.updateMany({
        where: { id: quotation.id, status: REJECTED_QUOTATION_STATUS },
        data: { status, rejected_at: null, rejected_by_name: null, rejected_reason: null, rejected_status: null }
    });
    if (!update.count) throw fail(409, 'La cotización cambió mientras tanto. Recarga y vuelve a intentarlo.');
    await record(db, quotation, 'NOTA', `${who(actor)} reabrió la propuesta ${code(quotation)}, que estaba marcada como rechazada.`, actor, now);
    return { id: quotation.id, status, code: code(quotation) };
};
