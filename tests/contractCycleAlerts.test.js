import test from 'node:test';
import assert from 'node:assert/strict';
import { contractCycleAlerts, cycleAlertText, cycleDigestText, isCycleBilled } from '../src/lib/contractCycleAlerts.js';
import { currentContracts, runContractCycleAlerts } from '../src/services/contractCycleAlertService.js';

// Punto 5 de la solicitud de Elisa (29 de octubre de 2026): avisos antes del cierre de cada mes y antes de que termine el
// contrato, al project manager y a Administrativa y contable, según el paso.

const contract = (over = {}) => ({ id: 'k-1', clientId: 'c-1', status: 'ACTIVO', startDate: '2026-01-01', endDate: null, cutDay: 1, monthlyReport: false, ...over });
const steps = (alerts) => alerts.map((alert) => alert.step);

test('antes del cierre: revisar a 3 días, informe y facturación a 2, consolidar el día del cierre', () => {
    assert.deepEqual(steps(contractCycleAlerts(contract(), '2026-10-27')), [], 'a 4 días no hay nada');
    assert.deepEqual(steps(contractCycleAlerts(contract(), '2026-10-28')), ['REVISION']);
    assert.deepEqual(steps(contractCycleAlerts(contract(), '2026-10-29')), ['REVISION', 'FACTURACION'], 'sin informe contratado no se pide el informe');
    assert.deepEqual(steps(contractCycleAlerts(contract({ monthlyReport: true }), '2026-10-29')), ['REVISION', 'INFORME', 'FACTURACION']);
    assert.deepEqual(steps(contractCycleAlerts(contract(), '2026-10-31')), ['REVISION', 'FACTURACION', 'CIERRE']);
    const close = contractCycleAlerts(contract(), '2026-10-31').find((alert) => alert.step === 'CIERRE');
    assert.equal(close.close, '2026-10-31');
    assert.equal(close.cycleKey, '2026-10-01', 'el mes se identifica por su inicio');
});

test('el cierre de un sábado se avisa el lunes; pasada la ventana, ya no', () => {
    // Los avisos de antes del cierre siguen vivos dos días después, por si una corrección tardía del contrato
    // los dejó sin ventana (Bonsai, 9 de noviembre de 2026); quién ya los recibió lo filtra el servicio.
    assert.deepEqual(steps(contractCycleAlerts(contract(), '2026-11-02')), ['REVISION', 'FACTURACION', 'CIERRE']);
    assert.equal(contractCycleAlerts(contract(), '2026-11-02').find((alert) => alert.step === 'CIERRE').cycleKey, '2026-10-01', 'es el cierre de octubre');
    assert.deepEqual(steps(contractCycleAlerts(contract(), '2026-11-03')), ['CIERRE'], 'a los tres días solo queda el cierre');
    assert.deepEqual(steps(contractCycleAlerts(contract(), '2026-11-04')), []);
});

test('el mes sigue el día de corte del contrato y se acorta si el contrato termina antes', () => {
    const fifteen = contractCycleAlerts(contract({ cutDay: 15 }), '2026-11-11');
    assert.deepEqual(steps(fifteen), ['REVISION']);
    assert.equal(fifteen[0].close, '2026-11-14', 'empieza el 15, cierra el 14');

    const ending = contractCycleAlerts(contract({ endDate: '2026-11-20' }), '2026-11-17');
    assert.deepEqual(steps(ending), ['REVISION', 'RENOVACION_15']);
    assert.equal(ending[0].close, '2026-11-20');
});

test('renovación: a 30 días al project manager y a Administrativa; a 15, a Administrativa', () => {
    const thirty = contractCycleAlerts(contract({ endDate: '2026-11-30' }), '2026-11-05');
    assert.deepEqual(thirty.map((alert) => [alert.step, alert.audience]), [['RENOVACION_30', ['PM', 'ADMINISTRATIVA']]]);
    assert.deepEqual(steps(contractCycleAlerts(contract({ endDate: '2026-11-30' }), '2026-10-30')), ['REVISION', 'FACTURACION'], 'a 31 días todavía no');
    assert.deepEqual(contractCycleAlerts(contract({ endDate: '2026-11-30' }), '2026-11-16').filter((alert) => alert.step.startsWith('RENOVACION')).map((alert) => [alert.step, alert.audience]), [['RENOVACION_15', ['ADMINISTRATIVA']]]);
    assert.deepEqual(steps(contractCycleAlerts(contract({ endDate: '2026-10-20' }), '2026-10-28')), [], 'un contrato que ya terminó no avisa');
});

