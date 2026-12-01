// Cierre de mes y renovación en la banda de Administrativa (Elisa, 13 de noviembre de 2026: «que me invadan la
// pantalla, en la campanita si no entro no lo veo»). Protocolo: fuente ClientContract/ContractCycleAlert; destinataria
// Administrativa con Financiero; respuestas abrir, «Ya la revisé» y «Recordarme»; se cae solo cuando el contrato deja
// de estar vigente, se renueva o el cliente no continúa. La facturación se cae además cuando sale la cuenta de cobro del mes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { operationalNoticeMemory } from './helpers/operationalNoticeMemory.js';
import { currentImportantNotice, acknowledgeNotice, snoozeNotice } from '../src/services/importantNoticeService.js';
import { cycleBandNotice, cycleBandDigest, parseCycleSubject, isCycleNotice } from '../src/lib/contractCycleAlerts.js';
import { NOTICE_RESPONSE_POLICIES, noticeAllows } from '../src/lib/alertResponsePolicy.js';
import { noticeTraceDescription, NOTICE_TRACE_EVENTS } from '../src/lib/importantNoticeTrace.js';

const now = new Date('2026-11-13T15:00:00Z');
const contract = { id: 'k-1', clientId: 'c-1', status: 'ACTIVO', startDate: '2026-01-01', endDate: '2026-12-15', cutDay: 1, renewalDecision: 'PENDIENTE' };

function fixture({ kind = 'CICLO_FACTURACION', subjectId = 'CICLO:k-1' } = {}) {
    const f = operationalNoticeMemory();
    f.actor.modulePermissions.financiero = true;
    f.actor.teamMember.areas = ['ADMINISTRATIVA'];
    f.data.teamMember[0].areas = ['ADMINISTRATIVA'];
    f.data.clientContract.push({ ...contract, client: { name: 'Bonsai', isArchived: false } });
    f.data.importantNotice.push({ id: 'ciclo', userId: f.actor.id, kind, subjectId, level: 'IMPORTANTE', label: 'Facturación · Bonsai',
        message: 'El mes de Bonsai cierra el 30 de noviembre: revisa su facturación.', url: '/financiero?tab=cartera', resolvedAt: null, createdAt: new Date('2026-11-12') });
    return f;
}

test('la regla: facturación en coral, renovación verde a 30 y coral a 15, el contrato como asunto', () => {
    const billing = cycleBandNotice({ step: 'FACTURACION', close: '2026-11-30' }, contract, { clientName: 'Bonsai' });
    assert.deepEqual(billing, { kind: 'CICLO_FACTURACION', level: 'IMPORTANTE', subjectId: 'CICLO:k-1', label: 'Facturación · Bonsai',
        message: 'El mes de Bonsai cierra el 30 de noviembre: revisa su facturación.', url: '/financiero?tab=cartera&clientes=c-1' });
    const thirty = cycleBandNotice({ step: 'RENOVACION_30', endDate: '2026-12-15' }, contract, { clientName: 'Bonsai', operationUrl: '/clientes/operacion/bonsai' });
    const fifteen = cycleBandNotice({ step: 'RENOVACION_15', endDate: '2026-12-15' }, contract, { clientName: 'Bonsai', operationUrl: '/clientes/operacion/bonsai' });
    assert.equal(thirty.level, 'SEGUIMIENTO'); assert.equal(fifteen.level, 'IMPORTANTE');
    assert.equal(thirty.subjectId, fifteen.subjectId, 'el de los 15 días reemplaza al de los 30');
    assert.equal(fifteen.url, '/clientes/operacion/bonsai');
    assert.equal(cycleBandNotice({ step: 'REVISION' }, contract, {}), null, 'lo del project manager ya está en la banda por los avisos operativos');
    assert.deepEqual(parseCycleSubject('RENOV:k-1'), { contractId: 'k-1', renewal: true });
    assert.equal(parseCycleSubject(cycleBandDigest('FACTURACION', 5, '2026-11-29').subjectId), null, 'el resumen lo decide la persona');
    assert.ok(isCycleNotice({ kind: 'CICLO_RENOVACION' }) && !isCycleNotice({ kind: 'CARTERA_MENSUAL' }));
});

