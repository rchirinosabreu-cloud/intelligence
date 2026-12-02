import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { prepareQuotationItems, serializePublicQuotation } from '../src/services/quotationDomainService.js';
const url = new URL('../src/services/quotationProposalDetails.js', import.meta.url);
const subject = fs.existsSync(url) ? await import(url.href) : {};
const call = (name, ...args) => { assert.equal(typeof subject[name], 'function', name); return subject[name](...args); };
const installments = [
  { id: 'a', label: 'Inicio', value: 50, dueType: 'MILESTONE', milestone: 'Al iniciar' },
  { id: 'b', label: 'Núcleo CRM', value: 30, dueType: 'DATE', date: '2026-10-15' },
  { id: 'c', label: 'Entrega', value: 20, dueType: 'AFTER_START', days: 60 }
];
const plan = { mode: 'PERCENTAGE', scenarioId: null, installments };
const totals = { subtotal: 14000000, taxAmount: 2660000, totalAmount: 16660000 };
const options = { issue: true, totalsByScenario: [{ id: null, totals }] };

test('old quotations remain without proposal details', () => {
  assert.equal(call('normalizeProposalDetails', null, options), null);
});
test('custom items retain rich descriptions and duration without needing catalog products', () => {
  const [item] = prepareQuotationItems([{ name: 'CRM a medida', price: 1000, quantity: 1, billingType: 'ONE_TIME', descriptionHtml: '<p><strong>Incluye</strong> CRM</p>', group: 'Desarrollo 1', execution: { min: 2, max: 4, unit: 'WEEKS', startNote: 'Con accesos completos' } }]);
  assert.equal(item.serviceId, undefined);
  assert.equal(item.estimatedCost, null);
  assert.equal(item.descriptionHtml, '<p><strong>Incluye</strong> CRM</p>');
  assert.equal(item.execution.max, 4);
  assert.equal(item.group, 'Desarrollo 1');
});
test('safe formatting survives while scripts, styles, images and unsafe links are removed', () => {
  const html = call('sanitizeProposalHtml', '<h2>Título</h2><p><strong>Claro</strong> <u>subrayado</u><a href="javascript:alert(1)">no</a><a href="https://brainstudio.co/">Caso</a><img src=x onerror=alert(1)><script>alert(1)</script></p>');
  assert.match(html, /<strong>Claro<\/strong>/); assert.match(html, /<u>subrayado<\/u>/);
  assert.match(html, /href="https:\/\/brainstudio.co\/"/); assert.doesNotMatch(html, /javascript:|script|<img|onerror/);
  // Sin frenos para escribir (Rodny, 27 de noviembre de 2026): 50.000 caracteres pasan; solo un texto absurdo se rechaza.
  assert.equal(call('sanitizeProposalHtml', `<p>${'x'.repeat(50000)}</p>`).length, 50007);
  assert.throws(() => call('sanitizeProposalHtml', 'x'.repeat(500001)), /límite/);
});
test('rich text blocks preserve bold, underline, links and bullet paragraphs for PDF', () => {
  const blocks = call('proposalRichTextBlocks', '<h2>Entregables</h2><ul><li><p><strong>CRM</strong> con <u>trazabilidad</u> y <a href="https://example.com/">demo</a></p></li></ul>');
  assert.equal(blocks[0].heading, 2);
  assert.equal(blocks[1].bullet, true);
  assert.ok(blocks[1].runs.some(run => run.bold && run.text === 'CRM'));
  assert.ok(blocks[1].runs.some(run => run.underline && run.text === 'trazabilidad'));
  assert.ok(blocks[1].runs.some(run => run.href === 'https://example.com/'));
});
test('payment installments allocate base and VAT once and sum exactly to the discounted total', () => {
  const schedule = call('calculateProposalPayments', plan, totals);
  assert.deepEqual(schedule.map(row => row.amount), [8330000, 4998000, 3332000]);
  assert.deepEqual(schedule.map(row => row.baseAmount), [7000000, 4200000, 2800000]);
  assert.equal(schedule.reduce((sum, row) => sum + row.taxAmount, 0), 2660000);
});
test('rounding assigns the final cent explicitly without changing the proposal total', () => {
  const schedule = call('calculateProposalPayments', { ...plan, installments: installments.map((row, i) => ({ ...row, value: [33.33,33.33,33.34][i] })) }, { subtotal: 0.05, taxAmount: 0.01, totalAmount: 0.06 });
  assert.equal(Math.round(schedule.reduce((sum, row) => sum + row.amount, 0) * 100), 6);
  assert.equal(Math.round(schedule.reduce((sum, row) => sum + row.taxAmount, 0) * 100), 1);
});
test('issuing rejects missing money, mismatched percentages, invalid dates and duplicate ids', () => {
  for (const bad of [
    { ...plan, installments: installments.slice(0,2) },
    { ...plan, installments: installments.map(row => ({ ...row, id: 'same' })) },
    { ...plan, installments: installments.map(row => ({ ...row, dueType: 'DATE', date: '2026-02-30' })) },
    { ...plan, mode: 'FIXED', installments }
  ]) assert.throws(() => call('normalizeProposalDetails', { version: 1, paymentPlans: [bad], paymentTermsConfirmed: true }, options));
});
test('emitir no frena por detalles: sin casilla de confirmación, cuotas en cero fuera, nombre e hito por defecto (Francisco, 28 de noviembre de 2026)', () => {
  const result = call('normalizeProposalDetails', { version: 1, paymentPlans: [{ ...plan, installments: [
    { id: 'a', label: '', value: 50, dueType: 'MILESTONE', milestone: '' },
    { id: 'b', label: '', value: 0, dueType: 'MILESTONE', milestone: '' },
    { id: 'c', label: 'Saldo', value: 50, dueType: 'AFTER_START', days: 45 }
  ] }] }, options);
  const rows = result.paymentPlans[0].installments;
  assert.deepEqual(rows.map(row => row.id), ['a', 'c']);
  assert.equal(rows[0].label, 'Cuota 1');
  assert.equal(rows[0].milestone, 'Por acordar');
  const draft = call('normalizeProposalDetails', { version: 1, paymentPlans: [{ ...plan, installments: [] }] }, { ...options, issue: false });
  assert.equal(draft.paymentPlans.length, 1);
  assert.equal(call('normalizeProposalDetails', { version: 1, paymentPlans: [{ ...plan, installments: [{ id: 'z', label: '', value: 0, dueType: 'MILESTONE' }] }] }, options).paymentPlans.length, 0, 'un plan sin valores no frena: se quita');
});
test('execution units do not multiply billing and phase order is independent of scenarios', () => {
  const result = call('normalizeProposalDetails', { version: 1, execution: { min: 9, max: 12, unit: 'WEEKS' }, phases: [{ id: 'f1', title: 'CRM', execution: { min: 3, max: 4, unit: 'WEEKS' }, starts: 'AT_START' }, { id: 'f2', title: 'Remisiones', execution: { min: 1, max: 2, unit: 'WEEKS' }, starts: 'PARALLEL' }] }, options);
  assert.equal(result.execution.max, 12); assert.equal(result.phases[1].starts, 'PARALLEL');
  assert.equal(result.duration_months, undefined);
  assert.throws(() => call('normalizeProposalDetails', { version: 1, execution: { min: 4, max: 2, unit: 'WEEKS' } }, options), /duración/i);
});
test('scenario payment plans must apply to real alternatives with a valid total for each', () => {
  const context = { issue: true, totalsByScenario: [{ id: 'a', totals }, { id: 'b', totals: { subtotal: 100, taxAmount: 0, totalAmount: 100 } }] };
  assert.throws(() => call('normalizeProposalDetails', { version: 1, paymentPlans: [{ ...plan, scenarioId: 'unknown' }], paymentTermsConfirmed: true }, context), /escenario/);
  const result = call('normalizeProposalDetails', { version: 1, paymentPlans: [plan], paymentTermsConfirmed: true }, context);
  assert.equal(result.paymentPlans[0].scenarioId, null);
});
test('public serialization allows proposal content and custom fields, never internal margins', () => {
  const data = serializePublicQuotation({ status: 'ACTIVA', proposal_details: { version: 1, title: 'SunPartners', secret: 'private' }, items: [{ name: 'CRM', descriptionHtml: '<p>Hola</p>', group: 'Desarrollo 1', estimatedCost: 100, price: 500, quantity: 1 }] });
  assert.equal(data.proposal_details.title, 'SunPartners');
  assert.equal(data.proposal_details.secret, undefined);
  assert.equal(data.items[0].descriptionHtml, '<p>Hola</p>');
  assert.equal(data.items[0].estimatedCost, undefined);
});
test('numbered lists keep their order, and a zero maximum duration is not accepted', () => {
  const blocks = call('proposalRichTextBlocks', '<ol><li>Primero</li><li>Segundo</li></ol>');
  assert.deepEqual(blocks.map(block => block.ordinal), [1, 2]);
  assert.throws(() => call('normalizeExecution', { min: 1, max: 0, unit: 'WEEKS' }), /duración/);
});
test('malformed nested values produce a validation error, not an internal exception', () => {
  for (const payload of [{ version: 1, phases: [null] }, { version: 1, paymentPlans: [null] }, { version: 1, paymentPlans: [{ mode: 'FIXED', installments: [null] }] }]) {
    assert.throws(() => call('normalizeProposalDetails', payload), error => error.statusCode === 400);
  }
});

