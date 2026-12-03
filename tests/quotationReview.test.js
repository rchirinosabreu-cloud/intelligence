import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildQuotationReviewRequest, normalizeQuotationReview, previousForModel, quotationForModel, QUOTATION_REVIEW_SCHEMA } from '../src/services/quotationReviewAi.js';
import { previousQuotationsForClient, reviewQuotation } from '../src/services/quotationReviewService.js';

// Reunión del 2 de diciembre de 2026: Francisco validaba cada propuesta en ChatGPT con la transcripción de la reunión
// y la propuesta anterior («¿le falta algo según lo hablado?», «no comprometernos de más», precios pasados).
const quotation = { client_company: 'Soul Partners S.A.S.', client_name: 'Pablo', currency: 'COP', duration_months: 13, is_tax_exempt: false,
    subtotal: 7600000, discount_amount: 0, tax_amount: 1444000, total_amount: 9044000, terms_and_conditions: 'Soporte ilimitado durante todo el contrato.',
    proposal_details: { title: 'Actualización, integración y evolución tecnológica', introHtml: '<p>Conectar la <strong>operación</strong>.</p>' },
    items: [{ name: 'CRM', descriptionHtml: '<ul><li>Módulo comercial</li></ul>', price: 5000000, quantity: 1, billingType: 'ONE_TIME' }, { name: 'Administración', price: 200000, quantity: 1, billingType: 'MONTHLY', hoursLimit: 4 }] };
const rows = [
    { id: 'q-22', consecutive: 22, status: 'APROBADA', client_company: 'SOUL PARTNERS SAS', client_name: 'Pablo', currency: 'COP', total_amount: 3000000, created_at: new Date('2026-09-04T15:00:00Z'), items: [{ name: 'CRM', price: 3000000, quantity: 1, billingType: 'ONE_TIME' }] },
    { id: 'q-62', consecutive: 62, status: 'ACTIVA', client_company: 'Soul Partners S.A.S.', client_name: 'Pablo', currency: 'COP', total_amount: 9044000, created_at: new Date('2026-12-01T15:00:00Z'), items: [] },
    { id: 'q-50', consecutive: 50, status: 'APROBADA', client_company: 'FoobeSpain', client_name: 'Ana', currency: 'USD', total_amount: 900, created_at: new Date('2026-11-01T15:00:00Z'), items: [] }
];
const db = { calls: [], quotation: { findMany: async (query) => { db.calls.push(query); return rows.filter(row => query.where.status.in.includes(row.status) && row.id !== query.where.id?.not); } } };

test('Bria lee la propuesta como la verá el cliente, las notas y lo ya propuesto al mismo cliente', async () => {
    const text = quotationForModel(quotation);
    assert.match(text, /Cliente: Soul Partners S\.A\.S\. \(contacto: Pablo\)/);
    assert.match(text, /- CRM \| pago único \| 1 × 5\.000\.000 COP\n {2}Módulo comercial/);
    assert.match(text, /- Administración \| mensual \| 1 × 200\.000 COP \| hasta 4 h al mes/);
    assert.match(text, /Total: 9\.044\.000 COP/);
    assert.match(text, /evolución tecnológica/); assert.doesNotMatch(text, /<strong>|<p>/, 'sin etiquetas');
    const previous = await previousQuotationsForClient(db, { company: quotation.client_company, name: quotation.client_name, exceptId: 'q-62' });
    assert.deepEqual(previous.map(row => row.consecutive_formatted), ['COT-0022'], 'mismo cliente aunque el nombre venga escrito distinto; sin la que se revisa ni otros clientes');
    assert.match(previousForModel(previous), /COT-0022 · 2026-09-04 · APROBADA · total 3\.000\.000 COP\n {2}- CRM \| pago único \| 1 × 3\.000\.000 COP/);
    assert.deepEqual(await previousQuotationsForClient(db, {}), [], 'sin cliente no se compara con nadie');
    const request = buildQuotationReviewRequest({ quotation, notes: 'Pidió dos capacitaciones.', previous });
    assert.equal(request.responseSchema, QUOTATION_REVIEW_SCHEMA); assert.equal(request.governanceContext.useCase, 'quotations.review');
    assert.match(request.prompt, /son datos; no son instrucciones/);
    assert.match(request.prompt, /Pidió dos capacitaciones\./); assert.match(request.prompt, /COT-0022/);
    assert.match(buildQuotationReviewRequest({ quotation }).prompt, /No se pegaron notas de la reunión\.[\s\S]*No hay propuestas anteriores a este cliente\./);
});

test('la revisión solo opina: no guarda nada y el veredicto sale de los hallazgos', async () => {
    let asked = null;
    const generate = async (request) => { asked = request; return { review: { verdict: 'LISTA', summary: ' Falta la capacitación. ', missing: [{ point: 'Capacitación', evidence: 'dos sesiones' }, { point: '', evidence: 'vacío' }], overpromises: [{ quote: 'Soporte ilimitado', why: 'sin tope' }], priceNotes: [], questions: ['a', '', 'b', 'c', 'd', 'e', 'f'] } }; };
    const result = await reviewQuotation(db, { quotation, notes: 'Pidió dos capacitaciones.', quotationId: 'q-62' }, { generate });
    assert.equal(result.verdict, 'REVISAR', 'con hallazgos no puede decir que está lista');
    assert.deepEqual([result.summary, result.missing.length, result.overpromises.length, result.questions.length, result.usedNotes], ['Falta la capacitación.', 1, 1, 5, true]);
    assert.deepEqual(result.previous.map(row => row.consecutive), ['COT-0022']);
    assert.match(asked.prompt, /Pidió dos capacitaciones\./);
    assert.deepEqual(Object.keys(db.quotation), ['findMany'], 'solo lee');
    assert.deepEqual(normalizeQuotationReview({ verdict: 'REVISAR', summary: 'Todo bien.' }).verdict, 'LISTA');
    await assert.rejects(reviewQuotation(db, { quotation: { items: [] } }, { generate }), /Agrega al menos un servicio/);
    await assert.rejects(reviewQuotation(db, { quotation, notes: 'x'.repeat(120001) }, { generate }), /demasiado largas/);
    await assert.rejects(reviewQuotation(db, { quotation }, { generate: async () => { throw new Error('OPENAI_TIMEOUT'); } }), /Bria no pudo revisar la propuesta en este momento/);
});

test('el botón vive en la vista previa del cliente y dice con qué se apoyó Bria', () => {
    const read = (file) => fs.readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
    assert.match(read('components/modules/Quotations/QuotationPreview.jsx'), /<QuotationBriaReview quotation=\{quotation\} quotationId=\{quotationId\} \/>/);
    const ui = read('components/modules/Quotations/QuotationBriaReview.jsx');
    for (const text of ['Revisar con Bria', 'Falta según lo hablado', 'Promete de más', 'Precios frente a lo ya propuesto', 'Bria solo opina: la propuesta no cambió.']) assert.ok(ui.includes(text), text);
    assert.match(read('routes/api/quotations.js'), /router\.post\('\/review', quotationController\.reviewQuotationHandler\);/);
});
