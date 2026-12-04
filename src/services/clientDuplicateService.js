/**
 * Eliminar una ficha de cliente duplicada (Francisco, 2 de diciembre de 2026, caso Amedline: «se duplicó el cliente…
 * tiene que tener la opción de borrar algo que no está bien»). Borrar un cliente arrastra sus cuentas de cobro, así
 * que aquí primero se pasa a la ficha que se conserva todo lo que es dinero y venta (movimientos, cuentas de cobro,
 * gestiones de cobro, formalizaciones, proyectos, oportunidades y ficha de pago) y solo después se borra la ficha.
 * Una ficha con trabajo propio (tareas, parrillas, contrato, archivos…) no es un duplicado vacío: no se elimina.
 */
const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

// Trabajo que no se mezcla solo: si la ficha lo tiene, se archiva, no se elimina.
const WORK = [
    ['task', 'tarea', 'tareas'], ['contentPlan', 'parrilla', 'parrillas'], ['clientContract', 'contrato', 'contratos'],
    ['clientFile', 'archivo', 'archivos'], ['clientBrand', 'marca', 'marcas'], ['adBudget', 'pauta', 'pautas'],
    ['clientMonthlyClose', 'cierre de mes', 'cierres de mes'], ['clientMonthlyReport', 'informe', 'informes'],
    ['productionDay', 'día de producción', 'días de producción'], ['clientSocialAccount', 'cuenta de redes', 'cuentas de redes'],
    ['clientAdAccount', 'cuenta publicitaria', 'cuentas publicitarias'], ['metricReport', 'reporte de cifras', 'reportes de cifras'],
    ['clientObservation', 'observación', 'observaciones'], ['clientTask', 'pendiente', 'pendientes'], ['clientLink', 'enlace', 'enlaces'],
    ['flowMessage', 'mensaje del chat', 'mensajes del chat'], ['board', 'tablero', 'tableros'],
    ['clientEditorialCriterion', 'criterio editorial', 'criterios editoriales'], ['clientAnnouncement', 'anuncio', 'anuncios'],
    ['clientWorkAuthorization', 'autorización de trabajo', 'autorizaciones de trabajo'], ['clientSuspension', 'suspensión', 'suspensiones'],
    ['integration', 'integración', 'integraciones'], ['metaPageAuthorization', 'autorización de Meta', 'autorizaciones de Meta'],
    ['clientKnowledge', 'ficha de conocimiento', 'fichas de conocimiento'], ['clientProduct', 'producto del catálogo', 'productos del catálogo']
];
// Lo que pasa a la ficha que se conserva.
const MOVED = [
    ['financialRecord', 'financialRecords'], ['accountsReceivable', 'receivables'], ['collectionActivity', 'collectionActivities'],
    ['projectFormalization', 'formalizations'], ['projectOperation', 'projects'], ['crmLead', 'leads']
];

const has = (db, model, method) => typeof db[model]?.[method] === 'function';

export const duplicateClientBlockers = async (db, clientId) => {
    const found = [];
    for (const [model, one, many] of WORK) {
        if (!has(db, model, 'count')) continue;
        const count = await db[model].count({ where: { clientId } });
        if (count) found.push(`${count} ${count === 1 ? one : many}`);
    }
    return found;
};

export const removeDuplicateClient = async (db, sourceClientId, targetClientId, actor = {}) => {
    const sourceId = String(sourceClientId || '');
    const targetId = String(targetClientId || '');
    if (!sourceId || !targetId || sourceId === targetId) throw fail(400, 'Elige la ficha que se conserva, distinta de la que se elimina.');
    try {
        return await db.$transaction(async (tx) => {
            const [source, target] = await Promise.all([
                tx.client.findUnique({ where: { id: sourceId }, select: { id: true, name: true, slug: true } }),
                tx.client.findUnique({ where: { id: targetId }, select: { id: true, name: true } })
            ]);
            if (!source || !target) throw fail(404, 'No encontramos una de las dos fichas. Recarga e inténtalo de nuevo.');
            const blockers = await duplicateClientBlockers(tx, source.id);
            if (blockers.length) {
                throw fail(409, `${source.name} tiene trabajo propio (${blockers.join(', ')}), así que no es un duplicado vacío. Archívala en lugar de eliminarla.`);
            }
            const moved = {};
            for (const [model, key] of MOVED) {
                moved[key] = has(tx, model, 'updateMany') ? (await tx[model].updateMany({ where: { clientId: source.id }, data: { clientId: target.id } })).count : 0;
            }
            // La ficha de pago admite un solo cliente: pasa a la que se conserva solo si esa no tiene la suya.
            if (has(tx, 'thirdParty', 'findFirst')) {
                const mine = await tx.thirdParty.findFirst({ where: { clientId: source.id }, select: { id: true } });
                const theirs = mine ? await tx.thirdParty.findFirst({ where: { clientId: target.id }, select: { id: true } }) : null;
                if (mine) await tx.thirdParty.update({ where: { id: mine.id }, data: { clientId: theirs ? null : target.id } });
            }
            await tx.client.delete({ where: { id: source.id } });
            await tx.financialAuditEvent.create({
                data: {
                    entityType: 'Client', entityId: target.id, action: 'UPDATE',
                    before: { duplicate: source },
                    after: { operation: 'DUPLICATE_REMOVED', keptClientId: target.id, moved },
                    actorId: actor?.userId || actor?.id || null
                }
            });
            return { removed: { id: source.id, name: source.name }, kept: target, moved };
        });
    } catch (error) {
        if (error?.statusCode) throw error;
        if (error?.code === 'P2003' || error?.code === 'P2014') {
            throw fail(409, 'Esa ficha tiene información ligada que no se puede pasar sola. Archívala en lugar de eliminarla.');
        }
        throw error;
    }
};
