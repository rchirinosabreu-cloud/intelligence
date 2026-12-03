import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { answerQuotationReview, cancelQuotationReview, quotationReviewers, readQuotationReview, requestQuotationReview, reviewAfterEdit } from '../src/services/quotationInternalReviewService.js';

// Francisco, 2 de diciembre de 2026 («Revisión cotización clientes»): que Comercial envíe propuestas con su visto
// bueno por escrito cuando haga falta, sin que la revisión frene nada.
const NOW = new Date('2026-12-03T15:00:00Z');
const perms = JSON.stringify({ cotizaciones: true });
const USERS = [
    { id: 'u-francys', name: 'Francys Caballero', role: 'EDITOR', modulePermissions: perms, teamMember: { name: 'Francys Caballero', role: 'Comercial', areas: ['COMERCIAL'] } },
    { id: 'u-francisco', name: 'Francisco', role: 'EDITOR', modulePermissions: perms, teamMember: { name: 'Francisco Rivas', role: 'Director', areas: ['DIRECCION'] } },
    { id: 'u-elisa', name: 'Elisa', role: 'EDITOR', modulePermissions: perms, teamMember: { name: 'Elisa Mora', role: 'Administración', areas: ['ADMINISTRATIVA'] } },
    { id: 'u-ana', name: 'Ana', role: 'EDITOR', modulePermissions: JSON.stringify({ parrillas: true }), teamMember: { name: 'Ana Diseño', role: 'Diseñadora', areas: ['DISENO'] } }
];
const fakeDb = (quotations) => {
    const db = {
        rows: quotations.map((row) => ({ ...row })), notices: [],
        quotation: {
            findUnique: async ({ where }) => db.rows.find((row) => row.id === where.id) || null,
            updateMany: async ({ where, data }) => {
                const row = db.rows.find((item) => item.id === where.id && item.status === where.status);
                if (!row) return { count: 0 };
                Object.assign(row, data);
                return { count: 1 };
            }
        },
        user: { findMany: async () => USERS },
        teamMember: { findFirst: async ({ where }) => USERS.find((user) => user.id === where.userId)?.teamMember || null }
    };
    db.notifier = async (data) => { db.notices.push(data); };
    return db;
};
const quotation = (patch = {}) => ({ id: 'q-62', consecutive: 62, status: 'BORRADOR', client_name: 'Pablo Hoff', client_company: 'Hoff SAS', ...patch });
const francys = { userId: 'u-francys', name: 'Francys Caballero', role: 'EDITOR' };
const francisco = { userId: 'u-francisco', name: 'Francisco Rivas', role: 'EDITOR' };
const elisa = { userId: 'u-elisa', name: 'Elisa Mora', role: 'EDITOR' };
const opts = (db) => ({ now: NOW, notifier: db.notifier });

test('se le puede pedir a quien entra a Cotizaciones, Dirección primero y sin uno mismo', async () => {
    const people = await quotationReviewers(fakeDb([]), francys);
    assert.deepEqual(people.map((person) => person.name), ['Francisco Rivas', 'Elisa Mora']);
});

test('una cuenta activa con Cotizaciones aparece aunque su ficha de Equipo no esté enlazada o activa', async () => {
    // Rodny, 3 de diciembre de 2026: «Rodny lo tiene, también Camila… es raro eso».
    let where = null;
    const db = fakeDb([]);
    const camila = { id: 'u-camila', name: 'Camila', role: 'PROJECT_MANAGER', modulePermissions: { cotizaciones: true }, teamMember: null };
    db.user.findMany = async (args) => { where = args.where; return [...USERS, camila]; };
    const people = await quotationReviewers(db, francys);
    assert.deepEqual(where, { isActive: true });
    assert.ok(people.some((person) => person.id === 'u-camila' && person.name === 'Camila'));
});

test('pedir revisión guarda a quién y la nota, y le avisa con el enlace a la propuesta', async () => {
    const db = fakeDb([quotation()]);
    const result = await requestQuotationReview(db, 'q-62', { reviewerId: 'u-francisco', note: '  Mira el precio del mantenimiento.  ' }, francys, opts(db));
    assert.deepEqual(result, { id: 'q-62', code: 'COT-0062', review_status: 'PEDIDA', reviewer: 'Francisco Rivas' });
    const row = db.rows[0];
    assert.deepEqual([row.review_status, row.review_reviewer_id, row.review_requested_by_name, row.review_note, row.status], ['PEDIDA', 'u-francisco', 'Francys Caballero', 'Mira el precio del mantenimiento.', 'BORRADOR']);
    assert.deepEqual(db.notices, [{ type: 'COTIZACION_REVISION', userId: 'u-francisco', actorId: 'u-francys', relatedId: 'q-62', url: '/cotizaciones/editar/q-62', message: 'Francys te pide revisar la propuesta COT-0062 de Hoff SAS: Mira el precio del mantenimiento.' }]);
    await assert.rejects(requestQuotationReview(db, 'q-62', { reviewerId: 'u-ana' }, francys, opts(db)), { statusCode: 400 });
    await assert.rejects(requestQuotationReview(db, 'q-62', { reviewerId: 'u-francys' }, francys, opts(db)), { statusCode: 400 });
});

