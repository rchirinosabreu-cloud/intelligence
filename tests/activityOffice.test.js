import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { activityPlace, activityPresence, officeHoursLabel, officeRoomName, officeState, seatOffice } from '../src/lib/activityOffice.js';
import { calculateMemberStatus, getTeamActivityStatus } from '../src/services/activityStatusService.js';

// Bogotá va cinco horas detrás de UTC. El 4 de diciembre de 2026 es viernes y el 8 es festivo en Colombia.
const at = (iso) => new Date(iso);

test('la oficina abre los días hábiles de 8:00 a 17:00 y dice cuándo cambia', () => {
  const morning = officeState({ now: at('2026-12-04T15:00:00Z') });
  assert.equal(morning.open, true);
  assert.equal(morning.night, false);
  assert.equal(officeHoursLabel(morning), 'Abierta · cierra a las 5:00 p. m.');

  const early = officeState({ now: at('2026-12-04T12:30:00Z') });
  assert.equal(early.open, false);
  assert.equal(officeHoursLabel(early), 'Cerrada · abre hoy a las 8:00 a. m.');

  const closing = officeState({ now: at('2026-12-04T22:00:00Z') });
  assert.equal(closing.open, false, 'a las 5:00 p. m. en punto ya cerró');
  assert.equal(closing.night, false, 'a las 5 todavía hay luz');

  const fridayNight = officeState({ now: at('2026-12-05T01:30:00Z') });
  assert.equal(fridayNight.night, true);
  assert.equal(officeHoursLabel(fridayNight), 'Cerrada · abre el lunes a las 8:00 a. m.');

  const saturday = officeState({ now: at('2026-12-05T19:00:00Z') });
  assert.equal(saturday.open, false);
  assert.equal(saturday.night, false);

  const beforeHoliday = officeState({ now: at('2026-12-08T01:00:00Z') });
  assert.equal(officeHoursLabel(beforeHoliday), 'Cerrada · abre el miércoles a las 8:00 a. m.', 'el martes 8 es festivo');

  const sunday = officeState({ now: at('2026-12-07T01:00:00Z') });
  assert.equal(officeHoursLabel(sunday), 'Cerrada · abre mañana a las 8:00 a. m.');

  const custom = officeState({ now: at('2026-12-04T12:45:00Z'), schedule: { startMinutes: 450, endMinutes: 1050 } });
  assert.equal(custom.open, true, 'respeta el horario configurado');
  assert.equal(officeHoursLabel(custom), 'Abierta · cierra a las 5:30 p. m.');
});

test('cada persona va a la sala que le corresponde dentro y fuera del horario', () => {
  const open = { open: true, night: false }, closed = { open: false, night: true };
  assert.equal(activityPlace({ status: 'LIBRE' }, open), 'central');
  assert.equal(activityPlace({ status: 'OCUPADO' }, open), 'central');
  assert.equal(activityPlace({ status: 'ENFOCADO' }, open), 'foco');
  assert.equal(activityPlace({ status: 'LIBRE', onBreak: true }, open), 'fuera', 'el descanso ya no es Cafecito Time: es fuera de oficina');
  for (const office of [open, closed]) {
    assert.equal(activityPlace({ status: 'REUNION' }, office), 'juntas');
    assert.equal(activityPlace({ status: 'AUSENTE' }, office), 'permiso');
    assert.equal(activityPlace({ status: 'PRODUCCION' }, office), 'produccion');
  }
  assert.equal(activityPlace({ status: 'OCUPADO' }, closed), 'fuera', 'una tarea en curso sin cronómetro no es trabajar de noche');
  assert.equal(activityPlace({ status: 'LIBRE' }, closed), 'fuera');
  assert.equal(activityPlace({ status: 'OCUPADO', working: true }, closed), 'central', 'quien trabaja fuera de horario se queda en la oficina');
  assert.equal(activityPlace({ status: 'ENFOCADO', working: true }, closed), 'central');
});

test('nombres de sala y de presencia', () => {
  assert.equal(officeRoomName('central', { open: true }), 'Oficina central');
  assert.equal(officeRoomName('central', { open: false, night: true }), 'Oficina nocturna');
  assert.equal(officeRoomName('central', { open: false, night: false }), 'Oficina fuera de horario');
  assert.equal(officeRoomName('fuera', { open: true }), 'Fuera de oficina');
  assert.equal(activityPresence({ place: 'central', status: 'OCUPADO' }, { open: false }), 'Trabajando fuera de horario');
  assert.equal(activityPresence({ place: 'fuera' }, { open: false }), 'Fuera de oficina');
  assert.equal(activityPresence({ place: 'fuera' }, { open: true }), 'En descanso');
  assert.equal(activityPresence({ place: 'central', status: 'LIBRE' }, { open: true }), 'Disponible');
});