test('stand by, terminado o sin empezar: nada', () => {
    assert.deepEqual(contractCycleAlerts(contract({ status: 'STAND_BY' }), '2026-10-28'), []);
    assert.deepEqual(contractCycleAlerts(contract({ status: 'TERMINADO' }), '2026-10-28'), []);
    assert.deepEqual(contractCycleAlerts(contract({ startDate: '2026-11-01' }), '2026-10-28'), []);
});

test('los textos dicen la fecha y nunca una cifra', () => {
    const alert = contractCycleAlerts(contract(), '2026-10-28')[0];
    assert.equal(cycleAlertText(alert, 'Café Altura'), 'El mes de Café Altura cierra el 31 de octubre: revisa contenidos, jornadas y pendientes.');
    assert.equal(cycleAlertText({ step: 'RENOVACION_30', endDate: '2026-11-30' }, 'Café Altura'), 'El contrato de Café Altura termina el 30 de noviembre: activa la gestión de renovación.');
    assert.match(cycleDigestText('REVISION', 8), /^8 cuentas cierran el mes en tres días/);
});

test('el contrato vigente es el de inicio más reciente que ya empezó', () => {
    const list = [
        contract({ id: 'old', startDate: '2025-01-01' }),
        contract({ id: 'now', startDate: '2026-01-01' }),
        contract({ id: 'future', startDate: '2026-12-01' }),
        contract({ id: 'other', clientId: 'c-2', startDate: '2026-03-01' })
    ];
    assert.deepEqual(currentContracts(list, '2026-10-28').map((item) => item.id).sort(), ['now', 'other']);
});

const NOW = new Date('2026-10-29T15:00:00Z');
const team = [
    { id: 'u-elisa', teamMember: { role: 'Coordinadora Administrativa y Contable', areas: ['ADMINISTRATIVA'], isActive: true } },
    { id: 'u-kamila', teamMember: { role: 'Project Manager', areas: ['PROJECT_MANAGEMENT'], isActive: true } },
    { id: 'u-rodny', teamMember: { role: 'Project Manager', areas: ['PROJECT_MANAGEMENT', 'DIRECCION'], isActive: true } }
].map(person => ({ ...person, role: 'EDITOR', isActive: true, modulePermissions: { financiero: ['u-elisa', 'u-francisco', 'u-rodny'].includes(person.id) }, teamMember: { ...person.teamMember, isActive: true } }));
const clientOf = (id, over = {}) => ({ id, name: `Cliente ${id}`, slug: `cliente-${id}`, isArchived: false, projectManager: { userId: 'u-kamila', isActive: true }, ...over });
const fakeDb = (contracts) => {
    const taken = new Set();
    return {
        clientContract: { findMany: async () => contracts },
        user: { findMany: async () => team },
        contractCycleAlert: {
            create: async ({ data }) => {
                const key = `${data.contractId}|${data.cycleKey}|${data.step}`;
                if (taken.has(key)) throw Object.assign(new Error('duplicada'), { code: 'P2002' });
                taken.add(key);
                return data;
            }
        }
    };
};
const run = async (db) => {
    const bells = [];
    const band = [];
    const result = await runContractCycleAlerts(db, { now: NOW, notify: async (data) => { bells.push(data); return { id: bells.length }; },
        queueBand: async (_db, data) => { band.push(data); return data; }, log: () => {}, info: () => {} });
    return { result, bells, band };
};

// Elisa, 13 de noviembre de 2026: «que me invadan la pantalla, en la campanita si no entro no lo veo». Lo de Administrativa
// va además a la banda; lo del project manager ya está ahí por los avisos operativos y no se duplica.
test('la facturación y la renovación se quedan en la banda de Administrativa, ligadas a su campana', async () => {
    const { bells, band } = await run(fakeDb([contract({ client: clientOf('c-1'), endDate: '2026-11-20' })]));
    assert.deepEqual(band.map((item) => [item.userId, item.kind, item.level, item.subjectId]),
        [['u-elisa', 'CICLO_FACTURACION', 'IMPORTANTE', 'CICLO:k-1'], ['u-elisa', 'CICLO_RENOVACION', 'SEGUIMIENTO', 'RENOV:k-1']], 'a 22 días la renovación va en verde');
    assert.equal(band[0].url, '/financiero?tab=cartera&clientes=c-1', 'el botón abre Cartera solo con esa cuenta');
    assert.match(band[0].message, /^El mes de Cliente c-1 cierra el 31 de octubre: revisa su facturación/);
    assert.equal(band[1].url, '/clientes/operacion/cliente-c-1');
    for (const item of band) assert.equal(item.notificationId, bells.findIndex((bell) => bell.userId === item.userId && bell.message === item.message) + 1, 'decidir en la banda deja leída su campana');
    assert.equal(band.some((item) => item.userId !== 'u-elisa'), false, 'el project manager no recibe una segunda banda');
});

