// Horas trabajadas dentro y fuera del horario (2 de diciembre de 2026, Rodny). Bria contestó «40 h 8 min fuera del
// horario configurado» de Melissa sumando totales por día: la plataforma no tenía horario ni ninguna consulta que
// comparara las sesiones del cronómetro con él, y después se retractó. Aquí cada sesión se reparte por la hora real
// en que ocurrió (hora de Bogotá): dentro del horario de la agencia en día hábil, o fuera (antes, después, fin de
// semana o festivo de Colombia). El tiempo declarado al cerrar no tiene hora real y va aparte.

import { bogotaDate, isBusinessDay } from './colombiaBusinessDays.js';
import { RHYTHM_LIMITS } from './teamRhythm.js';

const H = 3600000;
const BOGOTA_OFFSET = 5 * H;

/** Lunes a viernes de 8:00 a 17:00, salvo lo que diga `BRIA_WORK_SCHEDULE` («8:00-17:00» o «7:30-17:30»). */
export const DEFAULT_WORK_SCHEDULE = Object.freeze({ startMinutes: 8 * 60, endMinutes: 17 * 60 });

export const parseWorkSchedule = (value) => {
  const match = String(value || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*-\s*(\d{1,2})(?::(\d{2}))?$/);
  if (!match) return DEFAULT_WORK_SCHEDULE;
  const startMinutes = Number(match[1]) * 60 + Number(match[2] || 0), endMinutes = Number(match[3]) * 60 + Number(match[4] || 0);
  return startMinutes < endMinutes && endMinutes <= 24 * 60 ? { startMinutes, endMinutes } : DEFAULT_WORK_SCHEDULE;
};

const clock = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
export const describeSchedule = (schedule = DEFAULT_WORK_SCHEDULE) => `lunes a viernes hábiles de ${clock(schedule.startMinutes)} a ${clock(schedule.endMinutes)}, hora de Bogotá`;

/** Medianoche de Bogotá del día `day` (AAAA-MM-DD), en milisegundos. */
const bogotaMidnight = (day) => new Date(`${day}T00:00:00Z`).getTime() + BOGOTA_OFFSET;

/** Los tramos [inicio, fin) del horario laboral del día, o ninguno si no es hábil. */
const workWindow = (day, schedule) => isBusinessDay(day) ? [bogotaMidnight(day) + schedule.startMinutes * 60000, bogotaMidnight(day) + schedule.endMinutes * 60000] : null;

/**
 * Reparte las sesiones de una persona por mes calendario (Bogotá) y por dentro o fuera del horario. Una sesión
 * solapada o un reloj olvidado (8 h o más sin corrección) no se cuenta, como en Ritmo. Una sesión corregida por un
 * administrador conserva su hora real y se escala a la duración corregida.
 */
export function hoursBySchedule({ sessions = [], from, to, schedule = DEFAULT_WORK_SCHEDULE }) {
  const lower = new Date(from).getTime(), upper = new Date(to).getTime();
  const months = new Map(), tasks = new Map(), days = new Map();
  let excluded = 0, first = null;
  const month = (key) => {
    if (!months.has(key)) months.set(key, { mes: key, cronometradoMs: 0, dentroMs: 0, fueraMs: 0, fueraDiaHabilMs: 0, fueraNoHabilMs: 0, declaradoMs: 0 });
    return months.get(key);
  };
  for (const session of sessions) {
    const start = new Date(session.startedAt).getTime(), end = session.endedAt ? new Date(session.endedAt).getTime() : NaN;
    const span = end - start, duration = Number(session.durationMs ?? span);
    if (session.closeReason === 'DECLARED') {
      const at = Number.isFinite(end) ? end : start;
      if (!(at >= lower && at < upper)) continue;
      month(bogotaDate(new Date(at)).slice(0, 7)).declaradoMs += Math.max(0, duration || 0);
      continue;
    }
    if (session.isOverlapping || !Number.isFinite(span) || span <= 0 || !Number.isFinite(duration) || duration < 0
      || (!session.correctedAt && duration >= RHYTHM_LIMITS.forgottenSessionMs)) { excluded++; continue; }
    const scale = duration / span;
    let cursor = Math.max(start, lower);
    const stop = Math.min(end, upper);
    while (cursor < stop) {
      const day = bogotaDate(new Date(cursor)), next = Math.min(stop, bogotaMidnight(day) + 24 * H);
      const window = workWindow(day, schedule);
      const inside = window ? Math.max(0, Math.min(next, window[1]) - Math.max(cursor, window[0])) : 0;
      const total = (next - cursor) * scale, within = inside * scale, outside = total - within;
      const row = month(day.slice(0, 7));
      row.cronometradoMs += total; row.dentroMs += within; row.fueraMs += outside;
      row[window ? 'fueraDiaHabilMs' : 'fueraNoHabilMs'] += outside;
      if (outside > 0) {
        const key = `${day.slice(0, 7)}|${session.taskId}`;
        const task = tasks.get(key) || { mes: day.slice(0, 7), tarea: session.task?.title || 'Tarea sin título', cliente: session.task?.client?.name || null, fueraMs: 0 };
        task.fueraMs += outside; tasks.set(key, task);
        const dayRow = days.get(day) || { fecha: day, habil: Boolean(window), fueraMs: 0 };
        dayRow.fueraMs += outside; days.set(day, dayRow);
      }
      first = first && first < day ? first : day;
      cursor = next;
    }
  }
  return {
    meses: [...months.values()].sort((a, b) => a.mes.localeCompare(b.mes)),
    tareasFuera: [...tasks.values()].sort((a, b) => b.fueraMs - a.fueraMs),
    diasFuera: [...days.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)),
    sesionesExcluidas: excluded,
    primerDia: first
  };
}
