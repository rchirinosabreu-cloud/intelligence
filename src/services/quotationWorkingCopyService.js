/**
 * Copia de trabajo de una cotización (Rodny, 2 de diciembre de 2026: «¿no sería mejor que las cotizaciones fueran como
 * un documento en Google Docs? algo vivo y que yo pueda ver lo que la otra persona está haciendo»).
 *
 * Lo que se escribe en el formulario se guarda solo, cada pocos segundos, en esta copia. **El cliente nunca la ve**:
 * su enlace y el PDF salen de la cotización guardada, y la copia solo pasa a ser la cotización cuando alguien pulsa
 * guardar o emitir (que la borra). Mientras tanto sirve para tres cosas: no perder lo escrito, que quien llega después
 * vea en vivo cómo va, y que tomar el control siga desde donde iba la otra persona.
 *
 * Guarda el estado del formulario tal cual; no calcula totales ni valida precios, eso sigue ocurriendo al guardar.
 */
import { quotationLockHeldByOther } from './quotationEditLockService.js';

export const WORKING_COPY_MAX_BYTES = 4_000_000;
const EDITABLE = ['BORRADOR', 'ACTIVA'];

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const actorIdOf = (actor) => String(actor?.userId || actor?.id || '');
const publicCopy = (row) => row ? { form: row.form, revision: row.revision, byId: row.updatedById, byName: row.updatedByName, updatedAt: row.updatedAt } : null;

/** La seña con la que una pantalla que mira sabe si algo cambió: la revisión de la copia y la fecha de lo guardado. */
export const workingCopyLiveKey = async (db, quotationId) => {
    const id = String(quotationId || '');
    const [copy, quotation] = await Promise.all([
        db.quotationWorkingCopy.findUnique({ where: { quotationId: id }, select: { revision: true } }),
        db.quotation.findUnique({ where: { id }, select: { updated_at: true } })
    ]);
    return `${copy?.revision ?? 0}:${quotation?.updated_at ? new Date(quotation.updated_at).toISOString() : ''}`;
};

export const readWorkingCopy = async (db, quotationId) => {
    const row = await db.quotationWorkingCopy.findUnique({ where: { quotationId: String(quotationId || '') } });
    return { copy: publicCopy(row) };
};

const assertWritable = async (db, id, actor) => {
    const quotation = await db.quotation.findUnique({ where: { id }, select: { id: true, status: true } });
    if (!quotation) throw fail(404, 'Cotización no encontrada.');
    if (!EDITABLE.includes(quotation.status)) throw fail(409, 'Esta cotización ya no se puede editar.');
    const editor = await quotationLockHeldByOther(db, id, actor);
    if (editor) throw fail(409, `${editor.userName} está editando esta cotización.`);
};

export const saveWorkingCopy = async (db, quotationId, form, actor = {}, { now = new Date() } = {}) => {
    const id = String(quotationId || '');
    if (!form || typeof form !== 'object' || Array.isArray(form)) throw fail(400, 'No llegó el contenido del formulario.');
    if (JSON.stringify(form).length > WORKING_COPY_MAX_BYTES) throw fail(413, 'La propuesta es demasiado grande para el guardado automático. Guárdala con el botón.');
    await assertWritable(db, id, actor);
    const data = { form, updatedById: actorIdOf(actor), updatedByName: String(actor?.name || 'Alguien del equipo').slice(0, 200), updatedAt: now };
    const row = await db.quotationWorkingCopy.upsert({ where: { quotationId: id }, create: { quotationId: id, revision: 1, ...data }, update: { ...data, revision: { increment: 1 } } });
    return { revision: row.revision, updatedAt: row.updatedAt };
};

export const clearWorkingCopy = async (db, quotationId, actor = {}) => {
    const id = String(quotationId || '');
    const editor = await quotationLockHeldByOther(db, id, actor);
    if (editor) throw fail(409, `${editor.userName} está editando esta cotización.`);
    await db.quotationWorkingCopy.deleteMany({ where: { quotationId: id } });
    return { cleared: true };
};

/** Tras guardar o emitir: lo escrito ya es la cotización. Un fallo aquí no deshace el guardado. */
export const dropWorkingCopyAfterSave = async (db, quotationId) => {
    try { await db.quotationWorkingCopy.deleteMany({ where: { quotationId: String(quotationId || '') } }); }
    catch (error) { console.error('[Cotizaciones] La copia de trabajo no se limpió tras guardar:', error?.message || error); }
};
