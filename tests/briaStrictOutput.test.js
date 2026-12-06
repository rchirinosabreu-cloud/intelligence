import test from 'node:test';
import assert from 'node:assert/strict';
import { createClaudeClient } from '../src/services/claudeClient.js';
import { fakeSdk, message } from './support/fakeClaudeSdk.js';
import { buildTraceableRequest } from '../src/services/briaTraceableScore.js';
test('the traceable candidate travels as structured output with low effort; a loose schema goes in the instructions', async () => {
  const { Client, requests } = fakeSdk([message([{ type: 'text', text: '{}' }])]);
  const ai = createClaudeClient({ apiKey: 'test-only', governance: { assertEgress: async () => ({ allowed: true }) }, usageLog: { record: async () => {} }, Client });
  const batch = { index: 0, itemIds: ['p1'], snapshot: { items: [{ id: 'p1', copyText: 'Texto.' }] } };
  await ai.generate(buildTraceableRequest(batch, []));
  const sent = requests.map(request => request.body);
  assert.equal(sent[0].output_config.effort, 'low');
  const schema = sent[0].output_config.format.schema;
  assert.equal(schema.additionalProperties, false);
  assert.equal(schema.properties.checks.items.additionalProperties, false);
  // Claude no admite tamaños de lista en la salida estructurada: viajan en las instrucciones y los valida el servidor.
  assert.equal(schema.properties.checks.minItems, undefined);
  assert.match(sent[0].system[0].text, /"minItems":11,"maxItems":11|"maxItems":11/);
  await ai.generate({ prompt: 'Existing request', responseSchema: { type: 'object', properties: {} }, model: 'claude-sonnet-5-5' });
  assert.equal(requests[1].body.output_config.format, undefined);
  assert.equal(requests[1].body.output_config.effort, 'low');
});
