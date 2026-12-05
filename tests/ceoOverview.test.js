// El panorama de la dirección (5 de diciembre de 2026): la regla que ordena lo urgente, qué delegar, qué está detenido
// y el recorrido de un cliente nuevo. Solo repite hechos que ya leyeron otras partes de la plataforma.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCeoOverview, daysSince, accountFact, CEO_MAX_URGENT, CEO_MAX_STUCK, FLOW_STAGES } from '../src/lib/ceoOverview.js';
import { ceoPreviewInput, CEO_PREVIEW_NOW } from './fixtures/ceoOverviewPreviewData.js';

const build = (over = {}) => buildCeoOverview({ ...ceoPreviewInput(), ...over });

test('un renglón de hechos resume el día y sale limpio cuando no pasa nada', () => {
  assert.equal(build().summary.line, 'Hoy: 2 cuentas en rojo, 10 asuntos detenidos y 4 decisiones te esperan.');
  const calm = buildCeoOverview({ today: '2026-12-07', now: new Date(CEO_PREVIEW_NOW) });
  assert.equal(calm.summary.line, 'Hoy no hay nada en rojo ni detenido.');
  assert.deepEqual([calm.urgent, calm.delegate, calm.stuck], [[], [], []]);
  assert.equal(calm.flow.length, FLOW_STAGES.length);
});

test('lo urgente: primero los riesgos de la sesión, luego cuentas en rojo sin repetir la cuenta, proyectos atrasados y decisiones altas', () => {
  const { urgent } = build();
  assert.equal(urgent.length, CEO_MAX_URGENT);
  assert.deepEqual(urgent.map((item) => item.kind), ['RIESGO', 'RIESGO', 'CUENTA', 'PROYECTO', 'DECISION']);
  assert.ok(!urgent.some((item) => item.kind === 'CUENTA' && item.subject === 'Cliente Faro'), 'Cliente Faro ya está en un riesgo');
  assert.equal(urgent[0].owner, 'Laura Prueba', 'el riesgo dice quién lleva la cuenta');
  assert.match(urgent[3].why, /venció el 2 de diciembre/);
  assert.ok(urgent.every((item) => item.href && !('score' in item)));
});

test('sin sesión de project manager, lo urgente sale de las cuentas y los proyectos', () => {
  const { urgent, delegate, summary } = build({ session: null });
  assert.equal(summary.hasSession, false);
  assert.deepEqual(urgent.slice(0, 2).map((item) => item.title), ['Cliente Faro está en rojo', 'Hotel Mar Azul está en rojo']);
  assert.ok(!delegate.some((item) => item.kind === 'MOVER'));
});

test('qué delegar: los movimientos que propuso Bria, encargos a quien lleva la cuenta y proyectos sin project manager', () => {
  const { delegate } = build();
  assert.deepEqual(delegate.map((item) => item.kind), ['MOVER', 'MOVER', 'ENCARGAR', 'ENCARGAR', 'ASIGNAR']);
  assert.deepEqual([delegate[0].from, delegate[0].to], ['Ana Ejemplo', 'Sofía Ensayo']);
  assert.match(delegate[0].ask, /muéstramelo antes de hacerlo/, 'Bria prepara, la persona confirma');
  assert.equal(delegate[2].to, 'Laura Prueba');
  assert.equal(delegate[4].title, 'Asignar project manager a Joyería Ámbar');
});

test('qué está detenido: dice a quién espera y desde cuándo, lo más viejo primero', () => {
  const { stuck, stuckTotal } = build();
  assert.equal(stuck.length, CEO_MAX_STUCK);
  assert.equal(stuckTotal, 10);
  assert.deepEqual(stuck.map((item) => item.days), [16, 11, 9, 9, 5, 4]);
  assert.deepEqual([stuck[0].subject, stuck[0].waitingOn], ['Colegio Senda', 'Respuesta del cliente']);
  assert.match(stuck[1].text, /falta contrato firmado y pago del anticipo/);
  const all = build({ projects: [], flow: {} }).stuck;
  assert.deepEqual(all.map((item) => item.kind).sort(), ['APROBACION', 'APROBACION', 'DEVUELTAS']);
  assert.equal(all.find((item) => item.subject === 'Hotel Mar Azul').waitingOn, 'El cliente');
});

test('el recorrido de un cliente nuevo cuenta cada paso y marca lo que lleva días sin avanzar', () => {
  const by = Object.fromEntries(build().flow.map((stage) => [stage.key, stage]));
  assert.deepEqual(Object.fromEntries(Object.entries(by).map(([key, stage]) => [key, [stage.count, stage.stale]])),
    { prospectos: [4, 2], propuesta: [3, 2], formalizar: [2, 1], arranque: [1, 1], marcha: [2, 0] });
  assert.equal(by.prospectos.items[0].name, 'Constructora Mirador', 'lo detenido va primero');
  assert.equal(by.propuesta.items.find((item) => item.name === 'Colegio Senda').note, 'La propuesta ya venció');
  assert.equal(by.formalizar.items.find((item) => item.name === 'Librería Margen').note, 'Falta pago del anticipo');
});

test('cuentas, equipo y lo que falta montar', () => {
  const { accounts, team, coverage, decisions } = build();
  assert.deepEqual(accounts.levels, { red: 2, yellow: 2, green: 3, gray: 1 });
  assert.equal(accounts.rows[0].level, 'red');
  assert.deepEqual(team.map((person) => person.name).slice(0, 2), ['Ana Ejemplo', 'Carlos Muestra'], 'por vencidas y luego por abiertas');
  assert.deepEqual(coverage.withoutMeta.map((row) => row.name), ['Café Bruma', 'Clínica Vértice', 'Grupo Andén', 'Panadería Trigal']);
  assert.deepEqual(coverage.withoutPlan.map((row) => row.name), ['Clínica Vértice']);
  assert.deepEqual([decisions.total, decisions.cards.length], [4, 3]);
});

test('piezas sueltas: días desde una fecha y el hecho de una cuenta', () => {
  assert.equal(daysSince(null, CEO_PREVIEW_NOW), null);
  assert.equal(daysSince('2026-12-05T15:00:00Z', CEO_PREVIEW_NOW), 2);
  assert.equal(daysSince('2026-12-09T15:00:00Z', CEO_PREVIEW_NOW), 0, 'nunca negativo');
  assert.equal(accountFact({ overdueTasks: 1 }), '1 tarea vencida');
  assert.equal(accountFact({}), 'Sin novedades');
});
