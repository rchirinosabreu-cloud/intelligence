// Vectores para la memoria de reuniones de Bria (búsqueda por significado). Claude no ofrece embeddings; mientras
// Rodny decide el reemplazo (5 de diciembre de 2026: «sigamos con open ai, no cambies eso aún») siguen saliendo de la
// API de embeddings de OpenAI, con el mismo modelo de siempre, así que lo ya indexado sigue sirviendo. Pasa por la
// misma puerta de egreso que el resto de la IA. Sin OPENAI_API_KEY la memoria busca por palabras.
import { createGovernedFetch } from './aiEgress.js';
import { AI_MODELS } from '../config/aiConfig.js';

export const createEmbeddingClient = ({ env = process.env, fetchImpl, governance, usageLog, timeoutMs = 30000 } = {}) => {
  const send = createGovernedFetch({ fetchImpl, governance, usageLog });
  return {
    enabled: () => Boolean(String(env.OPENAI_API_KEY || '').trim()),
    async embed(text, { model = AI_MODELS.memoryEmbedding, dimensions = 1536, governanceContext } = {}) {
      const apiKey = String(env.OPENAI_API_KEY || '').trim();
      if (!apiKey) throw Object.assign(new Error('La memoria por significado no está configurada.'), { code: 'AI_NOT_CONFIGURED' });
      const response = await send('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model, input: String(text), dimensions, encoding_format: 'float' }),
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'error',
        governanceContext
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw Object.assign(new Error(payload?.error?.message || `El servicio de vectores respondió HTTP ${response.status}`), { status: response.status, code: payload?.error?.code || 'EMBEDDING_FAILED' });
      return payload?.data?.[0]?.embedding || null;
    }
  };
};

let shared;
export const getEmbeddingClient = () => shared || (shared = createEmbeddingClient());
