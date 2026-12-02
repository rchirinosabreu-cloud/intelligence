import test from 'node:test';
import assert from 'node:assert/strict';
import { removeDuplicateClient } from '../src/services/clientDuplicateService.js';

const table = (rows) => ({
    rows,
    count: async ({ where }) => rows.filter((row) => row.clientId === where.clientId).length,
    updateMany: async ({ where, data }) => { const hit = rows.filter((row) => row.clientId === where.clientId); hit.forEach((row) => Object.assign(row, data)); return { count: hit.length }; },
    findFirst: async ({ where }) => rows.find((row) => row.clientId === where.clientId) || null,
    update: async ({ where, data }) => Object.assign(rows.find((row) => row.id === where.id), data)
});
const fakeDb = (seed = {}) => {
    const db = {
        clients: [{ id: 'c-dup', name: 'AMEDLINE', slug: 'amedline' }, { id: 'c-keep', name: 'AMEDLINE S.A.S.' }],
        audits: [],
        client: {
            findUnique: async ({ where }) => db.clients.find((row) => row.id === where.id) || null,
            delete: async ({ where }) => { if (seed.fkError) throw Object.assign(new Error('fk'), { code: 'P2003' }); db.clients = db.clients.filter((row) => row.id !== where.id); }
        },
        financialAuditEvent: { create: async ({ data }) => db.audits.push(data) },
        $transaction: async (run) => run(db)
    };
    for (const model of ['task', 'contentPlan', 'flowMessage', 'board', 'financialRecord', 'accountsReceivable', 'projectFormalization', 'crmLead', 'thirdParty']) db[model] = table(seed[model] || []);
    return db;
};

test('la ficha duplicada se elimina después de pasar sus cuentas de cobro, movimientos, formalización y oportunidad', async () => {
    const db = fakeDb({
        accountsReceivable: [{ id: 'r-421', clientId: 'c-dup', number: 421 }],
        financialRecord: [{ id: 'f-1', clientId: 'c-dup' }, { id: 'f-2', clientId: 'c-keep' }],
        projectFormalization: [{ id: 'pf', clientId: 'c-dup' }], crmLead: [{ id: 'lead', clientId: 'c-dup' }],
        thirdParty: [{ id: 'tp', clientId: 'c-dup' }]
    });
    const result = await removeDuplicateClient(db, 'c-dup', 'c-keep', { userId: 'u-elisa' });
    assert.deepEqual(db.clients.map((row) => row.id), ['c-keep']);
    assert.equal(db.accountsReceivable.rows[0].clientId, 'c-keep', 'la cuenta de cobro conserva su número y cambia de ficha');
    assert.equal(db.accountsReceivable.rows[0].number, 421);
    assert.equal(db.thirdParty.rows[0].clientId, 'c-keep');
    assert.deepEqual({ receivables: result.moved.receivables, financialRecords: result.moved.financialRecords, formalizations: result.moved.formalizations, leads: result.moved.leads }, { receivables: 1, financialRecords: 1, formalizations: 1, leads: 1 });
    assert.equal(db.audits[0].after.operation, 'DUPLICATE_REMOVED');
});

test('una ficha con trabajo propio no se elimina, y lo dice', async () => {
    const db = fakeDb({ task: [{ id: 't1', clientId: 'c-dup' }, { id: 't2', clientId: 'c-dup' }], contentPlan: [{ id: 'p', clientId: 'c-dup' }], accountsReceivable: [{ id: 'r', clientId: 'c-dup' }] });
    await assert.rejects(removeDuplicateClient(db, 'c-dup', 'c-keep'), /2 tareas, 1 parrilla/);
    assert.equal(db.clients.length, 2);
    assert.equal(db.accountsReceivable.rows[0].clientId, 'c-dup', 'nada se movió');
});

test('pide dos fichas distintas que existan, y explica un vínculo que no se puede pasar', async () => {
    await assert.rejects(removeDuplicateClient(fakeDb(), 'c-dup', 'c-dup'), { statusCode: 400 });
    await assert.rejects(removeDuplicateClient(fakeDb(), 'c-dup', 'no'), { statusCode: 404 });
    await assert.rejects(removeDuplicateClient(fakeDb({ fkError: true }), 'c-dup', 'c-keep'), { statusCode: 409 });
});

test('si la ficha que se conserva ya tiene ficha de pago, la del duplicado queda suelta en vez de chocar', async () => {
    const db = fakeDb({ thirdParty: [{ id: 'tp-dup', clientId: 'c-dup' }, { id: 'tp-keep', clientId: 'c-keep' }] });
    await removeDuplicateClient(db, 'c-dup', 'c-keep');
    assert.equal(db.thirdParty.rows[0].clientId, null);
});

test('mensajes del chat o tableros también cuentan como trabajo propio', async () => {
    const db = fakeDb({ flowMessage: [{ id: 'm', clientId: 'c-dup' }], board: [{ id: 'b', clientId: 'c-dup' }] });
    await assert.rejects(removeDuplicateClient(db, 'c-dup', 'c-keep'), /1 mensaje del chat, 1 tablero/);
    assert.equal(db.clients.length, 2);
});