test('el protocolo está declarado: abrir, acuse personal y posponer; sin gestión ni cierre de oportunidad', () => {
    for (const kind of ['CICLO_FACTURACION', 'CICLO_RENOVACION']) {
        assert.equal(NOTICE_RESPONSE_POLICIES[kind].family, 'CYCLE');
        assert.deepEqual([...NOTICE_RESPONSE_POLICIES[kind].actions], ['open', 'acknowledge', 'snooze']);
        assert.match(NOTICE_RESPONSE_POLICIES[kind].explanation, /acuse personal/);
        assert.equal(noticeAllows({ kind }, 'follow-up'), false);
    }
    assert.match(noticeTraceDescription(NOTICE_TRACE_EVENTS.CLOSED, { outcome: 'REVISADO', subject: 'Bonsai' }, { actor: 'Elisa' }), /Elisa anotó desde la banda que revisó Bonsai/);
    assert.match(noticeTraceDescription(NOTICE_TRACE_EVENTS.CLEARED, { kind: 'CICLO_RENOVACION', reason: 'CONTRATO_ACTUALIZADO', subject: 'Bonsai' }, { subject: 'Elisa' }), /se renovó o el cliente no continúa/);
});

test('solo Administrativa con Financiero lo ve; «Ya la revisé» es un acuse y queda en la traza, no en el contrato', async () => {
    const { db, data, actor } = fixture();
    const before = JSON.stringify(data.clientContract);
    const { notice } = await currentImportantNotice(db, actor.id, now);
    assert.equal(notice?.kind, 'CICLO_FACTURACION');
    await acknowledgeNotice(db, 'ciclo', actor, { now });
    assert.equal(data.importantNotice[0].resolution, 'REVISADO');
    assert.equal(JSON.stringify(data.clientContract), before, 'el acuse no toca el contrato ni emite nada');
    assert.equal(data.accountsReceivable.length, 0);

    const other = fixture();
    other.data.teamMember[0].areas = ['PROJECT_MANAGEMENT'];
    assert.equal((await currentImportantNotice(other.db, other.actor.id, now)).notice, null, 'a quien no es Administrativa no se le muestra');
    await assert.rejects(acknowledgeNotice(other.db, 'ciclo', other.actor, { now }), { statusCode: 403 });

    const noFinance = fixture();
    noFinance.actor.modulePermissions.financiero = false;
    assert.equal((await currentImportantNotice(noFinance.db, noFinance.actor.id, now)).notice, null, 'el área sin el permiso no recibe avisos financieros');
});

test('se cae solo cuando el contrato deja de estar vigente o se renovó; posponer lo conserva', async () => {
    const ended = fixture();
    ended.data.clientContract[0].status = 'TERMINADO';
    assert.equal((await currentImportantNotice(ended.db, ended.actor.id, now)).notice, null);
    assert.equal(ended.data.importantNotice[0].resolution, 'YA_ATENDIDO');

    const renewed = fixture({ kind: 'CICLO_RENOVACION', subjectId: 'RENOV:k-1' });
    renewed.data.clientContract.push({ id: 'k-2', clientId: 'c-1', status: 'ACTIVO', startDate: '2026-12-16', endDate: null });
    assert.equal((await currentImportantNotice(renewed.db, renewed.actor.id, now)).notice, null, 'el contrato siguiente retira el aviso de renovación');

    const declined = fixture({ kind: 'CICLO_RENOVACION', subjectId: 'RENOV:k-1' });
    declined.data.clientContract[0].renewalDecision = 'NO_RENOVAR';
    assert.equal((await currentImportantNotice(declined.db, declined.actor.id, now)).notice, null, 'no renovar confirmado retira el aviso');

    const stillBilling = fixture();
    stillBilling.data.clientContract.push({ id: 'k-2', clientId: 'c-1', status: 'ACTIVO', startDate: '2026-12-16', endDate: null });
    assert.equal((await currentImportantNotice(stillBilling.db, stillBilling.actor.id, now)).notice?.kind, 'CICLO_FACTURACION', 'un contrato siguiente no exime de facturar el mes vigente');

    const snoozed = fixture();
    const { snoozedUntil } = await snoozeNotice(snoozed.db, 'ciclo', { option: '7d' }, snoozed.actor, { now });
    assert.equal(snoozedUntil.toISOString(), '2026-11-20T13:00:00.000Z');
    assert.equal(snoozed.data.importantNotice[0].resolvedAt, null);
    const digest = fixture({ subjectId: 'CICLO:RESUMEN:2026-11' });
    assert.equal((await currentImportantNotice(digest.db, digest.actor.id, now)).notice?.id, 'ciclo', 'el resumen no se cae solo');
});

