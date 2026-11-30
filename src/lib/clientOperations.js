// Operación de clientes (Rodny, 2 de octubre de 2026: «lo que dice la plataforma es lo que se refleja en
// la operación»). Sustituye por completo al Excel «PENDIENTES BRAIN STUDIO 2026»: lo que allí se escribía
// a mano (estado de redacción, diseño, aprobación, programación, porcentaje del mes) aquí se calcula con
// las piezas, sus fechas y las tareas. Lo único que se escribe es lo que nadie más sabe: el contrato.
// Las mismas reglas las usan la pantalla y el servidor.

import { ORIGINAL_CLIENT_OPERATORS } from '../../config/installation.js';
import { unbackedWork } from './unbackedWork.js';
import { sheetIdFromUrl } from './externalPlan.js';
import { normalizeContractScope } from './clientContractScope.js';
import { isManagerRole } from './taskEditPermissions.js';
import { CLIENT_OPERATIONS_KEY, hasModuleAccess } from './platformModules.js';

/**
 * Quién ve la operación completa de clientes —el semáforo del mes, el avance de cada parrilla, la carga del
 * equipo y la página de operación de un cliente— (Rodny, 12 de noviembre de 2026: «necesito crear un permiso
 * para que quien yo quiera vea los clientes completos»).
 *
 * Dirección y project managers la siguen viendo por su cargo, como desde el 2 de octubre de 2026; a cualquier
 * otra persona se le abre marcándole su casilla en Equipo. Nadie pierde nada y la puerta nueva es explícita.
 * La leen la pantalla y el servidor: la cerradura está en el servidor, la pantalla solo esconde lo que no se
 * puede usar.
 */
export const canSeeClientOperations = (user) => {
  if (!user) return false;
  return isManagerRole(user.role) || hasModuleAccess(user, CLIENT_OPERATIONS_KEY);
};

// Etapas de una pieza, en orden. Cada una cuenta las piezas que llegaron *al menos* hasta ahí.
export const OPERATION_STAGES = [
  { key: 'redactada', label: 'Redactada', hint: 'Tiene guion y texto escritos' },
  { key: 'disenada', label: 'Diseñada', hint: 'Tiene la pieza final cargada' },
  { key: 'aprobada', label: 'Aprobada', hint: 'El cliente la aprobó en el portal' },
  { key: 'programada', label: 'Programada', hint: 'Tiene «Programar» en Meta' },
  { key: 'publicada', label: 'Publicada', hint: 'Meta confirmó la publicación o alguien la marcó publicada' },
];

// Columnas del Excel que pasan a la ficha operativa (hoja MIO e INDICADORES).
export const CLIENT_AGENCIES = ORIGINAL_CLIENT_OPERATORS?.options || [];
export const CLIENT_AGENCIES_FILTER_LABEL = ORIGINAL_CLIENT_OPERATORS?.allLabel;
export const clientOperatorLabel = (agency, value) => agency.originalBrand ? labelOf(CLIENT_AGENCIES, value) : agency.name;
export const clientSheetOwner = agency => agency.originalBrand ? ORIGINAL_CLIENT_OPERATORS?.sheetOwner : null;
export const CLIENT_COMPLEXITY = [{ value: 'ALTA', label: 'Alta' }, { value: 'MEDIA', label: 'Media' }, { value: 'BAJA', label: 'Baja' }];
// «Parrilla mensual» se mide contra un cupo de piezas; «Servicios» (web, mapas, Power BI, jornadas
// sueltas) no tiene cupo y se sigue por sus tareas.
export const SERVICE_TYPES = [{ value: 'PARRILLA', label: 'Parrilla mensual' }, { value: 'SERVICIOS', label: 'Servicios' }];
export const CONTRACT_STATUSES = [{ value: 'ACTIVO', label: 'Activo' }, { value: 'STAND_BY', label: 'Stand by' }, { value: 'TERMINADO', label: 'Terminado' }];
export const STORY_FREQUENCIES = [
  { value: 0, label: 'Sin historias' },
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: `${n} por semana` })),
  { value: 7, label: 'Todos los días' },
];

export const labelOf = (list, value) => list.find((option) => option.value === value)?.label || '';