test('cada quien conserva su escritorio y quien no cabe se cuenta aparte', () => {
  const seats = { central: [{ x: 1 }, { x: 2 }, { x: 3 }], fuera: [{ x: 9 }] };
  const team = [
    { id: 'c', name: 'Carla', place: 'central' }, { id: 'a', name: 'Ana', place: 'fuera' },
    { id: 'b', name: 'Beto', place: 'central' }, { id: 'd', name: 'Dani', place: 'fuera' },
  ];
  const rooms = seatOffice(team, seats);
  assert.deepEqual(rooms.central.seated.map(row => [row.member.id, row.index]), [['b', 1], ['c', 2]], 'el puesto de Ana queda libre');
  assert.deepEqual(rooms.fuera.seated.map(row => row.member.id), ['a']);
  assert.deepEqual(rooms.fuera.extra.map(member => member.id), ['d']);
  const later = seatOffice(team.map(member => ({ ...member, place: 'central' })), seats);
  assert.deepEqual(later.central.seated.map(row => [row.member.id, row.index]), [['a', 0], ['b', 1], ['c', 2]]);
  assert.deepEqual(later.central.extra.map(member => member.id), ['d']);
});

test('el estado del equipo trae la sala y distingue el cronómetro corriendo del reloj olvidado', async () => {
  const members = [
    { id: 'm1', name: 'Rodny Chirinos', role: 'Director', nativeTasks: [{ id: 't1', title: 'Propuesta', status: 'EN_CURSO' }], collaboratingTasks: [] },
    { id: 'm2', name: 'Melissa Ruiz', role: 'Diseño', nativeTasks: [{ id: 't2', title: 'Piezas', status: 'EN_CURSO' }], collaboratingTasks: [] },
    { id: 'm3', name: 'Sara Gómez', role: 'Community', nativeTasks: [], collaboratingTasks: [] },
  ];
  const now = at('2026-12-05T01:30:00Z'); // viernes 8:30 p. m.
  let sessionQuery;
  const db = {
    teamMember: { findMany: async () => members },
    taskWorkSession: { findMany: async (query) => {
      sessionQuery = query;
      return [{ workerId: 'm1', task: { assigneeId: 'm1' } }, { workerId: null, task: { assigneeId: 'm3' } }];
    } },
  };
  const result = await getTeamActivityStatus({ db, now, readEvents: async () => [] });
  assert.equal(sessionQuery.where.endedAt, null);
  assert.equal(sessionQuery.where.startedAt.gt.toISOString(), '2026-12-04T17:30:00.000Z', 'un reloj de ocho horas o más es un reloj olvidado');
  const byId = Object.fromEntries(result.map(row => [row.id, row]));
  assert.equal(byId.m1.place, 'central');
  assert.equal(byId.m1.working, true);
  assert.equal(byId.m1.pixelAvatarKey, 'rodny');
  assert.equal(byId.m2.place, 'fuera', 'tarea en curso sin cronómetro: fuera de oficina');
  assert.equal(byId.m3.place, 'central', 'la sesión sin trabajador es de la persona responsable');

  const daytime = await getTeamActivityStatus({ db, now: at('2026-12-04T15:00:00Z'), readEvents: async () => [] });
  assert.deepEqual(daytime.map(row => row.place), ['central', 'central', 'central']);
});

test('un descanso del calendario marca a la persona en descanso', () => {
  const now = at('2026-12-04T15:00:00Z');
  const event = { id: 'e', title: 'Almuerzo', type: 'BREAK', startAt: '2026-12-04T14:30:00Z', endAt: '2026-12-04T15:30:00Z', memberIds: ['m1'], recurrence: 'NONE' };
  const status = calculateMemberStatus({ id: 'm1', name: 'Ana', nativeTasks: [], collaboratingTasks: [] }, [event], now);
  assert.equal(status.onBreak, true);
  assert.equal(calculateMemberStatus({ id: 'm2', name: 'Beto', nativeTasks: [], collaboratingTasks: [] }, [event], now).onBreak, false);
});

test('el mapa ya no tiene Cafecito Time y los puestos coinciden con el dibujo', () => {
  const map = readFileSync(new URL('../src/components/modules/Activity/ActivityMap.jsx', import.meta.url), 'utf8');
  const service = readFileSync(new URL('../src/services/activityStatusService.js', import.meta.url), 'utf8');
  assert.doesNotMatch(map + service, /cafecito/i);
  const seats = JSON.parse(readFileSync(new URL('../src/assets/activity-office/puestos.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(seats).sort(), ['central', 'foco', 'fuera', 'juntas', 'permiso', 'produccion']);
  assert.ok(seats.central.seats.length >= 15, 'un escritorio para cada persona del equipo');
  for (const [name, room] of Object.entries(seats)) {
    for (const seat of room.seats) assert.ok(seat.x > 0 && seat.x < room.width && seat.y > 0 && seat.y <= room.height, `${name}: puesto dentro de la sala`);
  }
});
