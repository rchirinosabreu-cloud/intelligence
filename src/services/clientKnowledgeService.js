import prisma from '../lib/prisma.js';
import {
    KNOWLEDGE_LIMITS,
    KNOWLEDGE_SECTIONS,
    KNOWLEDGE_STATUS,
    knowledgeCompleteness,
    normalizeKnowledgeInput,
    normalizeProductInput
} from '../lib/clientKnowledge.js';

// Conocimiento del cliente (4 de diciembre de 2026). Leer es de quien tiene Clientes (la ruta se monta con
// `requireModulePermission('clientes')`); escribir pide `canEditKnowledge`, comprobado en la ruta.

const failure = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const actorId = (user) => user?.userId || user?.id || null;
const asSections = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});

const presentProduct = (row) => ({
    id: row.id, name: row.name, description: row.description, price: row.price,
    category: row.category, url: row.url, active: row.active, updatedAt: row.updatedAt
});

export function presentKnowledge(client, knowledge, products = []) {
    const sections = asSections(knowledge?.sections);
    return {
        client: { id: client.id, name: client.name, slug: client.slug },
        knowledge: knowledge ? {
            id: knowledge.id,
            sections,
            strategyFrom: knowledge.strategyFrom,
            strategyUntil: knowledge.strategyUntil,
            revision: knowledge.revision,
            updatedAt: knowledge.updatedAt
        } : null,
        products: products.map(presentProduct),
        completeness: knowledgeCompleteness(sections, products)
    };
}

export function clientKnowledgeService({ db = prisma } = {}) {
    const findClient = async (clientId) => {
        const client = await db.client.findUnique({ where: { id: String(clientId || '') }, select: { id: true, name: true, slug: true } });
        if (!client) throw failure('Ese cliente no existe.', 404);
        return client;
    };
    const productsOf = (clientId) => db.clientProduct.findMany({ where: { clientId }, orderBy: [{ active: 'desc' }, { category: 'asc' }, { name: 'asc' }], take: KNOWLEDGE_LIMITS.products });
    const read = async (client) => presentKnowledge(
        client,
        await db.clientKnowledge.findUnique({ where: { clientId: client.id } }),
        await productsOf(client.id)
    );

    return {
        async get(clientId) {
            return read(await findClient(clientId));
        },

        /**
         * Guarda todas las secciones. Una sección que cambia de texto guarda quién y cuándo. `revision` es la
         * que vio la persona: si otra guardó antes, se avisa y no se pisa (409).
         */
        async save(clientId, input = {}, user) {
            const client = await findClient(clientId);
            const { knowledge, problems } = normalizeKnowledgeInput(input);
            if (problems.length) throw failure(problems[0]);
            const expected = input.revision == null ? null : Number(input.revision);
            const existing = await db.clientKnowledge.findUnique({ where: { clientId: client.id } });
            const before = asSections(existing?.sections);
            const now = new Date().toISOString();
            const who = user?.name || user?.email || null;
            const sections = {};
            for (const [key, entry] of Object.entries(knowledge.sections)) {
                const old = before[key];
                const same = old && old.text === entry.text && old.status === entry.status && (old.source || null) === entry.source;
                const keepPrivate = old?.restrictedTo && entry.status === KNOWLEDGE_STATUS.DRAFT ? { restrictedTo: old.restrictedTo } : {};
                sections[key] = same ? old : { ...entry, ...keepPrivate, updatedAt: now, updatedByName: who };
            }
            const data = { sections, strategyFrom: knowledge.strategyFrom, strategyUntil: knowledge.strategyUntil, updatedById: actorId(user) };
            if (!existing) {
                await db.clientKnowledge.create({ data: { ...data, clientId: client.id, createdById: actorId(user) } });
            } else {
                // `revision: null` es la ficha vacía que vio la persona: si alguien la creó mientras tanto, no se pisa.
                const sawEmpty = Object.hasOwn(input, 'revision') && input.revision == null;
                if (sawEmpty || (expected != null && expected !== existing.revision)) {
                    throw failure('Alguien guardó este conocimiento mientras lo editabas. Recarga para ver sus cambios antes de guardar los tuyos.', 409);
                }
                const result = await db.clientKnowledge.updateMany({ where: { id: existing.id, revision: existing.revision }, data: { ...data, revision: { increment: 1 } } });
                if (result.count !== 1) throw failure('Alguien guardó este conocimiento a la vez. Recarga e inténtalo de nuevo.', 409);
            }
            return read(client);
        },

        /** Aprueba una sección en borrador tal como está. */
        async approveSection(clientId, key, user) {
            const client = await findClient(clientId);
            if (!KNOWLEDGE_SECTIONS.some((section) => section.key === key)) throw failure('Esa sección no existe.');
            const existing = await db.clientKnowledge.findUnique({ where: { clientId: client.id } });
            const sections = asSections(existing?.sections);
            if (!sections[key]?.text) throw failure('Esa sección está vacía.');
            if (sections[key].restrictedTo && sections[key].restrictedTo !== actorId(user)) throw failure('Este borrador usa correos o documentos privados: solo quien lo pidió puede aprobarlo.', 403);
            const { restrictedTo: _private, ...entry } = sections[key];
            const next = { ...sections, [key]: { ...entry, status: KNOWLEDGE_STATUS.APPROVED, approvedAt: new Date().toISOString(), approvedByName: user?.name || null } };
            const result = await db.clientKnowledge.updateMany({ where: { id: existing.id, revision: existing.revision }, data: { sections: next, updatedById: actorId(user), revision: { increment: 1 } } });
            if (result.count !== 1) throw failure('Alguien cambió este conocimiento a la vez. Recarga e inténtalo de nuevo.', 409);
            return read(client);
        },

        async saveProduct(clientId, productId, input = {}, user) {
            const client = await findClient(clientId);
            const { product, problems } = normalizeProductInput(input);
            if (problems.length) throw failure(problems[0]);
            if (productId) {
                const result = await db.clientProduct.updateMany({ where: { id: String(productId), clientId: client.id }, data: { ...product, updatedById: actorId(user) } });
                if (result.count !== 1) throw failure('Ese producto ya no existe.', 404);
            } else {
                const count = await db.clientProduct.count({ where: { clientId: client.id } });
                if (count >= KNOWLEDGE_LIMITS.products) throw failure(`El catálogo llegó a ${KNOWLEDGE_LIMITS.products} productos. Desactiva o borra los que ya no se venden.`);
                await db.clientProduct.create({ data: { ...product, clientId: client.id, createdById: actorId(user), updatedById: actorId(user) } });
            }
            return read(client);
        },

        async removeProduct(clientId, productId) {
            const client = await findClient(clientId);
            const result = await db.clientProduct.deleteMany({ where: { id: String(productId || ''), clientId: client.id } });
            if (result.count !== 1) throw failure('Ese producto ya no existe.', 404);
            return read(client);
        }
    };
}
