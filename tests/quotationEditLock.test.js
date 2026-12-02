import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EDIT_LOCK_STALE_MS, holdQuotationEditLock, quotationLockHeldByOther, releaseQuotationEditLock } from '../src/services/quotationEditLockService.js';

// Rodny, 2 de diciembre de 2026: «No puedes editar esta cotización porque (nombre del usuario) está trabajando en
// ella … como el post locking de Elementor o WordPress».
const makeDb = () => {
    const rows = new Map();
    return { rows, quotationEditLock: {
        findUnique: async ({ where }) => rows.get(where.quotationId) || null,
        update: async ({ where, data }) => { rows.set(where.quotationId, { ...rows.get(where.quotationId), ...data }); return rows.get(where.quotationId); },
        upsert: async ({ where, create, update }) => { rows.set(where.quotationId, rows.has(where.quotationId) ? { ...rows.get(where.quotationId), ...update } : create); return rows.get(where.quotationId); },
        deleteMany: async ({ where }) => { const row = rows.get(where.quotationId); if (row && row.userId === where.userId) rows.delete(where.quotationId); return {}; }
    } };
};
const francys = { userId: 'u-francys', name: 'Francys Caballero' }, francisco = { userId: 'u-francisco', name: 'Francisco Villa' };
const at = (seconds) => new Date(Date.UTC(2026, 11, 2, 15, 0, seconds));

test('quien abre primero tiene el turno y a la otra persona se le dice su nombre', async () => {
    const db = makeDb();
    assert.deepEqual(await holdQuotationEditLock(db, 'q-62', francys, { now: at(0) }), { locked: false, watchers: [] });
    const second = await holdQuotationEditLock(db, 'q-62', francisco, { now: at(10) });
    assert.equal(second.locked, true);
    assert.equal(second.by.name, 'Francys Caballero');
    assert.equal(db.rows.get('q-62').userId, 'u-francys', 'preguntar no le quita el turno');
    assert.deepEqual(await holdQuotationEditLock(db, 'q-62', francys, { now: at(12) }), { locked: false, watchers: ['Francisco Villa'] }, 'la misma persona lo renueva y ve quién mira');
    assert.deepEqual(await holdQuotationEditLock(db, 'q-62', francys, { now: at(30) }), { locked: false, watchers: [] }, 'quien dejó de mirar ya no aparece');
    assert.equal((await quotationLockHeldByOther(db, 'q-62', francisco, { now: at(40) })).userName, 'Francys Caballero');
    assert.equal(await quotationLockHeldByOther(db, 'q-62', francys, { now: at(40) }), null);
    assert.equal((await holdQuotationEditLock(db, 'q-99', francisco, { now: at(40) })).locked, false, 'otra cotización es otro turno');
});

test('el turno se suelta al salir, se vence si nadie lo renueva y se puede tomar el control', async () => {
    const db = makeDb();
    await holdQuotationEditLock(db, 'q-62', francys, { now: at(0) });
    await releaseQuotationEditLock(db, 'q-62', francisco);
    assert.equal(db.rows.has('q-62'), true, 'solo lo suelta quien lo tiene');
    await releaseQuotationEditLock(db, 'q-62', francys);
    assert.equal((await holdQuotationEditLock(db, 'q-62', francisco, { now: at(5) })).locked, false);

    const stale = new Date(at(5).getTime() + EDIT_LOCK_STALE_MS + 1000);
    assert.equal((await holdQuotationEditLock(db, 'q-62', francys, { now: stale })).locked, false, 'un turno abandonado no bloquea');
    assert.equal(db.rows.get('q-62').userId, 'u-francys');

    const later = new Date(stale.getTime() + 5000);
    assert.equal((await holdQuotationEditLock(db, 'q-62', francisco, { now: later })).locked, true);
    assert.deepEqual(await holdQuotationEditLock(db, 'q-62', francisco, { takeover: true, now: later }), { locked: false, watchers: [] });
    assert.equal((await holdQuotationEditLock(db, 'q-62', francys, { now: new Date(later.getTime() + 1000) })).by.name, 'Francisco Villa', 'quien tenía el turno ve quién lo tomó');
});

test('si la tabla no responde nadie queda bloqueado, y guardar respeta el turno', async () => {
    const broken = { quotationEditLock: { findUnique: async () => { throw new Error('relation does not exist'); } } };
    const original = console.error; console.error = () => {};
    try { assert.equal(await quotationLockHeldByOther(broken, 'q-62', francys), null); } finally { console.error = original; }
    const controller = fs.readFileSync(new URL('../src/controllers/quotationController.js', import.meta.url), 'utf8');
    assert.match(controller, /quotationLockHeldByOther\(prisma, id, req\.user\)[\s\S]{0,200}está editando esta cotización/);
    const notice = fs.readFileSync(new URL('../src/components/modules/Quotations/QuotationEditLock.jsx', import.meta.url), 'utf8');
    assert.match(notice, /No puedes editar esta cotización porque \{lock\.lockedBy\} está trabajando en ella\./);
    assert.match(notice, /ponte en contacto con \{first\}\./, 'la segunda vez, solo el primer nombre');
    assert.match(notice, /Vas a seguir desde donde va \$\{first\}, con lo que lleva escrito/, 'tomar el control sigue desde lo que la otra persona lleva');
    const sql = fs.readFileSync(new URL('../prisma/releases/0008-quotation-edit-lock.sql', import.meta.url), 'utf8');
    assert.match(sql, /CREATE TABLE IF NOT EXISTS public\."QuotationEditLock"/);
});
