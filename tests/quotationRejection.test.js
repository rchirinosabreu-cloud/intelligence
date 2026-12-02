import test from 'node:test';
import assert from 'node:assert/strict';
import { rejectQuotation, reopenQuotation } from '../src/services/quotationRejectionService.js';
import { deleteQuotation, restoreQuotation } from '../src/services/quotationTrashService.js';
import { sendQuotationByChannel } from '../src/services/quotationDeliveryService.js';

// Francisco, 2 de diciembre de 2026 («Revisión cotización clientes»): «si ya un cliente me rechazó … tiene que salir
// rechazada, para que me pongan otro color». Antes solo quedaba activa o había que borrarla.
const NOW = new Date('2026-12-02T20:00:00Z');
const fakeDb = (quotations) => {
    const db = {
        rows: { quotations: quotations.map((row) => ({ ...row })), notes: [], leads: [] },
        quotation: {
            findUnique: async ({ where }) => db.rows.quotations.find((row) => row.id === where.id) || null,
            updateMany: async ({ where, data }) => {
                const row = db.rows.quotations.find((item) => item.id === where.id && item.status === where.status);
                if (!row) return { count: 0 };
                Object.assign(row, data);
                return { count: 1 };
            }
        },
        projectFormalization: { findUnique: async () => null },
        crmActivity: { create: async ({ data }) => { db.rows.notes.push(data); return data; } },
        crmLead: { updateMany: async ({ where, data }) => { db.rows.leads.push({ ...where, ...data }); return { count: 1 }; } }
    };
    return db;
};
const quotation = (patch = {}) => ({ id: 'q-62', consecutive: 62, status: 'ACTIVA', lead_id: 'lead-1', ...patch });
const francys = { userId: 'u-francys', name: 'Francys Caballero' };

test('rechazar guarda el motivo y el estado anterior, y queda como respuesta del cliente en el CRM', async () => {
    const db = fakeDb([quotation()]);
    const result = await rejectQuotation(db, 'q-62', { reason: '  Decidieron no hacer el formulario.  ' }, francys, { now: NOW });
    assert.deepEqual(result, { id: 'q-62', status: 'RECHAZADA', code: 'COT-0062' });
    const row = db.rows.quotations[0];
    assert.deepEqual([row.status, row.rejected_status, row.rejected_reason, row.rejected_by_name], ['RECHAZADA', 'ACTIVA', 'Decidieron no hacer el formulario.', 'Francys Caballero']);
    assert.equal(db.rows.notes[0].type, 'RESPUESTA_CLIENTE');
    assert.match(db.rows.notes[0].note, /no aceptó la propuesta COT-0062: Decidieron no hacer el formulario\. La registró Francys Caballero/);
    assert.deepEqual(db.rows.leads[0], { id: 'lead-1', lastActivityAt: NOW });
    await assert.rejects(rejectQuotation(db, 'q-62', {}, francys), { statusCode: 409 });
});

test('el motivo es opcional; un borrador también se rechaza; una aprobada o una eliminada no', async () => {
    const db = fakeDb([quotation({ status: 'BORRADOR', lead_id: null }), quotation({ id: 'q-ok', status: 'APROBADA' }), quotation({ id: 'q-del', status: 'ELIMINADA' })]);
    assert.equal((await rejectQuotation(db, 'q-62', {}, francys, { now: NOW })).status, 'RECHAZADA');
    assert.equal(db.rows.quotations[0].rejected_reason, null);
    assert.equal(db.rows.notes.length, 0);
    await assert.rejects(rejectQuotation(db, 'q-ok', {}, francys), { statusCode: 409, message: /ya fue aprobada/ });
    await assert.rejects(rejectQuotation(db, 'q-del', {}, francys), { statusCode: 409 });
    await assert.rejects(rejectQuotation(db, 'nope', {}, francys), { statusCode: 404 });
});

test('reabrir la devuelve a como estaba y limpia el rechazo', async () => {
    const db = fakeDb([quotation()]);
    await rejectQuotation(db, 'q-62', { reason: 'Muy caro' }, francys, { now: NOW });
    const reopened = await reopenQuotation(db, 'q-62', francys, { now: NOW });
    assert.equal(reopened.status, 'ACTIVA');
    const row = db.rows.quotations[0];
    assert.deepEqual([row.status, row.rejected_at, row.rejected_reason, row.rejected_status], ['ACTIVA', null, null, null]);
    assert.match(db.rows.notes.at(-1).note, /Francys Caballero reabrió la propuesta COT-0062/);
    await assert.rejects(reopenQuotation(db, 'q-62', francys), { statusCode: 409 });
});

test('una rechazada no se envía; sí se puede eliminar y al restaurarla sigue rechazada', async () => {
    const db = fakeDb([quotation()]);
    await rejectQuotation(db, 'q-62', {}, francys, { now: NOW });
    await assert.rejects(sendQuotationByChannel(db, 'q-62', 'CORREO', {}, francys), { statusCode: 409, message: /Reábrela/ });
    await deleteQuotation(db, 'q-62', francys, { now: NOW });
    assert.equal((await restoreQuotation(db, 'q-62', francys, { now: NOW })).status, 'RECHAZADA');
});
