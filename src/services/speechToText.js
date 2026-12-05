// Audio a texto (dictado de Bria, notas de voz de WhatsApp y de prospectos). Claude no transcribe audio; mientras
// Rodny decide el reemplazo (5 de diciembre de 2026: «sigamos con open ai, no cambies eso aún») esto sigue en la API
// de transcripción de OpenAI, que junto con los vectores de la memoria (`embeddingClient.js`) es lo único que queda
// allí. Pasa por la misma puerta de egreso que el resto de la IA. El audio no se guarda.
import { createGovernedFetch } from './aiEgress.js';
import { AI_MODELS } from '../config/aiConfig.js';

export class TranscriptionError extends Error {
  constructor(message, { status = 502, code = 'TRANSCRIPTION_FAILED' } = {}) { super(message); this.name = 'TranscriptionError'; this.status = status; this.code = code; }
}

export const createSpeechToText = ({ env = process.env, fetchImpl, governance, usageLog, model = AI_MODELS.transcription, timeoutMs = 90000 } = {}) => {
  const send = createGovernedFetch({ fetchImpl, governance, usageLog });
  return {
    enabled: () => Boolean(String(env.OPENAI_API_KEY || '').trim()),
    /** El texto de lo que se dijo en el audio, o lanza. */
    async transcribe({ buffer, mime = 'audio/webm', name = 'dictado.webm', signal, useCase = 'bria.dictation' } = {}) {
      const apiKey = String(env.OPENAI_API_KEY || '').trim();
      if (!apiKey) throw new TranscriptionError('La transcripción no está configurada.', { status: 503, code: 'AI_NOT_CONFIGURED' });
      const form = new FormData();
      form.set('model', model);
      form.set('language', 'es');
      form.set('response_format', 'json');
      form.set('file', new Blob([buffer], { type: mime }), name);
      const timeout = AbortSignal.timeout(timeoutMs), bound = signal ? AbortSignal.any([signal, timeout]) : timeout;
      let response;
      try {
        response = await send('https://api.openai.com/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: form, signal: bound, redirect: 'error', governanceContext: { useCase } });
      } catch (error) {
        if (signal?.aborted) throw signal.reason ?? error;
        if (timeout.aborted) throw new TranscriptionError('La transcripción superó el tiempo máximo de respuesta.', { status: 504, code: 'AI_TIMEOUT' });
        throw error;
      }
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new TranscriptionError(payload?.error?.message || `El servicio de transcripción respondió HTTP ${response.status}`, { status: response.status === 429 ? 429 : 502, code: payload?.error?.code || 'TRANSCRIPTION_FAILED' });
      if (typeof payload.text !== 'string' || !payload.text.trim()) throw new TranscriptionError('No se detectó voz. Intenta grabar de nuevo.', { status: 422, code: 'NO_SPEECH' });
      return payload.text.trim();
    }
  };
};

let shared;
export const getSpeechToText = () => shared || (shared = createSpeechToText());
