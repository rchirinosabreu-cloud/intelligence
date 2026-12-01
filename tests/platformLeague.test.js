// La liga del buen uso de la plataforma (27 de octubre, 2 y 3 de noviembre de 2026): puntos que se suman sin techo,
// 5 por cada hábito del día, 5 por cada extra del día (para una sola persona) y 10 por cada regalo del equipo.
// Regla pura compartida por la copa, la carrera, el aviso de las 3 y el cálculo del servidor. Nunca cuenta
// tareas; lo que no se jugó no resta; sin niveles ni barras.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_HABITS, EXTRA_ACTIONS, BADGE_THRESHOLD, HABIT_POINTS, EXTRA_POINTS, KUDOS_VALUE, KUDOS_WEEKLY,
  summarizeDays, habitsScore, kudosScore, leagueScore, habitRates, leagueNextStep, todayPoints, trackScale, trackPosition, leagueMonthLabel, leagueWeekLabel, ordinalLabel, leagueRank
, habitPoints, effortPoints } from '../src/lib/platformLeague.js';

const day = (values, extras = {}) => ({ day: '2026-11-03', habits: Object.fromEntries(DAILY_HABITS.map((h, i) => [h.key, values[i]])), extras });
const full = (value, count) => Array.from({ length: count }, () => day(DAILY_HABITS.map(() => value)));

test('six daily habits and two extras, each one described as a habit and never as a judgment; the values Rodny named', () => {
  // Trabajo registrado llegó el 9 de noviembre de 2026: Elisa (Financiero) y Brayan (jornadas de producción) no sumaban nada.
  assert.deepEqual(DAILY_HABITS.map((h) => h.key), ['RELOJ', 'AL_DIA', 'A_TIEMPO', 'DOCUMENTADO', 'SIN_DEVOLUCION', 'TRABAJO_REGISTRADO']);
  assert.match(DAILY_HABITS.at(-1).hint, /movimiento|gestión|pieza|jornada/);
  assert.deepEqual(EXTRA_ACTIONS.map((e) => e.key), ['PRIMERO_EN_ABRIR', 'PRIMERO_EN_REUNION']);
  for (const item of [...DAILY_HABITS, ...EXTRA_ACTIONS]) {
    assert.ok(item.label && item.hint);
    assert.doesNotMatch(`${item.label} ${item.hint} ${item.step || ''}`, /lento|flojo|mal\b|rápido|mejor que/i);
  }
  assert.equal(HABIT_POINTS, 5);
  assert.equal(EXTRA_POINTS, 5, 'five points per extra action');
  assert.equal(KUDOS_WEEKLY, 5);
  assert.equal(KUDOS_VALUE, 5);
  assert.equal(EXTRA_ACTIONS[1].points, 10);
});

test('the platform part adds 5 per habit earned and 5 per extra; a day without closings does not subtract', () => {
  assert.equal(habitsScore(full(true, 22)), 660, 'six habits at five, twenty-two days');
  assert.equal(habitsScore([day([true, true, true, true, true])]), 25, 'a saved day from before the sixth habit keeps its value: the missing key is not played');
  assert.equal(habitsScore(full(false, 22)), 0);
  assert.equal(habitsScore([]), null, 'nothing played yet: no score');
  const quiet = [day([true, true, null, null, null]), day([true, true, true, true, true], { PRIMERO_EN_ABRIR: true })];
  const summary = summarizeDays(quiet);
  assert.deepEqual({ earned: summary.earned, possible: summary.possible, fullDays: summary.fullDays, extras: summary.extras, points: summary.points }, { earned: 7, possible: 7, fullDays: 2, extras: 1, points: 40 });
  assert.equal(summary.perExtra.PRIMERO_EN_ABRIR, 1);
  assert.equal(habitsScore([day([null, null, null, null, null], { PRIMERO_EN_ABRIR: true })]), 5, 'an extra alone already counts');
  assert.equal(habitsScore([day([null, null, null, null, null], { PRIMERO_EN_ABRIR: false })]), null, 'losing the extra to someone else is not playing');
});

