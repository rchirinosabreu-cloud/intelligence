import prisma from '../lib/prisma.js';
import { ADOPTION_NOTE, clientNameKey } from './projectFormalizationService.js';

export { ADOPTION_NOTE };

/**
 * Traer a Formalización una propuesta aprobada que nunca tuvo tarjeta (Elisa, 2 de diciembre de 2026, FoobeSpain: «¿dónde
 * está el contrato que se cargó inicialmente para prestar el servicio de la cotización 022? … yo no voy a cargar un
 * otrosí en esa propuesta 050 porque ese no es el servicio que yo estoy prestando»). Formalización empezó el 29 de
 * octubre de 2026 y solo abre tarjeta a lo aprobado desde ese día; lo anterior se formalizó a mano y no tenía dónde
 * guardar su contrato ni su otrosí.
 *
 * La tarjeta nace **habilitada**: el servicio ya se presta. No crea cuentas por cobrar (ya se cobraron por fuera), no
 * pide anticipo y no avisa a nadie. Queda bajo la ficha del cliente desde la que se trae.
 */
const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const actorIdOf = (actor) => actor?.userId || actor?.id || null;
const code = (quotation) => `COT-${String(quotation.consecutive).padStart(4, '0')}`;

/** Las aprobadas sin tarjeta, primero las que se llaman como este cliente. */
export const listAdoptableQuotations = async (db = prisma, clientId = null) => {
    const [approved, client] = await Promise.all([
        db.quotation.findMany({
            where: { status: 'APROBADA' }, orderBy: { accepted_at: 'desc' }, take: 300,
            select: { id: true, consecutive: true, client_name: true, client_company: true, total_amount: true, currency: true, accepted_at: true }
        }),
        clientId ? db.client.findUnique({ where: { id: String(clientId) }, select: { id: true, name: true, legalName: true } }) : null
    ]);
    const taken = new Set((await db.projectFormalization.findMany({ where: { quotationId: { in: approved.map((item) => item.id) } }, select: { quotationId: true } })).map((item) => item.quotationId));
    const keys = [client?.name, client?.legalName].map(clientNameKey).filter(Boolean);
    const sameClient = (quotation) => [quotation.client_company, quotation.client_name].map(clientNameKey).filter(Boolean)
        .some((key) => keys.some((wanted) => key === wanted || key.startsWith(`${wanted} `) || wanted.startsWith(`${key} `)));
    const items = approved.filter((item) => !taken.has(item.id)).map((item) => ({
        id: item.id, code: code(item), clientName: item.client_name, company: item.client_company || null,
        total: Number(item.total_amount) || 0, currency: item.currency || 'COP', acceptedAt: item.accepted_at, sameClient: sameClient(item)
    }));
    return { items: items.sort((a, b) => Number(b.sameClient) - Number(a.sameClient)) };
};

export const adoptApprovedQuotation = async (db = prisma, { quotationId, clientId } = {}, actor = {}, { now = new Date() } = {}) => {
    const run = async (tx) => {
        const quotation = await tx.quotation.findUnique({ where: { id: String(quotationId || '') } });
        if (!quotation) throw fail(404, 'Esa cotización ya no existe.');
        if (quotation.status !== 'APROBADA') throw fail(409, `${code(quotation)} no está aprobada.`);
        const client = await tx.client.findUnique({ where: { id: String(clientId || '') }, select: { id: true, name: true } });
        if (!client) throw fail(404, 'Ese cliente ya no está disponible.');
        if (await tx.projectFormalization.findUnique({ where: { quotationId: quotation.id } })) throw fail(409, `${code(quotation)} ya tiene su tarjeta en Formalización.`);
        const formalization = await tx.projectFormalization.create({
            data: {
                quotationId: quotation.id, clientId: client.id, advanceReceivableId: null, status: 'HABILITADO',
                requestedAt: now, requestedById: actorIdOf(actor), enabledAt: quotation.accepted_at || now, projectManagerNotified: true,
                requiresContract: true, requiresAdvance: false, requirementsNote: ADOPTION_NOTE,
                requirementsChangedAt: now, requirementsChangedById: actorIdOf(actor), requirementsChangedByName: actor?.name || null
            }
        });
        await tx.financialAuditEvent.create({
            data: { entityType: 'ProjectFormalization', entityId: formalization.id, action: 'CREATE', actorId: actorIdOf(actor), after: JSON.parse(JSON.stringify({ ...formalization, operation: 'ADOPT', quotation: code(quotation), client: client.name })) }
        });
        return { id: formalization.id, code: code(quotation), clientName: client.name };
    };
    try {
        return typeof db.$transaction === 'function' ? await db.$transaction(run) : await run(db);
    } catch (error) {
        if (error?.code === 'P2002') throw fail(409, 'Esa cotización ya tiene su tarjeta en Formalización.');
        throw error;
    }
};
