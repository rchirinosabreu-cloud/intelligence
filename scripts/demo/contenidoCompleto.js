// Tableros, resultados e historial editorial ficticios. Las cuentas de muestra permanecen desconectadas.
import { demoDatabaseProblem } from '../../src/lib/demoMode.js';
import { buildEvidenceReport } from '../../src/lib/reportEvidence.js';
import { publishAtIso } from '../../src/lib/socialPublishing.js';
import { composeEvidenceNarrative } from '../../src/services/reportWorkflowService.js';

const boards = [
    {
        key: 'estudio', name: 'Mesa creativa · cómo contamos una historia',
        notes: [
            'Abrir con una acción concreta. Mostrar unas manos preparando el producto antes de explicar su historia.',
            'Usar un plano general para situar el lugar y dos planos de detalle para enseñar el proceso.',
            'Cerrar con una pregunta que el equipo de comunidad pueda responder con un ejemplo.'
        ]
    },
    {
        key: 'tostado', client: 'cafe-altura', name: 'Café Altura · del grano a la taza',
        notes: [
            'Paleta de rodaje: terracota del tostador, madera clara y verde de las plantas en la ventana.',
            'Reel del tostado: grabar el cambio de color del grano con la misma luz y el mismo encuadre.',
            'Carrusel: una foto del V60 por paso. El texto debe poder leerse con una sola mano en el móvil.'
        ]
    }
];