export const OPERATION_LEVELS = ['red', 'yellow', 'green', 'gray'];
/**
 * El hueco mínimo que se avisa, pase lo que pase. **Lo que decide de verdad es el contrato**
 * (`maxGapBetweenPosts`): con cuatro piezas al mes, once días entre publicaciones es el ritmo
 * contratado, no un atraso (Rodny, 30 de octubre de 2026, viendo a Finas Asesores en amarillo por
 * cumplir: «la plataforma allí no está haciendo una lectura integrada»).
 */
export const MAX_DAYS_BETWEEN_POSTS = 3;
/** Un contrato que da para una pieza casi diaria no se mide igual: ahí dos el mismo día es lo normal. */
export const SAME_DAY_MIN_SPACING = 2;
export const CONTRACT_WARNING_DAYS = 30;
export const NO_PLAN_RED_FROM_DAY = 5;

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** «2026-10-20» → «20 oct». Se lee el texto, nunca un Date: el día no se corre con la zona horaria. */
export function shortDate(dateKey, { year = false } = {}) {
  const [yyyy, month, day] = String(dateKey || '').split('-').map(Number);
  if (!month || !day) return '';
  return `${day} ${MONTHS[month - 1]}${year ? ` ${yyyy}` : ''}`;
}

export function daysBetween(fromKey, toKey) {
  const toUtc = (key) => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((toUtc(toKey) - toUtc(fromKey)) / 86_400_000);
}

export function contractQuota(contract) {
  return (contract?.deliverables || []).reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);
}

export const isMeasured = (client) => client.contract?.serviceType === 'PARRILLA' && contractQuota(client.contract) > 0;

/**
 * El avance del mes en porcentaje entero (reunión de Rodny con su jefe, 10 de noviembre de 2026:
 * «tiene cuatro acciones, si tiene una acción un 25 %»). Cada pieza contratada vale cuatro pasos de
 * 25 %: redactada, diseñada, aprobada y programada (publicada también cuenta como el cuarto paso).
 * Una pieza que todavía no existe vale 0. Mide producción, no publicación: el día 15 la parrilla
 * vigente ya debería ir al 100 % aunque sus piezas salgan a lo largo del mes. Se tope en 100: crear
 * más piezas de las contratadas no es más avance. Sin cupo no hay porcentaje.
 */
export const PROGRESS_STEPS = ['redactada', 'disenada', 'aprobada', 'programada'];
export const progressPercent = (cycle) => {
  const quota = Number(cycle?.quota) || 0;
  if (quota <= 0) return null;
  const reached = cycle?.reached || {};
  const steps = PROGRESS_STEPS.reduce((sum, key) => sum + Math.min(quota, Number(reached[key]) || 0), 0);
  return Math.min(100, Math.round((steps / (PROGRESS_STEPS.length * quota)) * 100));
};

/** El ciclo que sigue al que se le pasa, con el mismo corte. */
export function nextCycle({ year, month }, cutDay = 1) {
  return month === 12 ? cycleOf(year + 1, 1, cutDay) : cycleOf(year, month + 1, cutDay);
}

/**
 * Cada cuántos días toca una pieza según el contrato: los días del ciclo entre las piezas contratadas.
 * Con 4 piezas en 31 días, una cada 7,75; con 20, una cada día y medio. `null` si no hay contra qué medir.
 */
export function expectedSpacing(cycle) {
  const quota = Number(cycle?.quota) || 0;
  const length = Number(cycle?.length) || 0;
  return quota > 0 && length > 0 ? length / quota : null;
}

/** A partir de cuántos días un hueco entre publicaciones sí es un hueco: el doble del ritmo contratado. */
export function maxGapBetweenPosts(cycle) {
  const spacing = expectedSpacing(cycle);
  return spacing ? Math.max(MAX_DAYS_BETWEEN_POSTS, Math.round(spacing * 2)) : MAX_DAYS_BETWEEN_POSTS;
}

/** Cuántas piezas deberían ir publicadas a esta altura del ciclo, repartidas de forma pareja. */
export function expectedPublished(cycle) {
  if (!cycle?.quota || !cycle.length) return 0;
  return Math.floor((cycle.quota * Math.min(cycle.day, cycle.length)) / cycle.length);
}