test('the team part counts new gifts at five and preserves recorded historical values, and the month score adds both', () => {
  assert.equal(kudosScore([]), 0);
  assert.equal(kudosScore([{}, {}, {}]), 15);
  assert.equal(leagueScore({ days: full(true, 10), kudos: [{}, {}] }), 310);
  assert.equal(leagueScore({ days: [], kudos: [] }), null);
  assert.equal(leagueScore({ days: [], kudos: [{}] }), 5, 'a gift counts even before the first played day');
});

test('badges light from 90 % of the played days, and the next step is the habit that lost the most points', () => {
  assert.equal(BADGE_THRESHOLD, 0.9);
  const days = [
    ...Array.from({ length: 9 }, () => day([true, true, true, false, true])),
    day([true, false, true, false, true])
  ];
  const rates = Object.fromEntries(habitRates(days).map((h) => [h.key, h]));
  assert.equal(rates.RELOJ.badge, true);
  assert.equal(rates.AL_DIA.badge, true, '9 of 10 is exactly 90 %');
  assert.equal(rates.DOCUMENTADO.badge, false);
  assert.equal(rates.DOCUMENTADO.rate, 0);
  const step = leagueNextStep(days);
  assert.equal(step.key, 'DOCUMENTADO');
  assert.match(step.text, /avance|archivo/);
  assert.equal(step.lost, 50, 'ten days without the habit: fifty points');
  assert.equal(step.gain, HABIT_POINTS, 'what a day of the habit is worth');
  assert.equal(leagueNextStep(full(true, 5)), null, 'nothing to improve');
  assert.equal(leagueNextStep([]), null, 'without evidence there is no advice');
  assert.equal(habitRates([day([null, true, null, null, null])])[0].rate, null, 'a habit never played has no rate');
});

test('today’s points, the track scale, the month label and the ordinal', () => {
  assert.deepEqual(todayPoints(day([true, true, false, null, true], { PRIMERO_EN_ABRIR: true, PRIMERO_EN_REUNION: null })), { earned: 3, possible: 4, extrasEarned: ['PRIMERO_EN_ABRIR'], effort: 0, points: 20 });
  assert.deepEqual(todayPoints(undefined), { earned: 0, possible: 0, extrasEarned: [], effort: 0, points: 0 });
  const merged = { ...day([true, true, true, true, true], { PRIMERO_EN_ABRIR: false, PRIMERO_EN_REUNION: null }), ...todayPoints(day([true, true, true, true, true], { PRIMERO_EN_ABRIR: false, PRIMERO_EN_REUNION: null })) };
  assert.deepEqual(merged.extras, { PRIMERO_EN_ABRIR: false, PRIMERO_EN_REUNION: null }, 'spreading today’s points over the day keeps the extras object (the lost extra stays visible as lost)');
  assert.deepEqual(trackScale([35, 78, null]), { max: 100, marks: [0, 25, 50, 75, 100] }, 'never less than 100');
  assert.deepEqual(trackScale([310, 120]), { max: 350, marks: [0, 88, 175, 263, 350] }, 'the leader fits under a round ceiling');
  assert.equal(trackScale([]).max, 100);
  assert.equal(trackPosition(175, 350), 50);
  assert.equal(trackPosition(null, 350), 0);
  assert.equal(trackPosition(400, 350), 100, 'never past the finish line');
  assert.equal(leagueMonthLabel('2026-10'), 'octubre');
  assert.equal(leagueMonthLabel('2026-11'), 'noviembre y diciembre');
  assert.equal(leagueWeekLabel('2026-11-09', '2026-11-15'), 'del 9 al 15 de noviembre');
  assert.equal(leagueWeekLabel('2026-10-26', '2026-11-01'), 'del 26 de octubre al 1 de noviembre');
  assert.equal(leagueWeekLabel(null, null), '');
  assert.equal(ordinalLabel(2), '2.º');
  assert.equal(ordinalLabel(2, 'F'), '2.ª');
});

 test('meeting, awards and historical gifts count once and equal scores share a position', () => {
 assert.equal(leagueScore({ days: full(true, 1), kudos: [{points:10},{points:5}], meetings:1, recognitions:2 }),65);
 assert.equal(todayPoints(day([true,true,true,true,true,true],{PRIMERO_EN_REUNION:true})).points,40);
 const scores=[{score:20},{score:10},{score:10},{score:0}];
 assert.equal(leagueRank(10,scores),2); assert.equal(leagueRank(0,scores),null);
 assert.equal(leagueRank(10,[{score:20},{score:20},{score:10}]),2,'a tie above does not skip the next position');
});

