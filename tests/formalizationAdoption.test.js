import test from 'node:test';
import assert from 'node:assert/strict';
import { ADOPTION_NOTE, adoptApprovedQuotation, listAdoptableQuotations } from '../src/services/formalizationAdoptionService.js';

// Elisa, 2 de diciembre de 2026 (FoobeSpain): el servicio que se presta es el de la COT-0022, aprobada en septiembre,
// antes de que existiera Formalización; no tenía tarjeta y su contrato y su otrosí no tenían dónde vivir.
const NOW = new Date('2026-12-02T21:00:00Z');
const fakeDb = ({ quotations, formalizations = [], clients }) => {
    const db = {
        rows: { formalizations: [...formalizations], audits: [], receivables: [], notifications: [] },
        quotation: {
            findUnique: async ({ where }) => quotations.find((row) => row.id === where.id) || null,
            findMany: async ({ where }) => quotations.filter((row) => row.status === where.status)
        },
        client: { findUnique: async ({ where }) => clients.find((row) => row.id === where.id) || null, findMany: async ({ where }) => clients.filter((row) => where.id.in.includes(row.id)) },
        projectFormalization: {
            findUnique: async ({ where }) => db.rows.formalizations.find((row) => row.quotationId === where.quotationId) || null,
            findMany: async () => db.rows.formalizations,
            create: async ({ data }) => { const row = { id: `f-${db.rows.formalizations.length + 1}`, ...data }; db.rows.formalizations.push(row); return row; }
        },
        accountsReceivable: { create: async ({ data }) => { db.rows.receivables.push(data); return data; } },
        financialAuditEvent: { create: async ({ data }) => { db.rows.audits.push(data); return data; } }
    };
    return db;
};
const quotations = [
    { id: 'q-22', consecutive: 22, status: 'APROBADA', client_name: 'Foobespain American LLC', client_company: null, total_amount: 3600, currency: 'USD', accepted_at: new Date('2026-09-04T15:00:00Z') },
    { id: 'q-50', consecutive: 50, status: 'APROBADA', client_name: 'Gema Sanchez', client_company: 'Foobespain American LLC', total_amount: 580, currency: 'USD', accepted_at: new Date('2026-10-29T15:00:00Z') },
    { id: 'q-18', consecutive: 18, status: 'APROBADA', client_name: 'Mario Vélez', client_company: 'Clínica Sur', total_amount: 2400000, currency: 'COP', accepted_at: new Date('2026-08-12T15:00:00Z') },
    { id: 'q-43', consecutive: 43, status: 'ACTIVA', client_name: 'Carlos Diez', client_company: 'FoobEspain', total_amount: 3000, currency: 'USD', accepted_at: null }
];
const clients = [{ id: 'c-foobe', name: 'FoobeSpain', legalName: null }];
const elisa = { userId: 'u-elisa', name: 'Elisa Mestra' };

test('ofrece cada aprobada sin tarjeta solo en el cliente que se llama igual, aunque el nombre traiga «American LLC»', async () => {
    const db = fakeDb({ quotations, clients, formalizations: [{ id: 'f-50', quotationId: 'q-50', clientId: 'c-foobe' }] });
    const { items } = await listAdoptableQuotations(db);
    // La de Clínica Sur no coincide con ningún cliente de Formalización: no se ofrece en ninguno.
    assert.deepEqual(items.map((item) => [item.code, item.clientId]), [['COT-0022', 'c-foobe']]);
});

test('sin tarjetas todavía no hay a quién ofrecerla, y entre dos clientes del mismo nombre no se adivina', async () => {
    assert.deepEqual((await listAdoptableQuotations(fakeDb({ quotations, clients }))).items, []);
    const twins = [...clients, { id: 'c-foobe-2', name: 'Foobespain', legalName: null }];
    const db = fakeDb({ quotations, clients: twins, formalizations: [{ id: 'f-50', quotationId: 'q-50', clientId: 'c-foobe' }, { id: 'f-x', quotationId: 'q-x', clientId: 'c-foobe-2' }] });
    assert.deepEqual((await listAdoptableQuotations(db)).items, []);
});

test('traerla crea la tarjeta habilitada bajo ese cliente, sin anticipo, sin cuentas por cobrar y sin aviso pendiente', async () => {
    const db = fakeDb({ quotations, clients });
    const result = await adoptApprovedQuotation(db, { quotationId: 'q-22', clientId: 'c-foobe' }, elisa, { now: NOW });
    assert.deepEqual(result, { id: 'f-1', code: 'COT-0022', clientName: 'FoobeSpain' });
    const row = db.rows.formalizations[0];
    assert.deepEqual([row.status, row.clientId, row.requiresContract, row.requiresAdvance, row.projectManagerNotified, row.advanceReceivableId], ['HABILITADO', 'c-foobe', true, false, true, null]);
    assert.equal(row.enabledAt.toISOString(), '2026-09-04T15:00:00.000Z');
    assert.equal(row.requirementsNote, ADOPTION_NOTE);
    assert.equal(row.requirementsChangedByName, 'Elisa Mestra');
    assert.equal(db.rows.receivables.length, 0);
    assert.equal(db.rows.audits[0].after.operation, 'ADOPT');
});

test('no se trae dos veces, ni una que no está aprobada, ni a un cliente que no existe', async () => {
    const db = fakeDb({ quotations, clients });
    await adoptApprovedQuotation(db, { quotationId: 'q-22', clientId: 'c-foobe' }, elisa, { now: NOW });
    await assert.rejects(adoptApprovedQuotation(db, { quotationId: 'q-22', clientId: 'c-foobe' }, elisa), { statusCode: 409, message: /ya tiene su tarjeta/ });
    await assert.rejects(adoptApprovedQuotation(db, { quotationId: 'q-43', clientId: 'c-foobe' }, elisa), { statusCode: 409, message: /no está aprobada/ });
    await assert.rejects(adoptApprovedQuotation(db, { quotationId: 'q-18', clientId: 'nope' }, elisa), { statusCode: 404 });
    await assert.rejects(adoptApprovedQuotation(db, { quotationId: 'nope', clientId: 'c-foobe' }, elisa), { statusCode: 404 });
});