function pieces(n) { return n === 1 ? '1 pieza' : `${n} piezas`; }

// La causa y su destino son datos: la pantalla no necesita interpretar la frase para abrir el recurso correcto.
function reason(code, category, level, text, type, cycle) {
  const action = { type };
  if (Number.isInteger(cycle?.year) && cycle.year > 0) action.year = cycle.year;
  if (Number.isInteger(cycle?.month) && cycle.month >= 1 && cycle.month <= 12) action.month = cycle.month;
  return { level, text, code, category, action };
}

function taskReasons(client) {
  const overdue = (client.openTasks || []).filter((task) => task.overdue).length;
  if (!overdue) return [];
  return [reason('TASKS_OVERDUE', 'operation', 'yellow', overdue === 1 ? '1 tarea vencida en Gestión.' : `${overdue} tareas vencidas en Gestión.`, 'tasks')];
}

// Jornadas de producción sin evidencia (10 de noviembre de 2026): estar en el calendario no basta, la jornada
// cuenta cuando alguien sube el enlace del Drive. `client.production` lo arma el servicio con las del ciclo.
function productionReasons(client) {
  const missing = client.production?.missingEvidence || [];
  if (!missing.length) return [];
  const text = missing.length === 1
    ? `La jornada del ${shortDate(missing[0].date)} no tiene evidencia.`
    : `${missing.length} jornadas de producción sin evidencia.`;
  return [reason('PRODUCTION_EVIDENCE', 'operation', 'yellow', text, 'production')];
}

function finish(reasons) {
  const level = reasons.some((r) => r.level === 'red') ? 'red' : reasons.length ? 'yellow' : 'green';
  reasons.sort((a, b) => OPERATION_LEVELS.indexOf(a.level) - OPERATION_LEVELS.indexOf(b.level));
  return { level, reasons };
}

/**
 * El semáforo de un cliente. Devuelve el color y, sobre todo, los motivos en una frase cada uno:
 * un rojo sin motivo no le sirve a nadie.
 */
