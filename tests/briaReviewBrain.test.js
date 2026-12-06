import test from 'node:test';
import assert from 'node:assert/strict';
import { createReviewAi, REVIEW_MODEL } from '../src/services/briaReviewBrain.js';

const base = () => { const calls = []; return { calls, generate: async (request) => { calls.push(request); return { text: '{}', model: request.model }; } }; };

test('la revisión usa el modelo fuerte de Claude con esfuerzo alto sobre el cliente de siempre', async () => {
  const client = base();
  const ai = createReviewAi({ base: client, env: {} });
  assert.equal(ai.reviewModel, REVIEW_MODEL);
  const result = await ai.generate({ prompt: 'revisa', model: 'claude-sonnet-5-5', maxOutputTokens: 5000, governanceContext: { clientId: 'c1', useCase: 'parrillas.review' } });
  assert.equal(result.model, REVIEW_MODEL);
  assert.deepEqual({ model: client.calls[0].model, effort: client.calls[0].reasoningEffort, tokens: client.calls[0].maxOutputTokens }, { model: REVIEW_MODEL, effort: 'high', tokens: 16000 });
  assert.deepEqual(client.calls[0].governanceContext, { clientId: 'c1', useCase: 'parrillas.review' });
});

test('BRIA_REVIEW_BRAIN=off deja el cliente tal cual y BRIA_REVIEW_MODEL solo acepta modelos de Claude', async () => {
  const client = base();
  assert.equal(createReviewAi({ base: client, env: { BRIA_REVIEW_BRAIN: 'off' } }), client);
  assert.equal(createReviewAi({ base: client, env: { BRIA_REVIEW_MODEL: 'claude-sonnet-5-5' } }).reviewModel, 'claude-sonnet-5-5');
  assert.equal(createReviewAi({ base: client, env: { BRIA_REVIEW_MODEL: 'gpt-5.6-terra' } }).reviewModel, REVIEW_MODEL);
});
