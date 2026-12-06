import test from 'node:test';
import assert from 'node:assert/strict';
import { createClaudeClient } from '../src/services/claudeClient.js';
import { fakeSdk, message } from './support/fakeClaudeSdk.js';
import { normalizeAiUsage, summarizeAiCalls } from '../src/lib/aiUsage.js';
import { createBriaModelRuntime } from '../src/services/briaModelRuntime.js';

test('Bria isolates its model and opaque cache partitions from editorial configuration', async () => {
  const requests = [], ai = { generate: async request => { requests.push(request); return { text: 'ok' }; } };
  const env = { BRIA_CHAT_MODEL: 'claude-opus-5-5', BRIA_CHAT_REASONING_EFFORT: 'low' };
  await createBriaModelRuntime({ ai, env, user: { userId: 'private-owner', role: 'ADMIN', modulePermissions: { bria: true } } }).generate({ prompt: 'Ficticio', maxOutputTokens: 2400 });
  await createBriaModelRuntime({ ai, env, user: { userId: 'private-owner', role: 'PROJECT_MANAGER', modulePermissions: { bria: true } } }).generate({ prompt: 'Ficticio' });
  assert.equal(requests[0].model, 'claude-opus-5-5'); assert.equal(requests[0].reasoningEffort, 'low');
  // Un modelo heredado de otro proveedor se ignora: Bria conversa con el modelo ágil de Claude.
  await createBriaModelRuntime({ ai, env: { BRIA_CHAT_MODEL: 'gpt-6-luna' }, user: { userId: 'x' } }).generate({ prompt: 'Ficticio' });
  assert.equal(requests[2].model, 'claude-sonnet-5-5');
  assert.doesNotMatch(requests[0].promptCacheKey, /private-owner/);
  assert.notEqual(requests[0].promptCacheKey, requests[1].promptCacheKey);
  assert.ok(requests[0].safetyIdentifier.length <= 64);
  assert.ok(requests[0].signal instanceof AbortSignal);
});

test('Bria retries only transient generation errors and refuses incomplete output', async () => {
  let calls = 0;
  const runtime = createBriaModelRuntime({ user: { id: 'fixture' }, ai: { generate: async () => { if (!calls++) throw Object.assign(new Error('Transient'), { status: 503 }); return { text: 'Complete', incomplete: false }; } } });
  assert.equal((await runtime.generate({})).text, 'Complete'); assert.equal(calls, 2);
  const incomplete = createBriaModelRuntime({ user: { id: 'fixture' }, ai: { generate: async () => ({ text: 'Partial', incomplete: true }) } });
  await assert.rejects(() => incomplete.generate({}), { status: 503 });
});

test('cache writes remain visible so a warm evaluation cannot understate token cost', () => {
  const usage = normalizeAiUsage({ input_tokens: 500, output_tokens: 20, cache_read_input_tokens: 200, cache_creation_input_tokens: 300 });
  assert.equal(usage.cacheWriteTokens, 300);
  assert.equal(usage.inputTokens, 1000);
  assert.equal(summarizeAiCalls([{ model: 'fixture', usage }]).cacheWriteTokens, 300);
});

test('a Bria conversation carries explicit effort, caches its instructions and identifies the person only by an opaque id', async () => {
  const { Client, requests } = fakeSdk([message([{ type: 'text', text: 'Respuesta' }])]);
  const ai = createClaudeClient({ apiKey: 'test', governance: { assertEgress: async () => {} }, usageLog: { record: async () => {} }, Client });
  await ai.generate({ model: 'claude-sonnet-5-5', prompt: 'Prueba', instructions: 'Eres Bria.', reasoningEffort: 'medium', promptCacheKey: 'bria:opaque-owner-permissions', safetyIdentifier: 'opaque-owner', governanceContext: { useCase: 'bria.assistant' } });
  const { body } = requests[0];
  assert.deepEqual(body.output_config, { effort: 'medium' });
  assert.deepEqual(body.system[0].cache_control, { type: 'ephemeral' });
  assert.deepEqual(body.metadata, { user_id: 'opaque-owner' });
});
