import { userHasArea } from './teamAreaService.js';

/**
 * Papelera de cotizaciones (Francisco, 2 de diciembre de 2026: «como administradora tiene que tener la opción de
 * borrar algo que no está bien, para que no se detenga esperando un desarrollo»). Eliminar no borra la fila: la
 * cotización pasa a `ELIMINADA`, sale de las listas y su enlace público deja de abrir. Se puede restaurar a su
 * estado anterior, y el consecutivo no se reutiliza. Solo no se elimina la de un proyecto ya habilitado.
 */
export const DELETED_QUOTATION_STATUS = 'ELIMINADA';
// Comercial también (reunión del 2 de diciembre de 2026: Francys no veía «la basurita» y Francisco contaba con que sí).
const TRASH_AREAS = ['DIRECCION', 'ADMINISTRATIVA', 'COMERCIAL'];
const RESTORABLE = ['BORRADOR', 'ACTIVA', 'APROBADA', 'REEMPLAZADA', 'RECHAZADA'];

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const actorIdOf = (actor) => actor?.userId || actor?.id || null;
const code = (quotation) => `COT-${String(quotation.consecutive).padStart(4, '0')}`;

/** Administradores, Dirección, Administrativa y contable, y Comercial. */
export const canTrashQuotations = async (db, user) => {
    if (user?.role === 'ADMIN') return true;
    const userId = actorIdOf(user);
    if (!userId) return false;
    for (const area of TRASH_AREAS) if (await userHasArea(db, userId, area)) return true;
    return false;
};

const note = async (db, quotation, text, actor, now) => {
    if (!quotation.lead_id || typeof db.crmActivity?.create !== 'function') return;
    await db.crmActivity.create({ data: { leadId: quotation.lead_id, type: 'NOTA', occurredAt: now, authorId: actorIdOf(actor), note: text } });
};

export const deleteQuotation = async (db, id, actor = {}, { now = new Date() } = {}) => {
    // En una transacción y con la cerradura de la formalización, la misma que usa la habilitación: un pago o un
    // contrato que llegue a la vez no puede habilitar el proyecto de una cotización que se está eliminando.
    const run = async (tx) => {
        const quotation = await tx.quotation.findUnique({ where: { id: String(id || '') } });
        if (!quotation) throw fail(404, 'Cotización no encontrada.');
        if (quotation.status === DELETED_QUOTATION_STATUS) throw fail(409, 'Esta cotización ya está en la papelera.');
        let formalization = await tx.projectFormalization.findUnique({ where: { quotationId: quotation.id } });
        if (formalization && typeof tx.$queryRaw === 'function') {
            await tx.$queryRaw`SELECT id FROM "ProjectFormalization" WHERE id = ${formalization.id} FOR UPDATE`;
            formalization = await tx.projectFormalization.findUnique({ where: { quotationId: quotation.id } });
        }
        if (formalization?.status === 'HABILITADO') {
            throw fail(409, `El proyecto de ${code(quotation)} ya está habilitado para iniciar, así que la cotización se conserva.`);
        }
        const update = await tx.quotation.updateMany({
            where: { id: quotation.id, status: quotation.status },
            data: { status: DELETED_QUOTATION_STATUS, deleted_at: now, deleted_by_name: actor?.name || null, deleted_status: quotation.status }
        });
        if (!update.count) throw fail(409, 'La cotización cambió mientras tanto. Recarga y vuelve a intentarlo.');
        await note(tx, quotation, `${actor?.name || 'Alguien del equipo'} eliminó la cotización ${code(quotation)}. Queda en la papelera y se puede restaurar.`, actor, now);
        return { id: quotation.id, status: DELETED_QUOTATION_STATUS, code: code(quotation), hadFormalization: Boolean(formalization) };
    };
    return typeof db.$transaction === 'function' ? db.$transaction(run) : run(db);
};

export const restoreQuotation = async (db, id, actor = {}, { now = new Date() } = {}) => {
    const quotation = await db.quotation.findUnique({ where: { id: String(id || '') } });
    if (!quotation) throw fail(404, 'Cotización no encontrada.');
    if (quotation.status !== DELETED_QUOTATION_STATUS) throw fail(409, 'Esta cotización no está en la papelera.');
    const status = RESTORABLE.includes(quotation.deleted_status) ? quotation.deleted_status : 'BORRADOR';
    await db.quotation.updateMany({
        where: { id: quotation.id, status: DELETED_QUOTATION_STATUS },
        data: { status, deleted_at: null, deleted_by_name: null, deleted_status: null }
    });
    await note(db, quotation, `${actor?.name || 'Alguien del equipo'} restauró la cotización ${code(quotation)} desde la papelera.`, actor, now);
    return { id: quotation.id, status, code: code(quotation) };
};