export function evaluateClientOperation(client, { today }) {
  const { contract } = client;
  // Trabajo en curso sin propuesta aprobada (29 de octubre de 2026): un motivo propio, nunca un gris callado.
  const unbacked = unbackedWork({ contract, work: client.work, authorization: client.workAuthorization }, today);
  const unbackedReason = unbacked && reason('UNBACKED_WORK', 'contract', unbacked.authorized ? 'gray' : 'yellow', unbacked.text, 'profile');
  if (!contract) {
    if (unbackedReason) return { level: unbackedReason.level, reasons: [unbackedReason] };
    return { level: 'gray', reasons: [reason('NO_CONTRACT', 'contract', 'gray', 'Sin contrato cargado: no hay contra qué medir el avance.', 'profile')] };
  }
  if (contract.status === 'STAND_BY') {
    return { level: 'gray', reasons: [reason('PAUSED', 'status', 'gray', contract.standBySince ? `En stand by desde el ${shortDate(contract.standBySince)}.` : 'En stand by.', 'profile')] };
  }
  if (contract.status === 'TERMINADO') {
    if (unbackedReason) return { level: unbackedReason.level, reasons: [unbackedReason] };
    return { level: 'gray', reasons: [reason('TERMINATED', 'status', 'gray', 'Contrato terminado.', 'profile')] };
  }

  const reasons = [];
  if (unbacked && !unbacked.authorized) reasons.push(unbackedReason);
  if (contract.endDate && contract.renewalDecision !== 'NO_RENOVAR') {
    const left = daysBetween(today, contract.endDate);
    // Vencido y con trabajo lo dice el motivo de arriba; con autorización vigente, no se insiste.
    if (left < 0 && !unbacked) reasons.push(reason('CONTRACT_EXPIRED', 'contract', 'yellow', `El contrato venció el ${shortDate(contract.endDate)}: renovarlo o cerrarlo.`, 'profile'));
    else if (left >= 0 && left <= CONTRACT_WARNING_DAYS) reasons.push(reason('CONTRACT_EXPIRING', 'contract', 'yellow', `El contrato vence el ${shortDate(contract.endDate)}.`, 'profile'));
  }

  // Servicios: sin cupo de piezas, lo que dice si va bien son sus tareas.
  if (!isMeasured(client)) {
    reasons.push(...taskReasons(client), ...productionReasons(client));
    if (!(client.openTasks || []).length && !reasons.length) return { level: 'gray', reasons: [reason('NO_SERVICE_TASKS', 'status', 'gray', 'Servicios sin trabajo abierto en Gestión.', 'tasks')] };
    return finish(reasons);
  }

  const { previous, current } = client.cycles || {};
  if (previous && previous.reached.publicada < previous.quota) {
    const missing = previous.quota - previous.reached.publicada;
    reasons.push(reason('PREVIOUS_SHORTFALL', 'operation', 'red', `${previous.label}: ${previous.reached.publicada} de ${previous.quota} publicadas; faltan ${pieces(missing)}.`, 'previous_plan', previous));
  }
  if (previous && (previous.monthlyReport ?? contract.monthlyReport) && !previous.report?.deliveredAt) {
    // Con los estados del informe (29 de octubre de 2026) se dice en qué va, si ya empezó.
    const stage = { EN_ELABORACION: 'va en elaboración', EN_REVISION: 'va en revisión' }[previous.report?.status];
    reasons.push(reason('REPORT_PENDING', 'operation', 'yellow', `Falta enviar el informe de ${previous.label.toLowerCase()}${stage ? `: ${stage}` : ''}.`, 'report', previous));
  }

  if (current) {
    if (!current.created) {
      reasons.push(reason('NO_PLAN', 'operation', current.day >= NO_PLAN_RED_FROM_DAY ? 'red' : 'yellow', `${current.label} todavía no tiene parrilla.`, 'current_plan', current));
    } else if (current.created < current.quota) {
      reasons.push(reason('MISSING_PIECES', 'planning', 'yellow', `${current.label}: ${current.created} de ${current.quota} piezas creadas, faltan ${current.quota - current.created}.`, 'current_plan', current));
    }
    if (current.overdueItems > 0) {
      reasons.push(reason('CURRENT_OVERDUE', 'operation', 'red', `${pieces(current.overdueItems)} con fecha pasada y sin publicar.`, 'current_plan', current));
    }
    const expected = expectedPublished(current);
    if (current.created && expected - current.reached.publicada >= 2 && !current.overdueItems) {
      reasons.push(reason('PUBLISHING_BEHIND', 'operation', 'red', `Van ${current.reached.publicada} publicadas; a esta fecha deberían ir ${expected}.`, 'current_plan', current));
    }
    // Se revisa la distribución de fechas de la parrilla, no el historial real de publicación.
    if (current.longestGap) {
      reasons.push(reason('PLANNED_GAP', 'planning', 'yellow', `${current.longestGap.days} días entre fechas de la parrilla (del ${shortDate(current.longestGap.from)} al ${shortDate(current.longestGap.to)}).`, 'current_plan', current));
    }
    for (const day of current.sameDay || []) {
      reasons.push(reason('PLANNED_SAME_DAY', 'planning', 'yellow', `${day.count} piezas con la misma fecha en la parrilla: ${shortDate(day.date)}.`, 'current_plan', current));
    }
  }

  reasons.push(...taskReasons(client), ...productionReasons(client));
  return finish(reasons);
}

/** Del ciclo a segmentos de una sola barra: cada pieza se pinta en la etapa más avanzada que alcanzó. */
export function cycleSegments(cycle) {
  if (!cycle) return [];
  const r = cycle.reached;
  const segments = [];
  let above = 0;
  for (const key of ['publicada', 'programada', 'aprobada', 'disenada', 'redactada']) {
    segments.push({ key, count: Math.max(0, (r[key] || 0) - above) });
    above = Math.max(above, r[key] || 0);
  }
  segments.push({ key: 'creada', count: Math.max(0, cycle.created - above) });
  segments.push({ key: 'faltante', count: Math.max(0, cycle.quota - Math.max(cycle.created, above)) });
  return segments;
}

