import { buildQuotationReviewRequest, generateQuotationReview, normalizeQuotationReview, REVIEW_NOTES_MAX_CHARS } from './quotationReviewAi.js';

const rejected = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const key = (value) => String(value || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\b(s\.?a\.?s\.?|s\.?a\.?|ltda\.?)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const PREVIOUS_STATUSES = ['ACTIVA', 'APROBADA', 'RECHAZADA', 'REEMPLAZADA'];

/** Las últimas propuestas emitidas al mismo cliente (por nombre de empresa o de contacto), sin la que se está revisando. */
export const previousQuotationsForClient = async (db, { company, name, exceptId = null, take = 5 } = {}) => {
    const wanted = [key(company), key(name)].filter(Boolean);
    if (!wanted.length) return [];
    const rows = await db.quotation.findMany({
        where: { status: { in: PREVIOUS_STATUSES }, ...(exceptId ? { id: { not: exceptId } } : {}) },
        orderBy: { created_at: 'desc' }, take: 400,
        select: { id: true, consecutive: true, status: true, client_company: true, client_name: true, currency: true, total_amount: true, items: true, created_at: true }
    });
    return rows
        .filter(row => (key(row.client_company) && key(row.client_company) === key(company)) || (!key(row.client_company) && !key(company) && key(row.client_name) === key(name)))
        .slice(0, take)
        .map(row => ({ ...row, consecutive_formatted: `COT-${String(row.consecutive).padStart(4, '0')}`, items: Array.isArray(row.items) ? row.items : [] }));
};

/**
 * Revisa la propuesta que la persona tiene en pantalla (guardada o no). No guarda ni cambia nada: devuelve la lectura
 * de Bria y con qué la hizo, para que quien cotiza sepa si se apoyó en notas y en propuestas anteriores.
 */
export const reviewQuotation = async (db, { quotation, notes = '', quotationId = null } = {}, { generate = generateQuotationReview, signal } = {}) => {
    if (!quotation || typeof quotation !== 'object' || !Array.isArray(quotation.items) || !quotation.items.length) throw rejected('Agrega al menos un servicio para que Bria pueda revisar la propuesta.');
    const meetingNotes = String(notes || '');
    if (meetingNotes.length > REVIEW_NOTES_MAX_CHARS) throw rejected('Las notas son demasiado largas. Pega solo la reunión con este cliente.', 413);
    const previous = await previousQuotationsForClient(db, { company: quotation.client_company, name: quotation.client_name, exceptId: quotationId });
    let answer;
    try {
        answer = await generate(buildQuotationReviewRequest({ quotation, notes: meetingNotes, previous, signal }));
    } catch (error) {
        console.error('[Cotizaciones] Bria no pudo revisar la propuesta:', error?.message || error);
        throw rejected('Bria no pudo revisar la propuesta en este momento. Intenta de nuevo en un minuto.', 502);
    }
    return { ...normalizeQuotationReview(answer.review), usedNotes: Boolean(meetingNotes.trim()),
        previous: previous.map(row => ({ id: row.id, consecutive: row.consecutive_formatted, status: row.status, date: row.created_at })) };
};
