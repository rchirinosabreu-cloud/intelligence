// El modelo que revisa y corrige las parrillas (Rodny, 5 de diciembre de 2026: «el skill de revisión debe ser muy
// bueno para que sea preciso y efectivo»): un modelo fuerte de la API de Claude, por el SDK oficial y por la misma
// salida gobernada que el resto de la IA. Habla el mismo `generate` que el cliente de siempre, y si Claude no está
// disponible (sin ANTHROPIC_API_KEY, `BRIA_REVIEW_BRAIN=off`, un fallo o un bloqueo de gobierno) la revisión sigue
// por el modelo de siempre: una parrilla nunca se queda sin revisar por esto.

import Anthropic from '@anthropic-ai/sdk';
import { governedFetch } from './aiEgress.js';

export const REVIEW_MODEL = 'claude-opus-5-5';
const REVIEW_TIMEOUT_MS = 180_000;
const REVIEW_MAX_TOKENS = 16_000;

/** El JSON de la respuesta, aunque venga envuelto en texto o en un bloque de código. */
export const jsonOf = (text) => {
  const raw = String(text || '');
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  return start >= 0 && end > start ? raw.slice(start, end + 1) : raw.trim();
};

export const createReviewAi = ({ fallback, env = process.env, fetchImpl = governedFetch, Client = Anthropic, timeoutMs = REVIEW_TIMEOUT_MS, log = console } = {}) => {
  const apiKey = String(env.ANTHROPIC_API_KEY || '').trim();
  if (!apiKey || String(env.BRIA_REVIEW_BRAIN || '').toLowerCase() === 'off') return fallback;
  const model = env.BRIA_REVIEW_MODEL || REVIEW_MODEL;
  return {
    ...fallback,
    reviewModel: model,
    async generate(request = {}) {
      let response = null;
      try {
        const client = new Client({
          apiKey, baseURL: 'https://api.anthropic.com', maxRetries: 1, timeout: timeoutMs,
          fetch: async (url, init = {}) => (response = await fetchImpl(url, { ...init, governanceContext: request.governanceContext, reportsStreamUsage: true }))
        });
        const system = [request.instructions, request.responseSchema
          ? `Responde ÚNICAMENTE con un objeto JSON válido, sin texto antes ni después, que cumpla este esquema:\n${JSON.stringify(request.responseSchema)}`
          : null].filter(Boolean).join('\n\n');
        const signal = request.signal ? AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs);
        const message = await client.messages.stream({
          model, max_tokens: REVIEW_MAX_TOKENS, output_config: { effort: 'high' },
          system, messages: [{ role: 'user', content: String(request.prompt || '') }]
        }, { signal }).finalMessage();
        response?.reportStreamUsage?.({ payload: { usage: message.usage } });
        if (message.stop_reason !== 'end_turn') throw Object.assign(new Error(`La revisión no terminó: ${message.stop_reason || 'incompleta'}.`), { code: 'BRIA_REVIEW_INCOMPLETE' });
        const text = jsonOf(message.content.filter(block => block.type === 'text').map(block => block.text).join(''));
        return { text, model: message.model || model, requestId: message.id || null, usage: message.usage };
      } catch (error) {
        response?.reportStreamUsage?.({ failed: true });
        if (request.signal?.aborted || !fallback?.generate) throw error;
        log.error('[BriaReviewBrain] Claude no respondió; la revisión sigue por el modelo de siempre:', error?.code || error?.status || error?.message || error);
        return fallback.generate(request);
      }
    }
  };
};
