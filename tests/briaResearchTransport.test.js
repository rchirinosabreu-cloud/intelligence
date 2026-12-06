import test from 'node:test';
import assert from 'node:assert/strict';
import { createClaudeClient } from '../src/services/claudeClient.js';
import { sseResponse } from './support/fakeClaudeSdk.js';
test('local research can log usage without writing the application database', async () => {
  const events = [];
  const ai = createClaudeClient({ apiKey: 'fake-test-key', governance: { assertEgress: async () => ({ allowed: true }) }, usageLog: { record: async (event) => events.push(event) }, fetchImpl: async () => sseResponse('OK') });
  await ai.generate({ input: 'private test question' });
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(events.length, 1);
  assert.doesNotMatch(JSON.stringify(events), /private test question|fake-test-key/);
});
