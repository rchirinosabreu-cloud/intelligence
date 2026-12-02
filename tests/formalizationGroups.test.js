import test from 'node:test';
import assert from 'node:assert/strict';
import { groupFormalizations, matchesFormalizationSearch, orderedFormalizations } from '../src/lib/formalizationGroups.js';

// Rodny y Elisa, 2 de diciembre de 2026: el otrosí de FoobeSpain estaba en la tarjeta del catálogo y no se encontraba.
const card = (id, clientId, name, extra = {}) => ({ id, status: 'HABILITADO', requestedAt: '2026-11-01T15:00:00Z', client: clientId ? { id: clientId, name } : null,
  quotation: { code: `COT-${id}`, company: name }, contract: clientId ? { endDate: '2026-12-31' } : null, documents: [], ...extra });

test('Formalización reúne por cliente sus propuestas, su contrato y todos sus otrosíes', () => {
  const groups = groupFormalizations([
    card('1', 'foobe', 'FoobeSpain', { documents: [{ id: 'd1', kind: 'OTROSI', name: 'otrosi-dic.pdf', uploadedAt: '2026-11-27T15:00:00Z', extendsContractUntil: '2026-12-31' }, { id: 'd0', kind: 'CONTRATO', name: 'contrato.pdf' }] }),
    card('2', 'cafe', 'Café Altura', { status: 'PENDIENTE', requestedAt: '2026-10-30T15:00:00Z' }),
    card('3', 'foobe', 'FoobeSpain', { requestedAt: '2026-11-20T15:00:00Z', documents: [{ id: 'd2', kind: 'OTROSI', name: 'anulado.pdf', voidedAt: '2026-11-21' }] }),
  ]);
  assert.deepEqual(groups.map((g) => [g.name, g.items.length, g.pending]), [['Café Altura', 1, 1], ['FoobeSpain', 2, 0]], 'lo que falta formalizar va primero');
  const foobe = groups[1];
  assert.deepEqual(foobe.otrosis.map((d) => [d.name, d.quotationCode]), [['otrosi-dic.pdf', 'COT-1']], 'un otrosí anulado no se lista');
  assert.equal(foobe.contract.endDate, '2026-12-31');
  assert.equal(matchesFormalizationSearch(foobe, 'foobé'), true);
  assert.equal(matchesFormalizationSearch(foobe, 'cot-3'), true);
  assert.equal(matchesFormalizationSearch(foobe, 'café'), false);
  assert.deepEqual(orderedFormalizations([card('a', 'x', 'X'), card('b', 'x', 'X', { status: 'PENDIENTE', requestedAt: '2026-10-01T00:00:00Z' })]).map((i) => i.id), ['b', 'a']);
});
