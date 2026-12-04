// Conocimiento del cliente (pedido del jefe de Rodny, 4 de diciembre de 2026: «incluir en la plataforma las
// estrategias y la información base de los clientes, lo que comunica cada cliente, sus productos, catálogo y
// demás contexto relevante, para que Bria pueda responder solicitudes rápidas»). Vive como un widget en el
// espacio del cliente, junto a la identidad de marca. Las secciones son genéricas para que cada agencia que
// use Intelligence las llene a su manera; Bria lee lo aprobado como hecho y lo que está en borrador como tal.
// Este archivo lo usan el servidor y la pantalla: no importa nada de Node.

export const KNOWLEDGE_SECTIONS = Object.freeze([
    { key: 'negocio', label: 'Negocio y objetivos', hint: 'Qué vende, a quién, cómo gana dinero y qué quiere lograr este año.' },
    { key: 'publico', label: 'Público', hint: 'A quién le habla: edades, ciudades, intereses, qué le preocupa y cómo decide.' },
    { key: 'comunica', label: 'Qué comunica', hint: 'Pilares, mensajes clave, palabras que usa y lo que nunca se dice.' },
    { key: 'estrategia', label: 'Estrategia vigente', hint: 'Lo que se está trabajando ahora: campañas, prioridades del mes, fechas importantes.' },
    { key: 'competencia', label: 'Competencia y referentes', hint: 'Con quién se compara, qué hacen bien y en qué se diferencia el cliente.' },
    { key: 'preguntas', label: 'Preguntas frecuentes', hint: 'Lo que más preguntan sus clientes y cómo se responde (horarios, envíos, precios, sedes).' }
]);
export const KNOWLEDGE_KEYS = Object.freeze(KNOWLEDGE_SECTIONS.map((section) => section.key));
export const KNOWLEDGE_STATUS = Object.freeze({ DRAFT: 'BORRADOR', APPROVED: 'APROBADO' });
export const KNOWLEDGE_LIMITS = Object.freeze({ sectionChars: 6000, sourceChars: 300, products: 300, productName: 160, productText: 1200, productField: 400 });

const clean = (value, max) => String(value ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
const isDay = (value) => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

/** Lo que llega de la pantalla, limpio. Una sección vacía se descarta; una con texto conserva su estado. */
export function normalizeKnowledgeInput(input = {}) {
    const problems = [];
    const raw = input.sections && typeof input.sections === 'object' && !Array.isArray(input.sections) ? input.sections : {};
    const sections = {};
    for (const key of KNOWLEDGE_KEYS) {
        const entry = raw[key];
        if (!entry || typeof entry !== 'object') continue;
        const body = clean(entry.text, KNOWLEDGE_LIMITS.sectionChars + 1);
        if (!body) continue;
        if (body.length > KNOWLEDGE_LIMITS.sectionChars) {
            problems.push(`«${KNOWLEDGE_SECTIONS.find((s) => s.key === key).label}» pasa de ${KNOWLEDGE_LIMITS.sectionChars} caracteres. Resúmelo un poco.`);
            continue;
        }
        sections[key] = {
            text: body,
            status: entry.status === KNOWLEDGE_STATUS.DRAFT ? KNOWLEDGE_STATUS.DRAFT : KNOWLEDGE_STATUS.APPROVED,
            source: clean(entry.source, KNOWLEDGE_LIMITS.sourceChars) || null
        };
    }
    const from = input.strategyFrom ? String(input.strategyFrom).slice(0, 10) : null;
    const until = input.strategyUntil ? String(input.strategyUntil).slice(0, 10) : null;
    if (from && !isDay(from)) problems.push('La fecha de inicio de la estrategia no es válida.');
    if (until && !isDay(until)) problems.push('La fecha de fin de la estrategia no es válida.');
    if (from && until && isDay(from) && isDay(until) && until < from) problems.push('La estrategia no puede terminar antes de empezar.');
    return { knowledge: { sections, strategyFrom: from && isDay(from) ? from : null, strategyUntil: until && isDay(until) ? until : null }, problems };
}

/** Un producto del catálogo, limpio. */
export function normalizeProductInput(input = {}) {
    const name = clean(input.name, KNOWLEDGE_LIMITS.productName + 1);
    if (!name) return { product: null, problems: ['El producto necesita un nombre.'] };
    if (name.length > KNOWLEDGE_LIMITS.productName) return { product: null, problems: ['El nombre del producto es demasiado largo.'] };
    const url = clean(input.url, KNOWLEDGE_LIMITS.productField);
    if (url && !/^https?:\/\//i.test(url)) return { product: null, problems: ['El enlace del producto debe empezar por http:// o https://.'] };
    return {
        product: {
            name,
            description: clean(input.description, KNOWLEDGE_LIMITS.productText) || null,
            price: clean(input.price, 80) || null,
            category: clean(input.category, 120) || null,
            url: url || null,
            active: input.active !== false
        },
        problems: []
    };
}

/** Cuántas secciones tienen texto y cuántas están aprobadas, para el widget. */
export function knowledgeCompleteness(sections = {}, products = []) {
    const filled = KNOWLEDGE_KEYS.filter((key) => sections?.[key]?.text);
    const approved = filled.filter((key) => sections[key].status !== KNOWLEDGE_STATUS.DRAFT);
    return {
        filled: filled.length,
        approved: approved.length,
        drafts: filled.length - approved.length,
        total: KNOWLEDGE_KEYS.length,
        products: products.filter((product) => product.active !== false).length,
        missing: KNOWLEDGE_SECTIONS.filter((section) => !sections?.[section.key]?.text).map((section) => section.label)
    };
}

/** ¿Está vigente la estrategia hoy (AAAA-MM-DD)? null si no tiene fechas. */
export function strategyState({ strategyFrom, strategyUntil } = {}, today) {
    if (!strategyFrom && !strategyUntil) return null;
    if (strategyUntil && today > strategyUntil) return 'VENCIDA';
    if (strategyFrom && today < strategyFrom) return 'PROXIMA';
    return 'VIGENTE';
}

/**
 * ¿Puede esta persona ver esta sección? Lo aprobado lo ve todo el módulo de Clientes. Un borrador lo ven quienes
 * dirigen (sale de reuniones), y uno que usa correos o documentos privados (`restrictedTo`) solo quien lo pidió,
 * hasta que lo apruebe (Rodny, 4 de diciembre de 2026: «con toda la información que tengas»).
 */
export function sectionVisibleTo(entry, user, { isManager = false } = {}) {
    if (!entry?.text) return false;
    if (entry.status !== KNOWLEDGE_STATUS.DRAFT) return true;
    if (!isManager) return false;
    return !entry.restrictedTo || entry.restrictedTo === (user?.userId || user?.id);
}

/** Escribir conocimiento: las mismas personas que pueden editar la marca. */
export { canEditBrand as canEditKnowledge } from './clientBrand.js';
