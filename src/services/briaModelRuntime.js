import { createHash } from 'node:crypto';
import { knowledgeError } from '../lib/briaKnowledge.js';
import { AI_MODELS } from '../config/aiConfig.js';
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Configuration belongs to chat only: editorial reviews keep their evaluated model.
export const createBriaModelRuntime = ({ ai, user, env = process.env }) => {
  const deadline = AbortSignal.timeout(180000);
  return {
    async generate(request) {
      // Solo modelos de Claude: un valor heredado de otro proveedor en BRIA_CHAT_MODEL se ignora en vez de romper el chat.
      const configured = /^claude-/.test(String(env.BRIA_CHAT_MODEL || '').trim()) ? env.BRIA_CHAT_MODEL.trim() : null;
      const model = configured || request.model || AI_MODELS.fast;
      const effort = env.BRIA_CHAT_REASONING_EFFORT || undefined;
      if (effort && !['none','low','medium','high','xhigh','max','ultra'].includes(effort)) throw knowledgeError('Revisa la configuración del modelo de Bria.', 503);
      const signal = request.signal ? AbortSignal.any([deadline, request.signal]) : deadline;
      const params = { ...request, ...(model ? { model } : {}), ...(effort ? { reasoningEffort: effort } : {}),
        // Marca la petición como conversación: instrucciones y herramientas se guardan en caché entre rondas y turnos.
        promptCacheKey: `bria:v1:${hash({ id: user?.userId || user?.id, role: user?.role, permissions: Object.entries(user?.modulePermissions || {}).sort() }).slice(0, 56)}`,
        safetyIdentifier: hash({ id: user?.userId || user?.id }), signal };
      for (let attempt = 0; attempt < 2; attempt++) {
        signal.throwIfAborted();
        try {
          const result = await ai.generate(params);
          if (result?.incomplete) throw knowledgeError('La respuesta quedó incompleta. Divide la consulta en partes.', 503, 'BRIA_INCOMPLETE');
          return result;
        } catch (failure) {
          if (attempt || signal.aborted || failure.code === 'BRIA_INCOMPLETE' || !(failure.status === 429 || failure.status === 529 || failure.status >= 500 || failure.code === 'AI_TIMEOUT')) throw failure;
          // Retry generation only. Tools run once outside this adapter, after a complete response.
          request.onRetry?.(); // Lo que alcanzó a escribirse en vivo se borra antes de volver a empezar.
          await new Promise(resolve => setTimeout(resolve, 300));
        }
      }
    }
  };
};
