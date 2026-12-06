// Lecturas de la conversación que recibe el modelo, en el formato de mensajes de Claude.
const blocks = (request, type) => (request.input || []).flatMap(row => (Array.isArray(row.content) ? row.content.filter(block => block?.type === type) : []));
/** Resultados de herramientas enviados al modelo: `{ tool_use_id, content }` con `content` en JSON. */
export const toolResults = (request) => blocks(request, 'tool_result');
/** Llamadas a herramientas que el asistente hizo en rondas anteriores: `{ id, name, input }`. */
export const toolUses = (request) => blocks(request, 'tool_use');