test('más de tres cuentas van a la banda en un solo aviso del mes; un aviso de banda que falla no frena la campana', async () => {
    const db = fakeDb(['a', 'b', 'c', 'd', 'e'].map((id) => contract({ id: `k-${id}`, clientId: id, client: clientOf(id) })));
    const { bells, band } = await run(db);
    assert.deepEqual(band.map((item) => [item.kind, item.subjectId]), [['CICLO_FACTURACION', 'CICLO:RESUMEN:2026-10']]);
    assert.equal(band[0].message, '5 cuentas están cerrando el mes sin su cuenta de cobro emitida: Cliente a, Cliente b, Cliente c, Cliente d y Cliente e.');
    assert.equal(band[0].url, '/financiero?tab=cartera&clientes=a,b,c,d,e', 'el resumen abre Cartera solo con esas cuentas');
    assert.equal(bells.find((bell) => bell.userId === 'u-elisa').url, band[0].url);
    assert.equal(bells.filter((bell) => bell.userId === 'u-elisa').length, 1);

    const failing = fakeDb([contract({ client: clientOf('c-1') })]);
    const logs = [];
    const result = await runContractCycleAlerts(failing, { now: NOW, notify: async () => ({ id: 1 }), queueBand: async () => { throw new Error('sin tabla'); }, log: (...args) => logs.push(args.join(' ')), info: () => {} });
    assert.equal(result.sent, 2);
    assert.ok(logs.some((line) => /Aviso de banda no guardado/.test(line)));
});

test('no renovación confirmada conserva campanas de cierre y facturación sin solicitar renovar', async () => {
    const c = clientOf('c-final');
    const { bells } = await run(fakeDb([contract({ monthlyReport: true, endDate: '2026-11-10', renewalDecision: 'NO_RENOVAR', client: c })]));
    assert.ok(bells.some(b => b.type === 'CIERRE_MENSUAL'));
    assert.ok(bells.some(b => b.type === 'FACTURACION_MENSUAL'));
    assert.equal(bells.some(b => b.type === 'RENOVACION_CONTRATO'), false);
});

test('los avisos usan el cierre, el informe y la renovación ya registrados', async () => {
    const c=clientOf('c-1',{monthlyCloses:[{year:2026,month:10}],monthlyReports:[{year:2026,month:10,status:'ENVIADO'}]});
    const db=fakeDb([contract({monthlyReport:true,endDate:'2026-11-10',client:c}),contract({id:'next',startDate:'2026-11-11',endDate:'2027-01-01',client:c})]);
    const {bells}=await run(db);
    assert.deepEqual(bells.map(b=>b.type),['FACTURACION_MENSUAL']);
});

test('informe enviado quita solo su aviso; no acredita el cierre completo', async () => {
    const c=clientOf('c-1',{monthlyReports:[{year:2026,month:10,status:'ENVIADO'}]});
    const {bells}=await run(fakeDb([contract({monthlyReport:true,client:c})]));
    assert.ok(bells.some(b=>b.type==='CIERRE_MENSUAL'));
    assert.ok(!bells.some(b=>/prepara el informe/.test(b.message)));
});