// Rodny, 30 de noviembre de 2026: el aviso se cae solo cuando sale la cuenta de cobro del mes; el resumen se actualiza
// con las que siguen sin emitir.
test('la facturación se cae al emitir la cuenta de cobro; el resumen dice cuántas faltan', async () => {
    const single = fixture();
    single.data.contractCycleAlert.push({ id: 'p-1', contractId: 'k-1', cycleKey: '2026-11-01', step: 'FACTURACION', sentAt: new Date('2026-11-12') });
    assert.equal((await currentImportantNotice(single.db, single.actor.id, now)).notice?.id, 'ciclo', 'sin cuenta emitida sigue');
    single.data.accountsReceivable.push({ id: 'r-1', clientId: 'c-1', kind: 'CLIENTE', period: new Date('2026-12-01'), issuedAt: new Date('2026-11-13') });
    assert.equal((await currentImportantNotice(single.db, single.actor.id, now)).notice, null);
    assert.equal(single.data.importantNotice[0].resolution, 'YA_ATENDIDO');

    const digest = fixture({ subjectId: 'CICLO:RESUMEN:2026-11' });
    const created = digest.data.importantNotice[0].createdAt;
    Object.assign(digest.data.importantNotice[0], { label: 'Facturación · 4 cuentas', message: '4 cuentas están cerrando el mes sin su cuenta de cobro emitida: revisa su facturación.' });
    for (const id of ['1', '2', '3', '4']) {
        if (id !== '1') digest.data.clientContract.push({ ...contract, id: `k-${id}`, clientId: `c-${id}`, client: { name: id === '4' ? 'MIO' : `Cliente ${id}`, isArchived: false } });
        digest.data.contractCycleAlert.push({ id: `p-${id}`, contractId: `k-${id}`, cycleKey: '2026-11-01', step: 'FACTURACION', sentAt: created });
    }
    for (const id of ['1', '2', '3']) digest.data.accountsReceivable.push({ id: `r-${id}`, clientId: `c-${id}`, kind: 'CLIENTE', period: new Date('2026-11-01'), issuedAt: new Date('2026-11-10') });
    const shown = (await currentImportantNotice(digest.db, digest.actor.id, now)).notice;
    assert.equal(shown.label, 'Facturación · MIO');
    assert.match(shown.message, /La cuenta de cobro de MIO sigue sin emitir/);
    assert.equal(shown.url, '/financiero?tab=cartera&clientes=c-4', 'el botón abre Cartera con la que falta');
    digest.data.accountsReceivable.push({ id: 'r-4', clientId: 'c-4', kind: 'CLIENTE', period: new Date('2026-12-01'), issuedAt: new Date('2026-11-13') });
    assert.equal((await currentImportantNotice(digest.db, digest.actor.id, now)).notice, null);
});

