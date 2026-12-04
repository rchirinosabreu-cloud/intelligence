// Las notas de voz de los prospectos (Rodny, 4 de diciembre de 2026: «que también pueda escuchar las notas de voz de
// los prospectos y potenciales clientes y poder responder»). El audio se transcribe con el mismo servicio del dictado
// de Bria, con su propia finalidad para Gobierno de IA, y no se guarda: queda solo el texto en la conversación.
import { AI_MODELS } from '../config/aiConfig.js';
import { createOpenAIClient } from './openAIClient.js';
import { getAIInstance } from './aiService.js';

export const PROSPECT_VOICE_USE_CASE = 'crm.prospect-voice';
export const PROSPECT_AUDIO_MAX_BYTES = 20 * 1024 * 1024;
const AUDIO_TYPES = /^(audio\/[\w.+-]+|video\/(mp4|webm|3gpp))(;.*)?$/i;

/** Lo que dijo la persona en el audio, o lanza. `file` es `{ buffer, mimetype, originalname }`. */
export const createProspectVoice = ({ ai = () => getAIInstance() || createOpenAIClient({ models: AI_MODELS }) } = {}) => async (file) => {
  if (!file?.buffer?.length || file.buffer.length > PROSPECT_AUDIO_MAX_BYTES) throw Object.assign(new Error('Audio vacío o demasiado grande'), { code: 'PROSPECT_AUDIO_SIZE' });
  const mime = AUDIO_TYPES.test(file.mimetype || '') ? file.mimetype : 'audio/ogg';
  const client = typeof ai === 'function' ? ai() : ai;
  if (!client?.transcribe) throw Object.assign(new Error('La transcripción no está disponible'), { code: 'PROSPECT_AUDIO_UNAVAILABLE' });
  return client.transcribe({ buffer: file.buffer, mime, name: file.originalname || 'nota-de-voz.ogg', useCase: PROSPECT_VOICE_USE_CASE });
};

let shared;
export const transcribeProspectAudio = (file) => (shared ||= createProspectVoice())(file);
