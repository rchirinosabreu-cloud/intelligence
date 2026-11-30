import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseSteps } from './support/dbReleaseSteps.js';
import { readFileSync } from 'node:fs';
import { hasModuleAccess, readModulePermissions } from '../src/lib/platformModules.js';
import { inferAreasFromCargo } from '../src/lib/teamAreas.js';

// Lo que une Pautas con el resto de la plataforma, y las reglas de la casa que una pantalla nueva tiene que cumplir.
const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('las tablas del esquema y las de la migración dicen las mismas columnas', () => {
    const schema = source('prisma/schema.prisma');
    const script = source('scripts/ensure-ad-budgets-schema.js');
    for (const model of ['AdBudget', 'AdBudgetCycle', 'AdSpendReading', 'AdCampaign', 'AdBudgetAlert', 'AdMetaAccount', 'AdMetaCampaign']) {
        const body = new RegExp(`^model ${model} \\{([\\s\\S]*?)^\\}`, 'm').exec(schema)[1];
        // Las columnas que llegaron después se añaden con ALTER TABLE: cuentan igual que las de la tabla original.
        const added = [...script.matchAll(new RegExp(`ALTER TABLE "${model}" ADD COLUMN IF NOT EXISTS ([^;]+);`, 'g'))].map((match) => ` ${match[1]}`).join('\n');
        const table = new RegExp(`CREATE TABLE IF NOT EXISTS "${model}" \\(([\\s\\S]*?)\\n    \\);`).exec(script)[1] + added;
        const columns = body.split('\n').map((line) => line.trim()).filter((line) => /^[a-z]/.test(line))
            .filter((line) => /^\w+\s+(String|Decimal|DateTime|Boolean)\b/.test(line)).map((line) => line.split(/\s+/)[0]);
        assert.ok(columns.length >= 4, model);
        for (const column of columns) assert.match(table, new RegExp(`(^|\\s|")${column}("|\\s)`), `${model}.${column}`);
    }
    const index = releaseSteps.indexOf('ensure-ad-budgets-schema.js');
    assert.ok(index >= 0);
    assert.equal(releaseSteps[index + 1], 'ensure-audit-immutability.js');
});

test('quien ya tiene Manager entra a Pautas sin tocar la base, y a quien lleva la pauta se le marca la casilla', () => {
    assert.equal(hasModuleAccess({ role: 'PROJECT_MANAGER', modulePermissions: { manager: true } }, 'pautas'), true);
    assert.equal(hasModuleAccess({ role: 'EDITOR', modulePermissions: { gestion: true } }, 'pautas'), false);
    assert.equal(hasModuleAccess({ role: 'EDITOR', modulePermissions: { pautas: true } }, 'pautas'), true);
    assert.equal(readModulePermissions({ manager: true, pautas: false }).pautas, false, 'quitarlo a mano se respeta');
});

test('el área de Pauta se deduce del cargo mientras nadie la elija', () => {
    assert.deepEqual(inferAreasFromCargo('Encargada de pauta'), ['PAUTA']);
    assert.deepEqual(inferAreasFromCargo('Trafficker digital'), ['PAUTA']);
});