test('el aviso de un proyecto entregado se cae al emitir una cuenta de cobro del cliente o al deshacer la entrega', async () => {
    const f = fixture({ kind: 'CICLO_ENTREGA', subjectId: 'ENTREGA:p-1' });
    f.data.projectOperation = [{ id: 'p-1', clientId: 'c-1', title: 'Catálogo', deliveredAt: new Date('2026-11-12T15:00:00Z') }];
    f.db.projectOperation = { findUnique: async ({ where }) => f.data.projectOperation.find(row => row.id === where.id) || null };
    f.data.accountsReceivable.push({ id: 'vieja', clientId: 'c-1', kind: 'CLIENTE', issuedAt: new Date('2026-11-01') });
    assert.equal((await currentImportantNotice(f.db, f.actor.id, now)).notice?.kind, 'CICLO_ENTREGA', 'una cuenta de antes de la entrega no cuenta');
    f.data.accountsReceivable.push({ id: 'nueva', clientId: 'c-1', kind: 'CLIENTE', issuedAt: new Date('2026-11-13T14:00:00Z') });
    assert.equal((await currentImportantNotice(f.db, f.actor.id, now)).notice, null);

    const undone = fixture({ kind: 'CICLO_ENTREGA', subjectId: 'ENTREGA:p-1' });
    undone.db.projectOperation = { findUnique: async () => ({ id: 'p-1', clientId: 'c-1', title: 'Catálogo', deliveredAt: null }) };
    assert.equal((await currentImportantNotice(undone.db, undone.actor.id, now)).notice, null);
});

// Elisa, 1 de diciembre de 2026: «las notificaciones no me llevan a ver lo que notifican. ¿Cuáles son esos 5 clientes?».
test('el resumen de renovaciones dice cuáles son, abre Operación con esos clientes y se cae cuando ya no queda ninguno', async () => {
    const digest = fixture({ kind: 'CICLO_RENOVACION', subjectId: 'RENOV:RESUMEN:RENOVACION_30:2026-11' });
    const created = digest.data.importantNotice[0].createdAt;
    Object.assign(digest.data.importantNotice[0], { label: 'Renovaciones · 5 contratos', message: '5 contratos terminan en menos de 30 días: activa su renovación.', url: '/clientes' });
    for (const id of ['1', '2', '3', '4', '5']) {
        if (id !== '1') digest.data.clientContract.push({ ...contract, id: `k-${id}`, clientId: `c-${id}`, client: { name: `Cliente ${id}`, isArchived: false } });
        digest.data.contractCycleAlert.push({ id: `p-${id}`, contractId: `k-${id}`, cycleKey: 'RENOVACION', step: 'RENOVACION_30', sentAt: created });
    }
    digest.data.clientContract.find((row) => row.id === 'k-1').client = { name: 'Bonsai', isArchived: false };
    const shown = (await currentImportantNotice(digest.db, digest.actor.id, now)).notice;
    assert.equal(shown.label, 'Renovaciones · 5 contratos');
    assert.match(shown.message, /^5 contratos terminan en menos de 30 días: Bonsai, Cliente 2, Cliente 3, Cliente 4 y Cliente 5\. Activa su renovación\.$/);
    assert.equal(shown.url, '/clientes?tab=operacion&clientes=c-1,c-2,c-3,c-4,c-5');
    assert.equal(shown.actionLabel, 'Ver los clientes');

    // Uno renovó y otro no continúa: el resumen se queda con los que faltan.
    digest.data.clientContract.push({ ...contract, id: 'k-6', clientId: 'c-2', startDate: '2026-12-16', client: { name: 'Cliente 2', isArchived: false } });
    digest.data.clientContract.find((row) => row.id === 'k-3').renewalDecision = 'NO_RENOVAR';
    const fewer = (await currentImportantNotice(digest.db, digest.actor.id, now)).notice;
    assert.equal(fewer.label, 'Renovaciones · 3 contratos');
    assert.equal(fewer.url, '/clientes?tab=operacion&clientes=c-1,c-4,c-5');

    for (const id of ['1', '4', '5']) digest.data.clientContract.find((row) => row.id === `k-${id}`).status = 'TERMINADO';
    assert.equal((await currentImportantNotice(digest.db, digest.actor.id, now)).notice, null);
});