const platforms = ['INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'TIKTOK'];
const noteColors = ['yellow', 'blue', 'green'];
const itemKey = (plan, day) => `${plan.client}:${plan.year}-${plan.month}:${day}`;

function sampleReport(plan, client, delivered, actorId, now) {
    const period = {
        start: new Date(Date.UTC(plan.year, plan.month - 1, 1)).toISOString().slice(0, 10),
        end: new Date(Date.UTC(plan.year, plan.month, 0)).toISOString().slice(0, 10)
    };
    const sourceId = `muestra-${client.slug}-${period.start}`;
    const count = plan.pieces.length;
    const views = count * 845;
    const interactions = count * 42;
    const byFormat = new Map();
    for (const piece of plan.pieces) byFormat.set(piece.format, (byFormat.get(piece.format) || 0) + 1);
    const source = {
        sourceId, originalName: 'Cuaderno de campaña · cifras ficticias de demostración', origin: 'DEMO_FIXTURE',
        platform: 'INSTAGRAM', period, usable: true, outcome: 'SUCCESS',
        observations: [
            ['views', 'Visualizaciones', views, 12.5],
            ['interactions', 'Interacciones', interactions, 8],
            ['publishedContent', 'Piezas publicadas', count, null]
        ].map(([key, label, value, changePct]) => ({
            observationId: key, key, label, value, changePct, unit: 'count', precision: 'EXACT',
            scope: 'ORGANIC', contextKey: 'resumen-del-mes', entityLevel: 'ACCOUNT', platform: 'INSTAGRAM',
            period, evidence: `Muestra didáctica de ${client.name}: ${label.toLowerCase()} = ${value}.`
        })),
        panels: [{
            panelId: `${sourceId}-formatos`, title: 'Distribución de publicaciones por formato',
            metricKey: 'publishedContent', metricLabel: 'Piezas publicadas', chartType: 'BAR', platform: 'INSTAGRAM', scope: 'ORGANIC',
            contextKey: 'formatos', unit: 'count', period,
            dataset: [...byFormat].map(([label, value]) => ({ label, value }))
        }]
    };
    const evidence = buildEvidenceReport([source], { reportPeriod: period, currency: 'COP' });
    const normalizedMetrics = {
        ...evidence, sourceExtractions: [source], dataVersion: 1, version: delivered ? 3 : 1, reportPeriod: period,
        sourceFailures: [], excludedSources: [], warnings: ['Ejemplo ilustrativo con cifras inventadas.'],
        processingSummary: { totalFiles: 0, successfulFiles: 0, failedFiles: 0, partialFiles: 0 },
        ...(delivered && { publication: { actorId, at: now.toISOString(), dataVersion: 1,
            pendingReview: { issueCount: 0, sourceCount: 0, conflictFactIds: [] } } })
    };
    let narrative = { generationMode: 'PENDING', needsRegeneration: true };
    if (delivered) {
        const fact = evidence.facts.find(row => row.key === 'interactions');
        // El compositor únicamente formatea los hechos locales; aquí no se invoca un modelo.
        narrative = composeEvidenceNarrative({ client, normalizedMetrics }, { claims: [{
            factId: fact.factId, interpretation: 'Se recomienda comparar la respuesta a las piezas que muestran el proceso creativo.',
            action: 'Comparar dos aperturas de reel en la próxima parrilla.', kpi: 'Interacciones por publicación.'
        }] });
        narrative.headline = `Ejemplo de informe mensual · ${client.name}`;
    }
    return {
        id: sourceId, clientId: client.id, periodKind: 'MONTHLY', startDate: new Date(period.start), endDate: new Date(period.end),
        status: delivered ? 'PUBLISHED' : 'DRAFT', normalizedMetrics, narrative, sections: evidence.panels, createdAt: now
    };
}

export async function seedDemoContent(prisma, { dataset, clients, users, items }) {
    const problem = demoDatabaseProblem();
    if (problem) throw new Error(problem);
    const closed = dataset.plans.filter(plan => plan.status === 'FINALIZADO');
    const publishedPlan = closed.find(plan => plan.client === 'cafe-altura');
    const published = publishedPlan.pieces.filter(piece => piece.status === 'PUBLICADO');
    const counts = { boards: 0, boardItems: 0, socialAccounts: 0, publications: 0, editorialCriteria: 0, metricReports: 0 };
    await prisma.$transaction(async tx => {
        for (const board of boards) {
            const data = {
                id: `muestra-tablero-${board.key}`, name: board.name, clientId: board.client ? clients[board.client].id : null,
                items: { create: board.notes.map((comment, index) => ({
                    type: 'text', comment, metadata: { color: noteColors[index] },
                    positionX: 40 + index * 280, positionY: 50 + 30 * (index % 2)
                })) }
            };
            await tx.board.upsert({ where: { id: data.id }, create: data, update: {} });
            counts.boards++;
            counts.boardItems += board.notes.length;
        }
        for (const [index, platform] of platforms.entries()) {
            const piece = published[index];
            const item = items[itemKey(publishedPlan, piece.day)];
            const scheduledAt = new Date(publishAtIso(item.publishDate, item.publishTime));
            const accountId = `muestra-cafe-altura-${platform.toLowerCase()}`;
            const account = {
                id: accountId, clientId: clients['cafe-altura'].id, platform, externalId: accountId,
                displayName: 'Café Altura · ejemplo', pageId: ['FACEBOOK', 'INSTAGRAM'].includes(platform) ? 'muestra-pagina-cafe' : null,
                encryptedToken: '', isActive: false, isPrimary: false, lastError: 'Cuenta ficticia para consultar el historial.',
                connectedAt: new Date(Date.UTC(publishedPlan.year, publishedPlan.month - 1, 1))
            };
            await tx.clientSocialAccount.upsert({ where: { id: accountId }, create: account, update: {} });
            const publication = {
                contentItemId: item.id, socialAccountId: accountId, platform, status: 'PUBLISHED', scheduledAt, publishedAt: scheduledAt,
                createdAt: scheduledAt, requestedById: users[publishedPlan.owner].id, diagnostics: { origin: 'DEMO_FIXTURE' }
            };
            await tx.socialPublication.upsert({ where: { contentItemId_socialAccountId: { contentItemId: item.id, socialAccountId: accountId } },
                create: publication, update: {} });
            counts.socialAccounts++;
            counts.publications++;
        }
        for (const plan of closed) {
            const fixture = dataset.clients.find(client => client.key === plan.client);
            const editor = users[plan.owner];
            const manager = users[fixture.pm];
            const planId = items[itemKey(plan, plan.pieces[0].day)].planId;
            const requestId = `muestra-criterio-${plan.client}`;
            const history = [
                { action: 'PROPOSE', actor: editor, reason: 'Propuesta del equipo ficticio de contenidos.' },
                { action: 'APPROVE', actor: manager, reason: 'Acordado en la revisión de la parrilla de muestra.' }
            ].map(({ action, actor, reason }, index) => ({
                action, reason, version: index + 1, planId, actorUserId: actor.id, actorName: actor.name,
                actorRole: actor.role, at: dataset.now.toISOString()
            }));
            await tx.clientEditorialCriterion.upsert({ where: { requestId }, update: {}, create: {
                clientId: clients[plan.client].id, sourcePlanId: planId, requestId, text: fixture.observations[0],
                category: 'MARCA', status: 'APPROVED', scope: 'CLIENT', version: 2, history
            } });
            counts.editorialCriteria++;
            if (!fixture.contract.monthlyReport) continue;
            const delivered = dataset.monthlyReports.some(row => row.client === plan.client && row.year === plan.year && row.month === plan.month);
            const report = sampleReport(plan, clients[plan.client], delivered, users[fixture.pm].id, dataset.now);
            await tx.metricReport.upsert({ where: { id: report.id }, create: report, update: {} });
            counts.metricReports++;
        }
    }, { timeout: 60000 });
    return counts;
}
