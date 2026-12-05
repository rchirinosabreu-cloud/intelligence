// Rodny, 5 de diciembre de 2026: «de ahora en adelante ninguna parrilla debería poder añadírsele piezas o nada sin
// haber elegido community manager y sin haber escrito el objetivo del período». Una sola regla para la pantalla, la
// API y Bria: quien agrega una pieza sabe para quién trabaja y qué busca el mes.

/** Qué le falta a la parrilla para recibir piezas, en una frase para una persona; `null` si no le falta nada. */
export const planReadinessProblem = (plan) => {
  if (!plan) return null;
  const missing = [
    !plan.ownerId && 'elegir el community manager',
    !String(plan.strategicObjectives || '').trim() && 'escribir el objetivo del período'
  ].filter(Boolean);
  return missing.length ? `Antes de agregar piezas a esta parrilla falta ${missing.join(' y ')}.` : null;
};
