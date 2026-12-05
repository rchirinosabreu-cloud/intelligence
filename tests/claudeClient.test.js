import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { fakeSdk, message, sseBody } from './support/fakeClaudeSdk.js';
import { createClaudeClient, toClaudeMessages, toOutputSchema, AIRequestError, PLATFORM_NOTE_PREFIX } from '../src/services/claudeClient.js';

const governance = { assertEgress: async () => ({ allowed: true }) };
const usageLog = { record: async () => {} };

test('el cliente habla con la API de Claude: instrucciones, herramientas, esfuerzo y respaldo ante una negativa', async () => {
  const thinking = { type: 'thinking', thinking: '', signature: 's' };
  const { Client, requests } = fakeSdk([message([thinking, { type: 'text', text: 'Respuesta verificada' }, { type: 'tool_use', id: 'toolu_1', name: 'get_client_guidelines', input: { identifier: 'Brainstudio' } }], { stop_reason: 'tool_use' })]);
  const client = createClaudeClient({ apiKey: 'test-key', governance, usageLog, Client });
  const result = await client.generate({
    prompt: 'Crea una parrilla para Brainstudio',
    instructions: 'Consulta primero las reglas del cliente.',
    tools: [{ name: 'get_client_guidelines', description: 'Obtiene las reglas del cliente.', parameters: { type: 'OBJECT', properties: { identifier: { type: 'STRING' } }, required: ['identifier'] } }]
  });
  const { surface, body } = requests[0];
  assert.equal(requests.options.baseURL, 'https://api.anthropic.com');
  assert.equal(surface, 'beta');
  assert.deepEqual({ betas: body.betas, fallbacks: body.fallbacks }, { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  assert.equal(body.model, 'claude-opus-5-5');
  assert.deepEqual(body.output_config, { effort: 'low' });
  assert.equal(body.thinking, undefined, 'estos modelos razonan siempre: la profundidad se pide con el esfuerzo');
  assert.equal(body.max_tokens, 16000 + 4000, 'lo pedido más el margen para razonar');
  assert.deepEqual(body.system, [{ type: 'text', text: 'Consulta primero las reglas del cliente.', cache_control: { type: 'ephemeral' } }]);
  assert.deepEqual(body.tools, [{ name: 'get_client_guidelines', description: 'Obtiene las reglas del cliente.', input_schema: { type: 'object', properties: { identifier: { type: 'string' } }, required: ['identifier'] } }]);
  assert.deepEqual(body.messages, [{ role: 'user', content: [{ type: 'text', text: 'Crea una parrilla para Brainstudio' }] }]);
  assert.equal(result.text, 'Respuesta verificada');
  assert.deepEqual(result.functionCalls, [{ id: 'toolu_1', name: 'get_client_guidelines', args: { identifier: 'Brainstudio' } }]);
  assert.equal(result.content[0], thinking, 'el turno vuelve entero, con su razonamiento, para la siguiente ronda');
  assert.deepEqual(result.usage, { input_tokens: 10, output_tokens: 5 });
});

test('Haiku va por la ruta estable, sin respaldo; toolChoice none apaga las llamadas y el texto llega por partes', async () => {
  const { Client, requests } = fakeSdk([message([{ type: 'text', text: 'Hola' }], { model: 'claude-haiku-5-5' })]);
  const client = createClaudeClient({ apiKey: 'k', governance, usageLog, Client });
  const deltas = [];
  await client.generate({ model: 'claude-haiku-5-5', prompt: 'Hola', reasoningEffort: 'medium', maxOutputTokens: 700, toolChoice: 'none', tools: [{ name: 'a', parameters: { type: 'object', properties: {} } }], onTextDelta: text => deltas.push(text) });
  assert.equal(requests[0].surface, 'messages');
  assert.equal(requests[0].body.betas, undefined);
  assert.deepEqual(requests[0].body.tool_choice, { type: 'none' });
  assert.deepEqual(requests[0].body.output_config, { effort: 'medium' });
  assert.equal(requests[0].body.max_tokens, 700 + 8000);
  assert.deepEqual(deltas, ['Hola']);
});

test('un esquema estricto viaja como salida estructurada sin los límites que Claude no admite; uno laxo va en las instrucciones', async () => {
  const strict = { type: 'object', additionalProperties: false, required: ['titulo', 'puntos'], properties: { titulo: { type: 'string', maxLength: 80 }, puntos: { type: 'array', maxItems: 3, items: { type: 'integer', minimum: 0 } } } };
  const { Client, requests } = fakeSdk([message([{ type: 'text', text: '```json\n{"titulo":"a","puntos":[1]}\n```' }])]);
  const client = createClaudeClient({ apiKey: 'k', governance, usageLog, Client });
  const result = await client.generate({ prompt: 'x', responseSchema: strict, strictSchema: true });
  assert.deepEqual(requests[0].body.output_config.format, { type: 'json_schema', schema: { type: 'object', additionalProperties: false, required: ['titulo', 'puntos'], properties: { titulo: { type: 'string' }, puntos: { type: 'array', items: { type: 'integer' } } } } });
  assert.match(requests[0].body.system[0].text, /"maxLength":80/, 'los límites quitados se le recuerdan al modelo');
  assert.deepEqual(JSON.parse(result.text), { titulo: 'a', puntos: [1] }, 'el JSON sale limpio aunque llegue en un bloque de código');

  const loose = { type: 'object', properties: { nota: { type: 'string' } } };
  await client.generate({ prompt: 'x', responseSchema: loose });
  assert.equal(requests[1].body.output_config.format, undefined);
  assert.match(requests[1].body.system[0].text, /Responde ÚNICAMENTE con un objeto JSON válido/);
  assert.deepEqual(toOutputSchema(loose).strictShape, false);

  await client.generate({ prompt: 'x', json: true });
  assert.match(requests[2].body.system[0].text, /Responde ÚNICAMENTE con JSON válido/);
});

test('si la API rechaza el esquema estructurado, se repite una vez con el esquema en las instrucciones', async () => {
  const rejected = new Anthropic.BadRequestError(400, { type: 'error', error: { type: 'invalid_request_error', message: 'schema' } }, 'schema', new Headers());
  const { Client, requests } = fakeSdk([rejected, message([{ type: 'text', text: '{"a":"1"}' }])]);
  const client = createClaudeClient({ apiKey: 'k', governance, usageLog, Client });
  const result = await client.generate({ prompt: 'x', responseSchema: { type: 'object', additionalProperties: false, required: ['a'], properties: { a: { type: 'string' } } } });
  assert.equal(requests.length, 2);
  assert.equal(requests[1].body.output_config.format, undefined);
  assert.equal(result.text, '{"a":"1"}');
});

test('errores con nombre propio: sin clave, negativa, salida cortada y fallas del proveedor con su estado', async () => {
  await assert.rejects(() => createClaudeClient({ apiKey: '', governance, usageLog }).generate({ prompt: 'x' }), { name: 'AIRequestError', code: 'AI_NOT_CONFIGURED' });
  const refusal = fakeSdk([message([], { stop_reason: 'refusal' })]);
  await assert.rejects(() => createClaudeClient({ apiKey: 'k', governance, usageLog, Client: refusal.Client }).generate({ prompt: 'x' }), { code: 'AI_REFUSAL', status: 422 });
  const cut = fakeSdk([message([{ type: 'text', text: 'a medias' }], { stop_reason: 'max_tokens' })]);
  assert.equal((await createClaudeClient({ apiKey: 'k', governance, usageLog, Client: cut.Client }).generate({ prompt: 'x' })).incomplete, true);
  const overloaded = fakeSdk([new Anthropic.APIError(529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }, 'Overloaded', new Headers())]);
  await assert.rejects(() => createClaudeClient({ apiKey: 'k', governance, usageLog, Client: overloaded.Client }).generate({ prompt: 'x' }),
    error => error instanceof AIRequestError && error.status === 529 && error.code === 'overloaded_error');
  const slow = fakeSdk([(_body, options) => new Promise((_resolve, reject) => { const hold = setTimeout(() => {}, 2000); options.signal.addEventListener('abort', () => { clearTimeout(hold); reject(new Error('aborted')); }); })]);
  await assert.rejects(() => createClaudeClient({ apiKey: 'k', governance, usageLog, Client: slow.Client, requestTimeoutMs: 20 }).generate({ prompt: 'x' }), { code: 'AI_TIMEOUT', status: 504 });
});

test('la conversación llega en el formato de Claude: notas de la plataforma en el turno de la persona y turnos seguidos unidos', () => {
  const messages = toClaudeMessages([
    { role: 'assistant', content: 'saludo huérfano' },
    { role: 'user', content: [{ type: 'text', text: 'Hola' }] },
    { role: 'platform', content: 'Pendientes: 2.' },
    { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'leer', input: {} }] },
    { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: '{}' }] },
    { role: 'platform', content: 'Recuerda la fecha.' }
  ]);
  assert.deepEqual(messages.map(item => item.role), ['user', 'assistant', 'user']);
  assert.deepEqual(messages[0].content.map(block => block.text), ['Hola', `${PLATFORM_NOTE_PREFIX} Pendientes: 2.`]);
  assert.deepEqual(messages[2].content.map(block => block.type), ['tool_result', 'text']);
});

