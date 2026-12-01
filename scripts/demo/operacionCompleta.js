import { addBusinessDays, bogotaDate } from '../../src/lib/colombiaBusinessDays.js';
import { createBriaConversationRepository } from '../../src/services/briaConversationRepository.js';
import { createPlatformLeagueRepository } from '../../src/services/platformLeagueRepository.js';
import { createTeamChatService } from '../../src/services/teamChatService.js';

const MINUTE = 60_000;

export function demoCalendar(now) {
    const month = bogotaDate(now).slice(0, 7);
    const reviewDay = addBusinessDays(month + '-01', 1);
    const shootDay = addBusinessDays(reviewDay, 2);
    const events = [
        { title: 'Revisión de la carta de temporada', type: 'MEETING', people: ['valentina', 'mateo', 'juliana'],
            description: 'Acordar con Café Altura las bebidas que aparecerán en la sesión de fotografía.',
            startAt: new Date(reviewDay + 'T15:00:00Z'), minutes: 45 },
        { title: 'Fotografía del tostado de Café Altura', type: 'PRODUCTION', people: ['sofia', 'juliana'],
            description: 'Fotografiar la preparación del café y los detalles del empaque para la parrilla.',
            startAt: new Date(shootDay + 'T14:00:00Z'), minutes: 90 },
        { title: 'Preparar el guion de la cata', type: 'PROJECT', people: ['laura'],
            description: 'Escribir los tres pasos de la cata para que el equipo pueda grabarlos.',
            startAt: new Date(now.getTime() - 15 * MINUTE), minutes: 45 }
    ];
    return events.map(({ minutes, ...event }) => ({ ...event, endAt: new Date(event.startAt.getTime() + minutes * MINUTE) }));
}

async function seedCalendarAndTasks(db, { now, users, members, clientId }) {
    const { valentina, mateo, sofia } = users;
    for (const { people, ...event } of demoCalendar(now)) {
        const booking = await db.operationalEvent.create({ data: {
            ...event, createdById: mateo.id, memberIds: people.map(key => members[key].id)
        } });
        if (event.type === 'PRODUCTION') {
            await db.productionDay.create({ data: {
                eventId: booking.id, clientId, date: bogotaDate(event.startAt), title: event.title,
                location: 'Mesa de cata de Café Altura', linkedById: mateo.id, linkedByName: mateo.name
            } });
        }
    }
    const startedAt = new Date(now.getTime() - 35 * MINUTE);
    const task = await db.task.create({ data: {
        title: 'Cerrar la lista de tomas de la cata', clientId, creatorId: mateo.id, assigneeId: members.sofia.id,
        status: 'REALIZADA', completedAt: now, dueDate: now, createdAt: startedAt,
        accumulatedWorkMs: now - startedAt, aiCategory: 'Producción Audiovisual', aiComplexity: 'MEDIA',
        comments: 'Quedaron tres planos en el guion: molienda, filtrado y presentación.'
    } });
    const cycle = await db.taskWorkCycle.create({ data: {
        taskId: task.id, sequence: 1, kind: 'INITIAL', openedById: sofia.id, openedAt: startedAt,
        closedById: sofia.id, closedAt: now, closeReason: 'COMPLETED'
    } });
    await db.taskWorkSession.create({ data: {
        taskId: task.id, cycleId: cycle.id, workerId: members.sofia.id, startedById: sofia.id, endedById: sofia.id,
        startedAt, endedAt: now, durationMs: now - startedAt, closeReason: 'COMPLETED'
    } });
    await db.task.create({ data: {
        title: 'Aprobar el guion de la cata', clientId, creatorId: mateo.id, assigneeId: members.valentina.id,
        status: 'PENDIENTE', priority: 'ALTA', dueDate: new Date(now.getTime() + 90 * MINUTE),
        // Recién asignada y aún sin clasificar: el Observer puede detectar el pendiente en Manager.
        createdAt: now,
        taskComments: { create: { authorId: mateo.id, content: 'Falta elegir el plano de apertura: servir el café o mostrar la molienda.' } }
    } });
}

/** El ejecutable llama este paso tras validar el modo demo, la base vacía y la identidad de las cuentas. */
export async function seedDemoOperations({ prisma, pool, dataset, users, members, clients }) {
    const now = dataset.now;
    // Solo las personas ficticias que participan reciben la liga. El resto de permisos queda como se dio de alta.
    const actors = {};
    await prisma.$transaction(async db => {
        await seedCalendarAndTasks(db, { now, users, members, clientId: clients['cafe-altura'].id });
        await db.userNote.create({ data: {
            userId: users.valentina.id, title: 'Para la revisión de la cata',
            content: 'Comparar las dos aperturas del guion y llevar una decisión al equipo de Café Altura.'
        } });
        for (const key of ['valentina', 'mateo', 'sofia']) {
            const user = users[key];
            actors[key] = await db.user.update({ where: { id: user.id }, data: { modulePermissions: { ...user.modulePermissions, liga: true } } });
        }
    }, { timeout: 30_000 });

    // El historial usa el mismo propietario y la misma huella de permisos que leerá la sesión.
    // Son textos escritos para Faro. Ningún turno pide al modelo que responda o que ejecute acciones.
    const conversations = createBriaConversationRepository({ pool, workspace: 'application' });
    for (const [key, question, answer] of [
        ['valentina', '¿Qué tengo que revisar en la cata de Café Altura?', 'En tu tarea queda elegir el plano de apertura. Sofía ya cerró la lista de tomas.'],
        ['mateo', '¿Cómo organizamos la sesión del tostado?', 'En el calendario están la revisión de la carta y la sesión de fotografía con Sofía y Juliana.']
    ]) {
        const user = actors[key];
        const actor = { ref: user.id, role: user.role, permissions: user.modulePermissions };
        const thread = await conversations.create(actor);
        await conversations.append(actor, thread.id, thread.revision, question, { answer });
    }
    await createPlatformLeagueRepository({ pool }).giveKudos({
        giver_member_id: members.mateo.id, receiver_member_id: members.sofia.id,
        note: 'Preparaste la lista de tomas para que pudiéramos decidir el plano de apertura.', created_at: now
    });
    const chat = createTeamChatService({ pool });
    const message = await chat.sendMessage(users.sofia, 'general', {
        requestId: 'faro-lista-de-tomas', format: 'TEXT', content: 'Ya está lista la secuencia de tres planos para la cata.'
    });
    await chat.sendMessage(users.mateo, 'general', {
        requestId: 'faro-respuesta-tomas', format: 'TEXT', replyToId: message.id,
        content: 'Gracias, Sofía. La dirección tiene el guion para escoger la apertura.'
    });

    // Manager calcula sus señales a partir de los ciclos, tareas y sesiones de la propia demo.
    const { reconcileBriaObserver } = await import('../../src/services/briaObserverService.js');
    await reconcileBriaObserver({ db: prisma, now });
}