// Rodny, 18 de noviembre de 2026: con los mismos hábitos, quien cerró cinco tareas sumaba lo mismo que quien cerró una,
// y 3 de 4 a tiempo valía lo mismo que 0 de 4.
test('a lost habit pays its done part, rounded, and effort pays one point per task, with no daily cap', () => {
  const entry = { habits: { RELOJ: true, AL_DIA: true, A_TIEMPO: false, DOCUMENTADO: null, SIN_DEVOLUCION: true, TRABAJO_REGISTRADO: true },
    extras: { ESFUERZO: 4, PROPORCION: { A_TIEMPO: 0.75 }, PRIMERO_EN_ABRIR: false } };
  assert.equal(habitPoints(entry, 'A_TIEMPO'), 4);
  assert.equal(habitPoints(entry, 'RELOJ'), 5);
  assert.equal(habitPoints(entry, 'DOCUMENTADO'), 0);
  assert.equal(effortPoints(entry), 4);
  assert.equal(effortPoints({ extras: { ESFUERZO: 37 } }), 37, 'sin tope desde el 27 de noviembre de 2026');
  assert.equal(todayPoints(entry).points, 5 + 5 + 4 + 5 + 5 + 4);
  assert.equal(summarizeDays([entry, entry]).points, 2 * 28);
  assert.equal(summarizeDays([entry]).earned, 4, 'a partial habit is not an earned habit for badges and full days');
  assert.equal(leagueScore({ days: [{ habits: {}, extras: { ESFUERZO: 2 } }] }), 2, 'effort alone is a score');
});

// Rodny, 21 de noviembre de 2026: «Entrega anticipada, sí, tope de 7» y 2 puntos por cámara encendida en tráfico.
test('early delivery pays 5 and 2 and then nothing from 23 November; before that every extra one still pays 2', async () => {
  const { recognitionPoints, leagueScore, CAMERA_POINTS } = await import('../src/lib/platformLeague.js');
  const early = (id, at) => ({ id, kind: 'EARLY_DELIVERY', recipientId: 'u1', occurredAt: at });
  assert.equal(recognitionPoints([early('a', '2026-11-23T15:00:00Z'), early('b', '2026-11-23T16:00:00Z'), early('c', '2026-11-23T17:00:00Z'), early('d', '2026-11-23T18:00:00Z')]), 7);
  assert.equal(recognitionPoints([early('a', '2026-11-20T15:00:00Z'), early('b', '2026-11-20T16:00:00Z'), early('c', '2026-11-20T17:00:00Z')]), 9);
  assert.equal(recognitionPoints([early('a', '2026-11-23T15:00:00Z'), early('b', '2026-11-24T15:00:00Z')]), 10, 'the cap is per day');
  assert.equal(CAMERA_POINTS, 2);
  assert.equal(leagueScore({ cameras: 3 }), 6);
  assert.equal(leagueScore({ meetings: 1, cameras: 1 }), 12);
});

test('la liga de noviembre se junta con diciembre hasta el 17 (Rodny, 1 de diciembre de 2026)', async () => {
  const { leaguePeriodOf } = await import('../src/lib/platformLeague.js');
  assert.deepEqual(leaguePeriodOf('2026-11-03'), { key: '2026-11', from: '2026-11-01', to: '2026-12-17' });
  assert.deepEqual(leaguePeriodOf('2026-12-01'), { key: '2026-11', from: '2026-11-01', to: '2026-12-17' });
  assert.deepEqual(leaguePeriodOf('2026-12-17'), { key: '2026-11', from: '2026-11-01', to: '2026-12-17' });
  assert.deepEqual(leaguePeriodOf('2026-12-18'), { key: '2026-12', from: '2026-12-18', to: '2026-12-31' });
  assert.deepEqual(leaguePeriodOf('2026-10-15'), { key: '2026-10', from: '2026-10-01', to: '2026-10-31' });
  assert.deepEqual(leaguePeriodOf('2027-01-05'), { key: '2027-01', from: '2027-01-01', to: '2027-01-31' });
});