/** «Clientes a cargo» del Excel, con números: por persona, cuántos clientes y cuántos van mal. */
export function teamLoad(evaluatedClients, roleKey = 'communityManager') {
  const byMember = new Map();
  for (const { client, evaluation } of evaluatedClients) {
    const member = client[roleKey];
    const key = member?.id || 'sin-asignar';
    if (!byMember.has(key)) byMember.set(key, { member: member || null, clients: [], red: 0, yellow: 0, quota: 0, published: 0, overdueTasks: 0 });
    const row = byMember.get(key);
    row.clients.push({ client, evaluation });
    if (evaluation.level === 'red') row.red += 1;
    if (evaluation.level === 'yellow') row.yellow += 1;
    if (isMeasured(client) && client.contract.status === 'ACTIVO' && client.cycles?.current) {
      row.quota += client.cycles.current.quota;
      row.published += client.cycles.current.reached.publicada;
    }
    row.overdueTasks += (client.openTasks || []).filter((t) => t.overdue).length;
  }
  return [...byMember.values()].sort((a, b) => b.red - a.red || b.clients.length - a.clients.length);
}

// Video y Reel conservan su identidad. «Sin clasificar» reserva el cupo cuyo formato falta definir;
// «Otro» sigue siendo una categoría elegida, nunca el sustituto automático de un dato desconocido.
export const CONTRACT_FORMATS = ['Reel', 'Video', 'Carrusel', 'Post', 'Otro', 'Sin clasificar'];
export const MONTH_NAMES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

