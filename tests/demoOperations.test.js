import test from 'node:test';
import assert from 'node:assert/strict';
import { DEMO_TEAM } from '../scripts/demo/agenciaFicticia.js';
import { demoCalendar } from '../scripts/demo/operacionCompleta.js';
import { bogotaDate, isBusinessDay } from '../src/lib/colombiaBusinessDays.js';
import { isVisibleOperationalEvent } from '../src/services/operationalEventVisibility.js';
import { canUseLeague } from '../src/lib/leagueVisibility.js';

test('el mapa y el calendario Faro tienen eventos visibles incluso en fin de mes o en un festivo', () => {
    const people = new Set(DEMO_TEAM.map(person => person.key));
    for (const instant of ['2026-12-01T00:01:00Z', '2027-01-01T19:00:00Z', '2028-02-29T12:00:00Z']) {
        const now = new Date(instant);
        const events = demoCalendar(now);
        for (const event of events) {
            assert.ok(isVisibleOperationalEvent(event));
            assert.ok(event.endAt > event.startAt);
            assert.ok(event.people.every(person => people.has(person)));
            assert.equal(event.googleConnectionId, undefined);
            assert.equal(event.attendeeEmails, undefined);
        }
        assert.ok(events.some(event => event.startAt <= now && event.endAt > now));
        for (const type of ['MEETING', 'PRODUCTION']) {
            const day = bogotaDate(events.find(event => event.type === type).startAt);
            assert.equal(day.slice(0, 7), bogotaDate(now).slice(0, 7));
            assert.ok(isBusinessDay(day));
        }
    }
});

// Lectura de la base local recién sembrada por demo:reset; nunca toca el servicio de otra agencia.
const url = process.env.FARO_OPERATIONS_TEST_DATABASE_URL;
test('la operación sembrada es navegable con los lectores del producto', { skip: !url }, async () => {
    const target = new URL(url);
    assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(target.hostname) && /demo/i.test(target.pathname));
    const { PrismaClient } = await import('@prisma/client');
    const { default: pg } = await import('pg');
    const { createBriaConversationRepository } = await import('../src/services/briaConversationRepository.js');
    const { createTeamChatService } = await import('../src/services/teamChatService.js');
    const { createPlatformLeagueRepository } = await import('../src/services/platformLeagueRepository.js');
    const { buildDecisionBoard } = await import('../src/lib/managerDecisions.js');
    const { getVisibleOperationalEventWhere } = await import('../src/services/operationalEventVisibility.js');
    const prisma = new PrismaClient({ datasourceUrl: url });
    const pool = new pg.Pool({ connectionString: url });
    try {
        const getPerson = key => prisma.user.findUniqueOrThrow({
            where: { email: DEMO_TEAM.find(person => person.key === key).email }, include: { teamMember: true }
        });
        const [admin, pm, producer] = await Promise.all(['valentina', 'mateo', 'sofia'].map(getPerson));
        const openTask = await prisma.task.findFirstOrThrow({
            where: { assigneeId: admin.teamMember.id, status: 'PENDIENTE', title: 'Aprobar el guion de la cata' }, include: { taskComments: true }
        });
        assert.ok(openTask.taskComments.some(comment => comment.authorId === pm.id));
        assert.ok(await prisma.userNote.findFirst({ where: { userId: admin.id, title: 'Para la revisión de la cata' } }));
        const photos = await prisma.operationalEvent.findFirstOrThrow({
            where: { ...getVisibleOperationalEventWhere(), title: 'Fotografía del tostado de Café Altura' },
            include: { productionDay: { include: { client: true } } }
        });
        assert.equal(photos.productionDay.client.slug, 'cafe-altura');
        assert.equal(photos.googleSyncStatus, null);
        assert.equal(photos.googleConnectionId, null);
        assert.deepEqual(photos.attendeeEmails, []);
        const signals = await prisma.briaObserverSignal.findMany({ where: { status: 'OPEN', sourceKind: 'TASK_ANALYTICS' } });
        assert.ok(buildDecisionBoard({ signals, now: openTask.createdAt }).pending.length > 0);
        const completeTask = await prisma.task.findFirstOrThrow({
            where: { assigneeId: producer.teamMember.id, status: 'REALIZADA', title: 'Cerrar la lista de tomas de la cata' },
            include: { workSessions: true }
        });
        assert.ok(completeTask.aiCategory && completeTask.workSessions.some(session => session.durationMs > 0));
        const teamChat = createTeamChatService({ pool });
        const { messages } = await teamChat.listMessages(admin, 'general');
        assert.ok(messages.some(message => message.reply?.id && message.author.id === pm.id));
        const conversations = createBriaConversationRepository({ pool, workspace: 'application' });
        const actor = user => ({ ref: user.id, role: user.role, permissions: user.modulePermissions });
        const [thread] = await conversations.list(actor(admin));
        const chat = await conversations.get(actor(admin), thread.id);
        assert.deepEqual(chat.turns.map(turn => turn.role), ['user', 'assistant']);
        assert.equal(chat.turns[1].permissionChanged, false);
        assert.equal(await conversations.get(actor(pm), thread.id), null);
        for (const user of [admin, pm, producer]) assert.equal(canUseLeague(user), true);
        const gifts = await createPlatformLeagueRepository({ pool }).kudosOfMonth(bogotaDate(openTask.createdAt).slice(0, 7));
        assert.ok(gifts.some(gift => gift.receiver_member_id === producer.teamMember.id && gift.giver_member_id === pm.teamMember.id));
    } finally {
        await prisma.$disconnect();
        await pool.end();
    }
});
