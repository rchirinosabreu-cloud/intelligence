import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  compareSpecialProjects, daysBetween, evaluateSpecialProject, groupStages, milestoneProblem, normalizeSpecialProject,
  relativeDay, shortDate, specialProjectProblem, timeSummary,
} from '../src/lib/specialProjects.js';
import { specialProjectService } from '../src/services/specialProjectService.js';
import { createSpecialProjectRouter } from '../src/routes/api/specialProjects.js';
import { createSpecialProjectsDb } from './fixtures/specialProjectsMemoryDb.js';
import { PREVIEW_TODAY, previewSeed } from './fixtures/specialProjectsPreviewData.js';

// Proyectos Especiales (Rodny, 4 de diciembre de 2026): «identificar rápidamente qué proyecto está bien, cuál está
// atrasado, qué viene próximo y dónde tenemos que intervenir». El estado sale de los hitos y los bloqueos.

const TODAY = '2026-12-04';
const project = (extra = {}) => ({ startDate: '2026-11-04', dueDate: '2027-01-02', status: 'ACTIVO', milestones: [], blockers: [], ...extra });
const hito = (dueDate, extra = {}) => ({ id: `h-${dueDate}`, title: `Hito ${dueDate}`, dueDate, doneAt: null, ...extra });

test('las fechas se cuentan en días de calendario y se dicen en español', () => {
  assert.equal(daysBetween('2026-12-04', '2026-12-18'), 14);
  assert.equal(daysBetween('2026-12-04', '2026-11-27'), -7);
  assert.equal(shortDate('2026-12-09', TODAY), '9 dic');
  assert.equal(shortDate('2027-01-15', TODAY), '15 ene 2027');
  assert.equal(relativeDay('2026-12-04', TODAY), 'hoy');
  assert.equal(relativeDay('2026-12-05', TODAY), 'mañana');
  assert.equal(relativeDay('2026-12-09', TODAY), 'en 5 días');
  assert.equal(relativeDay('2026-11-27', TODAY), 'hace 7 días');
});

test('días transcurridos, días restantes y avance por hitos cumplidos', () => {
  const reading = evaluateSpecialProject(project({ milestones: [hito('2026-11-10', { doneAt: '2026-11-10T20:00:00Z' }), hito('2026-11-20', { doneAt: '2026-11-21T20:00:00Z' }), hito('2026-12-10'), hito('2026-12-28')] }), TODAY);
  assert.equal(reading.totalDays, 60);
  assert.equal(reading.daysElapsed, 31);
  assert.equal(reading.daysRemaining, 29);
  assert.equal(reading.progress, 50);
  assert.equal(reading.health, 'AL_DIA');
  assert.equal(reading.next.dueDate, '2026-12-10');
  assert.equal(timeSummary(reading), 'Día 31 de 60 · faltan 29 días');
});

test('un hito vencido sin cumplir o una entrega pasada dejan el proyecto atrasado, y dice por qué', () => {
  const reading = evaluateSpecialProject(project({ milestones: [hito('2026-11-27', { title: 'Video principal' }), hito('2026-12-20')] }), TODAY);
  assert.equal(reading.health, 'ATRASADO');
  assert.equal(reading.level, 'red');
  assert.deepEqual(reading.reasons, ['«Video principal» venció el 27 nov.']);
  assert.equal(reading.next.overdue, true);
  const past = evaluateSpecialProject(project({ dueDate: '2026-12-01', milestones: [hito('2026-11-20', { doneAt: '2026-11-20T20:00:00Z' })] }), TODAY);
  assert.equal(past.health, 'ATRASADO');
  assert.match(past.reasons[0], /La entrega venció hace 3 días/);
  assert.match(timeSummary(past), /venció hace 3 días/);
});

test('un hito que vence hoy todavía no está vencido', () => {
  assert.equal(evaluateSpecialProject(project({ milestones: [hito('2026-11-10', { doneAt: 'x' }), hito(TODAY)] }), TODAY).health, 'AL_DIA');
});

