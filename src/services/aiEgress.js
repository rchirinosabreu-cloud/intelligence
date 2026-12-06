import { getGovernanceService } from './aiGovernanceService.js';
import { governanceError } from '../lib/aiGovernance.js';
import { currentAiContext } from '../lib/aiRequestContext.js';
import { buildUsageEvent, extractUsage, getAiUsageLog } from './aiUsageLog.js';

// Server-only transport. Scope must come from an authorized, persisted resource,
// never from an arbitrary clientId supplied in a proxy request.
// Every exit (allowed, blocked or failed) leaves a row in the AI usage log (27 September
// 2026), without the content; a failing log never breaks the AI call.
// A destination outside the inventory is rejected and also leaves its BLOCKED row (12 October 2026): only host
// and path are kept, never the query, credentials in the URL or the body.
export const createGovernedFetch = ({ fetchImpl, governance, usageLog, clock = () => Date.now() } = {}) => async (url, options = {}) => {
  const { governanceContext, reportsStreamUsage, ...outgoing } = options;
  const context = currentAiContext();
  const startedAt = clock();
  let target, provider, model;
  const log = (fields) => {
    const event = buildUsageEvent({ provider, model, target, context, governanceContext, durationMs: clock() - startedAt, ...fields });
    Promise.resolve()
      .then(() => (usageLog || getAiUsageLog()).record(event))
      .catch((error) => console.error('[AI usage] No se pudo registrar el uso:', error?.message || error));
  };
  const reject = (message, code, endpoint) => {
    log({ outcome: 'BLOCKED', errorCode: code, ...(endpoint ? { endpoint } : {}) });
    throw governanceError(message, 403, code);
  };

  try { target = new URL(url); } catch { reject('Destino de IA no inventariado.', 'AI_DESTINATION_INVALID', 'dirección no válida'); }
  const multipart = options.body instanceof FormData;
  if (target.origin === 'https://api.fireflies.ai' && target.pathname === '/graphql') {
    provider = 'fireflies'; model = 'graphql';
  } else if (target.origin === 'https://api.elevenlabs.io' && (/^\/v1\/text-to-speech\/[A-Za-z0-9]{10,40}\/stream$/.test(target.pathname) || target.pathname === '/v1/text-to-dialogue/stream') && !multipart) {
    // La voz de Bria (20 de noviembre de 2026): solo texto a voz, con el modelo que viaja en `model_id`. Los modelos
    // v3 y v4 se piden por la ruta de diálogo (21 de noviembre de 2026); sigue siendo texto a voz.
    provider = 'elevenlabs';
  } else if (target.origin === 'https://api.openai.com' && (target.pathname === '/v1/embeddings' && !multipart || target.pathname === '/v1/audio/transcriptions' && multipart)) {
    // Lo único que queda en OpenAI (5 de diciembre de 2026): los vectores de la memoria de reuniones y el paso de
    // audio a texto, que Claude no ofrece. Nada que piense o escriba sale por aquí.
    provider = 'openai';
  } else if (target.origin === 'https://api.anthropic.com' && target.pathname === '/v1/messages' && !multipart) {
    // La API de Claude: solo mensajes, con el modelo que viaja en `model`. Es el proveedor de toda la plataforma.
    provider = 'anthropic';
  } else {
    reject('Destino de IA no inventariado.', 'AI_DESTINATION_INVALID', `${target.host}${target.pathname}`);
  }
  let body = {};
  try { body = multipart ? { model: options.body.get('model') } : JSON.parse(options.body || '{}') || {}; } catch { body = {}; }
  if (provider === 'anthropic' || provider === 'openai') model = body.model;
  if (provider === 'elevenlabs') model = body.model_id;
  if (typeof model !== 'string' || !model.trim()) { model = undefined; reject('Modelo de IA no identificado.', 'AI_SCOPE_REQUIRED'); }

  try {
    await (governance || getGovernanceService()).assertEgress({
      clientId: governanceContext?.clientId,
      useCase: governanceContext?.useCase,
      provider, model,
      // Conservative label, not automatic content classification or a DLP scanner.
      dataClasses: ['CONFIDENTIAL']
    });
  } catch (error) {
    log({ outcome: 'BLOCKED', errorCode: error?.code || 'AI_GOVERNANCE_BLOCKED' });
    throw error;
  }
  options.signal?.throwIfAborted();

  let response;
  try {
    response = await (fetchImpl || globalThis.fetch)(url, { ...outgoing, redirect: 'error' });
  } catch (error) {
    log({ outcome: 'ERROR', errorCode: error?.name === 'AbortError' ? 'ABORTED' : 'NETWORK' });
    throw error;
  }

  const outcome = response.ok ? 'ALLOWED' : 'ERROR';
  const isJson = (response.headers.get('content-type') || '').includes('application/json');
  // A stream is never read here. When the caller promises to report how it ended (`reportsStreamUsage`), the row
  // waits for that report and keeps the tokens of the final event; it is still exactly one row (9 October 2026).
  if (response.ok && body.stream === true && reportsStreamUsage === true) {
    let reported = false;
    response.reportStreamUsage = ({ payload = null, failed = false } = {}) => {
      if (reported) return;
      reported = true;
      log({ outcome: failed ? 'ERROR' : outcome, statusCode: response.status, ...(payload ? { usage: extractUsage(payload) } : {}), errorCode: failed ? 'STREAM_FAILED' : null });
    };
    return response;
  }
  // Tokens come from a clone of JSON answers only.
  if (response.ok && isJson && body.stream !== true) {
    response.clone().json()
      .then((json) => log({ outcome, statusCode: response.status, usage: extractUsage(json) }))
      .catch(() => log({ outcome, statusCode: response.status }));
  } else {
    log({ outcome, statusCode: response.status, errorCode: response.ok ? null : `HTTP_${response.status}` });
  }
  return response;
};

export const governedFetch = createGovernedFetch();
