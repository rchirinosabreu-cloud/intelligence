import { createNotification } from './notificationService.js';
import { activeAreaUserIds } from './teamAreaService.js';
import { followUpRecipients } from '../lib/crmFollowUpAlerts.js';

/**
 * Propuesta que venció sin respuesta (reunión del 2 de diciembre de 2026: las propuestas se quedaban emitidas y
 * vencidas sin que nadie volviera sobre ellas). El día que una propuesta emitida pasa su vigencia sin que el cliente
 * la apruebe ni se marque como rechazada, le llega un aviso de campana a quien lleva la oportunidad si es de
 * Comercial; si no, a Comercial; si no hay Comercial, a Dirección. Una sola vez por vigencia: si la propuesta se
 * vuelve a emitir y vence de nuevo, avisa otra vez. No va a la banda de abajo.
 */
export const EXPIRY_NOTICE_TYPE = 'COTIZACION_VENCIDA';
// Solo lo que venció hace poco: al estrenarse no avisa de golpe todas las vencidas de meses atrás.
const RECENT_MS = 3 * 24 * 60 * 60 * 1000;
const DIGEST_THRESHOLD = 3;
const code = (quotation) => `COT-${String(quotation.consecutive).padStart(4, '0')}`;
const clientOf = (quotation) => quotation.client_company || quotation.client_name || 'el cliente';

export const expiryReminderMessage = (quotation) => `La propuesta ${code(quotation)} de ${clientOf(quotation)} venció sin respuesta. Ábrela y vuelve a emitirla para renovar la vigencia, o márcala como rechazada.`;
export const expiryDigestMessage = (quotations) => `${quotations.length} propuestas vencieron sin respuesta: ${quotations.map(code).join(', ')}. Vuelve a emitir las que sigan en pie y marca como rechazadas las que no.`;

export const runQuotationExpiryReminders = async (db, { now = new Date(), notify = createNotification, log = console.error } = {}) => {
    const expired = (await db.quotation.findMany({
        where: { status: 'ACTIVA', expires_at: { lt: now, gte: new Date(now.getTime() - RECENT_MS) } },
        orderBy: { expires_at: 'asc' },
        select: { id: true, consecutive: true, client_name: true, client_company: true, expires_at: true, expiry_notified_for: true, lead: { select: { owner: { select: { userId: true } } } } }
    })).filter((quotation) => new Date(quotation.expiry_notified_for || 0).getTime() !== new Date(quotation.expires_at).getTime());
    if (!expired.length) return { checked: 0, sent: 0 };
    let team = await activeAreaUserIds(db, 'COMERCIAL', { module: 'cotizaciones' });
    if (!team.length) team = await activeAreaUserIds(db, 'DIRECCION', { module: 'cotizaciones' });
    const outbox = new Map();
    for (const quotation of expired) {
        // Primero se anota (la cerradura es que la vigencia avisada sea la actual) y después se avisa.
        const marked = await db.quotation.updateMany({ where: { id: quotation.id, status: 'ACTIVA', expires_at: quotation.expires_at }, data: { expiry_notified_for: quotation.expires_at } });
        if (!marked.count) continue;
        for (const userId of followUpRecipients(quotation.lead?.owner?.userId || null, team)) outbox.set(userId, [...(outbox.get(userId) || []), quotation]);
    }
    let sent = 0;
    for (const [userId, quotations] of outbox) {
        const batches = quotations.length > DIGEST_THRESHOLD
            ? [{ message: expiryDigestMessage(quotations), url: '/cotizaciones', relatedId: null }]
            : quotations.map((quotation) => ({ message: expiryReminderMessage(quotation), url: `/cotizaciones/editar/${quotation.id}`, relatedId: quotation.id }));
        for (const batch of batches) {
            try { await notify({ userId, type: EXPIRY_NOTICE_TYPE, ...batch }, { db }); sent += 1; } catch (error) { log('[Cotizaciones] Aviso de propuesta vencida no entregado:', error?.message || error); }
        }
    }
    if (!team.length) log('[Cotizaciones] Nadie de Comercial ni de Dirección tiene Cotizaciones: las propuestas vencidas quedaron anotadas sin aviso.');
    return { checked: expired.length, sent };
};