test('un servicio admite nombre y descripción largos sin cortarlos (Rodny, 27 de noviembre de 2026)', () => {
  const name = 'Desarrollo de identidad, estrategia y contenidos '.repeat(8);
  const description = 'Entregable detallado del servicio. '.repeat(400);
  const [item] = prepareQuotationItems([{ name, description, descriptionHtml: `<p>${description}</p>`, group: 'Fase de lanzamiento y acompañamiento '.repeat(8), quantity: 1, price: 100, billingType: 'ONE_TIME' }], [], []);
  assert.equal(item.name, name.trim());
  assert.ok(item.description.length > 13000);
  assert.ok(item.group.length > 200);
});

test('dividir en cuotas iguales siempre suma exacto', () => {
  assert.deepEqual(call('equalInstallmentValues', 640, 3), [213.33, 213.33, 213.34]);
  assert.deepEqual(call('equalInstallmentValues', 100, 3), [33.33, 33.33, 33.34]);
  assert.deepEqual(call('equalInstallmentValues', 1000, 4), [250, 250, 250, 250]);
});

test('solo el valor total y el tope de horas al mes viajan con la propuesta (Francisco, 28 de noviembre de 2026)', () => {
  assert.equal(call('normalizeProposalDetails', { version: 1, hideItemPrices: true }, options).hideItemPrices, true);
  assert.equal(call('normalizeProposalDetails', { version: 1 }, options).hideItemPrices, false);
  assert.equal(call('normalizeProposalItemFields', { hoursLimit: '8' }).hoursLimit, 8);
  assert.equal(call('normalizeProposalItemFields', { hoursLimit: '' }).hoursLimit, null);
  assert.throws(() => call('normalizeProposalItemFields', { hoursLimit: 1000 }), /horas/);
  assert.equal(call('formatHoursLimit', 8), 'Hasta 8 horas al mes');
  assert.equal(call('formatHoursLimit', 1.5), 'Hasta 1,5 horas al mes');
  const [item] = prepareQuotationItems([{ name: 'Actualización de presentaciones', price: 100, quantity: 1, hoursLimit: 8 }]);
  assert.equal(serializePublicQuotation({ status: 'ACTIVA', items: [item] }).items[0].hoursLimit, 8);
});

