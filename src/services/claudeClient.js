// El cliente de IA de la plataforma: la API de Claude, por el SDK oficial y por la salida gobernada (inventario de
// destinos, política por cliente y registro de uso sin contenido). Claude es el único proveedor que piensa, escribe
// y lee imágenes en Intelligence (Rodny, 5 de diciembre de 2026: «todo en la plataforma llame a la api de claude
// solamente»).
//
// Quien llama habla un solo formato, el de mensajes de Claude:
//   - `prompt` (texto) o `input` (lista de mensajes `{ role: 'user' | 'assistant', content }`).
//   - `{ role: 'platform', content: 'texto' }` es una nota de la plataforma (datos leídos, avisos): viaja dentro del
//     turno de la persona marcada como «[Plataforma, no es la persona]», igual que en la vía rápida de Bria.
//   - Los bloques son los de Claude: `text`, `image`, `document`, `tool_use`, `tool_result`.
// La respuesta trae `text`, `functionCalls` y `content` (el turno del asistente, para devolverlo SIN cambios en la
// siguiente ronda: los bloques de razonamiento solo valen en la conversación que los produjo).

import Anthropic from '@anthropic-ai/sdk';
import { createGovernedFetch } from './aiEgress.js';

const CLAUDE_API_BASE_URL = 'https://api.anthropic.com';

const DEFAULT_MODELS = Object.freeze({
  chat: 'claude-opus-5-5',
  fast: 'claude-sonnet-5-5',
  vision: 'claude-opus-5-5',
  quick: 'claude-haiku-5-5'
});

export const PLATFORM_NOTE_PREFIX = '[Plataforma, no es la persona]';

