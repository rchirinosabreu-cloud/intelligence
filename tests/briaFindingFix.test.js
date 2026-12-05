import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFixRequest, fixProblem, parseFix, proposeFindingFix } from '../src/services/briaFindingFixService.js';

const finding = (changes = {}) => ({ id: 'f1', planId: 'p1', itemId: 'i1', status: 'OPEN', field: 'copyText', title: 'Contradice su objetivo', detail: 'El guion anuncia una promoción.', recommendation: 'Desarrolla el cuidado diario.', ...changes });
const item = (changes = {}) => ({ id: 'i1', status: 'APROBADO', objective: 'Educar sobre el cuidado diario', format: 'Reel', copyText: 'Promo del mes', captionText: 'Agenda ya', ...changes });
const db = ({ f = finding(), i = item() } = {}) => ({
  contentPlanReviewFinding: { findFirst: async () => f },
  contentPlan: { findFirst: async () => ({ id: 'p1', clientId: 'c1', strategicObjectives: 'Educar', client: { name: 'Endova' } }) },
  contentItem: { findFirst: async () => i, findMany: async () => [{ captionText: 'Book your visit today.' }] }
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

test('every real change of a text keeps how it was, and quick retouches by hand count as one change', async () => {
  const { versionsOfChange, recordTextVersions, SAME_EDIT_MS } = await import('../src/services/contentItemTextVersions.js');
  const previous = { id: 'i1', objective: 'Educar', copyText: 'Promo', captionText: 'Hola' };
  assert.deepEqual(versionsOfChange(previous, { copyText: 'Promo', status: 'APROBADO', publishDate: new Date() }), [], 'same text or other fields leave nothing');
  assert.deepEqual(versionsOfChange(previous, { copyText: 'Cuidado diario', captionText: 'Hola' }, { actorId: 'u1', source: 'BRIA' }),
    [{ itemId: 'i1', field: 'copyText', text: 'Promo', changedById: 'u1', source: 'BRIA' }]);
  assert.equal(versionsOfChange(previous, { objective: 'Vender' }, { source: 'CUALQUIERA' })[0].source, 'MANUAL');

  const rows = [];
  const tx = { contentItemTextVersion: {
    findFirst: async ({ where }) => rows.filter((row) => row.itemId === where.itemId && row.field === where.field).at(-1) || null,
    create: async ({ data }) => { rows.push(data); return data; }
  } };
  const t0 = new Date('2026-12-05T15:00:00.000Z');
  await recordTextVersions(tx, previous, { copyText: 'A' }, { actorId: 'u1', now: t0 });
  await recordTextVersions(tx, { ...previous, copyText: 'A' }, { copyText: 'AB' }, { actorId: 'u1', now: new Date(t0.getTime() + 60000) });
  assert.equal(rows.length, 1, 'a retouch a minute later is the same edit');
  await recordTextVersions(tx, { ...previous, copyText: 'AB' }, { copyText: 'Bria' }, { actorId: 'u1', source: 'BRIA', now: new Date(t0.getTime() + 120000) });
  await recordTextVersions(tx, { ...previous, copyText: 'Bria' }, { copyText: 'C' }, { actorId: 'u2', now: new Date(t0.getTime() + 180000) });
  await recordTextVersions(tx, { ...previous, copyText: 'C' }, { copyText: 'D' }, { actorId: 'u2', now: new Date(t0.getTime() + 180000 + SAME_EDIT_MS) });
  assert.deepEqual(rows.map((row) => `${row.source}:${row.text}`), ['MANUAL:Promo', 'BRIA:AB', 'MANUAL:Bria', 'MANUAL:C']);
});

test('the history of texts is part of the piece: saved in the same transaction, listed and restorable', async () => {
  const { readFile } = await import('node:fs/promises');
  const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  const service = await read('src/services/contentService.js');
  assert.match(service, /await recordTextVersions\(tx, previousItem, safeData, \{ actorId, source: textSource \}\);\n\s+const item = await tx\.contentItem\.update/);
  assert.match(service, /const \{ expectedPlanId, textSource, \.\.\.normalizedData \} = data;/, 'the source never reaches the piece columns');
  const sql = await read('prisma/releases/0016-content-item-text-versions.sql');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\."ContentItemTextVersion"/);
  assert.doesNotMatch(sql, /\b(DROP|DELETE FROM|ALTER)\b|^UPDATE/m, 'only adds a table');
  const history = await read('src/components/modules/ContentPlan/PieceTextHistory.jsx');
  assert.match(history, /textSource: 'RESTAURADA'/);
  assert.match(await read('src/components/modules/ContentPlan/PieceBriaFindings.jsx'), /textSource: 'BRIA'/);
  assert.match(await read('src/components/modules/ContentPlanDetail.jsx'), /<PieceTextHistory itemId=\{item\.id\}/);
});

test('a plan without community manager or objective of the period does not take pieces', async () => {
  const { planReadinessProblem } = await import('../src/lib/planReadiness.js');
  assert.equal(planReadinessProblem({ ownerId: 'u1', strategicObjectives: 'Posicionar la marca' }), null);
  assert.match(planReadinessProblem({ ownerId: null, strategicObjectives: 'x' }), /falta elegir el community manager\.$/);
  assert.match(planReadinessProblem({ ownerId: 'u1', strategicObjectives: '   ' }), /falta escribir el objetivo del período\.$/);
  assert.match(planReadinessProblem({}), /community manager y escribir el objetivo/);
  const { readFile } = await import('node:fs/promises');
  const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
  assert.match(await read('src/services/contentService.js'), /const unready = planReadinessProblem\(await planCycle\(data\?\.planId\)\);\n\s+if \(unready\) throw/);
  assert.match(await read('src/components/modules/ContentPlanDetail.jsx'), /if \(planReadinessProblem\(plan\)\) return toast\.error/);
});

test('la corrección va en el idioma del cliente y no mezcla dos campos (Rodny, 5 de diciembre de 2026)', async () => {
  const { buildFixRequest, parseFix } = await import('../src/services/briaFindingFixService.js');
  const request = buildFixRequest({ finding: { field: 'copyText', title: 't', detail: 'd', recommendation: 'r' }, item: { copyText: '' }, plan: {}, samples: ['Book your visit today.'] });
  assert.match(request.prompt, /IDIOMA: text va en el idioma en que el cliente publica/);
  assert.match(request.prompt, /Book your visit today\./);
  assert.doesNotMatch(request.instructions, /en español/);
  assert.throws(() => parseFix(JSON.stringify({ text: 'Guion: hola\n\nTexto de publicación: adiós', note: '' }), ''), { code: 'BRIA_FIX_MIXED' });
  assert.equal(parseFix(JSON.stringify({ text: 'Meet our clients.', note: 'n' }), '').text, 'Meet our clients.');
});
