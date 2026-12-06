// Solo para evaluaciones: reserva el peor caso antes de la red y recupera la
// diferencia únicamente con uso completo del proveedor. Un fallo queda reservado.
// El uso de una respuesta de Claude: entera (JSON) o por partes, donde la entrada llega al abrir el mensaje y la
// salida al cerrarlo. Sin el cierre no hay uso verificable.
const readUsage = (text) => {
  try { return JSON.parse(text).usage; } catch { /* respuesta por partes */ }
  let usage = null, closed = false;
  for (const line of text.split('\n')) {
    if (!line.startsWith('data: ')) continue;
    let event; try { event = JSON.parse(line.slice(6)); } catch { continue; }
    if (event.type === 'message_start') usage = { ...event.message?.usage };
    if (event.type === 'message_delta' && usage) { usage = { ...usage, ...event.usage }; closed = true; }
  }
  return closed ? usage : null;
};

export const createSettledEvalFetch = ({ model, maxUsd, inputUsdPerMillion, outputUsdPerMillion, countInputTokens,
  cachedInputUsdPerMillion, cacheWriteUsdPerMillion, fetchImpl = globalThis.fetch }) => {
  if (!model || ![maxUsd, inputUsdPerMillion, outputUsdPerMillion].every(value => Number.isFinite(value) && value > 0)) throw new Error('Declara modelo, tarifas conservadoras y tope de evaluación.');
  let committed = 0;
  const cachePricing = cachedInputUsdPerMillion !== undefined || cacheWriteUsdPerMillion !== undefined;
  if (cachePricing && (![cachedInputUsdPerMillion, cacheWriteUsdPerMillion].every(value => Number.isFinite(value) && value >= 0)
    || cacheWriteUsdPerMillion < inputUsdPerMillion || cachedInputUsdPerMillion > inputUsdPerMillion)) throw new Error('Tarifas de caché inválidas.');
  const cost = (input, output) => (input * inputUsdPerMillion + output * outputUsdPerMillion) / 1e6;
  return {
    committedUsd: () => committed,
    async fetch(url, init) {
      const body = JSON.parse(init.body);
      if (body.model !== model || !Number.isSafeInteger(body.max_tokens) || body.max_tokens <= 0) throw new Error('Modelo o límite de salida inválido para esta evaluación.');
      if (cachePricing && /"ttl":"1h"/.test(init.body)) throw new Error('Esta evaluación solo permite caché de 5 minutos.');
      const inputTokens = countInputTokens ? await countInputTokens(structuredClone(body), init) : Buffer.byteLength(init.body);
      if (!Number.isSafeInteger(inputTokens) || inputTokens < 0) throw new Error('El conteo previo de tokens no es válido; no se envió la generación.');
      const reserved = (inputTokens * (cachePricing ? cacheWriteUsdPerMillion : inputUsdPerMillion) + body.max_tokens * outputUsdPerMillion) / 1e6;
      if (committed + reserved > maxUsd) throw new Error('Presupuesto de evaluación agotado; no se envió otra llamada.');
      committed += reserved;
      const response = await fetchImpl(url, init);
      if (response.ok) {
        try {
          const usage = readUsage(await response.clone().text());
          if ([usage?.input_tokens, usage?.output_tokens].every(value => Number.isSafeInteger(value) && value >= 0)) {
            // En Claude `input_tokens` no incluye la caché: lo leído y lo escrito en caché llegan aparte.
            const cached = usage.cache_read_input_tokens ?? 0, written = usage.cache_creation_input_tokens ?? 0;
            const knownCache = [cached, written].every(value => Number.isSafeInteger(value) && value >= 0) && !usage.cache_creation?.ephemeral_1h_input_tokens;
            const total = usage.input_tokens + (knownCache ? cached + written : 0);
            const actual = cachePricing && knownCache
              ? (usage.input_tokens * inputUsdPerMillion + cached * cachedInputUsdPerMillion + written * cacheWriteUsdPerMillion + usage.output_tokens * outputUsdPerMillion) / 1e6
              : cachePricing ? (total * cacheWriteUsdPerMillion + usage.output_tokens * outputUsdPerMillion) / 1e6 : cost(total, usage.output_tokens);
            committed += actual - reserved;
          }
        } catch { /* Sin uso verificable, se conserva la reserva completa. */ }
      }
      return response;
    }
  };
};
