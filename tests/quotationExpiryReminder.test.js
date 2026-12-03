import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runQuotationExpiryReminders } from '../src/services/quotationExpiryReminderService.js';

// Reunión del 2 de diciembre de 2026: las propuestas se quedaban emitidas y vencidas sin que nadie volviera sobre ellas.
const NOW = new Date('2026-12-03T15:00:00Z');
const perms = JSON.stringify({ cotizaciones: true });
const user = (id, areas) => ({ id, role: 'EDITOR', modulePermissions: perms, teamMember: { role: '', areas } });
const days = (n) => new Date(NOW.getTime() + n * 86_400_000);
const row = (patch) => ({ consecutive: 1, client_name: 'Laura', client_company: null, status: 'ACTIVA', expiry_notified_for: null, lead: null, ...patch });
const fakeDb = (quotations, users = [user('u-francys', ['COMERCIAL']), user('u-ana', ['COMERCIAL']), user('u-francisco', ['DIRECCION'])]) => {
    const db = {
        rows: quotations, sent: [],
        quotation: {
            findMany: async ({ where }) => db.rows.filter((q) => q.status === where.status && q.expires_at < where.expires_at.lt && q.expires_at >= where.expires_at.gte),
            updateMany: async ({ where, data }) => {
                const found = db.rows.find((q) => q.id === where.id && q.status === where.status && q.expires_at.getTime() === where.expires_at.getTime());
                if (!found) return { count: 0 };
                Object.assign(found, data);
                return { count: 1 };
            }
        },
        user: { findMany: async () => users }
    };
    db.notify = async (data) => { db.sent.push(data); };
    return db;
};
const run = (db) => runQuotationExpiryReminders(db, { now: NOW, notify: db.notify, log: () => {} });

test('la propuesta que venció sin respuesta avisa una sola vez a quien lleva la oportunidad', async () => {
    const db = fakeDb([row({ id: 'q-62', consecutive: 62, client_company: 'Hoff SAS', expires_at: days(-1), lead: { owner: { userId: 'u-francys' } } })]);
    assert.deepEqual(await run(db), { checked: 1, sent: 1 });
    assert.deepEqual(db.sent, [{ userId: 'u-francys', type: 'COTIZACION_VENCIDA', url: '/cotizaciones/editar/q-62', relatedId: 'q-62',
        message: 'La propuesta COT-0062 de Hoff SAS venció sin respuesta. Ábrela y vuelve a emitirla para renovar la vigencia, o márcala como rechazada.' }]);
    assert.deepEqual(await run(db), { checked: 0, sent: 0 });
    assert.equal(db.sent.length, 1);
});

test('sin responsable comercial avisa a todo Comercial; sin Comercial, a Dirección', async () => {
    const db = fakeDb([row({ id: 'q-1', expires_at: days(-1), lead: { owner: { userId: 'u-francisco' } } })]);
    await run(db);
    assert.deepEqual(db.sent.map((notice) => notice.userId), ['u-francys', 'u-ana']);
    const solo = fakeDb([row({ id: 'q-1', expires_at: days(-1) })], [user('u-francisco', ['DIRECCION'])]);
    await run(solo);
    assert.deepEqual(solo.sent.map((notice) => notice.userId), ['u-francisco']);
});

test('no avisa de vigentes, aprobadas, rechazadas ni de lo que venció hace más de tres días', async () => {
    const db = fakeDb([
        row({ id: 'q-vigente', expires_at: days(5) }), row({ id: 'q-vieja', expires_at: days(-20) }),
        row({ id: 'q-aprobada', status: 'APROBADA', expires_at: days(-1) }), row({ id: 'q-rechazada', status: 'RECHAZADA', expires_at: days(-1) })
    ]);
    assert.deepEqual(await run(db), { checked: 0, sent: 0 });
});

test('volver a emitir renueva la vigencia y, si vence de nuevo, avisa otra vez', async () => {
    const db = fakeDb([row({ id: 'q-1', expires_at: days(-1), lead: { owner: { userId: 'u-ana' } } })]);
    await run(db);
    db.rows[0].expires_at = days(-0.5);
    await run(db);
    assert.equal(db.sent.length, 2);
});

test('más de tres vencidas para la misma persona salen en un solo aviso', async () => {
    const db = fakeDb([1, 2, 3, 4].map((n) => row({ id: `q-${n}`, consecutive: n, expires_at: days(-1), lead: { owner: { userId: 'u-ana' } } })));
    assert.deepEqual(await run(db), { checked: 4, sent: 1 });
    assert.equal(db.sent[0].message, '4 propuestas vencieron sin respuesta: COT-0001, COT-0002, COT-0003, COT-0004. Vuelve a emitir las que sigan en pie y marca como rechazadas las que no.');
    assert.equal(db.sent[0].url, '/cotizaciones');
});

test('corre con el reloj comercial, en horario hábil, y no va a la banda', () => {
    const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.match(read('src/services/crmFollowUpAlertService.js'), /if \(!isWorkingTime\(now\)\) return;\s+runFollowUpAlerts[^\n]+\n\s+runQuotationExpiryReminders\(db, \{ now \}\)/);
    assert.doesNotMatch(read('src/services/quotationExpiryReminderService.js'), /importantNotice|queueImportantNotice/);
    assert.match(read('prisma/releases/0011-quotation-expiry-reminder.sql'), /ADD COLUMN IF NOT EXISTS expiry_notified_for TIMESTAMPTZ/);
});