test('un bloqueo abierto o un avance muy por debajo del tiempo lo ponen en riesgo; uno resuelto, no', () => {
  const milestones = [hito('2026-11-10', { doneAt: 'x' }), hito('2026-12-10')];
  const blocked = evaluateSpecialProject(project({ milestones, blockers: [{ resolvedAt: null }] }), TODAY);
  assert.equal(blocked.health, 'EN_RIESGO');
  assert.deepEqual(blocked.reasons, ['1 bloqueo abierto.']);
  assert.equal(evaluateSpecialProject(project({ milestones, blockers: [{ resolvedAt: '2026-12-01T10:00:00Z' }] }), TODAY).health, 'AL_DIA');
  const slow = evaluateSpecialProject(project({ milestones: [hito('2026-12-20'), hito('2026-12-22'), hito('2026-12-24'), hito('2026-12-30')] }), TODAY);
  assert.equal(slow.health, 'EN_RIESGO');
  assert.match(slow.reasons[0], /52 % del tiempo y el 0 % de los hitos/);
});

test('sin hitos no se puede medir; en pausa y terminado no se evalúan', () => {
  assert.equal(evaluateSpecialProject(project(), TODAY).health, 'SIN_CRONOGRAMA');
  assert.equal(evaluateSpecialProject(project({ status: 'EN_PAUSA', milestones: [hito('2026-11-10')] }), TODAY).health, 'EN_PAUSA');
  assert.equal(evaluateSpecialProject(project({ status: 'TERMINADO', dueDate: '2026-11-30' }), TODAY).health, 'TERMINADO');
});

test('un proyecto que no ha empezado dice cuándo empieza', () => {
  const reading = evaluateSpecialProject(project({ startDate: '2026-12-10', milestones: [hito('2026-12-20')] }), TODAY);
  assert.equal(reading.daysElapsed, 0);
  assert.equal(reading.health, 'AL_DIA');
  assert.equal(timeSummary(reading), 'Empieza en 6 días');
});

test('el próximo entregable es el siguiente hito marcado como entregable; si no hay, el siguiente hito', () => {
  const reading = evaluateSpecialProject(project({ milestones: [hito('2026-12-08'), hito('2026-12-12', { deliverable: true, title: 'Manual' })] }), TODAY);
  assert.equal(reading.next.dueDate, '2026-12-08');
  assert.equal(reading.nextDeliverable.title, 'Manual');
  assert.equal(evaluateSpecialProject(project({ milestones: [hito('2026-12-08')] }), TODAY).nextDeliverable.dueDate, '2026-12-08');
});

test('las etapas se arman con los hitos, en el orden del cronograma', () => {
  const stages = groupStages([hito('2026-12-10', { stage: 'Diseño' }), hito('2026-11-10', { stage: 'Descubrimiento', doneAt: 'x' }), hito('2026-12-01', { stage: 'Diseño', doneAt: 'x' })]);
  assert.deepEqual(stages.map((stage) => [stage.name, stage.done, stage.total]), [['Descubrimiento', 1, 1], ['Diseño', 1, 2]]);
});

test('la ficha exige nombre y fechas coherentes, y dice qué falta en español', () => {
  assert.equal(specialProjectProblem({ name: '', startDate: '2026-12-01', dueDate: '2026-12-20' }), 'Escribe el nombre del proyecto.');
  assert.equal(specialProjectProblem({ name: 'X', startDate: '2026-12-21', dueDate: '2026-12-20' }), 'La entrega no puede ser anterior al inicio.');
  assert.equal(specialProjectProblem({ name: 'X', startDate: '2026-02-30', dueDate: '2026-12-20' }), 'La fecha de inicio no es una fecha válida.');
  assert.equal(specialProjectProblem({ name: 'X', startDate: '2026-12-01', dueDate: '2026-12-20', status: 'LISTO' }), 'Ese estado del proyecto no existe.');
  assert.equal(milestoneProblem({ title: 'Entrega', dueDate: '' }), 'Elige la fecha del hito.');
  const saved = normalizeSpecialProject({ name: ' Brand Kit ', startDate: '2026-12-01', dueDate: '2026-12-20', clientId: 'c-1', clientLabel: 'Sobra' });
  assert.equal(saved.name, 'Brand Kit');
  assert.equal(saved.clientLabel, null, 'con cliente elegido, el nombre sale de su ficha');
  assert.equal(saved.status, 'ACTIVO');
});

// El servicio y las rutas de verdad sobre la base en memoria de la muestra.

const admin = { userId: 'dashboard-demo-user', name: 'Rodny Chirinos', role: 'ADMIN' };
const melissa = { userId: 'u-melissa', name: 'Melissa Castaño', role: 'EDITOR', modulePermissions: { proyectos: true } };
const setup = () => {
  const db = createSpecialProjectsDb(previewSeed());
  return { db, service: specialProjectService(db, { clock: () => new Date(`${PREVIEW_TODAY}T15:00:00Z`) }) };
};
const rejects = (work, statusCode, pattern) => assert.rejects(work, (error) => error.statusCode === statusCode && pattern.test(error.message));

