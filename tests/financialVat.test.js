import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { vatOf, amountWithoutVat, vatProblem, vatTotals } from '../src/lib/financialVat.js';
import { monthlyIncomeStatement, incomeStatementTotals } from '../src/lib/incomeStatement.js';
import { buildClientProfitability } from '../src/lib/clientProfitability.js';
import { normalizeFinancialRecordInput } from '../src/services/financialRecordService.js';
import { createReceivablePayment, updateReceivablePayment } from '../src/services/receivablePaymentService.js';

// Elisa, 3 de diciembre de 2026: «con el IVA yo le hago el favor a la DIAN de recogerlo, guardarlo y después dárselo
// (es un dinero que entra a Brain pero no es de Brain, es de la DIAN, así que no debería contar como ingresos)».
// El IVA es una parte del mismo movimiento: entra al banco entero y solo lo que no es IVA cuenta como ingreso.

const read = (relative) => fs.readFileSync(new URL(relative, import.meta.url), 'utf8');

test('el IVA de un movimiento nunca es negativo ni mayor que el movimiento, y el resto es lo que cuenta', () => {
    assert.equal(vatOf({ amount: 1190000, vatAmount: 190000 }), 190000);
    assert.equal(amountWithoutVat({ amount: 1190000, vatAmount: 190000 }), 1000000);
    assert.equal(vatOf({ amount: 100, vatAmount: 500 }), 100);
    assert.equal(vatOf({ amount: 100, vatAmount: -5 }), 0);
    assert.equal(amountWithoutVat({ amount: 100 }), 100, 'un movimiento sin IVA cuenta entero, como siempre');
});

test('el campo del IVA dice en palabras qué tiene mal', () => {
    assert.equal(vatProblem('', 100), null);
    assert.equal(vatProblem(undefined, 100), null);
    assert.equal(vatProblem(19, 119), null);
    assert.match(vatProblem(-1, 100), /positivo/);
    assert.match(vatProblem(1.234, 100), /dos decimales/);
    assert.match(vatProblem(200, 100), /no puede ser mayor/);
});

test('lo cobrado menos lo entregado es lo que falta por darle a la DIAN', () => {
    const totals = vatTotals([
        { type: 'INCOME', amount: 1190000, vatAmount: 190000 },
        { type: 'INCOME', amount: 595000, vatAmount: 95000 },
        { type: 'INCOME', amount: 300000 },
        { type: 'EXPENSE', amount: 190000, vatAmount: 190000 }
    ]);
    assert.deepEqual(totals, { vatCollected: 285000, vatPaid: 190000, vatPending: 95000 });
});

test('el estado de resultados aparta el IVA: ni venta al cobrarlo ni gasto al entregarlo; el flujo sigue entero', () => {
    const [month] = monthlyIncomeStatement({
        months: [{ year: 2026, month: 10, income: 11900000, expense: 6000000, loansGranted: 0, loanRepayments: 0, vatCollected: 1900000, vatPaid: 1000000 }],
        today: new Date('2026-12-03T12:00:00Z')
    });
    assert.equal(month.operatingIncome, 10000000);
    assert.equal(month.operatingExpense, 5000000);
    assert.equal(month.operatingMargin, 5000000);
    assert.equal(month.netFlow, 5900000, 'el flujo de caja es el dinero que de verdad se movió');
    const totals = incomeStatementTotals([month]);
    assert.equal(totals.vatCollected, 1900000);
    assert.equal(totals.vatPaid, 1000000);
    // Un mes de antes, sin estos campos, da lo mismo que daba.
    const [old] = monthlyIncomeStatement({ months: [{ year: 2026, month: 9, income: 100, expense: 40, loansGranted: 0, loanRepayments: 0 }], today: new Date('2026-12-03T12:00:00Z') });
    assert.equal(old.operatingIncome, 100);
    assert.equal(old.operatingExpense, 40);
});

test('la rentabilidad cuenta lo que entró del cliente sin el IVA, y el IVA entregado no es costo de operar', () => {
    const H = 3_600_000;
    const out = buildClientProfitability({
        year: 2026, month: 10, clients: [{ id: 'c1', name: 'Aristea', slug: 'aristea' }],
        receivables: [],
        incomes: [{ clientId: 'c1', amount: 1190000, vatAmount: 190000 }],
        expenses: [{ amount: 500000, category: 'ADMINISTRATIVO' }, { amount: 190000, vatAmount: 190000, category: 'IMPUESTOS' }],
        sessions: Array.from({ length: 5 }, () => ({ clientId: 'c1', ms: 2 * H, trusted: true })),
        closedTasks: []
    });
    const row = out.clients.find((item) => item.clientId === 'c1');
    assert.equal(row.receivedCents, 100000000, 'el IVA no aparece como ingreso de la cuenta');
    assert.equal(out.agency.costCents, 50000000, 'el IVA entregado no se suma al costo de operar');
});

test('un movimiento guarda su IVA y rechaza uno mayor que el propio movimiento', () => {
    const base = { type: 'INCOME', amount: 1190000, date: '2026-12-01', category: 'SERVICIO', scenario: 'ACTUAL', description: 'Factura FE-10', accountId: 'acc-1' };
    assert.equal(normalizeFinancialRecordInput({ ...base, vatAmount: 190000 }).vatAmount, 190000);
    assert.equal(normalizeFinancialRecordInput(base).vatAmount, 0);
    assert.throws(() => normalizeFinancialRecordInput({ ...base, vatAmount: 2000000 }), /no puede ser mayor/);
});

