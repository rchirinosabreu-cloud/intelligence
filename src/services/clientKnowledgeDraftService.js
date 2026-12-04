import prisma from '../lib/prisma.js';
import { KNOWLEDGE_STATUS, sectionVisibleTo } from '../lib/clientKnowledge.js';
import { isManagerRole } from '../config/security.js';
import { buildDraftDigest, buildDraftRequest, parseDraft, validateDraft, KNOWLEDGE_DRAFT_USE_CASE } from '../lib/clientKnowledgeDraft.js';
import { searchBriaMemory } from './briaMemoryService.js';
import { getPmBrain } from './briaPmBrain.js';
import { searchAgencyMemory } from './briaLivingService.js';

// El borrador de Bria para el conocimiento de un cliente (ver `src/lib/clientKnowledgeDraft.js`). Lee lo que ya existe
// del cliente (reuniones de Fireflies, parrillas de los últimos meses, correos y documentos que quien pide puede leer, ficha de marca, instrucciones y criterios editoriales), le pide el borrador al modelo fuerte de Claude y lo guarda
// en BORRADOR solo en las secciones vacías o que ya estaban en borrador. No toca el catálogo.

const failure = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const day = (value) => (value ? new Date(value).toISOString().slice(0, 10) : null);
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const asSections = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
const running = new Set();
// Los textos de un JSON (entregables, alcance, narrativa de un informe), sin llaves ni identificadores.
const strings = (value, out = []) => {
    if (typeof value === 'string') { if (value.trim() && !/^[0-9a-f-]{20,}$/i.test(value.trim())) out.push(value.trim()); }
    else if (Array.isArray(value)) value.forEach((item) => strings(item, out));
    else if (value && typeof value === 'object') Object.values(value).forEach((item) => strings(item, out));
    return out;
};

