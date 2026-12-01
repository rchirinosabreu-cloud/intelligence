// Avisos de cierre mensual y de renovación (punto 5 de la solicitud de Elisa; Rodny, 29 de octubre de 2026). Un reloj en
// horario hábil mira el contrato vigente de cada cliente y avisa por la campana al project manager de la cuenta y al
// área Administrativa y contable, según el paso (regla en src/lib/contractCycleAlerts.js). Lo ya avisado queda en
// `ContractCycleAlert`, una fila por contrato, mes y paso: nada se repite aunque el reloj corra dos veces.
import prisma from '../lib/prisma.js';
import { createNotification } from './notificationService.js';
import { activeAreaUserIds } from './teamAreaService.js';
import { isWorkingTime } from '../lib/briaNudges.js';
import { issuedMonthsByClient, clientCycleBilled } from './cycleBillingState.js';
import { contractCycleAlerts, cycleAlertText, cycleDigest, cycleBandNotice, cycleBandDigest, digestClientsUrl, addDays } from '../lib/contractCycleAlerts.js';
import { queueImportantNotice } from './importantNoticeService.js';

export const CYCLE_CLOSE_TYPE = 'CIERRE_MENSUAL';
export const BILLING_REVIEW_TYPE = 'FACTURACION_MENSUAL';
export const RENEWAL_TYPE = 'RENOVACION_CONTRATO';
const CHECK_MS = 30 * 60 * 1000;
const DIGEST_THRESHOLD = 3;

const typeOf = (step) => (step === 'FACTURACION' ? BILLING_REVIEW_TYPE : step.startsWith('RENOVACION') ? RENEWAL_TYPE : CYCLE_CLOSE_TYPE);
const bogotaToday = (now) => new Date(now.getTime() - 5 * 3600 * 1000).toISOString().slice(0, 10);

/** El contrato vigente de cada cliente: el de inicio más reciente que ya empezó. */
export const currentContracts = (contracts, today) => {
    const byClient = new Map();
    for (const contract of contracts) {
        if (!contract.startDate || contract.startDate > today) continue;
        const kept = byClient.get(contract.clientId);
        if (!kept || contract.startDate > kept.startDate) byClient.set(contract.clientId, contract);
    }
    return [...byClient.values()];
};

