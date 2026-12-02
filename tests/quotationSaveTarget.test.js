import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { quotationFingerprint, quotationSaveTarget } from '../src/lib/quotationSaveTarget.js';

// Elisa, 6 de octubre de 2026: «hice una sola cotización, la primera de 800 la di guardar en
// borrador, y luego ajusté el precio y le di emitir y quedaron 2» (COT-0040 borrador y COT-0041
// activa, Colegio Pablo Hoff). La página «Nueva propuesta» decidía crear o actualizar por la
// dirección; tras guardar el borrador seguía siendo «nueva» y el segundo guardado creaba otra.

test('la primera vez se crea; desde que existe, se actualiza la misma', () => {
    assert.deepEqual(quotationSaveTarget(undefined, null), { method: 'POST', path: '/api/quotations' });
    assert.deepEqual(quotationSaveTarget(undefined, 'q-40'), { method: 'PUT', path: '/api/quotations/q-40' }, 'tras guardar el borrador');
    assert.deepEqual(quotationSaveTarget('q-12', null), { method: 'PUT', path: '/api/quotations/q-12' }, 'abierta desde «Editar»');
    assert.deepEqual(quotationSaveTarget('q-12', 'q-99'), { method: 'PUT', path: '/api/quotations/q-12' }, 'manda la de la dirección');
});

test('el formulario recuerda la cotización que creó y no guarda dos veces a la vez', () => {
    const form = fs.readFileSync(new URL('../src/components/modules/Quotations/QuotationForm.jsx', import.meta.url), 'utf8');
    assert.match(form, /quotationSaveTarget\(id, savedQuotationId\)/);
    assert.match(form, /localDraft\.commit\([\s\S]*?savedQuotationId: savedQuotationId \|\| data\.id/, 'tras crear, conserva el identificador confirmado');
    assert.match(form, /navigate\(`\/cotizaciones\/editar\/\$\{data\.id\}`, \{ replace: true, state: location\.state \}\)/, 'una recarga vuelve a la cotización guardada y conserva el origen');
    assert.match(form, /savingRef\.current/, 'dos toques rápidos no mandan dos guardados');
    assert.doesNotMatch(form, /const method = isEditing \? 'PUT' : 'POST'/);
});

// Reunión del 2 de diciembre de 2026: «le doy emitir, emitir y no me deja». El borrador local quedaba en
// conflicto porque la huella llevaba la fecha de modificación, que cambia al ligar la oportunidad o enviar el correo.
test('la huella del borrador local no cambia si la fila se toca sin cambiar la propuesta', () => {
    const saved = { updated_at: '2026-12-02T15:00:00Z', status: 'BORRADOR', accepted_at: null, items: [{ name: 'Web', price: 5000000 }],
        proposal_details: { title: 'Evolución' }, terms_and_conditions: 'Uno', client_name: 'Evelyn', client_company: 'Soul', client_email: 'e@x.co',
        client_phone: '', currency: 'COP', duration_months: 3, discount_type: null, discount_value: null, discount_label: null, is_tax_exempt: false, lead_id: null };
    const touched = { ...saved, updated_at: '2026-12-02T15:00:04Z', lead_id: 'lead-1', discount_value: '0', duration_months: '3' };
    assert.equal(quotationFingerprint(touched), quotationFingerprint(saved));
    for (const change of [{ status: 'ACTIVA' }, { items: [{ name: 'Web', price: 4000000 }] }, { client_email: 'otra@x.co' }, { duration_months: 6 },
        { proposal_details: { title: 'Otro' } }, { terms_and_conditions: 'Dos' }, { discount_type: 'FIXED', discount_value: 100 }])
        assert.notEqual(quotationFingerprint({ ...saved, ...change }), quotationFingerprint(saved), JSON.stringify(change));
});

test('guardar responde con la misma forma que leer, y el aviso de conflicto dice que la pantalla está en pausa', () => {
    const controller = fs.readFileSync(new URL('../src/controllers/quotationController.js', import.meta.url), 'utf8');
    assert.match(controller, /res\.json\(\{\s*\.\.\.normalizeQuotationTaxForCurrency\(quotation\),\s*\.\.\.\(party/);
    const notice = fs.readFileSync(new URL('../src/components/ui/DraftNotice.jsx', import.meta.url), 'utf8');
    assert.match(notice, /data-form-draft-conflict/);
    assert.match(notice, /Esta pantalla está en pausa/);
});