test('el project manager recibe lo suyo, Administrativa la facturación, y nada se repite', async () => {
    const db = fakeDb([
        contract({ id: 'k-1', clientId: 'c-1', client: clientOf('c-1') }),
        contract({ id: 'k-2', clientId: 'c-2', client: clientOf('c-2', { projectManager: null }) }),
        contract({ id: 'k-3', clientId: 'c-3', client: clientOf('c-3', { isArchived: true }) })
    ]);
    const { result, bells } = await run(db);
    assert.equal(result.sent, 4, 'revisión y facturación de dos clientes; el archivado no avisa');
    const of = (userId) => bells.filter((bell) => bell.userId === userId).map((bell) => [bell.type, bell.relatedId]);
    assert.deepEqual(of('u-kamila'), [['CIERRE_MENSUAL', 'c-1'], ['CIERRE_MENSUAL', 'c-2']], 'sin project manager en la cuenta, al área');
    assert.deepEqual(of('u-rodny'), [['CIERRE_MENSUAL', 'c-2']]);
    assert.deepEqual(of('u-elisa'), [['FACTURACION_MENSUAL', 'c-1'], ['FACTURACION_MENSUAL', 'c-2']]);
    assert.equal(bells.find((bell) => bell.userId === 'u-elisa').url, '/financiero?tab=cartera&clientes=c-1');
    assert.equal(bells.find((bell) => bell.userId === 'u-kamila').url, '/clientes/operacion/cliente-c-1');

    const again = await run(db);
    assert.equal(again.result.sent, 0);
    assert.equal(again.bells.length, 0);
});

test('más de tres avisos del mismo paso para una persona salen en uno solo', async () => {
    const db = fakeDb(['a', 'b', 'c', 'd', 'e'].map((id) => contract({ id: `k-${id}`, clientId: id, client: clientOf(id) })));
    const { bells } = await run(db);
    const kamila = bells.filter((bell) => bell.userId === 'u-kamila');
    assert.equal(kamila.length, 1);
    assert.equal(kamila[0].message, '5 cuentas cierran el mes en tres días: Cliente a, Cliente b, Cliente c, Cliente d y Cliente e. Revisa contenidos, jornadas y pendientes.');
    assert.equal(kamila[0].url, '/clientes?tab=operacion&clientes=a,b,c,d,e', 'la campana lleva a esas cuentas');
    assert.equal(bells.filter((bell) => bell.userId === 'u-elisa').length, 1);
});

// Rodny, 30 de noviembre de 2026: «eso no es tan cierto, la única cuenta que falta por enviar es la de Mio». Una cuenta con
// su cuenta de cobro emitida (del mes del ciclo o del siguiente) no entra en el aviso de facturación.
test('la facturación no se pide de las cuentas que ya tienen su cuenta de cobro emitida', async () => {
    const db = fakeDb(['a', 'b', 'c', 'd', 'e', 'mio'].map((id) => contract({ id: `k-${id}`, clientId: id, client: clientOf(id) })));
    const issued = [
        { clientId: 'a', period: new Date('2026-10-01'), issuedAt: new Date('2026-10-20') },
        { clientId: 'b', period: new Date('2026-11-01'), issuedAt: new Date('2026-10-28') },
        { clientId: 'c', period: new Date('2026-10-01'), issuedAt: new Date('2026-10-25') },
        { clientId: 'd', period: new Date('2026-11-01'), issuedAt: new Date('2026-10-29') },
        // Una vieja o sin emitir no cuenta.
        { clientId: 'e', period: new Date('2026-09-01'), issuedAt: new Date('2026-09-20') },
        { clientId: 'mio', period: new Date('2026-10-01'), issuedAt: null }
    ];
    db.accountsReceivable = { findMany: async ({ where }) => issued.filter((row) => where.clientId.in.includes(row.clientId)) };
    const { band } = await run(db);
    assert.deepEqual(band.map((item) => item.subjectId), ['CICLO:k-e', 'CICLO:k-mio']);
    assert.equal(isCycleBilled('2026-11-01', ['2026-12']), true);
    assert.equal(isCycleBilled('2026-11-01', ['2026-10']), false);
    assert.equal(isCycleBilled('2026-12-15', ['2027-01']), true);
});

test('más de tres renovaciones van en un resumen que nombra los clientes y abre Operación con ellos', async () => {
    const db = fakeDb(['a', 'b', 'c', 'd', 'e'].map((id) => contract({ id: `k-${id}`, clientId: id, client: clientOf(id), endDate: '2026-11-20' })));
    const { bells, band } = await run(db);
    const renewal = band.find((item) => item.kind === 'CICLO_RENOVACION');
    assert.equal(renewal.subjectId, 'RENOV:RESUMEN:RENOVACION_30:2026-10');
    assert.match(renewal.message, /^5 contratos terminan en menos de 30 días: Cliente a, Cliente b, Cliente c, Cliente d y Cliente e\. Activa su renovación\.$/);
    assert.equal(renewal.url, '/clientes?tab=operacion&clientes=a,b,c,d,e');
    assert.ok(bells.some((bell) => bell.url === renewal.url && bell.message === renewal.message), 'la campana lleva al mismo lugar');
});