export function clientKnowledgeDraftService({ db = prisma, brain = getPmBrain, searchMemory = searchBriaMemory, searchAgency = searchAgencyMemory, logger = console } = {}) {
    async function gather(client, user, state = { failed: 0 }) {
        // Una lectura que falla no frena el borrador, pero queda contada: el llenado inicial no da por revisado a un
        // cliente si alguna fuente no se pudo leer.
        const safely = async (label, work, fallback = []) => {
            try { return await work(); } catch (error) { state.failed += 1; logger.warn?.(`[Conocimiento] No se pudo leer ${label}:`, error?.message || error); return fallback; }
        };
        const sources = [];
        const brand = client.brand;
        if (brand && (brand.tagline || brand.voice || brand.usageNotes)) {
            sources.push({ kind: 'marca', label: 'Ficha de marca', text: [brand.tagline && `Lema: ${brand.tagline}`, brand.voice && `Tono: ${brand.voice}`, brand.usageNotes && `Reglas: ${brand.usageNotes}`].filter(Boolean).join('\n') });
        }
        if (client.aiInstructions) sources.push({ kind: 'instrucciones', label: 'Instrucciones para IA del cliente', text: client.aiInstructions });
        const criteria = await safely('los criterios', () => db.clientEditorialCriterion.findMany({ where: { clientId: client.id, status: 'APPROVED', scope: 'CLIENT' }, select: { category: true, text: true }, take: 30 }));
        if (criteria.length) sources.push({ kind: 'criterio', label: 'Criterios editoriales aprobados', text: criteria.map((row) => `- ${row.category}: ${row.text}`).join('\n') });

        // Reuniones: dos búsquedas con temas distintos, sin repetir fragmentos.
        const seen = new Set();
        for (const query of [`${client.name} objetivos negocio estrategia campaña público`, `${client.name} productos servicios mensajes competencia clientes preguntas`]) {
            const rows = await safely('las reuniones', () => searchMemory({ query, clientId: client.id, limit: 8 }));
            for (const row of rows) {
                if (seen.has(row.id)) continue;
                seen.add(row.id);
                sources.push({ kind: 'reunion', label: row.title || 'Reunión', date: row.subtitle || day(row.indexedAt), text: row.content });
            }
        }

        // Parrillas: las tres más recientes, con sus objetivos y una muestra de piezas.
        const plans = await safely('las parrillas', () => db.contentPlan.findMany({
            where: { clientId: client.id, deletedAt: null },
            orderBy: [{ year: 'desc' }, { month: 'desc' }], take: 3,
            select: { month: true, year: true, strategicObjectives: true, contentItems: { where: { deletedAt: null }, select: { objective: true, format: true, copyText: true }, orderBy: { publishDate: 'asc' }, take: 14 } }
        }));
        for (const plan of plans) {
            const objectives = typeof plan.strategicObjectives === 'string' ? plan.strategicObjectives : plan.strategicObjectives ? JSON.stringify(plan.strategicObjectives) : '';
            const pieces = (plan.contentItems || []).map((item) => `- ${item.format}: ${item.objective}${item.copyText ? ` · «${String(item.copyText).replace(/\s+/g, ' ').slice(0, 160)}»` : ''}`);
            sources.push({ kind: 'parrilla', label: `Parrilla de ${MONTHS[plan.month - 1]} de ${plan.year}`, text: [objectives && `Objetivos: ${objectives.slice(0, 500)}`, ...pieces].filter(Boolean).join('\n') });
        }

        // Lo que el equipo ya anotó del cliente, los servicios contratados y los análisis de resultados (Rodny, 4 de
        // diciembre de 2026: «con todo lo que tienes, con los análisis que tienes»).
        const notes = await safely('las observaciones', () => db.clientObservation.findMany({ where: { clientId: client.id }, orderBy: { createdAt: 'desc' }, take: 15, select: { text: true, sourceLabel: true, createdAt: true } }));
        if (notes.length) sources.push({ kind: 'observacion', label: 'Observaciones del equipo', date: day(notes[0].createdAt), text: notes.map((row) => `- ${day(row.createdAt)}${row.sourceLabel ? ` (${row.sourceLabel})` : ''}: ${row.text}`).join('\n') });
        const contracts = await safely('los contratos', () => db.clientContract.findMany({ where: { clientId: client.id }, orderBy: { startDate: 'desc' }, take: 4, select: { serviceType: true, status: true, startDate: true, endDate: true, deliverables: true, scopeDetails: true, notes: true } }));
        for (const row of contracts) {
            sources.push({ kind: 'servicio', label: `Servicio ${row.serviceType} (${row.status})`, date: row.startDate, text: [`Desde ${row.startDate}${row.endDate ? ` hasta ${row.endDate}` : ''}`, `Entregables: ${strings(row.deliverables).join('; ')}`, row.scopeDetails && `Alcance: ${strings(row.scopeDetails).join('; ')}`, row.notes && `Notas: ${row.notes}`].filter(Boolean).join('\n') });
        }
        const reports = await safely('los informes de resultados', () => db.metricReport.findMany({ where: { clientId: client.id }, orderBy: { endDate: 'desc' }, take: 2, select: { startDate: true, endDate: true, narrative: true } }));
        for (const row of reports) {
            const text = strings(row.narrative).join('\n');
            if (text) sources.push({ kind: 'analisis', label: `Análisis de resultados ${day(row.startDate)} a ${day(row.endDate)}`, date: day(row.endDate), text });
        }

        // Correos y documentos importados de la agencia: solo los que puede leer quien pide el borrador (hoy, los
        // dueños de `BRIA_RESEARCH_OWNER_IDS`). Una sección que los cite queda privada para esa persona hasta que la
        // apruebe (Rodny, 4 de diciembre de 2026: «con toda la información que tengas»; revisión del PR 1502).
        const seenDocs = new Set();
        for (const query of (user?.userId || user?.id) ? [client.name, `${client.name} propuesta estrategia campaña`, `${client.name} productos precios`] : []) {
            const rows = await safely('los documentos', () => searchAgency(user, query));
            for (const row of rows || []) {
                if (seenDocs.has(row.id) || seenDocs.size >= 10) continue;
                seenDocs.add(row.id);
                sources.push({ kind: 'documento', label: row.title || 'Documento', date: row.date, text: row.excerpt, restricted: true });
            }
        }
        return sources;
    }

    return {
        async draft(clientId, user, { approve = false } = {}) {
            const model = typeof brain === 'function' ? brain() : brain;
            if (!model) throw failure('El borrador de Bria no está disponible en esta instalación.', 503);
            const client = await db.client.findUnique({
                where: { id: String(clientId || '') },
                select: { id: true, name: true, slug: true, aiInstructions: true, brand: { select: { tagline: true, voice: true, usageNotes: true } } }
            });
            if (!client) throw failure('Ese cliente no existe.', 404);
            if (running.has(client.id)) throw failure('Bria ya está armando el borrador de este cliente. Espera un momento.', 409);
            running.add(client.id);
            try {
                const existing = await db.clientKnowledge.findUnique({ where: { clientId: client.id } });
                const current = asSections(existing?.sections);
                const approved = Object.fromEntries(Object.entries(current).filter(([, entry]) => entry?.text && entry.status !== KNOWLEDGE_STATUS.DRAFT));
                const locked = Object.entries(current).filter(([, entry]) => entry?.text && !sectionVisibleTo(entry, user, { isManager: isManagerRole(user?.role) })).map(([key]) => key);
                const reads = { failed: 0 };
                const sources = await gather(client, user, reads);
                if (!sources.length) {
                    // Constancia de que ya se revisó: el llenado inicial no vuelve a gastar en este cliente.
                    if (approve && !existing && !reads.failed) await db.clientKnowledge.create({ data: { clientId: client.id, sections: {}, createdById: user?.userId || user?.id || null, updatedById: user?.userId || user?.id || null } });
                    return { written: [], sources: 0, message: 'No encontré reuniones, parrillas, documentos ni ficha de marca de este cliente para armar un borrador.' };
                }
                const digest = buildDraftDigest({ client, sources, approved, locked });
                const answer = await model.plan({ ...buildDraftRequest({ digest }), useCase: KNOWLEDGE_DRAFT_USE_CASE, clientId: client.id });
                const { sections, rejected } = validateDraft(parseDraft(answer.text), digest);
                const now = new Date().toISOString();
                const written = Object.keys(sections);
                if (written.length || (approve && !existing)) {
                    const next = { ...current };
                    for (const [key, { private: isPrivate, ...entry }] of Object.entries(sections)) {
                        // `approve`: el llenado inicial queda aprobado de una vez (Rodny: «no quiero borradores… igual todo eso
                        // lo puedo editar yo»); el botón de borrador sigue dejando BORRADOR.
                        next[key] = approve
                            ? { ...entry, status: KNOWLEDGE_STATUS.APPROVED, updatedAt: now, updatedByName: 'Bria' }
                            : { ...entry, status: KNOWLEDGE_STATUS.DRAFT, updatedAt: now, updatedByName: 'Bria', ...(isPrivate ? { restrictedTo: user?.userId || user?.id || null } : {}) };
                    }
                    if (!existing) {
                        await db.clientKnowledge.create({ data: { clientId: client.id, sections: next, createdById: user?.userId || user?.id || null, updatedById: user?.userId || user?.id || null } });
                    } else {
                        const result = await db.clientKnowledge.updateMany({ where: { id: existing.id, revision: existing.revision }, data: { sections: next, updatedById: user?.userId || user?.id || null, revision: { increment: 1 } } });
                        if (result.count !== 1) throw failure('Alguien guardó el conocimiento mientras Bria lo armaba. Vuelve a pedir el borrador.', 409);
                    }
                }
                logger.info?.(`[Conocimiento] Borrador de Bria: fuentes=${sources.length} secciones=${written.length} descartadas=${rejected}`);
                return { written, sources: sources.length, rejected };
            } finally {
                running.delete(client.id);
            }
        }
    };
}
