import test from 'node:test';
import assert from 'node:assert/strict';
import { canTrashQuotations, deleteQuotation, restoreQuotation } from '../src/services/quotationTrashService.js';

const NOW = new Date('2026-12-02T15:00:00Z');
const fakeDb = ({ quotations = [], formalizations = [], areas = {} } = {}) => {
    const db = {
        rows: { quotations: quotations.map((row) => ({ ...row })), formalizations, notes: [] },
        quotation: {
            findUnique: async ({ where }) => db.rows.quotations.find((row) => row.id === where.id) || null,
            updateMany: async ({ where, data }) => {
                const row = db.rows.quotations.find((item) => item.id === where.id && item.status === where.status);
                if (!row) return { count: 0 };
                Object.assign(row, data);
                return { count: 1 };
            }
        },
        projectFormalization: { findUnique: async ({ where }) => db.rows.formalizations.find((row) => row.quotationId === where.quotationId) || null },
        crmActivity: { create: async ({ data }) => { db.rows.notes.push(data); return data; } },
        teamMember: { findFirst: async ({ where }) => ((areas[where.userId] || []).length ? { id: 'tm', areas: areas[where.userId] } : null) }
    };
    return db;
};
const quotation = (patch = {}) => ({ id: 'q-1', consecutive: 20, status: 'ACTIVA', lead_id: 'lead-1', ...patch });

test('eliminar manda la cotización a la papelera con su estado anterior, y restaurar la devuelve tal cual', async () => {
    const db = fakeDb({ quotations: [quotation()] });
    const deleted = await deleteQuotation(db, 'q-1', { userId: 'u-elisa', name: 'Elisa Mestra' }, { now: NOW });
    assert.equal(deleted.status, 'ELIMINADA');
    assert.deepEqual({ status: db.rows.quotations[0].status, before: db.rows.quotations[0].deleted_status, by: db.rows.quotations[0].deleted_by_name }, { status: 'ELIMINADA', before: 'ACTIVA', by: 'Elisa Mestra' });
    assert.match(db.rows.notes[0].note, /Elisa Mestra eliminó la cotización COT-0020/);
    await assert.rejects(deleteQuotation(db, 'q-1', {}, { now: NOW }), { statusCode: 409 });

    const restored = await restoreQuotation(db, 'q-1', { name: 'Elisa Mestra' }, { now: NOW });
    assert.equal(restored.status, 'ACTIVA');
    assert.equal(db.rows.quotations[0].deleted_at, null);
    await assert.rejects(restoreQuotation(db, 'q-1', {}, { now: NOW }), { statusCode: 409 });
});

test('se elimina en cualquier estado, también aprobada con formalización pendiente; no la de un proyecto habilitado', async () => {
    for (const status of ['BORRADOR', 'ACTIVA', 'APROBADA', 'REEMPLAZADA']) {
        const db = fakeDb({ quotations: [quotation({ status })], formalizations: status === 'APROBADA' ? [{ quotationId: 'q-1', status: 'PENDIENTE' }] : [] });
        const result = await deleteQuotation(db, 'q-1', {}, { now: NOW });
        assert.equal(result.status, 'ELIMINADA', status);
        assert.equal((await restoreQuotation(db, 'q-1', {}, { now: NOW })).status, status);
    }
    const enabled = fakeDb({ quotations: [quotation({ status: 'APROBADA' })], formalizations: [{ quotationId: 'q-1', status: 'HABILITADO' }] });
    await assert.rejects(deleteQuotation(enabled, 'q-1', {}, { now: NOW }), /ya está habilitado/);
    assert.equal(enabled.rows.quotations[0].status, 'APROBADA');
    await assert.rejects(deleteQuotation(enabled, 'no-existe', {}, { now: NOW }), { statusCode: 404 });
});

test('una cotización sin oportunidad se elimina sin dejar nota', async () => {
    const db = fakeDb({ quotations: [quotation({ lead_id: null })] });
    await deleteQuotation(db, 'q-1', {}, { now: NOW });
    assert.equal(db.rows.notes.length, 0);
});

test('eliminan los administradores; el resto del equipo no, salvo Dirección, Administración y Comercial', async () => {
    assert.equal(await canTrashQuotations(fakeDb(), { role: 'ADMIN', userId: 'u-rodny' }), true);
    assert.equal(await canTrashQuotations(fakeDb(), { role: 'USER', userId: 'u-francys' }), false);
    assert.equal(await canTrashQuotations(fakeDb(), {}), false);
});

test('si el proyecto se habilita mientras se elimina, la cotización se conserva', async () => {
    const db = fakeDb({ quotations: [quotation({ status: 'APROBADA' })], formalizations: [{ id: 'pf-1', quotationId: 'q-1', status: 'PENDIENTE' }] });
    db.$transaction = async (run) => run(db);
    // La cerradura espera a la habilitación en curso; al soltarse, la formalización ya está habilitada.
    db.$queryRaw = async () => { db.rows.formalizations[0].status = 'HABILITADO'; return []; };
    await assert.rejects(deleteQuotation(db, 'q-1', {}, { now: NOW }), /ya está habilitado/);
    assert.equal(db.rows.quotations[0].status, 'APROBADA');
});
