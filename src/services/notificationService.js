
import prisma from '../lib/prisma.js';
import { activeTeamUserWhere, findActiveTeamUser } from './teamRosterService.js';
import { cleanNotificationPreview } from '../utils/notificationUtils.js';
import { recordOperationalTrace } from './operationalTraceService.js';
import { sendPushForNotification } from './pushNotificationService.js';
import { notificationPage, notificationPageArgs } from '../lib/notificationFeed.js';
import { normalizeNotificationPreferences } from '../lib/teamNotifications.js';
import { userCanReceiveFinancialNotices } from './teamAreaService.js';

// El historial se conserva. Los permisos actuales filtran antes de paginar, contar o marcar leído.
const visibleNotificationsWhere = async (db, userId) => {
    if (await userCanReceiveFinancialNotices(db, userId)) return { userId };
    return { userId, AND: [
        { OR: [
            { type: null },
            { type: 'CARTERA_RIESGO' }, // Riesgo operativo del PM, sin importes ni enlace a Financiero.
            { AND: [{ NOT: { type: { startsWith: 'CARTERA_' } } }, { type: { notIn: ['FORMALIZACION_PENDIENTE', 'FACTURACION_MENSUAL', 'FACTURACION_ENTREGA'] } }] },
        ] },
        { OR: [{ url: null }, { NOT: { OR: [
            { url: '/financiero' }, { url: { startsWith: '/financiero?' } },
            { url: { startsWith: '/financiero/' } }, { url: { startsWith: '/financiero#' } },
        ] } }] },
    ] };
};

export const createNotification = async (
    data,
    { db = prisma, traceRecorder = recordOperationalTrace, pushSender = sendPushForNotification } = {}
) => {
    try {
        if (!data.userId || !await findActiveTeamUser(db, data.userId)) return null;
        const notification = await db.notification.create({
            data: {
                userId: data.userId,
                message: data.message,
                type: data.type,
                relatedId: data.relatedId,
                resourceId: data.resourceId || data.relatedId,
                url: data.url || null,
                taskId: data.taskId || (data.type?.startsWith('TASK_') ? data.relatedId : null)
            }
        });
        if (typeof db.operationalTraceEvent?.create === 'function') {
            traceRecorder({
                eventType: 'NOTIFICATION_CREATED',
                actorId: data.actorId || null,
                subjectUserId: data.userId,
                taskId: notification.taskId || null,
                metadata: { notificationType: notification.type || 'GENERAL' },
                db
            }).catch((traceError) => {
                console.error('[NotificationService] Creation trace failed:', traceError?.message || traceError);
            });
        }
        Promise.resolve()
            .then(() => pushSender(notification))
            .catch((pushError) => {
                console.error('[NotificationService] Push delivery failed:', pushError?.message || pushError);
            });
        return notification;
    } catch (error) {
        console.error(`[${new Date().toISOString()}] [NotificationService] Error creating notification:`, error?.message || error);
        throw error;
    }
};

export const processMentionsAndNotifications = async (taskId, commentContent, authorId) => {
    try {
        const task = await prisma.task.findUnique({
            where: { id: taskId },
            select: { id: true, title: true, assigneeId: true }
        });
        if (!task) return;
        const commentPreview = cleanNotificationPreview(commentContent, 90);

        // Resolve assignee User ID
        let assigneeUserId = null;
        if (task.assigneeId) {
            const tm = await prisma.teamMember.findUnique({
                where: { id: task.assigneeId },
                select: { userId: true, email: true }
            });
            if (tm) {
                if (tm.userId) {
                    assigneeUserId = tm.userId;
                } else if (tm.email) {
                    const u = await prisma.user.findUnique({
                        where: { email: tm.email.trim().toLowerCase() },
                        select: { id: true }
                    });
                    if (u) assigneeUserId = u.id;
                }
            }
        }

        // Get all active users
        const allUsers = await prisma.user.findMany({
            where: activeTeamUserWhere(),
            select: { id: true, name: true, email: true }
        });

        // Track who has already been notified to avoid duplicate notifications
        const notifiedUserIds = new Set();
        if (authorId) {
            notifiedUserIds.add(authorId); // Do not notify the author
        }

        // 1. Process mentions (@User or @userId)
        for (const user of allUsers) {
            const mentionByName = `@${user.name.toLowerCase()}`;
            const mentionById = `@${user.id}`;
            const normalizedContent = commentContent.toLowerCase();

            if (normalizedContent.includes(mentionByName) || commentContent.includes(mentionById)) {
                if (!notifiedUserIds.has(user.id)) {
                    notifiedUserIds.add(user.id);
                    await createNotification({
                        userId: user.id,
                        message: `Te han mencionado en la tarea "${task.title}": "${commentPreview}"`,
                        type: 'TASK_MENTION',
                        relatedId: task.id,
                        taskId: task.id
                    });
                }
            }
        }

        // 2. Process Thread Participant notifications (TASK_COMMENT_REPLY)
        const previousComments = await prisma.taskComment.findMany({
            where: { taskId },
            select: { authorId: true }
        });
        const threadParticipants = new Set(previousComments.map(c => c.authorId).filter(Boolean));
        if (assigneeUserId) {
            threadParticipants.add(assigneeUserId);
        }
        if (authorId) {
            threadParticipants.delete(authorId);
        }

        for (const participantId of threadParticipants) {
            if (!notifiedUserIds.has(participantId)) {
                notifiedUserIds.add(participantId);
                await createNotification({
                    userId: participantId,
                    message: `Nuevo mensaje en el hilo de la tarea "${task.title}": "${commentPreview}"`,
                    type: 'TASK_COMMENT_REPLY',
                    relatedId: task.id,
                    taskId: task.id
                });
            }
        }
    } catch (err) {
        console.error("Error processing mentions and notifications:", err);
    }
};

