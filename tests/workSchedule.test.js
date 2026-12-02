import test from 'node:test';
import assert from 'node:assert/strict';
import { hoursBySchedule, parseWorkSchedule, describeSchedule, DEFAULT_WORK_SCHEDULE } from '../src/lib/workSchedule.js';
import { briaAssistantTools } from '../src/services/briaAssistantTools.js';
import { searchTasks } from '../src/services/taskSearch.js';

// 2 de diciembre de 2026, Rodny: Bria inventó «40 h 8 min fuera del horario configurado» de Melissa con totales por
// día. Las horas fuera de horario salen de la hora real de cada sesión, contra el horario de la agencia.

const H = 3600000;
const at = (local) => new Date(`${local}-05:00`); // hora de Bogotá
const session = (start, end, extra = {}) => ({ taskId: extra.taskId || 't1', startedAt: at(start), endedAt: at(end), durationMs: at(end) - at(start), task: { title: extra.title || 'Catálogo 2027', client: { name: 'Calzado Andino' } }, ...extra });

test('reparte cada sesión por su hora real: dentro del horario, después de las 5, fin de semana y festivo', () => {
  const out = hoursBySchedule({ from: at('2026-11-01T00:00:00'), to: at('2026-12-01T00:00:00'), sessions: [
    session('2026-11-18T16:00:00', '2026-11-18T19:30:00'),                       // miércoles: 1 h dentro, 2,5 h fuera
    session('2026-11-21T10:00:00', '2026-11-21T12:00:00', { taskId: 't2', title: 'Logo Bria' }), // sábado: 2 h fuera
    session('2026-11-16T09:00:00', '2026-11-16T10:00:00', { taskId: 't3', title: 'Multik' }),    // lunes 16: festivo en Colombia
    session('2026-11-19T07:00:00', '2026-11-19T09:00:00'),                       // jueves: 1 h antes, 1 h dentro
    { ...session('2026-11-20T09:00:00', '2026-11-20T10:00:00'), closeReason: 'DECLARED' },
    { ...session('2026-11-24T09:00:00', '2026-11-24T10:00:00'), isOverlapping: true },
    session('2026-11-25T08:00:00', '2026-11-25T17:30:00')                        // reloj olvidado (más de 8 h): no cuenta
  ] });
  const [nov] = out.meses;
  assert.equal(nov.mes, '2026-11');
  assert.equal(nov.cronometradoMs, 8.5 * H);
  assert.equal(nov.dentroMs, 2 * H);
  assert.equal(nov.fueraMs, 6.5 * H);
  assert.equal(nov.fueraNoHabilMs, 3 * H, 'sábado y festivo');
  assert.equal(nov.fueraDiaHabilMs, 3.5 * H);
  assert.equal(nov.declaradoMs, 1 * H, 'el declarado va aparte, sin hora real');
  assert.equal(out.sesionesExcluidas, 2);
  assert.deepEqual(out.tareasFuera.map(t => [t.tarea, t.fueraMs / H]), [['Catálogo 2027', 3.5], ['Logo Bria', 2], ['Multik', 1]]);
});

test('una sesión que cruza la medianoche y el cambio de mes se parte por día y por mes', () => {
  const out = hoursBySchedule({ from: at('2026-10-01T00:00:00'), to: at('2026-12-01T00:00:00'), sessions: [session('2026-10-31T23:00:00', '2026-11-01T01:00:00')] });
  assert.deepEqual(out.meses.map(m => [m.mes, m.fueraMs / H]), [['2026-10', 1], ['2026-11', 1]]);
});

test('una sesión corregida conserva su hora real y se escala a la duración corregida', () => {
  const out = hoursBySchedule({ from: at('2026-11-01T00:00:00'), to: at('2026-12-01T00:00:00'), sessions: [{ ...session('2026-11-18T15:00:00', '2026-11-18T19:00:00'), durationMs: 2 * H, correctedAt: new Date() }] });
  assert.equal(out.meses[0].dentroMs, 1 * H);
  assert.equal(out.meses[0].fueraMs, 1 * H);
});

test('el horario sale de BRIA_WORK_SCHEDULE y uno inválido vuelve al de 8 a 17', () => {
  assert.deepEqual(parseWorkSchedule('7:30-17:30'), { startMinutes: 450, endMinutes: 1050 });
  assert.deepEqual(parseWorkSchedule('17-8'), DEFAULT_WORK_SCHEDULE);
  assert.deepEqual(parseWorkSchedule(''), DEFAULT_WORK_SCHEDULE);
  assert.match(describeSchedule(), /lunes a viernes hábiles de 08:00 a 17:00/);
});

test('horas_de_persona: meses calendario, también los de hace más de 90 días, y solo para quien dirige', async () => {
  const tool = briaAssistantTools.find(t => t.name === 'horas_de_persona');
  assert.equal(tool.allowed({ role: 'EDITOR', permissions: { manager: true } }), false);
  const asked = [];
  const db = {
    teamMember: { findMany: async () => [{ id: 'm1', name: 'Melissa Gómez', isActive: true }, { id: 'm2', name: 'Rodny', isActive: true }] },
    taskWorkSession: { findMany: async (query) => { asked.push(query); return [session('2026-08-12T18:00:00', '2026-08-12T20:00:00'), session('2026-11-18T16:00:00', '2026-11-18T19:30:00')]; } }
  };
  const { data } = await tool.run({ persona: 'melissa', desde: '2026-08', hasta: '2026-11' }, { db, now: () => new Date('2026-12-02T20:00:00Z'), env: {} });
  assert.equal(data.persona, 'Melissa Gómez');
  assert.equal(asked[0].where.workerId, 'm1');
  assert.equal(asked[0].where.endedAt.gte.toISOString(), '2026-08-01T05:00:00.000Z');
  assert.deepEqual(data.meses.map(m => [m.mes, m.cronometrado, m.fueraDelHorario || null, Boolean(m.sinRegistros)]),
    [['2026-08', '2 h', '2 h', false], ['2026-09', '0 min', null, true], ['2026-10', '0 min', null, true], ['2026-11', '3 h 30 min', '2 h 30 min', false]]);
  assert.equal(data.meses[3].tareasConMasTiempoFuera[0].tarea, 'Catálogo 2027');
  assert.match(data.horario, /08:00 a 17:00/);
});

test('las realizadas llegan de la más reciente a la más vieja y se pueden pedir por mes de cierre', async () => {
  let asked;
  const db = { task: { count: async () => 0, findMany: async (query) => { asked = query; return []; } }, teamMember: { findMany: async () => [] } };
  await searchTasks({ db, filters: { estado: 'realizadas', mes: '2026-11' }, today: '2026-12-02', select: { id: true } });
  assert.deepEqual(asked.orderBy[0], { completedAt: { sort: 'desc', nulls: 'last' } });
  assert.deepEqual([asked.where.completedAt.gte.toISOString(), asked.where.completedAt.lt.toISOString()], ['2026-11-01T05:00:00.000Z', '2026-12-01T05:00:00.000Z']);
  await searchTasks({ db, filters: { estado: 'pendientes' }, today: '2026-12-02', select: { id: true } });
  assert.deepEqual(asked.orderBy[0], { dueDate: 'asc' });
  assert.equal(asked.where.completedAt, undefined);
});
