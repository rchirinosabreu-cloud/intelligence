import test from 'node:test';
import assert from 'node:assert/strict';
import { createReviewAi, jsonOf, REVIEW_MODEL } from '../src/services/briaReviewBrain.js';
import { focusFindings } from '../src/services/briaContentPlanReviewGenerator.js';

const quiet = { error() {} };
const fallback = { generate: async () => ({ text: '{"via":"fallback"}', model: 'de-siempre' }) };

test('sin clave de Claude, o apagado, la revisión usa el cliente de siempre', () => {
  assert.equal(createReviewAi({ fallback, env: {} }), fallback);
  assert.equal(createReviewAi({ fallback, env: { ANTHROPIC_API_KEY: 'k', BRIA_REVIEW_BRAIN: 'off' } }), fallback);
});

test('con clave, la revisión va a Claude con el esquema en las instrucciones y devuelve solo el JSON', async () => {
  let sent;
  class Client {
    constructor() { this.messages = { stream: (body) => { sent = body; return { finalMessage: async () => ({ id: 'msg_1', model: REVIEW_MODEL, stop_reason: 'end_turn', usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'text', text: 'Claro:\n```json\n{"ok":true}\n```' }] }) }; } }; }
  }
  const ai = createReviewAi({ fallback, env: { ANTHROPIC_API_KEY: 'k' }, Client, log: quiet });
  const result = await ai.generate({ instructions: 'Eres Bria.', prompt: 'Revisa.', responseSchema: { type: 'object' }, model: 'otro' });
  assert.equal(sent.model, REVIEW_MODEL);
  assert.match(sent.system, /Eres Bria\.[\s\S]*"type":"object"/);
  assert.deepEqual(JSON.parse(result.text), { ok: true });
  assert.equal(result.usage.input_tokens, 10);
});

test('si Claude falla, la parrilla se revisa igual por el cliente de siempre', async () => {
  class Client { constructor() { this.messages = { stream: () => ({ finalMessage: async () => { throw new Error('529'); } }) }; } }
  const ai = createReviewAi({ fallback, env: { ANTHROPIC_API_KEY: 'k' }, Client, log: quiet });
  assert.equal((await ai.generate({ prompt: 'x' })).model, 'de-siempre');
});

test('jsonOf saca el objeto aunque venga envuelto', () => {
  assert.equal(jsonOf('hola {"a":1} adiós'), '{"a":1}');
});

test('máximo tres hallazgos por pieza, los más graves, y ninguno en una pieza publicada', () => {
  const f = (id, itemId, severity) => ({ id, itemId, severity });
  const kept = focusFindings([f(1, 'a', 'INFO'), f(2, 'a', 'WARNING'), f(3, 'a', 'CRITICAL'), f(4, 'a', 'WARNING'), f(5, 'b', 'CRITICAL'), f(6, null, 'INFO')],
    [{ id: 'a', status: 'APROBADO' }, { id: 'b', status: 'PUBLICADO' }]);
  assert.deepEqual(kept.map(finding => finding.id), [2, 3, 4, 6]);
});