test('el tablero pone primero lo que pide intervenir y cada proyecto trae su lectura', async () => {
  const { service } = setup();
  const board = await service.list(admin);
  assert.equal(board.today, PREVIEW_TODAY);
  assert.equal(board.canManage, true);
  assert.deepEqual(board.projects.map((item) => [item.name, item.evaluation.health]), [
    ['HDI Seguros', 'ATRASADO'],
    ['Plan de 90 días', 'EN_RIESGO'],
    ['Plataforma Brain Studio', 'EN_RIESGO'],
    ['Proyecto político', 'SIN_CRONOGRAMA'],
    ['Brand Kit Vivo', 'AL_DIA'],
    ['Plataforma comercial interactiva', 'AL_DIA'],
  ]);
  assert.ok([...board.projects].sort(compareSpecialProjects).every((item, index) => item.id === board.projects[index].id));
  const hdi = board.projects[0];
  assert.equal(hdi.clientName, 'HDI Seguros');
  assert.equal(hdi.owner.name, 'Camila Restrepo');
  assert.equal(hdi.evaluation.nextDeliverable.title, 'Video principal de campaña');
  assert.equal(hdi.openBlockers.length, 1);
  assert.deepEqual(hdi.taskCounts, { total: 3, open: 2 });
  assert.equal(board.projects.find((item) => item.id === 'p-90').internal, true);
  assert.equal(board.projects.find((item) => item.id === 'p-politico').clientName, 'Juan Diego Ardila');
});

test('quien no dirige ve solo los proyectos que lleva, puede marcar sus hitos y no puede crear ni borrar', async () => {
  const { service } = setup();
  const board = await service.list(melissa);
  assert.deepEqual(board.projects.map((item) => item.id), ['p-vivo']);
  assert.equal(board.canManage, false);
  await rejects(() => service.get('p-hdi', melissa), 404, /ya no existe/);
  await rejects(() => service.create({ name: 'Otro', startDate: '2026-12-01', dueDate: '2026-12-20' }, melissa), 403, /Solo dirección/);
  await rejects(() => service.remove('p-vivo', melissa), 403, /Solo dirección/);
  await rejects(() => service.setMilestoneDone('p-hdi', 'h-hdi-3', true, melissa), 403, /quien lleva el proyecto/);
  const { project: vivo } = await service.setMilestoneDone('p-vivo', 'h-vivo-4', true, melissa);
  assert.equal(vivo.evaluation.progress, 67);
});

test('cumplir el hito vencido y resolver el bloqueo devuelven el proyecto a «al día»', async () => {
  const { service } = setup();
  let { project: hdi } = await service.get('p-hdi', admin);
  assert.equal(hdi.evaluation.health, 'ATRASADO');
  assert.deepEqual(hdi.stages.map((stage) => stage.name), ['Estrategia', 'Producción', 'Lanzamiento']);
  await rejects(() => service.setMilestoneDone('p-hdi', 'h-hdi-3', 'sí', admin), 400, /cumplido o pendiente/);
  ({ project: hdi } = await service.setMilestoneDone('p-hdi', 'h-hdi-3', true, admin));
  assert.equal(hdi.evaluation.health, 'EN_RIESGO', 'queda el bloqueo');
  ({ project: hdi } = await service.setBlockerResolved('p-hdi', 'b-hdi-1', true, admin));
  assert.equal(hdi.evaluation.health, 'EN_RIESGO', 'va el 87 % del tiempo y el 60 % de los hitos');
  assert.match(hdi.evaluation.reasons[0], /87 % del tiempo y el 60 %/);
  ({ project: hdi } = await service.setMilestoneDone('p-hdi', 'h-hdi-4', true, admin));
  assert.equal(hdi.evaluation.health, 'AL_DIA');
  assert.equal(hdi.evaluation.progress, 80);
  ({ project: hdi } = await service.setMilestoneDone('p-hdi', 'h-hdi-3', false, admin));
  assert.equal(hdi.evaluation.health, 'ATRASADO', 'se puede deshacer');
});