test('la salida pasa por el gobierno de IA con su finalidad y el uso se informa al cerrar la respuesta', async () => {
  const seen = [];
  const events = [];
  // El SDK real contra una red simulada: una respuesta por partes mínima.
  const sse = sseBody('OK');
  const fetchImpl = async (url, init) => { seen.push({ url: String(url), body: JSON.parse(init.body), key: [new Headers(init.headers).get('x-api-key'), new Headers(init.headers).get('authorization')].join(' ') }); return new Response(sse, { status: 200, headers: { 'content-type': 'text/event-stream' } }); };
  const client = createClaudeClient({ apiKey: 'test-key', fetchImpl, usageLog: { record: async event => { events.push(event); } },
    governance: { assertEgress: async scope => { seen.push({ scope }); return { allowed: true }; } } });
  const result = await client.generate({ model: 'claude-haiku-5-5', prompt: 'Di OK', governanceContext: { clientId: 'c1', useCase: 'parrillas.review' } });
  assert.equal(result.text, 'OK');
  assert.deepEqual(seen[0].scope, { clientId: 'c1', useCase: 'parrillas.review', provider: 'anthropic', model: 'claude-haiku-5-5', dataClasses: ['CONFIDENTIAL'] });
  assert.equal(new URL(seen[1].url).origin + new URL(seen[1].url).pathname, 'https://api.anthropic.com/v1/messages');
  assert.match(seen[1].key, /test-key/);
  assert.equal(seen[1].body.stream, true);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(events.length, 1);
  assert.deepEqual({ provider: events[0].provider, model: events[0].model, outcome: events[0].outcome, flow: events[0].flow, output: events[0].outputTokens }, { provider: 'anthropic', model: 'claude-haiku-5-5', outcome: 'ALLOWED', flow: 'parrillas.review', output: 3 });
});

