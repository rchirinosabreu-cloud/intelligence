// ¿Ya salió la cuenta de cobro del mes? Lo leen el reloj de cierre mensual (para no pedir la facturación de una cuenta
// ya emitida) y la banda (para quitar el aviso en cuanto se emite). Regla en `isCycleBilled`.
import { isCycleBilled } from '../lib/contractCycleAlerts.js';

const monthOf = (period) => {
    const date = period instanceof Date ? period : new Date(period);
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 7);
};

/** Meses («AAAA-MM») de las cuentas de cobro emitidas de cada cliente, de los últimos meses. */
export const issuedMonthsByClient = async (db, clientIds, today) => {
    const byClient = new Map();
    const ids = [...new Set(clientIds.filter(Boolean))];
    if (!ids.length || typeof db.accountsReceivable?.findMany !== 'function') return byClient;
    const [year, month] = String(today).split('-').map(Number);
    const since = new Date(Date.UTC(year, month - 4, 1));
    const rows = await db.accountsReceivable.findMany({
        where: { clientId: { in: ids }, kind: 'CLIENTE', issuedAt: { not: null }, period: { gte: since } },
        select: { clientId: true, period: true, issuedAt: true }
    });
    for (const row of rows) {
        const key = row.issuedAt ? monthOf(row.period) : null;
        if (!key) continue;
        if (!byClient.has(row.clientId)) byClient.set(row.clientId, []);
        byClient.get(row.clientId).push(key);
    }
    return byClient;
};

export const clientCycleBilled = (issued, clientId, cycleStart) => isCycleBilled(cycleStart, issued.get(clientId) || []);
