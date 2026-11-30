import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateReceivableDocument, issueReceivableDocument, correctReceivableDocument } from '../src/services/receivableDocumentService.js';
import { buildReceivableDocumentModel, generateReceivablePdfBuffer } from '../src/services/receivablePdfService.js';
import { receivableDocumentDiscount } from '../src/lib/receivableDocument.js';

// Elisa, 30 de noviembre de 2026: la cuenta de Mio lleva cinco clientes con su valor real y se le resta la comisión.
const mio = [
    { description: 'Villa montaña 16 contenidos - Noviembre', amount: 420 },
    { description: 'Verona 12 contenidos - Noviembre', amount: 300 },
    { description: 'Casa bella 12 contenidos - Noviembre', amount: 300 },
    { description: 'Lettufresh 12 contenidos - Noviembre', amount: 300 },
    { description: 'Mari Colon Kodesh Real Estate 21 contenidos - Noviembre', amount: 525 }
];

test('el descuento se resta de la suma y los conceptos conservan su valor', () => {
    const document = calculateReceivableDocument(mio, { label: 'Comisión', amount: 100 });
    assert.equal(document.itemsTotal, 1845);
    assert.deepEqual(document.discount, { label: 'Comisión', amount: 100 });
    assert.equal(document.total, 1745);
    assert.equal(document.totalCents, 174500);
    assert.deepEqual(document.lines.map((line) => line.amount), [420, 300, 300, 300, 525]);
});

test('sin descuento o con descuento vacío todo sigue como antes', () => {
    for (const discount of [null, undefined, { label: 'Comisión', amount: '' }]) {
        const document = calculateReceivableDocument(mio, discount);
        assert.equal(document.total, 1845);
        assert.equal(document.discount, undefined);
    }
});

test('el descuento sin motivo se llama comisión, y no puede igualar ni pasar la suma', () => {
    assert.equal(calculateReceivableDocument(mio, { amount: 100 }).discount.label, 'Comisión');
    assert.throws(() => calculateReceivableDocument(mio, { amount: 1845 }), (error) => error.code === 'RECEIVABLE_DISCOUNT_TOO_HIGH');
    assert.throws(() => calculateReceivableDocument(mio, { amount: -5 }), (error) => error.code === 'RECEIVABLE_DISCOUNT_INVALID');
});

const buildTx = (receivable) => {
    const calls = [];
    return {
        calls,
        client: {
            $transaction: async (callback) => callback({
                client: { update: async (args) => args.data },
                accountsReceivable: {
                    findUnique: async () => receivable,
                    aggregate: async () => ({ _max: { number: 412 } }),
                    update: async (args) => { calls.push(args.data); return { ...receivable, ...args.data, items: [] }; }
                },
                receivableItem: { deleteMany: async () => ({ count: 0 }), createMany: async (args) => ({ count: args.data.length }) },
                financialPeriod: { findUnique: async () => ({ status: 'OPEN' }) },
                financialAuditEvent: { create: async () => ({ id: 'audit-1' }) }
            })
        }
    };
};
const mioClient = { id: 'client-mio', name: 'Mio Agencia', legalName: 'MIO AGENCIA', documentType: 'NIT', documentNumber: '900000000' };
const openMio = (overrides = {}) => ({
    id: 'debt-mio', clientId: 'client-mio', amount: 1845, status: 'DEBE', number: null, client: mioClient,
    period: new Date('2026-11-01T12:00:00Z'), year: 2026, month: 11, payments: [], ...overrides
});
const usd = { currency: 'USD', exchangeRate: 4000, exchangeRateSource: 'MANUAL', exchangeRateDate: '2026-11-30' };

test('emitir con descuento deja la cartera en lo que se cobra y guarda el descuento en el documento', async () => {
    const { calls, client } = buildTx(openMio({ metadata: { otra: 'cosa' } }));
    await issueReceivableDocument(client, 'debt-mio', {
        concept: 'Servicios', items: mio, servicePeriod: 'Noviembre', issuedAt: '2026-11-30', ...usd,
        discount: { label: 'Comisión', amount: 100 }
    }, { id: 'u-elisa' });
    const update = calls[0];
    assert.equal(update.foreignAmount, 1745);
    assert.equal(update.amount, 6980000, '1.745 dólares por 4.000');
    assert.deepEqual(update.metadata, { otra: 'cosa', documentDiscount: { label: 'Comisión', amount: 100 } });
});

test('corregir sin descuento lo quita del documento y conserva lo demás de la metadata', async () => {
    const issued = openMio({ number: 413, issuedAt: new Date('2026-11-30T12:00:00Z'), metadata: { otra: 'cosa', documentDiscount: { label: 'Comisión', amount: 100 } } });
    const { calls, client } = buildTx(issued);
    await correctReceivableDocument(client, 'debt-mio', { concept: 'Servicios', items: mio, servicePeriod: 'Noviembre', ...usd }, { id: 'u-elisa' }, { storePdf: async () => null, storage: {} });
    assert.equal(calls[0].foreignAmount, 1845);
    assert.deepEqual(calls[0].metadata, { otra: 'cosa' });
});

test('el PDF muestra subtotal, descuento y total a pagar, y el valor en letras es el descontado', () => {
    const receivable = {
        id: 'debt-mio', number: 413, issuedAt: new Date('2026-11-30T12:00:00Z'), currency: 'USD', amount: 6980000,
        concept: 'Servicios', servicePeriod: 'Noviembre', client: mioClient,
        items: mio.map((item, sortOrder) => ({ ...item, sortOrder })),
        metadata: { documentDiscount: { label: 'Comisión', amount: 100 } }
    };
    assert.deepEqual(receivableDocumentDiscount(receivable), { label: 'Comisión', amount: 100 });
    const model = buildReceivableDocumentModel(receivable);
    assert.equal(model.total, 1745);
    assert.equal(model.items.length, 5);
    assert.match(model.discount.formatted, /^-.*100/);
    assert.match(model.discount.formattedSubtotal, /1\.845/);
    assert.match(model.amountInFigures, /1\.745/);
    assert.ok(generateReceivablePdfBuffer(receivable).length > 1000);
});

test('un solo concepto con descuento también lleva tabla, para que se vea de dónde sale el total', () => {
    const model = buildReceivableDocumentModel({
        id: 'd', number: 1, issuedAt: new Date('2026-11-30T12:00:00Z'), currency: 'COP', amount: 900000, concept: 'x', client: mioClient,
        items: [{ description: 'Fee', amount: 1000000 }], metadata: { documentDiscount: { label: 'Comisión', amount: 100000 } }
    });
    assert.equal(model.items.length, 1);
    assert.equal(model.total, 900000);
});
