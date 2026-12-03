import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { holdQuotationEditLock } from '../src/services/quotationEditLockService.js';
import { clearWorkingCopy, dropWorkingCopyAfterSave, readWorkingCopy, saveWorkingCopy, workingCopyLiveKey, WORKING_COPY_MAX_BYTES } from '../src/services/quotationWorkingCopyService.js';

// Rodny, 2 de diciembre de 2026: «¿no sería mejor que las cotizaciones fueran como un documento en Google Docs? algo
// vivo y que yo pueda ver lo que la otra persona está haciendo y si otra persona está ahí».
const table = (key) => {
    const rows = new Map();
    return { rows,
        findUnique: async ({ where }) => rows.get(where[key]) || null,
        update: async ({ where, data }) => { rows.set(where[key], { ...rows.get(where[key]), ...data }); return rows.get(where[key]); },
        upsert: async ({ where, create, update }) => {
            const before = rows.get(where[key]);
            rows.set(where[key], before ? { ...before, ...update, ...(update.revision?.increment ? { revision: before.revision + update.revision.increment } : {}) } : create);
            return rows.get(where[key]);
        },
        deleteMany: async ({ where }) => { const row = rows.get(where[key]); if (row && (!where.userId || row.userId === where.userId)) rows.delete(where[key]); return {}; } };
};
const makeDb = (quotation = { id: 'q-62', status: 'ACTIVA', updated_at: new Date('2026-12-02T15:00:00Z'), client_company: 'Soul Partners' }) => {
    const quotations = new Map([[quotation.id, quotation]]);
    return { quotations, quotationEditLock: table('quotationId'), quotationWorkingCopy: table('quotationId'),
        quotation: { findUnique: async ({ where }) => quotations.get(where.id) || null } };
};
const francys = { userId: 'u-francys', name: 'Francys Caballero' }, francisco = { userId: 'u-francisco', name: 'Francisco Villa' };
const at = (seconds) => new Date(Date.UTC(2026, 11, 2, 15, 0, seconds));

test('lo que se escribe se guarda aparte: la cotización que ve el cliente no cambia', async () => {
    const db = makeDb();
    await holdQuotationEditLock(db, 'q-62', francys, { now: at(0) });
    const first = await saveWorkingCopy(db, 'q-62', { clientCompany: 'Soul Partners SAS' }, francys, { now: at(2) });
    assert.equal(first.revision, 1);
    assert.equal((await saveWorkingCopy(db, 'q-62', { clientCompany: 'Soul Partners S.A.S.' }, francys, { now: at(4) })).revision, 2, 'cada guardado automático sube la revisión');
    assert.equal(db.quotations.get('q-62').client_company, 'Soul Partners', 'la cotización guardada sigue igual');
    const { copy } = await readWorkingCopy(db, 'q-62');
    assert.deepEqual([copy.form.clientCompany, copy.byName, copy.byId, copy.revision], ['Soul Partners S.A.S.', 'Francys Caballero', 'u-francys', 2]);
    assert.deepEqual(await readWorkingCopy(db, 'q-99'), { copy: null });
});

test('solo escribe quien tiene el turno, y quien mira sabe cuándo algo cambió', async () => {
    const db = makeDb();
    await holdQuotationEditLock(db, 'q-62', francys, { now: new Date() });
    const before = await workingCopyLiveKey(db, 'q-62');
    await assert.rejects(saveWorkingCopy(db, 'q-62', { clientCompany: 'De Francisco' }, francisco), /Francys Caballero está editando/);
    await assert.rejects(clearWorkingCopy(db, 'q-62', francisco), /Francys Caballero está editando/);
    await saveWorkingCopy(db, 'q-62', { clientCompany: 'De Francys' }, francys);
    const afterTyping = await workingCopyLiveKey(db, 'q-62');
    assert.notEqual(afterTyping, before, 'escribir cambia la seña');
    db.quotations.get('q-62').updated_at = new Date('2026-12-02T15:05:00Z');
    await dropWorkingCopyAfterSave(db, 'q-62');
    assert.notEqual(await workingCopyLiveKey(db, 'q-62'), afterTyping, 'guardar también');
    assert.deepEqual(await readWorkingCopy(db, 'q-62'), { copy: null }, 'al guardar, la copia ya es la cotización');
});