export const markAllNotificationsAsRead = async (userId, { db = prisma } = {}) => {
    try {
        const where = { ...await visibleNotificationsWhere(db, userId), isRead: false };
        const unreadNotifications = await db.notification.findMany({
            where,
            select: { id: true, taskId: true, type: true }
        });
        const readAt = new Date();
        await db.notification.updateMany({
            where: { ...where, id: { in: unreadNotifications.map(n => n.id) } },
            data: { isRead: true, readAt }
        });
        Promise.all(unreadNotifications.map((notification) => recordOperationalTrace({
            eventType: 'NOTIFICATION_READ',
            actorId: userId,
            subjectUserId: userId,
            taskId: notification.taskId || null,
            metadata: { notificationType: notification.type || 'GENERAL' },
            occurredAt: readAt, db
        }))).catch((traceError) => {
            console.error('[NotificationService] Bulk read trace failed:', traceError?.message || traceError);
        });
    } catch (error) {
        console.error(`[${new Date().toISOString()}] [NotificationService] Error marking all as read:`, error?.message || error);
        throw error;
    }
};

/**
 * Una página del historial más el conteo real de lo que falta por leer.
 *
 * Antes eran los últimos 20 y nada más, así que con 30 sin leer diez quedaban fuera de
 * alcance para siempre: no había scroll que las trajera porque nunca salían de la base
 * (Rodny, 26 de octubre de 2026). El conteo se hace aparte, sobre todo el historial, para
 * que la campana diga la verdad y no lo que cupo en la página.
 */
export const getNotifications = async (userId, { cursor = null, unreadOnly = false, limit, db = prisma } = {}) => {
    try {
        const visible = await visibleNotificationsWhere(db, userId);
        const args = notificationPageArgs({ userId, cursor, unreadOnly, limit });
        const [rows, unreadCount] = await Promise.all([
            db.notification.findMany({ ...args, where: { ...args.where, ...visible } }),
            db.notification.count({ where: { ...visible, isRead: false } })
        ]);
        return { ...notificationPage(rows, limit), unreadCount };
    } catch (error) {
        console.error(`[${new Date().toISOString()}] [NotificationService] Error fetching notifications:`, error?.message || error);
        throw error;
    }
};

/** Lo que esa persona decidió sobre los avisos del equipo. Sin fila guardada, lo de fábrica. */
export const getNotificationPreferences = async (userId, { db = prisma } = {}) => {
    const user = await db.user.findUnique({
        where: { id: userId },
        select: { notificationPreferences: true }
    });
    return normalizeNotificationPreferences(user?.notificationPreferences);
};

/** Cada quien cambia las suyas: la ruta siempre pasa el usuario autenticado. */
export const saveNotificationPreferences = async (userId, preferences, { db = prisma } = {}) => {
    const normalized = normalizeNotificationPreferences(preferences);
    await db.user.update({ where: { id: userId }, data: { notificationPreferences: normalized } });
    return normalized;
};

export const markAsRead = async (notificationId, userId, { db = prisma } = {}) => {
    try {
        const visible = await visibleNotificationsWhere(db, userId);
        const notification = await db.notification.findFirst({
            where: { ...visible, id: notificationId, userId },
            select: { id: true, taskId: true, type: true, isRead: true }
        });
        if (!notification) return false;
        const readAt = new Date();
        const result = await db.notification.updateMany({
            where: { ...visible, id: notificationId, isRead: false },
            data: { isRead: true, readAt }
        });
        if (result.count > 0) {
            recordOperationalTrace({
                eventType: 'NOTIFICATION_READ',
                actorId: userId,
                subjectUserId: userId,
                taskId: notification.taskId || null,
                metadata: { notificationType: notification.type || 'GENERAL' },
                occurredAt: readAt, db
            }).catch((traceError) => {
                console.error('[NotificationService] Read trace failed:', traceError?.message || traceError);
            });
        }
        return result.count > 0 || notification.isRead;
    } catch (error) {
        console.error(`[${new Date().toISOString()}] [NotificationService] Error marking as read:`, error?.message || error);
        throw error;
    }
};
