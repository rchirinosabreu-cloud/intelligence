import test from 'node:test';
import assert from 'node:assert/strict';
import { createClaudeClient } from '../src/services/claudeClient.js';
import { createEmbeddingClient } from '../src/services/embeddingClient.js';
import { createSpeechToText } from '../src/services/speechToText.js';
import { createGovernanceService } from '../src/services/aiGovernanceService.js';
import { createFirefliesClient } from '../src/services/firefliesService.js';
import { readFileSync } from 'node:fs';
const module = await import('../src/services/aiEgress.js').catch(() => ({}));
const response = () => ({ ok: true, headers: new Headers(), json: async () => ({ id: 'fake', output_text: 'OK', data: [{ embedding: [1] }] }) });
const denied = () => { throw Object.assign(new Error('Sin permiso'), { code: 'AI_AUTHORIZATION_REQUIRED', status: 403 }); };
test('la salida común no transmite cuando la autorización se rechaza', async () => {
  assert.equal(typeof module.createGovernedFetch, 'function'); let sent = 0;
  const send = module.createGovernedFetch({ governance: { assertEgress: denied }, fetchImpl: async () => { sent++; return response(); } });
  await assert.rejects(send('https://api.anthropic.com/v1/messages', { body: JSON.stringify({ model: 'm' }), governanceContext: { clientId: 'c', useCase: 'reports.vision' } }), e => e.code === 'AI_AUTHORIZATION_REQUIRED');
  assert.equal(sent, 0);
});
test('valida el destino y modelo efectivos y no transmite metadatos internos', async () => {
  assert.equal(typeof module.createGovernedFetch, 'function'); let decision, outgoing;
  const send = module.createGovernedFetch({ governance: { assertEgress: async c => { decision = c; } }, fetchImpl: async (_url, options) => { outgoing = options; return response(); } });
  await send('https://api.openai.com/v1/embeddings', { body: JSON.stringify({ model: 'embedding-real', input: 'synthetic' }), governanceContext: { clientId: 'c', useCase: 'memory.index', provider: 'forged', model: 'forged' } });
  assert.equal(decision.provider, 'openai'); assert.equal(decision.model, 'embedding-real'); assert.equal(decision.clientId, 'c');
  assert.equal(outgoing.governanceContext, undefined); assert.equal(outgoing.redirect, 'error');
});
test('el cliente de Claude, los vectores y el dictado pasan por la misma salida: sin autorización no transmiten', async () => {
  let sent = 0;
  const options = { governance: { assertEgress: denied }, usageLog: { record: async () => {} }, fetchImpl: async () => { sent++; return response(); } };
  const ai = createClaudeClient({ apiKey: 'test', ...options });
  const vectors = createEmbeddingClient({ env: { OPENAI_API_KEY: 'test' }, ...options });
  const speech = createSpeechToText({ env: { OPENAI_API_KEY: 'test' }, ...options });
  for (const call of [() => ai.generate({ prompt: 'synthetic' }), () => vectors.embed('synthetic'), () => speech.transcribe({ buffer: Buffer.from('a') })]) {
    await assert.rejects(call(), e => e.code === 'AI_AUTHORIZATION_REQUIRED');
  }
  assert.equal(sent, 0);
});
test('OpenAI solo queda inventariado para vectores y audio a texto: nada que piense o escriba sale por ahí', async () => {
  const seen = [];
  const send = module.createGovernedFetch({ governance: { assertEgress: async c => { seen.push(c); } }, usageLog: { record: async () => {} }, fetchImpl: async () => response() });
  for (const path of ['/v1/responses', '/v1/chat/completions']) {
    await assert.rejects(send(`https://api.openai.com${path}`, { body: JSON.stringify({ model: 'm' }) }), e => e.code === 'AI_DESTINATION_INVALID');
  }
  const form = new FormData(); form.set('model', 'transcriptor'); form.set('file', new Blob(['a']), 'a.webm');
  await send('https://api.openai.com/v1/audio/transcriptions', { body: form, governanceContext: { useCase: 'bria.dictation' } });
  assert.deepEqual(seen.map(c => [c.provider, c.model]), [['openai', 'transcriptor']]);
});
test('los vectores conservan la dimensión de la columna de PostgreSQL', async () => {
  const requests = [];
  const vectors = createEmbeddingClient({ env: { OPENAI_API_KEY: 'test' }, governance: { assertEgress: async () => {} }, usageLog: { record: async () => {} },
    fetchImpl: async (url, options) => { requests.push({ url, body: JSON.parse(options.body) }); return response(); } });
  assert.deepEqual(await vectors.embed('memoria de prueba', { model: 'text-embedding-3-small', dimensions: 1536 }), [1]);
  assert.equal(requests[0].url, 'https://api.openai.com/v1/embeddings');
  assert.deepEqual({ model: requests[0].body.model, dimensions: requests[0].body.dimensions }, { model: 'text-embedding-3-small', dimensions: 1536 });
});
test('destinos no inventariados se rechazan sin red', async () => {
  assert.equal(typeof module.createGovernedFetch, 'function');
  const send = module.createGovernedFetch({ governance: { assertEgress: async () => {} }, fetchImpl: async () => { throw new Error('network must not happen'); } });
  await assert.rejects(send('https://api.anthropic.com.attacker.invalid/v1/messages', { body: '{}' }), e => e.code === 'AI_DESTINATION_INVALID');
});
test('Gemini ya no es un destino permitido: la plataforma piensa y escribe solo con Claude', async () => {
  const send = module.createGovernedFetch({ governance: { assertEgress: async () => {} }, fetchImpl: async () => { throw new Error('network must not happen'); } });
  await assert.rejects(
    send('https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-pro:streamGenerateContent', { body: '{}' }),
    e => e.code === 'AI_DESTINATION_INVALID'
  );
});

