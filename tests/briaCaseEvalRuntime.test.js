import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { sseResponse } from './support/fakeClaudeSdk.js';
import * as runtime from '../scripts/lib/briaResearchRuntime.js';

test('the evaluation CLI returns failure even when no provider handle keeps the process alive', () => {
  const script = readFileSync('scripts/eval-bria-casos.mjs', 'utf8');
  const finish = script.slice(script.lastIndexOf('const passed ='));
  for (const pass of [false, true]) {
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', `import path from 'node:path'; const results = [{ pass: ${pass} }]; const output = 'fictional.json'; ${finish}`], { encoding: 'utf8' });
    assert.equal(child.status, pass ? 0 : 1, child.stderr || child.stdout);
  }
});

test('fictional evaluation reads only provider credentials and prefers injected configuration', async () => {
  assert.equal(typeof runtime.loadCaseEvalConfig, 'function');
  const config = await runtime.loadCaseEvalConfig({ env: { ANTHROPIC_API_KEY: 'fake-key', CLAUDE_MODEL_CHAT: 'claude-sonnet-5-5', DATABASE_URL: 'must-not-load' }, load: async () => { throw new Error('No environment file should be read'); } });
  assert.deepEqual(config, { ANTHROPIC_API_KEY: 'fake-key', CLAUDE_MODEL_CHAT: 'claude-sonnet-5-5' });
  const fromFile = await runtime.loadCaseEvalConfig({ env: { BRIA_PROJECT_ENV: 'fixture' }, load: async file => { assert.equal(file, 'fixture'); return { ANTHROPIC_API_KEY: 'fake-key', DATABASE_URL: 'must-not-load', OTHER_SECRET: 'excluded' }; } });
  assert.deepEqual(fromFile, { ANTHROPIC_API_KEY: 'fake-key' });
});

test('fictional evaluation uses a real provider request with in-memory governance and usage only', async () => {
  assert.equal(typeof runtime.createCaseEvalProvider, 'function');
  const requests = [], usage = [];
  const ai = await runtime.createCaseEvalProvider({ apiKey: 'fake-key', models: { chat: 'claude-sonnet-5-5' }, usage, env: { BRIA_EVAL_MODEL: 'claude-sonnet-5-5', BRIA_EVAL_MAX_CALLS: '1', BRIA_EVAL_MAX_INPUT_BYTES: '10000', BRIA_EVAL_MAX_OUTPUT_TOKENS: '10000' },
    fetchImpl: async (url, options) => {
      requests.push({ url, body: JSON.parse(options.body) });
      return sseResponse('Respuesta ficticia');
    }
  });
  const result = await ai.generate({ input: 'Solo datos ficticios', maxOutputTokens: 100 });
  assert.equal(result.text, 'Respuesta ficticia');
  assert.equal(requests.length, 1);
  assert.match(String(requests[0].url), /^https:\/\/api\.anthropic\.com\/v1\/messages/);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(usage.length, 1);
  assert.equal(usage[0].outcome, 'ALLOWED');
  assert.equal(JSON.stringify(usage).includes('Solo datos ficticios'), false);
});

test('paid evaluations refuse to start without an explicit call and token budget', async () => {
  await assert.rejects(runtime.createCaseEvalProvider({ apiKey: 'fake-key', models: { chat: 'claude-sonnet-5-5' }, env: {}, fetchImpl: async () => assert.fail('must not reach network') }), /presupuesto/i);
});

test('evaluation budget stops before the next request and never switches to a different model', async () => {
  let calls = 0;
  const ai = await runtime.createCaseEvalProvider({ apiKey: 'fake-key', models: { chat: 'claude-sonnet-5-5' }, env: {
    BRIA_EVAL_MAX_CALLS: '1', BRIA_EVAL_MAX_INPUT_BYTES: '20000', BRIA_EVAL_MAX_OUTPUT_TOKENS: '5000', BRIA_EVAL_MODEL: 'claude-sonnet-5-5'
  }, fetchImpl: async () => { calls++; return sseResponse('Listo'); } });
  await ai.generate({ input: 'Ficticio', maxOutputTokens: 100 });
  await assert.rejects(ai.generate({ input: 'Ficticio', maxOutputTokens: 100 }), /presupuesto/i);
  assert.equal(calls, 1);
});

test('evaluation reservations count failed calls and reject model, input and output overruns before network', async () => {
  const base = { BRIA_EVAL_MAX_CALLS: '1', BRIA_EVAL_MAX_INPUT_BYTES: '20000', BRIA_EVAL_MAX_OUTPUT_TOKENS: '5000', BRIA_EVAL_MODEL: 'claude-sonnet-5-5' };
  for (const [env, request] of [
    [{ ...base, BRIA_EVAL_MAX_INPUT_BYTES: '1' }, {}],
    [{ ...base, BRIA_EVAL_MAX_OUTPUT_TOKENS: '1' }, {}],
    [base, { model: 'claude-opus-5-5' }]
  ]) {
    const ai = await runtime.createCaseEvalProvider({ apiKey: 'fake', models: { chat: 'claude-sonnet-5-5' }, env, fetchImpl: async () => assert.fail('network must remain closed') });
    await assert.rejects(ai.generate({ input: 'Ficticio', maxOutputTokens: 100, ...request }), /presupuesto/i);
  }
  let calls = 0;
  const ai = await runtime.createCaseEvalProvider({ apiKey: 'fake', models: { chat: 'claude-sonnet-5-5' }, env: base, fetchImpl: async () => { calls++; throw new Error('timeout ficticio'); } });
  await assert.rejects(ai.generate({ input: 'Ficticio', maxOutputTokens: 100 }));
  await assert.rejects(ai.generate({ input: 'Ficticio', maxOutputTokens: 100 }), /presupuesto/i);
  assert.equal(calls, 1);
});