// Estos modelos siempre razonan y lo que razonan cuenta dentro de `max_tokens`: se deja margen por encima de lo que
// pidió quien llama para que una respuesta corta nunca se quede sin salida.
const THINKING_HEADROOM = Object.freeze({ low: 4000, medium: 8000, high: 16000, xhigh: 24000, max: 32000 });
const EFFORTS = Object.freeze({ none: 'low', minimal: 'low', low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max', ultra: 'max' });
const DEFAULT_OUTPUT_TOKENS = 16000;
// Si el modelo declina por seguridad, la API reintenta sola con el modelo de respaldo de la misma casa.
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
const supportsFallback = model => /^claude-(opus|sonnet)-5-5/.test(String(model || ''));

export class AIRequestError extends Error {
  constructor(message, { status, requestId, code } = {}) {
    super(message);
    this.name = 'AIRequestError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

const normalizeSchema = (value) => {
  if (Array.isArray(value)) return value.map(normalizeSchema);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => {
    if (key === 'type' && typeof child === 'string') return [key, child.toLowerCase()];
    return [key, normalizeSchema(child)];
  }));
};

// La salida estructurada de Claude no admite límites numéricos, de longitud ni de tamaño de lista: se quitan del
// esquema que viaja en `output_config.format` (el esquema completo se le recuerda al modelo en las instrucciones y
// quien llama valida la respuesta, como siempre).
const UNSUPPORTED_KEYWORDS = new Set(['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'multipleOf', 'minLength', 'maxLength', 'pattern', 'minItems', 'maxItems', 'uniqueItems', 'minProperties', 'maxProperties', 'default', 'examples', 'title']);
const SUPPORTED_FORMATS = new Set(['date-time', 'time', 'date', 'duration', 'email', 'hostname', 'uri', 'ipv4', 'ipv6', 'uuid']);
const SCHEMA_MAPS = new Set(['properties', '$defs', 'definitions']);

export const toOutputSchema = (schema) => {
  let trimmed = false;
  let strictShape = true;
  const walk = (node, isMap = false) => {
    if (Array.isArray(node)) return node.map(item => walk(item));
    if (!node || typeof node !== 'object') return node;
    if (isMap) return Object.fromEntries(Object.entries(node).map(([key, child]) => [key, walk(child)]));
    const out = {};
    for (const [key, child] of Object.entries(node)) {
      if (UNSUPPORTED_KEYWORDS.has(key)) { trimmed = true; continue; }
      if (key === 'format' && !SUPPORTED_FORMATS.has(child)) { trimmed = true; continue; }
      if (key === 'enum' || key === 'const' || key === 'required') { out[key] = child; continue; }
      out[key] = walk(child, SCHEMA_MAPS.has(key));
    }
    const types = [].concat(out.type || []);
    if (types.includes('object') || out.properties) {
      const keys = Object.keys(out.properties || {});
      if (out.additionalProperties !== false || !keys.every(key => (out.required || []).includes(key))) strictShape = false;
    }
    return out;
  };
  const clean = walk(normalizeSchema(schema));
  return { schema: clean, trimmed, strictShape };
};

const jsonOf = (text) => {
  const raw = String(text || '');
  const fenced = raw.replace(/```(?:json)?/gi, '').trim();
  const start = fenced.search(/[{[]/);
  const end = Math.max(fenced.lastIndexOf('}'), fenced.lastIndexOf(']'));
  return start >= 0 && end > start ? fenced.slice(start, end + 1) : fenced;
};

const normalizeTools = (tools = []) => tools
  .flatMap(tool => tool?.functionDeclarations || tool || [])
  .filter(tool => tool?.name)
  .map(tool => ({
    name: tool.name,
    description: tool.description || '',
    input_schema: normalizeSchema(tool.parameters || tool.input_schema || { type: 'object', properties: {} })
  }));

const toBlocks = (content) => {
  if (typeof content === 'string') return content ? [{ type: 'text', text: content }] : [];
  return (Array.isArray(content) ? content : []).filter(block => block && typeof block === 'object');
};

/** Lista de mensajes para la API: notas de la plataforma dentro del turno de la persona y turnos seguidos unidos. */
export const toClaudeMessages = (input = []) => {
  const messages = [];
  const push = (role, blocks) => {
    if (!blocks.length) return;
    const last = messages.at(-1);
    if (last?.role === role) last.content.push(...blocks);
    else messages.push({ role, content: [...blocks] });
  };
  for (const item of typeof input === 'string' ? [{ role: 'user', content: input }] : input) {
    if (!item || typeof item !== 'object') continue;
    if (item.role === 'platform' || item.role === 'system') {
      const text = typeof item.content === 'string' ? item.content : toBlocks(item.content).map(block => block.text || '').join('\n');
      if (text.trim()) push('user', [{ type: 'text', text: `${PLATFORM_NOTE_PREFIX} ${text}` }]);
      continue;
    }
    push(item.role === 'assistant' ? 'assistant' : 'user', toBlocks(item.content));
  }
  // La API exige que la conversación empiece por la persona.
  while (messages.length && messages[0].role === 'assistant') messages.shift();
  return messages;
};

const errorCode = (error) => error?.error?.error?.type || error?.error?.type || error?.code || undefined;

export const createClaudeClient = ({
  apiKey = process.env.ANTHROPIC_API_KEY,
  fetchImpl,
  governance,
  usageLog,
  models = {},
  requestTimeoutMs = 180000,
  Client = Anthropic
} = {}) => {
  const selectedModels = { ...DEFAULT_MODELS, ...Object.fromEntries(Object.entries(models).filter(([, value]) => value)) };
  const send = createGovernedFetch({ fetchImpl, governance, usageLog });
  const key = String(apiKey || '').trim();

  const generate = async ({
    prompt,
    input,
    instructions,
    model = selectedModels.chat,
    tools = [],
    toolChoice,
    responseSchema,
    strictSchema = false,
    reasoningEffort,
    promptCacheKey,
    safetyIdentifier,
    json = false,
    maxOutputTokens,
    signal,
    governanceContext,
    onTextDelta
  } = {}) => {
    if (!key) throw new AIRequestError('ANTHROPIC_API_KEY no está configurada.', { code: 'AI_NOT_CONFIGURED' });
    const effort = EFFORTS[reasoningEffort] || 'low';
    const claudeTools = normalizeTools(tools);
    const messages = toClaudeMessages(input ?? prompt ?? '');
    if (!messages.length) throw new AIRequestError('La consulta al modelo no tiene contenido.', { status: 400, code: 'AI_EMPTY_REQUEST' });

    const output = responseSchema ? toOutputSchema(responseSchema) : null;
    // El esquema viaja como salida estructurada cuando tiene la forma estricta (todo requerido y sin propiedades
    // extra); si no, se pide en las instrucciones.
    const structured = Boolean(output?.strictShape);
    const wantsJson = Boolean(responseSchema || json);
    const schemaRule = responseSchema ? `Responde ÚNICAMENTE con un objeto JSON válido, sin texto antes ni después, que cumpla este esquema:\n${JSON.stringify(normalizeSchema(responseSchema))}` : null;
    // Instrucciones y herramientas se repiten entre rondas y entre turnos de una conversación: se guardan en caché.
    const cached = Boolean(promptCacheKey || claudeTools.length);
    const systemFor = (withFormat) => {
      const jsonRule = !wantsJson ? null
        : responseSchema ? (!withFormat || output.trimmed ? schemaRule : null)
          : 'Responde ÚNICAMENTE con JSON válido, sin texto antes ni después ni bloques de código.';
      const text = [instructions, jsonRule].filter(Boolean).join('\n\n');
      return text ? [{ type: 'text', text, ...(cached ? { cache_control: { type: 'ephemeral' } } : {}) }] : undefined;
    };

    const build = (withFormat) => ({
      model,
      max_tokens: (maxOutputTokens || DEFAULT_OUTPUT_TOKENS) + THINKING_HEADROOM[effort],
      output_config: { effort, ...(withFormat ? { format: { type: 'json_schema', schema: output.schema } } : {}) },
      ...(systemFor(withFormat) ? { system: systemFor(withFormat) } : {}),
      ...(claudeTools.length ? { tools: claudeTools, ...(toolChoice === 'none' ? { tool_choice: { type: 'none' } } : {}) } : {}),
      ...(safetyIdentifier ? { metadata: { user_id: String(safetyIdentifier).slice(0, 256) } } : {}),
      messages
    });

    const run = async (withFormat) => {
      let response = null, blocked = null;
      const timeout = AbortSignal.timeout(requestTimeoutMs);
      const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
      // Un cliente por llamada: así el renglón de uso se cierra con los tokens de esta respuesta.
      const client = new Client({
        apiKey: key, baseURL: CLAUDE_API_BASE_URL, maxRetries: 0, timeout: requestTimeoutMs,
        // Un bloqueo del gobierno de IA ocurre dentro del transporte: se guarda para devolverlo tal cual, no envuelto
        // por el SDK como una falla de conexión.
        fetch: async (url, init = {}) => {
          try { return (response = await send(url, { ...init, governanceContext, reportsStreamUsage: true })); }
          catch (error) { if (error?.code && String(error.code).startsWith('AI_')) blocked = error; throw error; }
        }
      });
      try {
        const body = build(withFormat);
        const stream = supportsFallback(model)
          ? client.beta.messages.stream({ ...body, betas: [FALLBACK_BETA], fallbacks: 'default' }, { signal: requestSignal })
          : client.messages.stream(body, { signal: requestSignal });
        if (typeof onTextDelta === 'function') stream.on('text', delta => onTextDelta(delta));
        const message = await stream.finalMessage();
        response?.reportStreamUsage?.({ payload: { usage: message.usage } });
        return message;
      } catch (error) {
        response?.reportStreamUsage?.({ failed: true });
        if (blocked) throw blocked;
        if (signal?.aborted) throw signal.reason ?? error;
        if (timeout.aborted) throw new AIRequestError('Claude superó el tiempo máximo de respuesta.', { code: 'AI_TIMEOUT', status: 504 });
        if (error instanceof Anthropic.APIError) {
          throw new AIRequestError(error.message || `Claude respondió HTTP ${error.status}`, { status: error.status, requestId: error.requestID || undefined, code: errorCode(error) });
        }
        throw error;
      }
    };

    let message;
    try {
      message = await run(structured);
    } catch (error) {
      // Un esquema que la salida estructurada no acepta no tumba la función: se repite con el esquema en las
      // instrucciones, que es como se pedía antes.
      if (!(structured && error instanceof AIRequestError && error.status === 400) || signal?.aborted) throw error;
      message = await run(false);
    }

    if (message.stop_reason === 'refusal') {
      throw new AIRequestError('El modelo declinó responder esta consulta.', { status: 422, code: 'AI_REFUSAL', requestId: message.id });
    }
    const rawText = message.content.filter(block => block.type === 'text').map(block => block.text).join('');
    const functionCalls = message.content.filter(block => block.type === 'tool_use').map(block => ({ id: block.id, name: block.name, args: block.input || {} }));
    return {
      id: message.id,
      model: message.model || model,
      text: wantsJson ? jsonOf(rawText) : rawText,
      functionCalls,
      // El turno del asistente tal como llegó: se devuelve sin cambios en la siguiente ronda.
      content: message.content,
      stopReason: message.stop_reason,
      incomplete: message.stop_reason === 'max_tokens',
      requestId: message.id,
      usage: message.usage ?? null,
      raw: message
    };
  };

  return {
    provider: 'anthropic',
    models: { ...selectedModels },
    generate,
    // Comprobación técnica sin contenido ni tokens: la clave sirve y el modelo existe. Es la única salida sin
    // gobierno, porque no lleva nada de quien llama.
    async healthCheck() {
      if (!key) throw new AIRequestError('ANTHROPIC_API_KEY no está configurada.', { code: 'AI_NOT_CONFIGURED' });
      const startedAt = Date.now();
      const client = new Client({ apiKey: key, baseURL: CLAUDE_API_BASE_URL, maxRetries: 0, timeout: 20000, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
      try {
        const found = await client.models.retrieve(selectedModels.fast);
        return { ok: Boolean(found?.id), provider: 'anthropic', model: found?.id || selectedModels.fast, requestId: null, latencyMs: Date.now() - startedAt };
      } catch (error) {
        if (error instanceof Anthropic.APIError) throw new AIRequestError(error.message, { status: error.status, requestId: error.requestID || undefined, code: errorCode(error) });
        throw error;
      }
    }
  };
};

export { DEFAULT_MODELS, normalizeTools };