test('quien la recibe la aprueba para enviar; la nota es opcional y avisa a quien la pidió', async () => {
    const db = fakeDb([quotation({ status: 'ACTIVA' })]);
    await requestQuotationReview(db, 'q-62', { reviewerId: 'u-francisco' }, francys, opts(db));
    const before = await readQuotationReview(db, 'q-62', francisco);
    assert.deepEqual([before.canAnswer, before.mine, before.review.status], [true, false, 'PEDIDA']);
    assert.deepEqual([(await readQuotationReview(db, 'q-62', francys)).mine, (await readQuotationReview(db, 'q-62', francys)).canAnswer], [true, false]);
    await assert.rejects(answerQuotationReview(db, 'q-62', { approved: true }, elisa, opts(db)), { statusCode: 403, message: /Francisco Rivas o Dirección/ });
    assert.equal((await answerQuotationReview(db, 'q-62', { approved: true }, francisco, opts(db))).review_status, 'APROBADA');
    assert.deepEqual([db.rows[0].review_status, db.rows[0].review_answer, db.rows[0].status], ['APROBADA', null, 'ACTIVA']);
    assert.equal(db.notices.at(-1).message, 'Francisco aprobó para enviar la propuesta COT-0062 de Hoff SAS.');
    assert.equal(db.notices.at(-1).userId, 'u-francys');
    await assert.rejects(answerQuotationReview(db, 'q-62', { approved: true }, francisco, opts(db)), { statusCode: 409 });
});

test('pedir cambios exige decir cuáles, y se puede volver a pedir la revisión', async () => {
    const db = fakeDb([quotation()]);
    await requestQuotationReview(db, 'q-62', { reviewerId: 'u-francisco' }, francys, opts(db));
    await assert.rejects(answerQuotationReview(db, 'q-62', { approved: false, note: '  ' }, francisco, opts(db)), { statusCode: 400, message: /qué hay que cambiar/ });
    await answerQuotationReview(db, 'q-62', { approved: false, note: 'Sube la administración a 250.000.' }, francisco, opts(db));
    assert.deepEqual([db.rows[0].review_status, db.rows[0].review_answer], ['CAMBIOS', 'Sube la administración a 250.000.']);
    assert.equal(db.notices.at(-1).message, 'Francisco pide cambios en la propuesta COT-0062 de Hoff SAS: Sube la administración a 250.000.');
    await requestQuotationReview(db, 'q-62', { reviewerId: 'u-francisco' }, francys, opts(db));
    assert.deepEqual([db.rows[0].review_status, db.rows[0].review_answer, db.rows[0].review_answered_at], ['PEDIDA', null, null]);
});

test('quien la pidió retira el pedido; otra persona no; Dirección responde aunque no se la pidieran', async () => {
    const db = fakeDb([quotation()]);
    await requestQuotationReview(db, 'q-62', { reviewerId: 'u-elisa' }, francys, opts(db));
    await assert.rejects(cancelQuotationReview(db, 'q-62', { userId: 'u-ana', name: 'Ana' }), { statusCode: 403 });
    assert.equal((await answerQuotationReview(db, 'q-62', { approved: true, note: 'Va bien.' }, francisco, opts(db))).review_status, 'APROBADA');
    assert.equal(db.rows[0].review_reviewer_name, 'Francisco Rivas');
    await requestQuotationReview(db, 'q-62', { reviewerId: 'u-elisa' }, francys, opts(db));
    assert.equal((await cancelQuotationReview(db, 'q-62', francys)).review_status, null);
    assert.equal(db.rows[0].review_status, null);
    assert.equal((await readQuotationReview(db, 'q-62', francys)).review, null);
});

test('no frena: solo borrador o emitida, y editar una aprobada para enviar la marca como cambiada', async () => {
    const db = fakeDb([quotation({ status: 'APROBADA' })]);
    await assert.rejects(requestQuotationReview(db, 'q-62', { reviewerId: 'u-francisco' }, francys, opts(db)), { statusCode: 409 });
    await assert.rejects(requestQuotationReview(db, 'nope', { reviewerId: 'u-francisco' }, francys, opts(db)), { statusCode: 404 });
    assert.deepEqual(reviewAfterEdit({ review_status: 'APROBADA' }), { review_edited_after: true });
    assert.deepEqual(reviewAfterEdit({ review_status: 'PEDIDA' }), {});
    assert.deepEqual(reviewAfterEdit({}), {});
    const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.match(read('src/controllers/quotationController.js'), /\.\.\.reviewAfterEdit\(existing\)/);
    assert.match(read('prisma/releases/0010-quotation-internal-review.sql'), /ADD COLUMN IF NOT EXISTS review_status TEXT/);
    assert.doesNotMatch(read('src/services/quotationDeliveryService.js'), /review_status/, 'enviar no depende de la revisión');
});