// Reunión del 2 de diciembre de 2026: 5.000.000 de pago único más 200.000 al mes por 13 meses; el 50 % de anticipo
// salía en 3.800.000. Rodny eligió que cada propuesta decida qué reparte el plan, por defecto solo los pagos únicos.
test('el plan puede repartir solo los pagos únicos y deja la mensualidad aparte', async () => {
  const { calculateQuotationTotals } = await import('../src/services/quotationDomainService.js');
  const items = [{ name: 'Actualización', price: 5000000, quantity: 1, billingType: 'ONE_TIME' }, { name: 'Administración', price: 200000, quantity: 1, billingType: 'MONTHLY' }];
  const totals = calculateQuotationTotals(items, true, { durationMonths: 13 });
  const half = [{ id: 'a', label: 'Anticipo', value: 50, dueType: 'MILESTONE', milestone: 'Al iniciar' }, { id: 'b', label: 'Saldo', value: 50, dueType: 'MILESTONE', milestone: 'Al finalizar' }];
  assert.deepEqual(call('calculateProposalPayments', { mode: 'PERCENTAGE', installments: half }, totals).map(row => row.amount), [3800000, 3800000], 'un plan anterior sigue repartiendo todo');
  const plan = { mode: 'PERCENTAGE', base: 'ONE_TIME', installments: half };
  assert.deepEqual(call('calculateProposalPayments', plan, totals).map(row => row.amount), [2500000, 2500000]);
  const base = call('paymentPlanBase', plan, totals);
  assert.deepEqual([base.split, base.amount, base.monthly, base.months], [true, 500000000, 200000, 13]);
  // Con IVA y descuento, la parte de pagos únicos lleva su proporción de ambos.
  const taxed = calculateQuotationTotals(items, false, { durationMonths: 13, discountType: 'PERCENTAGE', discountValue: 10 });
  const rows = call('calculateProposalPayments', plan, taxed);
  assert.equal(rows.reduce((sum, row) => sum + row.amount, 0), 5355000, '5.000.000 menos 10 % más 19 %');
  assert.equal(rows.reduce((sum, row) => sum + row.taxAmount, 0), 855000);
  // Importes exactos se validan contra lo que se reparte.
  assert.throws(() => call('calculateProposalPayments', { mode: 'FIXED', base: 'ONE_TIME', installments: [{ ...half[0], value: 3800000 }, { ...half[1], value: 3800000 }] }, totals), /el total es 5\.000\.000/);
  // Sin mezcla, la marca no cambia nada.
  const onlyOnce = calculateQuotationTotals([items[0]], true, { durationMonths: 13 });
  assert.equal(call('paymentPlanBase', plan, onlyOnce).split, false);
  assert.deepEqual(call('calculateProposalPayments', plan, onlyOnce).map(row => row.amount), [2500000, 2500000]);
  // La marca sobrevive al guardado y un plan sin ella no la gana.
  const kept = call('normalizeProposalDetails', { version: 1, paymentPlans: [{ scenarioId: null, ...plan }] }).paymentPlans[0];
  assert.equal(kept.base, 'ONE_TIME');
  assert.equal('base' in call('normalizeProposalDetails', { version: 1, paymentPlans: [{ scenarioId: null, mode: 'PERCENTAGE', base: 'OTRA', installments: half }] }).paymentPlans[0], false);
});
