// SITE, DEMO_EMAIL, DEMO_PASSWORD y SCREENSHOT_DIR se pasan desde el entorno del ensayo local.
// Ejecución: node tests/browser/faroCatalog.mjs
import assert from 'node:assert/strict';
import { mkdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { PLATFORM_MODULES } from '../../src/lib/platformModules.js';
import { getTaskTimingTutorialStorageKey, hasSeenTaskTimingTutorial, shouldShowTaskTimingTutorialAgain } from '../../src/lib/taskTiming.js';

let stage = 'preparación';
let step = 'validar origen de loopback';
let reported = false;

// El log de Playwright puede contener el valor pasado a fill(). Solo exponemos motivos conocidos.
function classify(error) {
    if (error.name === 'TimeoutError') return 'tiempo de espera agotado';
    const http = String(error.message).match(/\bHTTP (\d{3})\b/);
    if (http) return 'HTTP ' + http[1];
    if (error.code === 'ERR_ASSERTION') return 'la comprobación no se cumplió';
    return 'el paso no pudo completarse';
}

function reportFailure(reason) {
    reported = true;
    const label = 'Faro · ' + stage + ' · ' + step + ' · ' + reason;
    console.error((process.env.GITHUB_ACTIONS === 'true' ? '::error::' : '') + label);
}

async function runCatalog() {
    const target = new URL(process.env.SITE || 'http://127.0.0.1:3407');
    assert.ok(target.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)
        && !target.username && !target.password && target.href === target.origin + '/', 'SITE debe ser un origen HTTP de loopback.');
    const readPublic = async pathname => {
        const response = await fetch(new URL(pathname, target), { redirect: 'error', signal: AbortSignal.timeout(8000) });
        assert.equal(response.status, 200, pathname);
        return response.json();
    };
    step = 'comprobar salud, identidad y catálogo';
    const [health, agency] = await Promise.all([readPublic('/api/health'), readPublic('/api/agency-config')]);
    assert.ok(health.status === 'ok' && health.demo === true, 'La instancia local debe estar en DEMO_MODE.');
    assert.equal(agency.name, 'Agencia Faro');
    const moduleKeys = PLATFORM_MODULES.map(module => module.key).sort();
    assert.deepEqual(agency.modules?.slice().sort(), moduleKeys, 'Se requiere la instalación Faro con todos los módulos.');
    step = 'validar credenciales ficticias y carpeta de capturas';
    const { DEMO_EMAIL: email, DEMO_PASSWORD: password, SCREENSHOT_DIR: output } = process.env;
    assert.ok(/^[a-z0-9._-]+@agenciafaro\.test$/i.test(email || '') && password, 'Introduce las credenciales de prueba de Faro.');
    assert.ok(output && path.isAbsolute(output), 'SCREENSHOT_DIR debe ser una ruta absoluta fuera del repositorio.');
    const repo = await realpath(fileURLToPath(new URL('../..', import.meta.url)));
    function outsideRepo(directory) {
        const relative = path.relative(repo, directory);
        return relative === '..' || relative.startsWith('..' + path.sep);
    }
    assert.ok(outsideRepo(path.resolve(output)), 'Las capturas deben guardarse fuera del repositorio.');
    await mkdir(output, { recursive: true });
    const outputDir = await realpath(output);
    assert.ok(outsideRepo(outputDir), 'SCREENSHOT_DIR resuelve a una ruta dentro del repositorio.');

    const contains = (rows, field, value) => Array.isArray(rows) && rows.some(row => row[field] === value);
    const checks = {
        manager: { heading: /^Manager$/i, api: '/manager/task-analytics?days=30', valid: data => data.recentSessions?.length > 0 && data.byClient?.length > 0 },
        gestion: { heading: /Gestión de Tareas/i, api: '/tasks', valid: rows => contains(rows, 'title', 'Reel del tostado del mes') },
        actividad: { heading: /Mapa de Actividad/i, api: '/activity/events', valid: rows => contains(rows, 'title', 'Fotografía del tostado de Café Altura') },
        reportes: { heading: /Reporte de desempeño digital/i, api: '/reports', valid: data => data.reports?.length > 0 && data.reports.every(row => row.id && row.status && row.startDate) },
        inspiracion: { heading: /Inspiración|Moodboards/i, api: '/boards', visible: 'Café Altura · del grano a la taza', valid: rows => rows.some(row => row.name === 'Café Altura · del grano a la taza' && row._count?.items > 0) },
        parrillas: { heading: /^Parrillas$/i, api: '/content/plans', visible: 'Café Altura', valid: rows => rows.some(row => row.client?.name === 'Café Altura' && row.status === 'FINALIZADO') },
        pautas: { heading: /^Pautas$/i, api: '/ad-budgets', valid: data => data.budgets?.some(row => row.amount > 0 && row.clientId) },
        minutas: { heading: /^Minutas$/i, api: '/minutes', valid: data => contains(data.minutes, 'title', 'Café Altura · Lanzamiento del café de temporada') },
        drive: { heading: /Drive/i, api: '/drive/contents', valid: data => contains(data.files, 'name', 'Calendario de entregas.txt') },
        crm: { heading: /CRM comercial/i, api: '/crm/leads', valid: data => contains(data.items, 'company', 'Restaurante Brasa Viva') },
        cotizaciones: { heading: /Módulo Comercial|Historial de Cotizaciones/i, api: '/quotations', valid: rows => contains(rows, 'client_company', 'Restaurante Brasa Viva') },
        financiero: { heading: /Inteligencia Financiera/i, api: '/financials/accounts', valid: data => contains(data.accounts, 'name', 'Banco Andino · Cuenta corriente') },
        radar: { heading: /Radar de Talento/i, api: '/talent-radar/summary', valid: data => contains(data.liveStatus, 'name', 'Valentina Ruiz') },
        clientes: { heading: /^Clientes$/i, api: '/clients', valid: rows => contains(rows, 'name', 'Café Altura') },
        equipo: { heading: /^Equipo$/i, api: '/team?includeInactive=true', valid: rows => contains(rows, 'email', 'valentina@agenciafaro.test') }
    };
    assert.deepEqual(Object.keys(checks).sort(), moduleKeys, 'Cada módulo del catálogo requiere evidencia.');

    async function localReadsOnly(context) {
        // También rechazamos redirecciones externas mediante resolución DNS cerrada en Chromium.
        await context.route('**/*', async route => {
            const request = route.request();
            const url = new URL(request.url());
            const permittedPost = request.method() === 'POST' && ['/api/login', '/api/user/onboarding'].includes(url.pathname);
            if (url.origin === target.origin && (['GET', 'HEAD', 'OPTIONS'].includes(request.method()) || permittedPost)) {
                if (permittedPost && url.pathname === '/api/user/onboarding') {
                    const progress = request.postDataJSON();
                    if (!['welcome', 'cotizaciones'].includes(progress?.guideId) || !['COMPLETED', 'SKIPPED'].includes(progress?.status)) {
                        return route.abort('blockedbyclient');
                    }
                }
                return route.continue();
            }
            return route.abort('blockedbyclient');
        });
        await context.routeWebSocket('**/*', socket => socket.close());
    }

    async function readData(page, api) {
        return page.evaluate(async pathname => {
            const token = localStorage.getItem('authToken');
            const response = await fetch('/api' + pathname, {
                headers: { Authorization: 'Bearer ' + token }, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10000)
            });
            if (!response.ok) throw new Error(pathname.split('?')[0] + ' HTTP ' + response.status);
            return response.json();
        }, api);
    }

    function knownGuides(page) {
        return [
            page.getByRole('button', { name: 'Cerrar bienvenida', exact: true }),
            page.getByRole('button', { name: 'Cerrar guía', exact: true })
        ];
    }

    async function closeGuide(locator) {
        // Una guía puede desaparecer mientras cambia la ruta. Solo activa su botón si sigue montado.
        await locator.evaluateAll(buttons => buttons[0]?.click());
    }

    async function readyWithGuides(page, view) {
        const guides = knownGuides(page);
        // El onboarding se carga al mismo tiempo que la vista y oculta su árbol accesible.
        for (let i = 0; i <= guides.length; i++) {
            await Promise.race([view, ...guides].map(locator => locator.waitFor({ state: 'visible' })));
            const shown = [];
            for (const button of guides) if (await button.isVisible()) shown.push(button);
            if (!shown.length) return;
            await closeGuide(shown[0]);
            await shown[0].waitFor({ state: 'hidden' });
        }
        throw new Error('La guía sigue abierta.');
    }

    async function finishTimingTutorial(page, userId) {
        const key = getTaskTimingTutorialStorageKey(userId);
        const pending = async () => {
            const value = await page.evaluate(key => localStorage.getItem(key), key);
            const storage = { getItem: () => value };
            return !hasSeenTaskTimingTutorial(storage, userId) || shouldShowTaskTimingTutorialAgain(storage, userId);
        };
        if (!await pending()) return;
        const dialog = page.getByRole('dialog').filter({ hasText: 'El tiempo de trabajo será visible para ti' });
        // NativeTasks abre el tutorial después de montar la pantalla. «Entendido» registra la
        // presentación (inicial o de la tarde) para esta persona en el propio navegador.
        await dialog.getByRole('button', { name: 'Entendido', exact: true }).click();
        await dialog.waitFor({ state: 'hidden' });
        assert.equal(await pending(), false, 'El tutorial debe haber registrado el cierre.');
    }

    async function waitForMobileMenu(page, open) {
        // La barra permanece en el DOM durante el deslizamiento. Esperamos su posición real antes
        // de desplazar los enlaces o pulsar el lanzador de la siguiente pantalla.
        await page.waitForFunction(open => {
            const sidebar = document.querySelector('nav[aria-label="Módulos de la agencia"]')?.closest('aside');
            if (!sidebar) return false;
            const rect = sidebar.getBoundingClientRect();
            return open ? rect.left >= -1 && rect.right <= innerWidth + 1 : rect.right <= 1;
        }, open);
    }

    async function mobileMenu(page, open) {
        const button = page.getByRole('button', { name: open ? 'Abrir menú' : 'Cerrar menú', exact: true });
        await button.click();
        await waitForMobileMenu(page, open);
    }

    async function screenshot(page, label) {
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: path.join(outputDir, label + '.png'), animations: 'disabled' });
    }


    step = 'abrir Chromium';
    const browser = await chromium.launch({
        executablePath: process.env.CHROME_PATH || undefined,
        args: ['--disable-background-networking', '--disable-component-update', '--disable-quic', '--proxy-server=http://127.0.0.1:9',
            '--proxy-bypass-list=<-loopback>;' + target.host, '--host-resolver-rules=MAP localhost 127.0.0.1, EXCLUDE 127.0.0.1, EXCLUDE [::1], MAP * ~NOTFOUND']
    });
    const failures = [];
    try {
        // El recordatorio de la tarde usa la hora local tanto en el componente como en esta comprobación.
        process.env.TZ = agency.timeZone;
        const context = await browser.newContext({ serviceWorkers: 'block', locale: 'es-CO', timezoneId: agency.timeZone, reducedMotion: 'reduce' });
        await localReadsOnly(context);
        const page = await context.newPage();
        page.setDefaultTimeout(8000);
        for (const close of knownGuides(page)) {
            await page.addLocatorHandler(close, () => closeGuide(close));
        }
        step = 'abrir sesión de la cuenta ficticia';
        page.on('pageerror', () => {
            failures.push(stage);
            reportFailure('excepción de JavaScript durante el renderizado');
        });
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto(target.origin);
        await page.locator('input[type=email]').fill(email);
        await page.locator('input[type=password]').fill(password);
        const [login] = await Promise.all([
            page.waitForResponse(response => response.url() === target.origin + '/api/login' && response.request().method() === 'POST'),
            page.getByRole('button', { name: 'Acceder', exact: true }).click()
        ]);
        assert.equal(login.status(), 200, 'Login de la cuenta ficticia');
        const { user } = await login.json();
        assert.ok(user?.id && user.role === 'ADMIN', 'El recorrido completo requiere el administrador de Faro.');
        await page.waitForFunction(() => Boolean(localStorage.getItem('authToken')));
        const clients = await readData(page, '/clients');
        const cafe = clients.find(row => row.name === 'Café Altura');
        assert.ok(cafe?.id, 'No se encontró el cliente de muestra.');
        const now = new Date(health.timestamp);
        const bounds = [-1, 2].map(delta => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + delta, 1)).toISOString());
        const bogota = new Intl.DateTimeFormat('en-US', { timeZone: agency.timeZone, year: 'numeric', month: 'numeric' }).formatToParts(now);
        const current = Object.fromEntries(bogota.map(part => [part.type, part.value]));
        const query = {
            actividad: '?' + new URLSearchParams({ start: bounds[0], end: bounds[1] }),
            reportes: '?' + new URLSearchParams({ clientId: cafe.id }),
            radar: '?' + new URLSearchParams({ year: current.year, month: current.month })
        };
        for (const [size, width, height] of [['escritorio', 1440, 900], ['movil', 390, 844]]) {
            await page.setViewportSize({ width, height });
            stage = size + ' /';
            step = 'cargar el resumen del dashboard y el menú';
            await page.goto(target.origin);
            const menu = page.locator('nav[aria-label="Módulos de la agencia"]');
            await readyWithGuides(page, page.locator('main').getByRole('heading', { name: /^Hola, Valentina/i }));
            await readyWithGuides(page, page.getByRole('region', { name: 'Resumen de tareas' }).locator('[data-stat]').first());
            if (size === 'movil') {
                await screenshot(page, 'dashboard-movil');
                await mobileMenu(page, true);
            }
            await menu.waitFor();
            for (const { path: route } of PLATFORM_MODULES) assert.equal(await menu.locator('a[href="' + route + '"]').count(), 1, 'Menú ' + route);
            await screenshot(page, size === 'movil' ? 'menu-movil' : 'dashboard-menu-escritorio');
            if (size === 'movil') await mobileMenu(page, false);
            for (const { key, path: route } of PLATFORM_MODULES) {
                stage = size + ' ' + route;
                try {
                    const { heading, api, visible, valid } = checks[key];
                    if (size === 'movil') {
                        step = 'abrir y esperar el menú móvil';
                        await mobileMenu(page, true);
                    }
                    step = 'pulsar el enlace del módulo';
                    const link = menu.locator('a[href="' + route + '"]');
                    await link.evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
                    await link.click();
                    step = 'esperar la ruta seleccionada';
                    await page.waitForURL(new URL(route, target).href);
                    if (size === 'movil') {
                        step = 'esperar el cierre del menú móvil';
                        await waitForMobileMenu(page, false);
                    }
                    if (key === 'gestion') {
                        step = 'cerrar el tutorial de tiempos y verificar su registro en el navegador';
                        await finishTimingTutorial(page, user.id);
                    }
                    const main = page.locator('main');
                    step = 'esperar el encabezado y cerrar la guía si aparece';
                    await readyWithGuides(page, main.getByRole('heading', { name: heading }).first());
                    assert.equal(new URL(page.url()).pathname, route, 'La ruta cambió.');
                    step = 'comprobar datos de muestra en la API del módulo';
                    const data = await readData(page, api + (query[key] || ''));
                    assert.ok(valid(data), 'Faltan los datos de muestra en ' + api);
                    if (key === 'reportes') {
                        const { report } = await readData(page, '/reports/' + encodeURIComponent(data.reports[0].id));
                        assert.ok(report.normalizedMetrics?.facts?.some(fact => Number.isFinite(fact.value) && fact.value > 0), 'El informe carece de métricas de muestra.');
                    }
                    if (visible) {
                        step = 'encontrar la muestra en pantalla y guardar la captura';
                        await main.getByText(visible, { exact: true }).first().waitFor();
                        await screenshot(page, key + '-' + size);
                    }
                    step = 'comprobar ancho y errores de renderizado';
                    const dimensions = await page.evaluate(() => ({
                        content: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth
                    }));
                    assert.ok(dimensions.content <= dimensions.viewport + 1, 'Desbordamiento horizontal de página: ' + JSON.stringify(dimensions));
                    assert.equal(await page.getByText(/^(Algo falló en esta pantalla|Hay una versión nueva de la plataforma)$/).count(), 0, 'Error de renderizado');
                    console.log('OK ' + stage);
                } catch (error) {
                    if (size === 'movil' && await page.getByRole('button', { name: 'Cerrar menú', exact: true }).isVisible()) {
                        await page.getByRole('button', { name: 'Cerrar menú', exact: true }).click().catch(() => {});
                    }
                    failures.push(stage);
                    reportFailure(classify(error));
                }
            }
        }
    } finally {
        await browser.close();
    }
    assert.equal(failures.length, 0, 'Recorrido incompleto');
    console.log(PLATFORM_MODULES.length + ' módulos en escritorio y móvil; capturas en ' + outputDir);
}

try {
    await runCatalog();
} catch (error) {
    if (!reported) reportFailure(classify(error));
    process.exitCode = 1;
}