/** Una pasada del reloj. Primero se anota el paso (la fila única es la cerradura) y después se avisa. */
export const runContractCycleAlerts = async (db = prisma, { now = new Date(), notify = createNotification, queueBand = queueImportantNotice, log = console.error, info = console.log } = {}) => {
    const today = bogotaToday(now);
    const contracts = await db.clientContract.findMany({
        select: {
            id: true, clientId: true, status: true, startDate: true, endDate: true, cutDay: true, monthlyReport: true, renewalDecision: true,
            client: {
                select: {
                    id: true, name: true, slug: true, isArchived: true,
                    monthlyCloses: { where: { year: { gte: Number(today.slice(0, 4)) - 1 } }, select: { year: true, month: true } },
                    monthlyReports: { where: { year: { gte: Number(today.slice(0, 4)) - 1 } }, select: { year: true, month: true, status: true } },
                    projectManager: { select: { userId: true, isActive: true } },
                    // El community manager de la cuenta (30 de octubre de 2026): cerrar el mes es de los dos.
                    responsible: { select: { userId: true, isActive: true } }
                }
            }
        }
    });
    const administrative = await activeAreaUserIds(db, 'ADMINISTRATIVA', { module: 'financiero' });
    let projectManagement = null;
    const pmOf = async (client) => {
        const pm = client?.projectManager;
        if (pm?.userId && pm.isActive !== false) return [pm.userId];
        projectManagement ||= await activeAreaUserIds(db, 'PROJECT_MANAGEMENT');
        return projectManagement;
    };

    // Lo que le toca a cada persona en este pase, por paso: se reparte al final para poder resumir.
    const outbox = new Map();
    const queue = (userId, step, item) => {
        if (!outbox.has(userId)) outbox.set(userId, new Map());
        const bySteps = outbox.get(userId);
        if (!bySteps.has(step)) bySteps.set(step, []);
        bySteps.get(step).push(item);
    };
    let sent = 0;
    const current = currentContracts(contracts, today);
    const issued = await issuedMonthsByClient(db, current.map((contract) => contract.clientId), today);
    for (const contract of current) {
        if (contract.client?.isArchived) continue;
        for (const alert of contractCycleAlerts(contract, today)) {
            const sameCycle = row => row.year === alert.cycle?.year && row.month === alert.cycle?.month;
            if (alert.step !== 'FACTURACION' && alert.cycle && contract.client?.monthlyCloses?.some(sameCycle)) continue;
            if (alert.step === 'FACTURACION' && clientCycleBilled(issued, contract.clientId, alert.cycleKey)) continue;
            if (alert.step === 'INFORME' && contract.client?.monthlyReports?.some(row => sameCycle(row) && row.status === 'ENVIADO')) continue;
            if (alert.step.startsWith('RENOVACION') && contracts.some(next => next.clientId === contract.clientId && next.id !== contract.id
                && next.status === 'ACTIVO' && next.startDate > contract.startDate && next.startDate <= addDays(contract.endDate, 1)
                && (!next.endDate || next.endDate > contract.endDate))) continue;
            try {
                await db.contractCycleAlert.create({ data: { contractId: contract.id, cycleKey: alert.cycleKey, step: alert.step, sentAt: now } });
            } catch (error) {
                if (error?.code === 'P2002') continue;
                throw error;
            }
            sent += 1;
            const message = cycleAlertText(alert, contract.client?.name);
            const operationUrl = contract.client?.slug ? `/clientes/operacion/${contract.client.slug}` : '/clientes';
            const recipients = new Map();
            if (alert.audience.includes('PM')) for (const userId of await pmOf(contract.client)) recipients.set(userId, operationUrl);
            // El community manager de esa cuenta, sin respaldo por área: si no lo tiene, el aviso es del PM.
            const cm = contract.client?.responsible;
            if (alert.audience.includes('CM') && cm?.userId && cm.isActive !== false && !recipients.has(cm.userId)) recipients.set(cm.userId, operationUrl);
            if (alert.audience.includes('ADMINISTRATIVA')) for (const userId of administrative) if (!recipients.has(userId)) recipients.set(userId, digestClientsUrl(alert.step, [contract.clientId]));
            if (!recipients.size) log(`[Cierre mensual] ${contract.client?.name || contract.clientId}: el aviso ${alert.step} no tiene a quién llegar.`);
            const band = cycleBandNotice(alert, contract, { clientName: contract.client?.name, operationUrl });
            for (const [userId, url] of recipients) queue(userId, alert.step, { message, url, relatedId: contract.clientId, band, clientName: contract.client?.name || null });
        }
    }

    const deliver = async (data) => {
        try {
            return await notify(data);
        } catch (error) {
            log('[Cierre mensual] Aviso no entregado:', error?.message || error);
            return null;
        }
    };
    // Además de la campana, a Administrativa se le queda en la banda hasta que decida (Elisa, 13 de noviembre de
    // 2026). Un aviso de banda que no se guarda nunca frena la campana ni a los demás.
    const administrativeSet = new Set(administrative);
    const toBand = async (userId, data, bell) => {
        if (!data || !administrativeSet.has(userId)) return;
        try {
            await queueBand(db, { userId, ...data, notificationId: bell?.id || null }, now);
        } catch (error) {
            log('[Cierre mensual] Aviso de banda no guardado:', error?.message || error);
        }
    };
    for (const [userId, bySteps] of outbox) {
        for (const [step, items] of bySteps) {
            const type = typeOf(step);
            if (items.length > DIGEST_THRESHOLD) {
                const clients = items.map((item) => ({ id: item.relatedId, name: item.clientName }));
                const digest = cycleBandDigest(step, items.length, today, clients);
                const bell = await deliver({ userId, type, ...cycleDigest(step, clients) });
                await toBand(userId, digest, bell);
                continue;
            }
            for (const { band, clientName: _name, ...item } of items) {
                const bell = await deliver({ userId, type, ...item });
                await toBand(userId, band, bell);
            }
        }
    }
    if (sent) info(`[Cierre mensual] ${sent} ${sent === 1 ? 'aviso' : 'avisos'} de cierre o renovación en este pase.`);
    return { sent };
};

/** El reloj: cada media hora, solo en horario hábil de Bogotá. */
export const initContractCycleAlertScheduler = ({ db = prisma, interval = CHECK_MS } = {}) => {
    const run = () => {
        const now = new Date();
        if (!isWorkingTime(now)) return;
        runContractCycleAlerts(db, { now }).catch((error) => console.error('[Cierre mensual] Avisos de cierre y renovación:', error?.message || error));
    };
    const startup = setTimeout(run, 60_000);
    startup.unref?.();
    const timer = setInterval(run, interval);
    timer.unref?.();
    console.log('[Cierre mensual] Avisos de cierre mensual y renovación activos (cada 30 minutos, horario hábil).');
    return timer;
};
