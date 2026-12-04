import { KNOWLEDGE_STATUS } from '../lib/clientKnowledge.js';

// Llenado inicial del conocimiento de todos los clientes (Rodny, 4 de diciembre de 2026: «no quiero borradores ni la
// opción de armar borrador, quiero que montes la info del conocimiento de cada cliente, con todo lo que tienes… igual
// todo eso lo puedo editar yo»). Después del arranque, uno por uno y sin frenar el servidor, Bria arma la ficha de cada
// cliente vigente que aún no tiene una y la deja APROBADA. Lo que estaba en borrador pasa a aprobado tal cual.
// Idempotente: un cliente con ficha (aunque haya quedado vacía por falta de fuentes) no se vuelve a llenar.
// `CLIENT_KNOWLEDGE_AUTOFILL=off` lo apaga.

const wait = (ms) => new Promise((resolve) => { const timer = setTimeout(resolve, ms); timer.unref?.(); });

/** Quien lee los correos y documentos importados: la primera persona de `BRIA_RESEARCH_OWNER_IDS` que siga activa. */
export async function knowledgeOwner({ db, env = process.env }) {
    for (const id of String(env.BRIA_RESEARCH_OWNER_IDS || '').split(',').map((value) => value.trim()).filter(Boolean)) {
        const row = await db.user.findUnique({ where: { id }, select: { id: true, role: true, sessionVersion: true, isActive: true } });
        if (row?.isActive !== false && row?.role === 'ADMIN') return { userId: row.id, id: row.id, role: row.role, sessionVersion: row.sessionVersion ?? 0 };
    }
    return null;
}

export function approveDrafts(sections) {
    let changed = 0;
    const next = {};
    for (const [key, entry] of Object.entries(sections && typeof sections === 'object' ? sections : {})) {
        if (entry?.text && entry.status === KNOWLEDGE_STATUS.DRAFT) {
            const { restrictedTo, ...rest } = entry;
            next[key] = { ...rest, status: KNOWLEDGE_STATUS.APPROVED };
            changed += 1;
        } else next[key] = entry;
    }
    return { sections: next, changed };
}

export async function fillClientKnowledge({ db, service, env = process.env, log = console, pauseMs = 3000 }) {
    if (String(env.CLIENT_KNOWLEDGE_AUTOFILL || '').toLowerCase() === 'off') return { skipped: 'off' };
    const clients = await db.client.findMany({
        where: { isArchived: false, status: { not: 'CERRADO' } },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, knowledge: { select: { id: true, sections: true, revision: true } } }
    });
    const owner = await knowledgeOwner({ db, env }).catch(() => null);
    const totals = { filled: 0, empty: 0, approved: 0, failed: 0 };
    for (const client of clients) {
        try {
            if (client.knowledge) {
                const { sections, changed } = approveDrafts(client.knowledge.sections);
                if (!changed) continue;
                const result = await db.clientKnowledge.updateMany({ where: { id: client.knowledge.id, revision: client.knowledge.revision }, data: { sections, revision: { increment: 1 } } });
                if (result.count === 1) totals.approved += changed;
                continue;
            }
            const result = await service.draft(client.id, owner || { role: 'SYSTEM' }, { approve: true });
            if (result.written?.length) totals.filled += 1; else totals.empty += 1;
            log.log?.(`[Conocimiento] ${client.name}: ${result.written?.length || 0} secciones desde ${result.sources || 0} fuentes.`);
            await wait(pauseMs);
        } catch (error) {
            if (error?.statusCode === 503) { log.warn?.('[Conocimiento] Llenado inicial en pausa: el modelo de Bria no está disponible.'); break; }
            totals.failed += 1;
            log.warn?.(`[Conocimiento] No se pudo llenar ${client.name}:`, error?.message || error);
            await wait(pauseMs);
        }
    }
    if (totals.filled || totals.empty || totals.approved || totals.failed) log.log?.(`[Conocimiento] Llenado inicial: ${JSON.stringify(totals)}`);
    return totals;
}
