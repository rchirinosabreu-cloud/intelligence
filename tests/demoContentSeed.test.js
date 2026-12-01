import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoDataset } from '../scripts/demo/agenciaFicticia.js';
import { seedDemoContent } from '../scripts/demo/contenidoCompleto.js';
import { buildReportPresentation } from '../src/lib/reportPresentationModel.js';
import { prepareReportPublication } from '../src/services/reportWorkflowService.js';

function fixtures(now) {
    const dataset = buildDemoDataset({ now });
    const clients = Object.fromEntries(dataset.clients.map(client => [client.key, { ...client, id: client.key }]));
    const users = Object.fromEntries(dataset.team.map(person => [person.key, { id: person.key, name: person.name, role: person.accountRole }]));
    const items = {};
    for (const plan of dataset.plans) {
        for (const piece of plan.pieces) {
            const key = `${plan.client}:${plan.year}-${plan.month}:${piece.day}`;
            items[key] = { id: key, planId: `${plan.client}-${plan.year}-${plan.month}`, publishTime: piece.time,
                publishDate: new Date(Date.UTC(plan.year, plan.month - 1, piece.day, 12)) };
        }
    }
    return { dataset, clients, users, items };
}

function capture() {
    const tables = {};
    for (const name of ['board', 'clientSocialAccount', 'socialPublication', 'clientEditorialCriterion', 'metricReport']) {
        const rows = new Map();
        tables[name] = { rows, async upsert({ where, create, update }) {
            assert.deepEqual(update, {}, 'Una segunda ejecución conserva las ediciones del equipo de la demo.');
            if (!rows.has(JSON.stringify(where))) rows.set(JSON.stringify(where), create);
        } };
    }
    return { tables, db: { $transaction: async write => write(tables) } };
}

test('la semilla de contenido se niega a escribir en producción y conserva las relaciones en enero y a fin de mes', async t => {
    const original = { DEMO_MODE: process.env.DEMO_MODE, DATABASE_URL: process.env.DATABASE_URL };
    t.after(() => {
        for (const [name, value] of Object.entries(original)) {
            if (value === undefined) delete process.env[name];
            else process.env[name] = value;
        }
    });
    process.env.DATABASE_URL = 'postgresql://localhost/produccion';
    process.env.DEMO_MODE = 'true';
    await assert.rejects(seedDemoContent({}, {}), /no se toca/);
    process.env.DATABASE_URL = 'postgresql://localhost/contenido_demo';
    process.env.DEMO_MODE = 'false';
    await assert.rejects(seedDemoContent({}, {}), /DEMO_MODE=true/);
    process.env.DEMO_MODE = 'true';
    for (const day of ['2026-01-01T12:00:00Z', '2026-12-31T20:00:00Z']) {
        const input = fixtures(new Date(day));
        const { tables, db } = capture();
        const counts = await seedDemoContent(db, input);
        assert.deepEqual(await seedDemoContent(db, input), counts);
        assert.deepEqual(counts, { boards: 2, boardItems: 6, socialAccounts: 4, publications: 4, editorialCriteria: 5, metricReports: 4 });
        assert.ok([...tables.board.rows.values()].some(board => board.clientId === null));
        assert.ok([...tables.board.rows.values()].some(board => board.clientId === 'cafe-altura'));
        for (const board of tables.board.rows.values()) {
            assert.equal(new Set(board.items.create.map(note => note.positionX)).size, 3);
            assert.ok(board.items.create.every(note => note.type === 'text' && note.comment && !note.assetUrl && !note.contentUrl));
        }
        const accounts = [...tables.clientSocialAccount.rows.values()];
        assert.deepEqual(accounts.map(account => account.platform).sort(), ['FACEBOOK', 'INSTAGRAM', 'LINKEDIN', 'TIKTOK']);
        assert.ok(accounts.every(account => account.encryptedToken === '' && !account.isActive && !account.isPrimary));
        for (const pub of tables.socialPublication.rows.values()) {
            assert.equal(pub.status, 'PUBLISHED');
            assert.ok(pub.scheduledAt < input.dataset.now);
            assert.ok(input.items[pub.contentItemId]);
            assert.ok(accounts.some(account => account.id === pub.socialAccountId && account.platform === pub.platform));
            assert.ok(!pub.nextAttemptAt && !pub.leaseToken && !pub.permalink);
        }
        for (const criterion of tables.clientEditorialCriterion.rows.values()) {
            assert.equal(criterion.status, 'APPROVED');
            assert.equal(criterion.history.at(-1).planId, criterion.sourcePlanId);
        }
        const reports = [...tables.metricReport.rows.values()];
        assert.equal(reports.filter(report => report.status === 'DRAFT').length, 1);
        for (const report of reports) {
            assert.ok(report.endDate < input.dataset.now);
            assert.equal(report.normalizedMetrics.schemaVersion, 2);
            assert.ok(report.normalizedMetrics.sourceExtractions.every(source => source.origin === 'DEMO_FIXTURE' && !source.storagePath));
            assert.ok(!report.normalizedMetrics.issues.some(issue => issue.blocking));
            const presentation = buildReportPresentation(report);
            assert.ok(presentation.sections.some(section => section.rows.some(row => row.label.startsWith('Interacciones'))));
            assert.ok(presentation.sections.some(section => section.rows.some(row => row.label === 'Reel')));
            if (report.status === 'PUBLISHED') {
                assert.ok(report.narrative.claims.every(claim => report.normalizedMetrics.facts.some(fact => fact.factId === claim.factId)));
                assert.equal(prepareReportPublication({ ...report, status: 'REVIEW' }, report.normalizedMetrics.version).status, 'PUBLISHED');
            } else assert.equal(report.narrative.needsRegeneration, true);
        }
    }
});
