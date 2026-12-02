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

const nameKeys = (...names) => names.map(clientNameKey).filter(Boolean);
const sameName = (left, right) => left.some((key) => right.some((wanted) => key === wanted || key.startsWith(`${wanted} `) || wanted.startsWith(`${key} `)));

/**
 * Las aprobadas sin tarjeta, cada una con el cliente de Formalización que se llama igual (`clientId`). La pantalla solo
 * ofrece traerla en ese cliente (Rodny, 2 de diciembre de 2026: el aviso no debe salirle a cada cliente); las que no
 * coinciden con nadie no se ofrecen.
 */
export const listAdoptableQuotations = async (db = prisma) => {
    const [approved, cards] = await Promise.all([
        db.quotation.findMany({
            where: { status: 'APROBADA' }, orderBy: { accepted_at: 'desc' }, take: 300,
            select: { id: true, consecutive: true, client_name: true, client_company: true, total_amount: true, currency: true, accepted_at: true }
        }),
        db.projectFormalization.findMany({ select: { quotationId: true, clientId: true }, take: 2000 })
    ]);
    const taken = new Set(cards.map((item) => item.quotationId));
    const pending = approved.filter((item) => !taken.has(item.id));
    const clientIds = [...new Set(cards.map((item) => item.clientId).filter(Boolean))];
    const clients = pending.length && clientIds.length ? await db.client.findMany({ where: { id: { in: clientIds } }, select: { id: true, name: true, legalName: true } }) : [];
    const items = [];
    for (const item of pending) {
        const keys = nameKeys(item.client_company, item.client_name);
        const matches = clients.filter((client) => sameName(keys, nameKeys(client.name, client.legalName)));
        // Solo si coincide con un único cliente: entre dos del mismo nombre no se adivina.
        if (matches.length !== 1) continue;
        items.push({ id: item.id, code: code(item), clientId: matches[0].id, clientName: item.client_name, company: item.client_company || null, total: Number(item.total_amount) || 0, currency: item.currency || 'COP', acceptedAt: item.accepted_at });
    }
    return { items };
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
