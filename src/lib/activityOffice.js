// Oficina virtual de Actividad (Rodny, 5 de diciembre de 2026: «algo como lo que hace gather… el horario de Brain
// Studio es de 8am a 5pm… cambiar "cafecito time" por fuera de oficina… si alguien está trabajando fuera de horario…
// puede crearse como una oficina donde se vea»). Aquí vive lo que no depende de la pantalla ni de la base: si la
// oficina está abierta, en qué sala está cada persona y qué puesto ocupa. El horario es el mismo que usa Bria para
// las horas fuera de horario (`workSchedule.js`): días hábiles de Colombia, de 8:00 a 17:00 salvo `BRIA_WORK_SCHEDULE`.

import { agencyOffsetDateTime, addCivilDays } from './agencyCalendar.js';
import { isBusinessDay } from './colombiaBusinessDays.js';
import { DEFAULT_WORK_SCHEDULE } from './workSchedule.js';

/** Desde y hasta qué hora el dibujo de la oficina es de noche. */
const NIGHT_FROM_MINUTES = 18 * 60;
const NIGHT_UNTIL_MINUTES = 6 * 60;

export const OFFICE_PLACES = Object.freeze(['central', 'juntas', 'foco', 'produccion', 'permiso', 'fuera']);

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/** «8:00 a. m.», «5:30 p. m.». */
export function officeClock(minutes) {
  const hour = Math.floor(minutes / 60), minute = minutes % 60;
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'a. m.' : 'p. m.'}`;
}

/** Estado de la oficina en un instante: abierta o cerrada, de día o de noche, y cuándo cambia. */
export function officeState({ now = new Date(), schedule = DEFAULT_WORK_SCHEDULE, zone } = {}) {
  const stamp = agencyOffsetDateTime(now, zone);
  const day = stamp.slice(0, 10);
  const minutes = Number(stamp.slice(11, 13)) * 60 + Number(stamp.slice(14, 16));
  const business = isBusinessDay(day);
  const open = business && minutes >= schedule.startMinutes && minutes < schedule.endMinutes;
  let nextDay = business && minutes < schedule.startMinutes ? day : addCivilDays(day, 1);
  while (!isBusinessDay(nextDay)) nextDay = addCivilDays(nextDay, 1);
  return {
    open,
    night: minutes >= NIGHT_FROM_MINUTES || minutes < NIGHT_UNTIL_MINUTES,
    day,
    minutes,
    schedule: { startMinutes: schedule.startMinutes, endMinutes: schedule.endMinutes },
    opensOn: open ? null : nextDay,
  };
}

/** «Abierta · cierra a las 5:00 p. m.» o «Cerrada · abre el lunes a las 8:00 a. m.». */
export function officeHoursLabel(office) {
  if (office.open) return `Abierta · cierra a las ${officeClock(office.schedule.endMinutes)}`;
  const opens = officeClock(office.schedule.startMinutes);
  if (office.opensOn === office.day) return `Cerrada · abre hoy a las ${opens}`;
  if (office.opensOn === addCivilDays(office.day, 1)) return `Cerrada · abre mañana a las ${opens}`;
  return `Cerrada · abre el ${WEEKDAYS[new Date(`${office.opensOn}T00:00:00Z`).getUTCDay()]} a las ${opens}`;
}

/**
 * La sala de una persona. Lo que está en el calendario manda dentro y fuera del horario (reunión, permiso,
 * producción). Con la oficina abierta, un descanso la saca de la oficina y el resto trabaja en su puesto o en foco.
 * Con la oficina cerrada solo se queda quien tiene un cronómetro corriendo (`working`); los demás están fuera.
 */
export function activityPlace({ status, onBreak = false, working = false } = {}, office) {
  if (status === 'REUNION') return 'juntas';
  if (status === 'AUSENTE') return 'permiso';
  if (status === 'PRODUCCION') return 'produccion';
  if (!office?.open) return working ? 'central' : 'fuera';
  if (onBreak) return 'fuera';
  return status === 'ENFOCADO' ? 'foco' : 'central';
}

/** Lo que se dice de alguien en su tarjeta y en la lista. */
export function activityPresence(member, office) {
  if (member.place === 'juntas') return 'En reunión';
  if (member.place === 'permiso') return 'De permiso';
  if (member.place === 'produccion') return 'En producción';
  if (member.place === 'fuera') return office?.open ? 'En descanso' : 'Fuera de oficina';
  if (!office?.open) return 'Trabajando fuera de horario';
  if (member.place === 'foco') return 'En foco';
  return member.status === 'OCUPADO' ? 'Trabajando' : 'Disponible';
}

/** Nombre de cada sala según la hora: la oficina central es la oficina nocturna cuando alguien se queda. */
export function officeRoomName(place, office) {
  if (place === 'central') {
    if (office?.open) return 'Oficina central';
    return office?.night ? 'Oficina nocturna' : 'Oficina fuera de horario';
  }
  return { juntas: 'Sala de juntas', foco: 'Zona de foco', produccion: 'Producción', permiso: 'De permiso', fuera: 'Fuera de oficina' }[place] || place;
}

const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'es') || String(a.id).localeCompare(String(b.id));

/**
 * Reparte a las personas en los puestos de cada sala. En la oficina central cada quien conserva su escritorio
 * (el orden alfabético de todo el equipo), para que nadie cambie de sitio cuando otra persona entra o sale.
 * Quien no cabe queda en `extra` y la sala lo cuenta aparte.
 */
export function seatOffice(members = [], seatsByPlace = {}) {
  const team = [...members].sort(byName);
  const rooms = Object.fromEntries(OFFICE_PLACES.map(place => [place, { seated: [], extra: [] }]));
  const deskOf = new Map(team.map((member, index) => [member.id, index]));
  for (const place of OFFICE_PLACES) {
    const seats = seatsByPlace[place] || [];
    const here = team.filter(member => member.place === place);
    const taken = new Set();
    for (const member of here) {
      let index = place === 'central' ? deskOf.get(member.id) : taken.size;
      if (index >= seats.length || taken.has(index)) index = seats.findIndex((_, seat) => !taken.has(seat));
      if (index < 0 || index >= seats.length) { rooms[place].extra.push(member); continue; }
      taken.add(index);
      rooms[place].seated.push({ member, seat: seats[index], index });
    }
  }
  return rooms;
}
