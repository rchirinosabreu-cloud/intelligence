// Formalización agrupada por cliente (Rodny y Elisa, 2 de diciembre de 2026: con FoobeSpain, el otrosí de diciembre
// estaba en la tarjeta de la propuesta del catálogo y Elisa buscaba la de redes). Cada cliente reúne sus propuestas,
// su contrato vigente y todos sus otrosíes, suba quien los suba y en la tarjeta que sea.
const time = (value) => (value ? new Date(value).getTime() : 0);
const nameOf = (item) => item.client?.name || item.quotation?.company || item.quotation?.clientName || 'Cliente';

export function groupFormalizations(items = []) {
    const groups = new Map();
    for (const item of items) {
        const key = item.client?.id || `sin-cliente:${nameOf(item).toLowerCase()}`;
        if (!groups.has(key)) groups.set(key, { key, clientId: item.client?.id || null, name: nameOf(item), contract: item.contract || null, items: [], otrosis: [] });
        const group = groups.get(key);
        group.items.push(item);
        if (!group.contract && item.contract) group.contract = item.contract;
        for (const document of item.documents || []) {
            if (document.kind === 'OTROSI' && !document.voidedAt) group.otrosis.push({ ...document, quotationCode: item.quotation?.code || null });
        }
    }
    return [...groups.values()].map((group) => ({
        ...group,
        pending: group.items.filter((item) => item.status !== 'HABILITADO').length,
        otrosis: group.otrosis.sort((a, b) => time(b.uploadedAt) - time(a.uploadedAt)),
        latest: Math.max(...group.items.map((item) => time(item.requestedAt))),
    })).sort((a, b) => Number(b.pending > 0) - Number(a.pending > 0) || b.latest - a.latest || a.name.localeCompare(b.name, 'es'));
}

/** Las tarjetas de un cliente: lo que falta formalizar primero, y lo más reciente arriba. */
export const orderedFormalizations = (items) => [...items].sort((a, b) => Number(a.status === 'HABILITADO') - Number(b.status === 'HABILITADO') || time(b.requestedAt) - time(a.requestedAt));

/** Busca por cliente o por código de propuesta, sin tildes ni mayúsculas. */
const plain = (text) => String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const matchesFormalizationSearch = (group, query) => {
    const term = plain(query).trim();
    if (!term) return true;
    return plain(group.name).includes(term) || group.items.some((item) => plain(item.quotation?.code).includes(term) || plain(item.quotation?.company).includes(term));
};