const pad = (n) => String(n).padStart(2, '0');
const dateKey = (y, m, d) => { const date = new Date(Date.UTC(y, m - 1, d)); return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`; };
const clampCut = (cutDay) => Math.min(28, Math.max(1, Math.trunc(Number(cutDay) || 1)));

/**
 * La parrilla del mes `month` va del día de corte al día anterior del mes siguiente (mes calendario si el corte es 1).
 * Con otro corte el ciclo toca dos meses y se nombra así, «Octubre–noviembre» (Rodny, 10 de noviembre de 2026:
 * con solo «Noviembre» parecía que no se había hecho nada en noviembre cuando sí en octubre). `shortLabel` es la
 * forma corta para las celdas estrechas: «Oct» u «Oct–Nov».
 */
export function cycleOf(year, month, cutDay = 1) {
  const cut = clampCut(cutDay);
  const name = MONTH_NAMES[month - 1];
  const next = MONTH_NAMES[month % 12];
  const label = cut === 1 ? name : `${name}–${next.toLowerCase()}`;
  const shortLabel = cut === 1 ? name.slice(0, 3) : `${name.slice(0, 3)}–${next.slice(0, 3)}`;
  return { year, month, start: dateKey(year, month, cut), end: dateKey(year, month + 1, cut - 1), label, shortLabel };
}

/** Qué parrilla corre en un día (texto «YYYY-MM-DD», día de Bogotá). */
export function cycleForDate(todayKey, cutDay = 1) {
  const [y, m, d] = todayKey.split('-').map(Number);
  const cut = clampCut(cutDay);
  if (d >= cut) return cycleOf(y, m, cut);
  return m === 1 ? cycleOf(y - 1, 12, cut) : cycleOf(y, m - 1, cut);
}

export function previousCycle({ year, month }, cutDay = 1) {
  return month === 1 ? cycleOf(year - 1, 12, cutDay) : cycleOf(year, month - 1, cutDay);
}

const WRITTEN_STATUSES = new Set(['EN_REVISION', 'EN_PRODUCCION', 'REALIZADO', 'APROBADO', 'PROGRAMADO', 'PUBLICADO']);
const DESIGNED_STATUSES = new Set(['REALIZADO', 'APROBADO', 'PROGRAMADO', 'PUBLICADO']);
const hasText = (value) => typeof value === 'string' && value.trim().length > 0;

/**
 * Hasta qué etapa llegó una pieza (0 = nada, 1 redactada … 5 publicada). Sale de lo que la pieza tiene
 * —texto, archivo final, aprobación, programación en Meta— y nunca de un estado escrito a mano aparte.
 */
export function pieceStage(item) {
  const status = item.status;
  let stage = 0;
  if (hasText(item.copyText) || hasText(item.captionText) || WRITTEN_STATUSES.has(status)) stage = 1;
  if (item.hasFinalAsset || DESIGNED_STATUSES.has(status)) stage = 2;
  if (status === 'APROBADO' || status === 'PROGRAMADO' || status === 'PUBLICADO') stage = 3;
  // `PROGRAMADO` dice lo mismo que `hasActivePublication` desde el otro lado: la cola está armada.
  if (item.hasActivePublication || status === 'PROGRAMADO' || status === 'PUBLICADO') stage = Math.max(stage, 4);
  if (status === 'PUBLICADO') stage = 5;
  return stage;
}

/**
 * Si una pieza se puede marcar «Ya se publicó»: desde el mismo día de su publicación, no solo cuando ya pasó (Rodny,
 * 29 de octubre de 2026). Lo que Meta tiene programado para hoy no: marcarlo cancelaría una publicación que todavía va
 * a salir. Las piezas de la hoja de MIO se marcan en la hoja.
 */
export function canMarkPublished(piece, today) {
  if (!piece?.date || piece.external || piece.status === 'PUBLICADO') return false;
  if (piece.date > today) return false;
  return !(piece.date === today && piece.status === 'PROGRAMADO');
}

const STAGE_KEYS = ['redactada', 'disenada', 'aprobada', 'programada', 'publicada'];

/** Resume las piezas de una parrilla contra lo contratado. `items` llevan `date` como «YYYY-MM-DD». */
export function summarizeCycle(cycle, items, { quota, today }) {
  const sorted = [...items].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const stages = sorted.map(pieceStage);
  const reached = Object.fromEntries(STAGE_KEYS.map((key, index) => [key, stages.filter((s) => s >= index + 1).length]));
  const overdueItems = sorted.filter((item) => item.date && item.date < today && item.status !== 'PUBLICADO').length;

  const length = daysBetween(cycle.start, cycle.end) + 1;
  // El ritmo sale del contrato, no de un número fijo: un cliente de cuatro piezas al mes publica cada
  // ocho días y eso es cumplir (Rodny, 30 de octubre de 2026).
  const maxGap = maxGapBetweenPosts({ quota, length });
  const spacing = expectedSpacing({ quota, length });

  const dates = [...new Set(sorted.map((item) => item.date).filter(Boolean))];
  let longestGap = null;
  for (let i = 1; i < dates.length; i += 1) {
    const days = daysBetween(dates[i - 1], dates[i]);
    if (days > maxGap && (!longestGap || days > longestGap.days)) longestGap = { days, from: dates[i - 1], to: dates[i] };
  }
  const perDay = new Map();
  for (const item of sorted) if (item.date) perDay.set(item.date, (perDay.get(item.date) || 0) + 1);
  // Con un contrato que da para una pieza casi diaria, dos el mismo día no dice nada.
  const sameDay = spacing !== null && spacing < SAME_DAY_MIN_SPACING
    ? []
    : [...perDay].filter(([, count]) => count > 1).map(([date, count]) => ({ date, count }));

  const day = Math.min(length, Math.max(0, daysBetween(cycle.start, today) + 1));
  return {
    ...cycle, quota, created: sorted.length, reached, overdueItems, longestGap, sameDay, day, length, maxGap,
    pieces: sorted.map((item) => ({ id: item.id, date: item.date, format: item.format, title: item.title, status: item.status, planId: item.planId, markedByHand: Boolean(item.markedByHand) })),
  };
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDateKey = (value) => DATE_RE.test(value) && dateKey(...value.split('-').map(Number)) === value;
const optionalText = (value, max) => { const text = String(value ?? '').trim(); return text ? text.slice(0, max) : null; };
const optionalId = (value) => { const id = String(value ?? '').trim(); return id || null; };
const intIn = (value, min, max) => { const n = Number(value); return Number.isInteger(n) && n >= min && n <= max ? n : null; };

/**
 * La ficha operativa y el contrato, validados una sola vez para la pantalla y el servidor. Devuelve
 * `{ valid, value, errors }`; los errores van por campo y en español para mostrarlos junto a cada uno.
 */
export function normalizeOperationProfile(input = {}) {
  const errors = {};
  const value = {
    description: optionalText(input.description, 2000),
    instagramUrl: optionalText(input.instagramUrl, 300),
    agency: input.agency ? String(input.agency) : null,
    complexity: input.complexity ? String(input.complexity) : null,
    projectManagerId: optionalId(input.projectManagerId),
    communityManagerId: optionalId(input.communityManagerId),
    externalPlanUrl: optionalText(input.externalPlanUrl, 500),
    contract: null,
  };
  if (value.instagramUrl && !/^https?:\/\/\S+$/i.test(value.instagramUrl)) errors.instagramUrl = 'Escribe un enlace que empiece por https://.';
  // La parrilla de MIO en una hoja de Google (29 de octubre de 2026): solo se aceptan hojas de Google.
  if (value.externalPlanUrl && !sheetIdFromUrl(value.externalPlanUrl)) errors.externalPlanUrl = 'Pega el enlace de la hoja de Google (docs.google.com/spreadsheets/…).';
  if (value.agency && !CLIENT_AGENCIES.some((o) => o.value === value.agency)) errors.agency = CLIENT_AGENCIES.length ? `Elige ${CLIENT_AGENCIES.map(option => option.label).join(' o ')}.` : 'La agencia ya está asignada.';
  if (value.complexity && !CLIENT_COMPLEXITY.some((o) => o.value === value.complexity)) errors.complexity = 'Elige alta, media o baja.';

  const raw = input.contract;
  if (raw) {
    const serviceType = String(raw.serviceType || 'PARRILLA');
    const status = String(raw.status || 'ACTIVO');
    const contract = {
      serviceType, status,
      startDate: String(raw.startDate || ''),
      endDate: raw.endDate ? String(raw.endDate) : null,
      standBySince: raw.standBySince ? String(raw.standBySince) : null,
      cutDay: intIn(raw.cutDay ?? 1, 1, 28),
      deliverables: [],
      storiesPerWeek: Number(raw.storiesPerWeek) || 0,
      productionDays: intIn(raw.productionDays ?? 0, 0, 31),
      monthlyReport: raw.monthlyReport === true,
      notes: optionalText(raw.notes, 2000),
    };
    if (!SERVICE_TYPES.some((o) => o.value === serviceType)) errors['contract.serviceType'] = 'Elige parrilla mensual o servicios.';
    if (!CONTRACT_STATUSES.some((o) => o.value === status)) errors['contract.status'] = 'Elige activo, stand by o terminado.';
    if (!isDateKey(contract.startDate)) errors['contract.startDate'] = 'Falta la fecha de inicio.';
    if (contract.endDate && !isDateKey(contract.endDate)) errors['contract.endDate'] = 'La fecha de fin no es válida.';
    else if (contract.endDate && isDateKey(contract.startDate) && contract.endDate < contract.startDate) errors['contract.endDate'] = 'El fin no puede ser antes del inicio.';
    if (contract.standBySince && !isDateKey(contract.standBySince)) errors['contract.standBySince'] = 'La fecha de stand by no es válida.';
    if (contract.cutDay === null) errors['contract.cutDay'] = 'El día de corte va del 1 al 28.';
    if (contract.productionDays === null) errors['contract.productionDays'] = 'Las jornadas van de 0 a 31.';
    if (!STORY_FREQUENCIES.some((o) => o.value === contract.storiesPerWeek)) errors['contract.storiesPerWeek'] = 'Elige una frecuencia de historias.';
    if (serviceType === 'PARRILLA') {
      const rows = Array.isArray(raw.deliverables) ? raw.deliverables : [];
      const seen = new Set();
      for (const row of rows) {
        const format = String(row?.format || '');
        const quantity = intIn(row?.quantity, 0, 99);
        if (!CONTRACT_FORMATS.includes(format) || quantity === null || seen.has(format)) { errors['contract.deliverables'] = 'Cada formato va una sola vez, con una cantidad de 0 a 99.'; break; }
        seen.add(format);
        if (quantity > 0) contract.deliverables.push({ format, quantity });
      }
    }
    if (contract.status !== 'STAND_BY') contract.standBySince = null;
    // Los formularios anteriores no conocen este campo: omitirlo conserva lo guardado.
    // Renovar no hereda este alcance ni lo deduce de las notas del contrato anterior.
    if (Object.hasOwn(raw, 'scopeDetails')) {
      const scope = normalizeContractScope(raw.scopeDetails);
      Object.assign(errors, scope.errors);
      contract.scopeDetails = scope.value;
    }
    value.contract = contract;
  }
  return { valid: Object.keys(errors).length === 0, value, errors };
}
