import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { quotationAsBase, quotationBaseOptions } from '../src/lib/quotationBase.js';

// Reunión del 2 de diciembre de 2026: Francisco y Francys armaban la propuesta nueva copiando a mano la anterior.
const empty = { clientCompany: '', clientName: '', clientEmail: '', clientPhone: '', savedQuotationId: null, party: null, wasExpired: false, issuedAt: null,
    exchangeRate: '', exchangeRateSource: null, exchangeRateDate: null, attachments: [], selectedItems: [] };
const original = { ...empty, clientCompany: 'Soul Partners', clientName: 'Pablo', clientEmail: 'pablo@example.invalid', clientPhone: '300', currency: 'USD',
    durationMonths: 13, discountType: 'PERCENT', discountValue: 10, contractTermsText: 'Condición pactada', proposalDetails: { title: 'Evolución tecnológica', paymentPlans: [{ base: 'ONE_TIME' }] },
    party: { leadId: 'lead-1' }, wasExpired: true, issuedAt: '2026-09-04T15:00:00Z', exchangeRate: 4100, exchangeRateSource: 'TRM', exchangeRateDate: '2026-09-04',
    attachments: [{ id: 'file-1' }], selectedItems: [{ name: 'CRM', price: 5000000, scenarioId: 's-a', selectedScenario: true }, { name: 'Administración', price: 200000 }] };

test('la propuesta nueva hereda el contenido y no lo que era de la original', () => {
    const next = quotationAsBase(original, empty);
    assert.deepEqual([next.clientCompany, next.clientName, next.clientEmail, next.clientPhone], ['Soul Partners', 'Pablo', 'pablo@example.invalid', '300'], 'mismo cliente por defecto');
    assert.deepEqual([next.currency, next.durationMonths, next.discountType, next.discountValue, next.contractTermsText], ['USD', 13, 'PERCENT', 10, 'Condición pactada']);
    assert.deepEqual(next.proposalDetails, original.proposalDetails, 'título, textos y plan de pagos');
    assert.deepEqual(next.selectedItems, [{ name: 'CRM', price: 5000000, scenarioId: 's-a' }, { name: 'Administración', price: 200000 }], 'servicios y precios, sin la opción que eligió el cliente');
    assert.deepEqual([next.party, next.wasExpired, next.issuedAt, next.exchangeRate, next.exchangeRateSource, next.exchangeRateDate, next.attachments, next.savedQuotationId], [null, false, null, '', null, null, [], null]);
    assert.equal(original.selectedItems[0].selectedScenario, true, 'la original no se toca');
});

test('para otro cliente, los datos de contacto salen vacíos', () => {
    const next = quotationAsBase(original, empty, { keepClient: false });
    assert.deepEqual([next.clientCompany, next.clientName, next.clientEmail, next.clientPhone], ['', '', '', '']);
    assert.equal(next.selectedItems.length, 2);
});

test('sirven de base todas menos las de la papelera, la más reciente primero', () => {
    const rows = [
        { id: 'a', consecutive_formatted: 'COT-0022', client_company: 'FoobeSpain', status: 'APROBADA', created_at: '2026-09-04T00:00:00Z' },
        { id: 'b', consecutive_formatted: 'COT-0062', client_name: 'Pablo Hoff', status: 'RECHAZADA', created_at: '2026-12-01T00:00:00Z' },
        { id: 'c', consecutive_formatted: 'COT-0050', client_company: 'FoobeSpain', status: 'ELIMINADA', created_at: '2026-11-01T00:00:00Z' }
    ];
    assert.deepEqual(quotationBaseOptions(rows).map(row => row.id), ['b', 'a']);
    assert.deepEqual(quotationBaseOptions(rows, 'foobe 0022').map(row => row.id), ['a']);
    assert.deepEqual(quotationBaseOptions(rows, 'nadie'), []);
});

test('la pantalla ofrece la base en el historial y al crear, y la aplica una sola vez', () => {
    const read = (file) => fs.readFileSync(new URL(`../src/components/modules/Quotations/${file}`, import.meta.url), 'utf8');
    assert.match(read('QuotationList.jsx'), /navigateFrom\('\/cotizaciones\/nueva', \{ state: \{ quotationBase \} \}\)/);
    const hook = read('useQuotationFormDraft.js');
    assert.match(hook, /const baseRequest = isEditing \? null : location\.state\?\.quotationBase;/);
    assert.match(hook, /quotationBase: undefined/, 'recargar no vuelve a pisar lo que la persona cambió');
    assert.match(read('QuotationEditLock.jsx'), /lock\.startFrom && !draft\.conflict && <StartFromAnother/);
    const ui = read('QuotationBase.jsx');
    assert.match(ui, /Para otro cliente/); assert.match(ui, /Para el mismo cliente/); assert.match(ui, /no cambia\./);
});