test('crear, editar, terminar y borrar un proyecto', async () => {
  const { service, db } = setup();
  await rejects(() => service.create({ name: 'Nuevo', startDate: '2026-12-01', dueDate: '2026-12-20', clientId: 'no-existe' }, admin), 400, /cliente ya no existe/);
  const { project: created } = await service.create({ name: 'Nuevo', startDate: '2026-12-01', dueDate: '2026-12-20', ownerId: 'm-camila' }, admin);
  assert.equal(created.evaluation.health, 'SIN_CRONOGRAMA');
  assert.equal(created.clientName, 'Interno');
  const { project: withMilestone } = await service.addMilestone(created.id, { title: 'Entrega', dueDate: '2026-12-20', stage: 'Cierre', deliverable: true }, admin);
  assert.equal(withMilestone.evaluation.health, 'AL_DIA');
  await rejects(() => service.addMilestone(created.id, { title: '', dueDate: '2026-12-20' }, admin), 400, /Escribe el nombre del hito/);
  const { project: finished } = await service.update(created.id, { name: 'Nuevo', startDate: '2026-12-01', dueDate: '2026-12-20', status: 'TERMINADO' }, admin);
  assert.equal(finished.evaluation.health, 'TERMINADO');
  assert.equal((await service.list(admin)).projects.some((item) => item.id === created.id), false, 'los terminados no salen en el tablero');
  assert.equal((await service.list(admin, { includeFinished: true })).projects.some((item) => item.id === created.id), true);
  await service.remove(created.id, admin);
  assert.equal(db.store.milestones.some((item) => item.projectId === created.id), false);
});

test('una tarea de Gestión se vincula a un solo proyecto; las privadas y las ya vinculadas no se ofrecen', async () => {
  const { service, db } = setup();
  const { tasks: found } = await service.searchTasks('p-hdi', 'hdi', admin);
  assert.deepEqual(found.map((task) => task.id), ['t-7'], 'ni la privada, ni la realizada, ni las que ya tienen proyecto');
  const { project: hdi } = await service.linkTask('p-hdi', 't-7', admin);
  assert.equal(hdi.tasks.length, 4);
  assert.equal(hdi.tasks.at(-1).status, 'REALIZADA', 'las abiertas van primero');
  await rejects(() => service.linkTask('p-vivo', 't-7', admin), 409, /ya pertenece a otro proyecto/);
  await rejects(() => service.linkTask('p-hdi', 't-9', admin), 400, /privado/);
  await service.unlinkTask('p-hdi', 't-7', admin);
  assert.equal(db.store.tasks.some((task) => task.id === 't-7'), true, 'la tarea sigue en Gestión');
  await service.remove('p-hdi', admin);
  assert.equal(db.store.tasks.filter((task) => task.clientId === 'c-hdi').length, 5, 'borrar el proyecto no borra tareas');
});

test('las rutas responden en español y con el código que corresponde', async () => {
  const { service } = setup();
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = req.headers['x-quien'] === 'melissa' ? melissa : admin; next(); });
  app.use('/api/special-projects', createSpecialProjectRouter({ service }));
  const server = app.listen(0);
  const call = async (method, path, body, who = 'admin') => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/special-projects${path}`, { method, headers: { 'Content-Type': 'application/json', 'x-quien': who }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, body: await response.json() };
  };
  try {
    assert.equal((await call('GET', '')).body.projects.length, 6);
    assert.equal((await call('GET', '/options')).body.team.length, 5);
    assert.equal((await call('GET', '/options', null, 'melissa')).status, 403);
    const created = await call('POST', '', { name: 'Por ruta', startDate: '2026-12-01', dueDate: '2026-12-10' });
    assert.equal(created.status, 201);
    const bad = await call('POST', '', { name: 'Por ruta', startDate: '2026-12-11', dueDate: '2026-12-10' });
    assert.deepEqual([bad.status, bad.body.error], [400, 'La entrega no puede ser anterior al inicio.']);
    assert.equal((await call('POST', `/${created.body.project.id}/blockers`, { text: 'Falta el brief' })).body.project.evaluation.health, 'EN_RIESGO');
    assert.equal((await call('GET', '/no-existe')).status, 404);
    assert.equal((await call('GET', '/p-hdi', null, 'melissa')).status, 404);
    assert.equal((await call('GET', '/p-hdi/task-search?q=hdi')).body.tasks.length, 1);
    assert.equal((await call('DELETE', `/${created.body.project.id}`)).body.ok, true);
  } finally {
    server.close();
  }
});
