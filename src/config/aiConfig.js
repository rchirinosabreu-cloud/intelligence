/**
 * Configuración central de IA. Claude (API de Anthropic) es el único proveedor que piensa, escribe y lee imágenes.
 * Cada modelo conserva un rol separado para controlar costo y latencia:
 *   - chat: el modelo fuerte (informes, revisiones, redacción larga).
 *   - fast: el modelo ágil del trabajo diario (lecturas, borradores, extracción con esquema, conversación de Bria).
 *   - vision: lectura de capturas e imágenes.
 *   - quick: el modelo más veloz, para la vía rápida de la voz.
 * La memoria semántica (embeddings) y el paso de audio a texto no existen en Claude: siguen en OpenAI, aislados en
 * `embeddingClient.js` y `speechToText.js`, hasta que Rodny decida su reemplazo (5 de diciembre de 2026).
 */
const claude = (value, fallback) => (/^claude-/.test(String(value || '').trim()) ? String(value).trim() : fallback);

export const AI_MODELS = Object.freeze({
    chat: claude(process.env.CLAUDE_MODEL_CHAT || process.env.CLAUDE_MODEL, 'claude-opus-5-5'),
    fast: claude(process.env.CLAUDE_MODEL_FAST || process.env.CLAUDE_MODEL, 'claude-sonnet-5-5'),
    vision: claude(process.env.CLAUDE_MODEL_VISION || process.env.CLAUDE_MODEL, 'claude-opus-5-5'),
    quick: claude(process.env.CLAUDE_MODEL_QUICK, 'claude-haiku-5-5'),
    memoryEmbedding: process.env.OPENAI_MEMORY_EMBEDDING_MODEL || 'text-embedding-3-small',
    transcription: process.env.OPENAI_TRANSCRIPTION_MODEL || 'gpt-4o-mini-transcribe'
});

export const FINAL_MODEL_NAME = AI_MODELS.chat;

const aiConfig = {
    provider: 'anthropic',
    apiKey: process.env.ANTHROPIC_API_KEY,
    modelName: FINAL_MODEL_NAME,
    models: AI_MODELS,
    isReady: Boolean(process.env.ANTHROPIC_API_KEY)
};

export default aiConfig;