test('tomar el control sigue desde lo que la otra persona llevaba, y descartar la deja como estaba guardada', async () => {
    const db = makeDb();
    const now = new Date();
    await holdQuotationEditLock(db, 'q-62', francys, { now });
    await saveWorkingCopy(db, 'q-62', { clientCompany: 'A medias' }, francys, { now });
    await holdQuotationEditLock(db, 'q-62', francisco, { takeover: true, now });
    assert.equal((await readWorkingCopy(db, 'q-62')).copy.form.clientCompany, 'A medias', 'lo de Francys sigue ahí para Francisco');
    await assert.rejects(saveWorkingCopy(db, 'q-62', { clientCompany: 'Tarde' }, francys, { now }), /Francisco Villa está editando/);
    await clearWorkingCopy(db, 'q-62', francisco);
    assert.deepEqual(await readWorkingCopy(db, 'q-62'), { copy: null });
});

test('sin frenos de más: solo se niega lo que no es un formulario, lo enorme y lo que ya no se edita', async () => {
    const db = makeDb();
    await assert.rejects(saveWorkingCopy(db, 'q-62', null, francys), /No llegó el contenido/);
    await assert.rejects(saveWorkingCopy(db, 'q-62', { texto: 'x'.repeat(WORKING_COPY_MAX_BYTES) }, francys), /demasiado grande/);
    await assert.rejects(saveWorkingCopy(db, 'q-0', { a: 1 }, francys), /no encontrada/);
    for (const status of ['APROBADA', 'ELIMINADA', 'RECHAZADA']) await assert.rejects(saveWorkingCopy(makeDb({ id: 'q-62', status }), 'q-62', { a: 1 }, francys), /ya no se puede editar/);
    assert.equal((await saveWorkingCopy(makeDb({ id: 'q-62', status: 'BORRADOR' }), 'q-62', { descripcion: 'x'.repeat(500000) }, francys)).revision, 1, 'una descripción larga entra');
});

test('la pantalla espera el turno, mira en vivo sin tocar su borrador y guarda sola', () => {
    const read = (file) => fs.readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
    const hook = read('components/modules/Quotations/useQuotationFormDraft.js');
    assert.match(hook, /if \(!isEditing \|\| !editLock\.checked\) return;/);
    assert.match(hook, /fingerprint: 'live', restore: false/);
    assert.match(hook, /setRawForm\(\(\) => restoreFormFields\(base, copy\.form\)\)/);
    assert.match(hook, /isEditing && \(locked \|\| !touched\.current\) \? \{ \.\.\.options, automatic: true \} : options/, 'sin tocar nada, o solo mirando, no hay cambios de la persona');
    const autosave = read('components/modules/Quotations/useQuotationWorkingCopy.js');
    assert.match(autosave, /lock\.checked && !lock\.lockedBy && draft\.ready && !draft\.conflict/);
    const notices = read('components/modules/Quotations/QuotationEditLock.jsx');
    assert.match(notices, /El cliente no los ve hasta que guardes o emitas\./);
    assert.match(notices, /Estás viendo en vivo lo que \{first\} va escribiendo\./);
    assert.match(notices, /viendo esta cotización en vivo\./);
    const controller = read('controllers/quotationController.js');
    assert.match(controller, /await dropWorkingCopyAfterSave\(prisma, quotation\.id\);/);
    assert.doesNotMatch(read('components/public/Quotations/PublicQuotation.jsx'), /working-copy/, 'la vista del cliente no lee la copia de trabajo');
    assert.match(fs.readFileSync(new URL('../prisma/releases/0009-quotation-working-copy.sql', import.meta.url), 'utf8'), /CREATE TABLE IF NOT EXISTS public\."QuotationWorkingCopy"/);
});
