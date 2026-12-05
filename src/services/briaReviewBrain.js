// El modelo que revisa y corrige las parrillas (Rodny, 5 de diciembre de 2026: «el skill de revisión debe ser muy
// bueno para que sea preciso y efectivo»): el modelo fuerte de Claude con esfuerzo alto, sobre el mismo cliente
// gobernado que el resto de la plataforma. `BRIA_REVIEW_MODEL` cambia el modelo y `BRIA_REVIEW_BRAIN=off` deja la
// revisión con el modelo ágil de siempre. Ya no hay otro proveedor de respaldo: todo es Claude.

export const REVIEW_MODEL = 'claude-opus-5-5';
const REVIEW_MAX_TOKENS = 16_000;

export const createReviewAi = ({ base, env = process.env } = {}) => {
  if (!base?.generate || String(env.BRIA_REVIEW_BRAIN || '').toLowerCase() === 'off') return base;
  const model = /^claude-/.test(String(env.BRIA_REVIEW_MODEL || '').trim()) ? env.BRIA_REVIEW_MODEL.trim() : REVIEW_MODEL;
  return {
    ...base,
    reviewModel: model,
    generate: (request = {}) => base.generate({ ...request, model, reasoningEffort: 'high', maxOutputTokens: Math.max(request.maxOutputTokens || 0, REVIEW_MAX_TOKENS) })
  };
};