const paymentTx = (receivable, calls) => ({
    client: { findUnique: async () => ({ id: 'client-1' }) },
    financialAccount: { findUnique: async () => ({ id: 'account-1', isActive: true, currency: 'COP' }) },
    accountsReceivable: { findUnique: async () => receivable, update: async (args) => { calls.push(['receivable.update', args]); return { ...receivable, status: args.data.status }; } },
    financialPeriod: { findUnique: async () => ({ status: 'OPEN' }) },
    financialRecord: { create: async (args) => { calls.push(['record.create', args]); return { id: 'record-1', ...args.data }; } },
    receivablePayment: { create: async (args) => { calls.push(['payment.create', args]); return { id: 'payment-1', ...args.data }; } },
    financialAuditEvent: { create: async (args) => { calls.push(['audit.create', args]); return { id: 'audit-1' }; } }
});

test('registrar un pago con IVA: baja la deuda con todo lo que entró y el ingreso queda con su IVA marcado', async () => {
    const calls = [];
    const receivable = { id: 'debt-1', clientId: 'client-1', amount: 1190000, status: 'DEBE', payments: [] };
    const result = await createReceivablePayment({ $transaction: async (cb) => cb(paymentTx(receivable, calls)) }, 'debt-1', {
        amount: 1190000, vatAmount: 190000, category: 'SERVICIO', paidAt: '2026-12-01', accountId: 'account-1'
    }, { id: 'user-elisa' });
    assert.equal(result.outstanding, 0);
    const record = calls.find(([name]) => name === 'record.create')[1].data;
    assert.equal(Number(record.amount), 1190000, 'el movimiento es el dinero que entró al banco');
    assert.equal(Number(record.vatAmount), 190000);
    assert.equal(Number(calls.find(([name]) => name === 'payment.create')[1].data.amount), 1190000);
});

test('un pago no admite un IVA mayor que lo que entró', async () => {
    const receivable = { id: 'debt-1', clientId: 'client-1', amount: 1190000, status: 'DEBE', payments: [] };
    await assert.rejects(
        createReceivablePayment({ $transaction: async (cb) => cb(paymentTx(receivable, [])) }, 'debt-1', { amount: 100000, vatAmount: 190000, category: 'SERVICIO', paidAt: '2026-12-01', accountId: 'account-1' }, { id: 'u' }),
        /no puede ser mayor/
    );
});

test('corregir el IVA de un abono pide motivo y cambia el ingreso, sin tocar el valor', async () => {
    const calls = [];
    const record = { id: 'rec-1', origin: 'SYSTEM', status: 'POSTED', amount: 1190000, vatAmount: 0, date: new Date('2026-12-01T12:00:00Z'), year: 2026, month: 12, accountId: 'acc-1', reference: null, notes: null };
    const receivable = { id: 'debt-1', clientId: 'c1', currency: 'COP', amount: 1190000, status: 'PAGADO', metadata: {}, payments: [{ id: 'pay-1', amount: 1190000, kind: 'PAGO', reversedAt: null }] };
    const payment = { id: 'pay-1', receivableId: 'debt-1', kind: 'PAGO', amount: 1190000, paidAt: new Date('2026-12-01T12:00:00Z'), accountId: 'acc-1', reference: null, notes: null, financialRecordId: 'rec-1', reversedAt: null, financialRecord: record, receivable };
    const tx = {
        receivablePayment: { findUnique: async () => payment, update: async (args) => { calls.push(['payment.update', args]); return { ...payment, ...args.data }; } },
        financialPeriod: { findUnique: async () => ({ status: 'OPEN' }) },
        financialAccount: { findUnique: async () => ({ id: 'acc-1', isActive: true, currency: 'COP' }) },
        financialRecord: { update: async (args) => { calls.push(['record.update', args]); return { ...record, ...args.data }; } },
        accountsReceivable: { update: async (args) => { calls.push(['receivable.update', args]); return { ...receivable, ...args.data }; } },
        financialAuditEvent: { create: async (args) => { calls.push(['audit.create', args]); return { id: 'a' }; } }
    };
    const db = { $transaction: async (cb) => cb(tx) };
    await assert.rejects(updateReceivablePayment(db, 'pay-1', { vatAmount: 190000 }, { id: 'u' }), /Explica por qué/);
    await updateReceivablePayment(db, 'pay-1', { vatAmount: 190000, reason: 'La factura traía IVA y no se había anotado.' }, { id: 'u' });
    const update = calls.find(([name]) => name === 'record.update')[1].data;
    assert.equal(Number(update.vatAmount), 190000);
    assert.equal(update.amount, undefined, 'el valor del ingreso no cambia');
});

test('la pantalla ofrece el IVA al registrar un pago, al corregirlo y en un movimiento, con las palabras de Elisa', () => {
    const field = read('../src/components/modules/financial/VatField.jsx');
    assert.match(field, /no cuenta como ingreso: es dinero de la DIAN/);
    assert.match(field, /no cuenta como gasto/);
    for (const file of ['ReceivablePaymentDialog.jsx', 'ReceivablePaymentEditDialog.jsx', 'FinancialLedger.jsx']) {
        assert.match(read(`../src/components/modules/financial/${file}`), /<VatField /, file);
    }
    assert.match(read('../prisma/releases/0012-financial-record-vat.sql'), /ADD COLUMN IF NOT EXISTS "vatAmount"/);
});
