import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoDataset } from '../scripts/demo/agenciaFicticia.js';
import { buildDemoRequest } from '../scripts/demo/comercialCompleto.js';
import { validateAnswers } from '../src/services/commercialRequestService.js';
import { calculateQuotationTotals } from '../src/services/quotationDomainService.js';

const reference = new Date('2026-01-01T02:00:00Z');

test('la solicitud del colegio ficticio pasa la validación del formulario y se conserva en su fecha original', () => {
    const lead = buildDemoDataset({ now: reference }).leads.find(row => row.stage === 'CITA_SOLICITADA');
    const request = buildDemoRequest({ ...lead, id: 'oportunidad-del-colegio' });
    assert.deepEqual(Object.keys(validateAnswers(request.answers)), ['dataAuthorization']);
    assert.equal(request.answers.company, lead.company);
    assert.equal(request.receivedAt, lead.enteredAt);
    assert.equal(request.meta.synthetic, true);
    assert.equal(request.meta.dataAuthorization, undefined);
    assert.equal(request.answers.dataAuthorization, undefined);
    assert.ok(request.suggestedItems.some(row => row.name === 'Estrategia de contenidos'));
});

// Consulta los mismos servicios que las pestañas de la plataforma, en una demo local ya sembrada.
// La comprobación es de lectura y deliberadamente no usa DATABASE_URL.
const demoUrl = process.env.DEMO_COMMERCIAL_TEST_DATABASE_URL;
test('la demo sembrada se puede recorrer desde CRM hasta cotizaciones, compras, nómina y formalización', { skip: !demoUrl }, async () => {
    const target = new URL(demoUrl);
    assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) && /demo/i.test(target.pathname));
    const { PrismaClient } = await import('@prisma/client');
    const { listLeads } = await import('../src/services/crmService.js');
    const { canManageFormalizations, listFormalizations } = await import('../src/services/projectFormalizationService.js');
    const { getFinancialPayrollLedger } = await import('../src/controllers/financialController.js');
    const { listPayablesLedger } = await import('../src/services/accountsPayableService.js');
    const { listFinancialRecords } = await import('../src/services/financialRecordService.js');
    const db = new PrismaClient({ datasourceUrl: demoUrl });
    try {
        const requests = await listLeads(db, { request: 'NUEVAS' });
        const intake = requests.items.find(row => row.company === 'Vivero Nube Clara');
        assert.ok(intake);
        const services = await db.serviceCatalog.findMany({ where: { activo: true } });
        const quotes = await db.quotation.findMany({ where: { lead_id: { not: null } }, include: { lead: true } });
        assert.ok(['ACTIVA', 'BORRADOR', 'APROBADA'].every(state => quotes.some(row => row.status === state)));
        for (const quote of quotes) {
            assert.ok(quote.items.length >= 2 && quote.items.every(item => services.some(row => row.id === item.serviceId)));
            const totals = calculateQuotationTotals(quote.items, quote.is_tax_exempt, { durationMonths: quote.duration_months });
            assert.equal(Number(quote.total_amount), totals.totalAmount);
            if (quote.status !== 'BORRADOR') assert.equal(quote.lead.quotationId, quote.id);
        }
        const accepted = quotes.find(row => row.status === 'APROBADA');
        assert.ok(accepted.lead.clientId);
        const finance = await db.user.findUniqueOrThrow({ where: { email: 'natalia@agenciafaro.test' } });
        assert.ok(await canManageFormalizations(db, finance));
        assert.ok((await listFormalizations(db)).items.some(form => form.quotation?.id === accepted.id));

        const { year, month } = buildDemoDataset({ now: new Date(intake.enteredAt) }).current;
        const { items: purchases } = await listPayablesLedger(db, { year, month });
        const purchase = purchases.flatMap(group => group.payables).find(row => row.documentNumber === `FARO-IMP-${year}-${month}`);
        assert.equal(purchase.status, 'PARCIAL');
        assert.equal(purchase.paidAmount, 60000);
        assert.equal(purchase.outstanding, 120000);
        assert.ok(purchase.payments[0].financialRecordId);
        for (const scenario of ['ACTUAL', 'BUDGET', 'FORECAST']) {
            const ledger = await listFinancialRecords(db, { year, month, scenario });
            assert.ok(ledger.items.length > 0, scenario);
        }
        const payroll = await getFinancialPayrollLedger({ query: { year } }, { json: result => result }, { prismaClient: db });
        const payments = payroll.items.flatMap(row => row.transactions).filter(row => row.month === month);
        assert.ok(['APPROVED', 'DRAFT'].every(status => payments.some(row => row.status === status && row.netAmount > 0)));
    } finally { await db.$disconnect(); }
});
