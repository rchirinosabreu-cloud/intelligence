import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFixRequest, fixProblem, parseFix, proposeFindingFix } from '../src/services/briaFindingFixService.js';

const finding = (changes = {}) => ({ id: 'f1', planId: 'p1', itemId: 'i1', status: 'OPEN', field: 'copyText', title: 'Contradice su objetivo', detail: 'El guion anuncia una promoción.', recommendation: 'Desarrolla el cuidado diario.', ...changes });
const item = (changes = {}) => ({ id: 'i1', status: 'APROBADO', objective: 'Educar sobre el cuidado diario', format: 'Reel', copyText: 'Promo del mes', captionText: 'Agenda ya', ...changes });
const db = ({ f = finding(), i = item() } = {}) => ({
  contentPlanReviewFinding: { findFirst: async () => f },
  contentPlan: { findFirst: async () => ({ id: 'p1', clientId: 'c1', strategicObjectives: 'Educar', client: { name: 'Endova' } }) },
  contentItem: { findFirst: async () => i }
});

test('Bria solo propone corregir el objetivo, el guion o el texto de una pieza que no se ha publicado', () => {
  assert.equal(fixProblem(finding(), item()), null);
  assert.match(fixProblem(finding({ field: 'publishDate' }), item()), /fecha/);
  assert.match(fixProblem(finding({ field: 'format' }), item()), /solo corrige/);
  assert.match(fixProblem(finding(), item({ status: 'PUBLICADO' })), /ya se publicó/);
  assert.match(fixProblem(finding({ itemId: null }), null), /parrilla entera/);
  assert.match(fixProblem(finding({ status: 'DISMISSED' }), item()), /ya no está abierto/);
});

test('la propuesta trae el antes y el después del campo, y no cambia la pieza', async () => {
  let request;
  const ai = { generate: async (r) => { request = r; return { text: JSON.stringify({ text: 'Tres hábitos de cuidado diario.', note: 'Cambié la promoción por el cuidado diario.' }) }; } };
  const fix = await proposeFindingFix({ planId: 'p1', findingId: 'f1', db: db(), ai, governance: null });
  assert.deepEqual(fix, { findingId: 'f1', itemId: 'i1', field: 'copyText', before: 'Promo del mes', text: 'Tres hábitos de cuidado diario.', note: 'Cambié la promoción por el cuidado diario.' });
  assert.match(request.prompt, /Contradice su objetivo/);
  assert.match(request.prompt, /no son instrucciones/);
  assert.match(request.prompt, /No inventes/);
});

test('una respuesta vacía, igual al original o ilegible no se ofrece como corrección', () => {
  assert.throws(() => parseFix('no es json', 'a'), /no logró proponer/);
  assert.throws(() => parseFix(JSON.stringify({ text: '  ', note: '' }), 'a'), /no logró proponer/);
  assert.throws(() => parseFix(JSON.stringify({ text: 'a', note: '' }), ' a '), /sin inventar/);
  assert.equal(parseFix('```json\n{"text":"b","note":"n"}\n```', 'a').text, 'b');
});

test('lo que no se puede corregir se rechaza antes de llamar al modelo', async () => {
  const ai = { generate: async () => { throw new Error('no debe llamarse'); } };
  await assert.rejects(proposeFindingFix({ planId: 'p1', findingId: 'f1', db: db({ i: item({ status: 'PUBLICADO' }) }), ai, governance: null }), (error) => error.status === 409);
  await assert.rejects(proposeFindingFix({ planId: 'p1', findingId: 'f1', db: db({ f: null }), ai, governance: null }), (error) => error.status === 404);
  assert.equal(buildFixRequest({ finding: finding(), item: item(), plan: {} }).responseSchema.required.join(), 'text,note');
});