test('la comprobación de salud pregunta por el modelo sin generar contenido', async () => {
  const { Client, requests } = fakeSdk([]);
  const health = await createClaudeClient({ apiKey: 'k', Client, models: { fast: 'claude-sonnet-5-5' } }).healthCheck();
  assert.deepEqual({ ok: health.ok, provider: health.provider, model: health.model }, { ok: true, provider: 'anthropic', model: 'claude-sonnet-5-5' });
  assert.equal(requests.length, 0);
});

test('Claude es el proveedor en la configuración, el servicio y el arranque', async () => {
  const [config, aiService, server, proxy, frontend] = await Promise.all(['src/config/aiConfig.js', 'src/services/aiService.js', 'server.js', 'src/controllers/proxyController.js', 'src/services/frontendApiService.js'].map(file => readFile(file, 'utf8')));
  assert.match(config, /provider:\s*'anthropic'/);
  assert.match(aiService, /createClaudeClient/);
  assert.match(server, /getAIHealth/);
  assert.match(server, /ANTHROPIC_API_KEY/);
  // La pantalla no elige el modelo: lo fija el servidor.
  assert.match(proxy, /model:\s*AI_MODELS\.chat/);
  assert.doesNotMatch(frontend, /model:/);
});

// OpenAI solo queda para lo que Claude no ofrece (vectores de la memoria y audio a texto), aislado en dos módulos, más
// su renglón del semáforo, su destino en el inventario de egreso y los textos legales que lo nombran como encargado.
const OPENAI_ALLOWED = new Set(['src/services/embeddingClient.js', 'src/services/speechToText.js', 'src/services/aiEgress.js', 'src/services/serviceHealthProbes.js', 'src/lib/serviceHealth.js', 'src/config/aiConfig.js',
  'src/services/briaServiceHealthTools.js', 'src/components/modules/Governance/GovernanceUsage.jsx', 'src/components/bria/BriaVoiceOrb.jsx',
  'src/components/public/PrivacyPolicy.jsx', 'src/components/public/TermsOfService.jsx', 'src/components/public/AiGovernancePolicy.jsx', 'src/lib/privacyPolicy.js']);
test('ningún otro archivo de ejecución vuelve a llamar ni a nombrar a OpenAI', () => {
  const offenders = [];
  const walk = (dir) => { for (const name of readdirSync(dir)) { const file = path.join(dir, name); if (statSync(file).isDirectory()) walk(file); else if (/\.(js|jsx|mjs)$/.test(name) && !OPENAI_ALLOWED.has(file) && /openai|gpt-\d|whisper-1/i.test(readFileSync(file, 'utf8'))) offenders.push(file); } };
  walk('src');
  if (/openai|gpt-\d/i.test(readFileSync('server.js', 'utf8'))) offenders.push('server.js');
  assert.deepEqual(offenders, []);
});