test('el servicio rechaza el alcance desconocido si hay cualquier empresa protegida', async () => {
  const service = createGovernanceService({ pool: { query: async () => ({ rows: [{ enabled: true }] }) } });
  assert.equal(typeof service.assertEgress, 'function');
  await assert.rejects(service.assertEgress({ provider: 'anthropic', model: 'm' }), e => e.code === 'AI_SCOPE_REQUIRED');
});
test('sin controles activos conserva el comportamiento anterior; fallo de BD no permite salida', async () => {
  const service = createGovernanceService({ pool: { query: async () => ({ rows: [{ enabled: false }] }) } });
  assert.equal(typeof service.assertEgress, 'function');
  assert.equal((await service.assertEgress({ provider: 'anthropic', model: 'm' })).enforced, false);
  const failed = createGovernanceService({ pool: { query: async () => { throw new Error('DB unavailable'); } } });
  await assert.rejects(failed.assertEgress({}), /DB unavailable/);
});
test('Fireflies no solicita transcripciones sin permiso', async () => {
  let sent = 0;
  const api = createFirefliesClient({ apiKey: 'test', governance: { assertEgress: denied }, fetchImpl: async () => { sent++; return response(); } });
  await assert.rejects(api.listTranscripts(), e => e.code === 'AI_AUTHORIZATION_REQUIRED');
  await assert.rejects(api.getTranscript('fake'), e => e.code === 'AI_AUTHORIZATION_REQUIRED');
  assert.equal(sent, 0);
});
test('las salidas directas inventariadas usan el transporte protegido', () => {
  assert.match(readFileSync('src/controllers/proxyController.js', 'utf8'), /import \{ governedFetch as fetch \} from .*aiEgress.js/);
  // Informes y lectura de capturas ya no llaman a la red por su cuenta: van por el cliente gobernado de Claude.
  for (const file of ['src/controllers/proxyController.js', 'src/services/reportVisionService.js', 'src/routes/api/reports.js']) {
    const source = readFileSync(file, 'utf8');
    assert.match(source, /createClaudeClient/, file);
    assert.doesNotMatch(source, /globalThis\.fetch|fetch\('https:\/\/api\.(openai|anthropic)/, file);
  }
});
