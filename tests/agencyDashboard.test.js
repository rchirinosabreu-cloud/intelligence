import test from 'node:test';
import assert from 'node:assert/strict';
import { getAgencyDashboard } from '../src/services/agencyDashboardService.js';

const editor = { userId: 'ana', role: 'EDITOR', modulePermissions: { clientes: true, actividad: true, gestion: true } };
const admin = { userId: 'sol', role: 'ADMIN', modulePermissions: {} };
const member = user => ({ id: 'miembro-' + user.userId, userId: user.userId, role: 'Diseño', name: 'Persona de prueba',
  avatarUrl: null, email: user.userId + '@example.test', user });
const now = new Date('2026-12-01T12:00:00Z');
const database = people => ({
  teamMember: { findFirst: async ({ where }) => {
    assert.equal(where.isActive, true);
    assert.deepEqual(where.user, { is: { isActive: true } });
    return people.find(p => p.userId === where.userId) || null;
  } }
});

test('un catálogo vacío y un usuario sin permisos personales no leen módulos', async () => {
  for (const [modules, requester] of [[[], admin], [['equipo', 'parrillas'], editor]]) {
    const db = database([member(requester)]);
    const home = await getAgencyDashboard({ modules, requester, db, now });
    assert.deepEqual(Object.keys(home).sort(), ['access', 'member', 'moduleCounts']);
    assert.deepEqual(home.moduleCounts, {});
    assert.ok(Object.values(home.access).every(v => v === false));
    assert.equal(home.member.userId, requester.userId);
    assert.equal(home.member.email, undefined);
    assert.equal(home.member.user, undefined);
  }
});

test('consultar otro miembro comprueba primero cargo y Equipo y después sus permisos actuales', async () => {
  for (const [modules, requester] of [[['clientes'], admin], [['equipo'], editor]]) {
    await assert.rejects(getAgencyDashboard({ modules, requester, targetUserId: 'otra', db: {} }), { statusCode: 403 });
  }
  const target = member({ userId: 'otra', role: 'EDITOR', modulePermissions: { parrillas: true } });
  const db = database([target]);
  db.contentPlan = { count: async ({ where }) => {
    assert.deepEqual(where, { deletedAt: null, client: { is: { isArchived: false } } });
    return 3;
  } };
  const home = await getAgencyDashboard({ modules: ['equipo', 'parrillas', 'gestion', 'clientes'], requester: admin,
    targetUserId: target.userId, db, now });
  assert.deepEqual(home.moduleCounts, { parrillas: 3 });
  assert.equal(home.stats, undefined);
  assert.equal(home.clients, undefined);
  await assert.rejects(getAgencyDashboard({ requester: {}, modules: [], db: {} }), { statusCode: 401 });
});

test('las consultas de tareas respetan privacidad, origen del módulo y campos del cliente', async () => {
  const db = database([member(editor)]);
  db.task = { findMany: async ({ where, select }) => {
    assert.ok(where.AND.some(w => w.contentItemId === null));
    assert.ok(where.AND.some(w => w.productionDay?.is === null));
    const privacy = where.AND.find(w => w.OR?.some(or => or.isPrivate === false)).OR;
    assert.ok(privacy.some(w => w.creatorId === editor.userId));
    assert.ok(privacy.some(w => w.viewers?.some?.userId === editor.userId));
    assert.equal(select.client, undefined);
    const task = { id: 'tarea', title: 'Preparar sesión', status: 'PENDIENTE', assigneeId: 'miembro-ana',
      dueDate: '2026-12-02T12:00:00Z', priority: 'ALTA', isPriority: true, _count: { collaborators: 0 }, collaborators: [], participationArchives: [] };
    return [task, { ...task, id: 'devuelta', status: 'DEVUELTA', creatorId: editor.userId, assigneeId: 'otra' }];
  } };
  const home = await getAgencyDashboard({ modules: ['gestion'], requester: editor, db, now });
  assert.deepEqual(home.stats, { active: 2, overdue: 0, priority: 2, returned: 1, dueToday: 0, completedToday: 0 });
  assert.deepEqual(home.upcomingTasks.map(t => t.id), ['tarea']);
  assert.equal(home.upcomingTasks[0].client, undefined);
  assert.equal(home.achievements, undefined);
});

test('la agenda de otra persona exige citación del observador y del miembro consultado', async () => {
  const other = member(editor);
  const db = database([member(admin), other]);
  db.operationalEvent = { findMany: async ({ where, select }) => {
    const invited = where.AND.flatMap(w => w.OR || []).flatMap(w => w.memberIds?.has || []);
    assert.deepEqual(invited.sort(), [other.id, 'miembro-sol']);
    assert.ok(where.AND.some(w => w.googleCancelled === false));
    assert.equal(select.googleSyncError, undefined);
    return [{ id: 'reunion-comun', title: 'Revisión de trabajo', memberIds: [other.id, 'miembro-sol'],
      startAt: now, endAt: new Date(now.getTime() + 3600000), googleCancelled: false, description: 'dato interno' }];
  } };
  const home = await getAgencyDashboard({ modules: ['equipo', 'actividad'], requester: admin, targetUserId: editor.userId, now, db });
  assert.deepEqual(home.meetings.map(meeting => meeting.id), ['reunion-comun']);
  assert.equal(home.meetings[0].description, undefined);
  assert.equal(home.meetings[0].memberIds, undefined);
  assert.deepEqual(home.moduleCounts, {});
});