test('la pantalla usa los controles compartidos y respeta el servidor', () => {
    const screens = ['src/components/modules/AdBudgets/AdBudgets.jsx', 'src/components/modules/AdBudgets/AdBudgetDialogs.jsx', 'src/components/modules/AdBudgets/ClientAdBudgets.jsx'].map(source).join('\n');
    assert.doesNotMatch(screens, /<select\b/, 'toda selección simple usa Select');
    assert.doesNotMatch(screens, /type="(date|datetime-local|time|number)"/, 'fechas con BrainDatePicker y dinero con MoneyInput');
    assert.doesNotMatch(screens, /(purple|violet|indigo|fuchsia|sky|teal|emerald|red|rose)-\d/, 'solo tokens de marca');
    assert.doesNotMatch(screens, /#[0-9a-f]{6}/i);
    assert.doesNotMatch(screens, /[^:]bg-white(?![^"'`]*dark:)/, 'todo fondo blanco tiene su pareja oscura');
    const dialogs = source('src/components/modules/AdBudgets/AdBudgetDialogs.jsx');
    const successes = [...dialogs.matchAll(/toast\.success/g)];
    assert.ok(successes.length >= 7);
    for (const { index } of successes) assert.match(dialogs.slice(Math.max(0, index - 260), index), /await \w+\.mutateAsync/, 'el éxito se dice después de la respuesta');
});

test('Operación muestra la pauta del cliente y la banda abre la pauta sin decidir nada', () => {
    const route = source('src/components/modules/Clients/operations/ClientOperationRoute.jsx');
    assert.match(route, /<ClientOperationPage[\s\S]*adBudgetsSection=\{<ClientAdBudgets clientId=\{client\.id\}/);
    assert.match(route, /<ClientOperationDialog[\s\S]*adBudgetsSection=\{<ClientAdBudgets clientId=\{client\.id\} inDialog/);
    assert.match(source('src/components/modules/Clients/operations/ClientOperationDialog.jsx'), /\{adBudgetsSection\}/);
    assert.match(source('src/components/modules/Clients/operations/ClientOperationPage.jsx'), /\{adBudgetsSection\}/);
    const band = source('src/components/notifications/ImportantNoticeBand.jsx');
    assert.match(band, /data-notice-action="open-ad-budget"/);
    assert.match(source('src/services/importantNoticeService.js'), /isAdNotice\(notice\)\) return \(await import\('\.\/adBudgetNoticeService\.js'\)\)/);
    assert.match(source('server.js'), /initAdBudgetAlertScheduler\(\)/);
});

test('la ficha escribe las mismas pautas del módulo, sin un segundo formulario; lo aprobado vive en el contrato y la pauta lo lee', () => {
    const card = source('src/components/modules/AdBudgets/ClientAdBudgets.jsx');
    assert.match(card, /import \{ AdBudgetDialog, AdSpendDialog \} from '\.\/AdBudgetDialogs'/);
    assert.match(card, /useAdBudgets\(\{ clientId/);
    // Rodny, 13 de noviembre de 2026: «el presupuesto de pauta debe vivir en la ficha operativa del cliente».
    assert.match(source('prisma/schema.prisma').match(/^model ClientContract \{[\s\S]*?^\}/m)[0], /adBudgets\s+Json\s+@default\("\[\]"\)/, 'el contrato guarda la pauta aprobada');
    assert.match(source('scripts/ensure-client-operations-schema.js'), /"ClientContract" ADD COLUMN IF NOT EXISTS "adBudgets" JSONB NOT NULL DEFAULT '\[\]'/);
    const service = source('src/services/adBudgetService.js');
    assert.match(service, /approvedAdBudgetFor\(budget, today\)/, 'la pauta lee lo aprobado del contrato');
    assert.doesNotMatch(service, /updateCycle|adCycleAmountProblem/, 'el presupuesto no se corrige por ciclo desde Pautas');
    const dialogs = source('src/components/modules/AdBudgets/AdBudgetDialogs.jsx');
    assert.doesNotMatch(dialogs, /aria-label="Presupuesto"|CurrencyToggle/, 'la pauta no escribe cifra ni moneda: salen del contrato');
    assert.doesNotMatch(source('src/services/metaAdBudgetClient.js'), /setBudget|method: 'POST'|'POST'/, 'la plataforma no cambia presupuestos en Meta');
});

test('un formulario de pauta dentro de la ficha no envía la ficha', () => {
    assert.match(source('src/components/modules/AdBudgets/AdBudgetDialogs.jsx'), /event\.stopPropagation\(\); onSubmit\(event\);/);
});

test('la campana del project manager no lleva cifras: llega al celular', () => {
    assert.doesNotMatch(source('src/lib/adBudgetNotices.js').match(/export const adManagerSteps[\s\S]*$/)[0], /formatAdMoney|percent\}/);
});
