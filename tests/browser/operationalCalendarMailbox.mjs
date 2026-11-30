import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { DEFAULT_TIME_ZONE, LEGAL_ENTITY } from '../../config/installation.js';

const mailbox = { id: 'ejemplo', email: 'buzon@example.test', label: 'Buzón de muestra', isActive: true };
const mailboxPath = '/api/bria/mail/accounts';
const eventPath = '/api/activity/events';
const agency = { name: LEGAL_ENTITY.shortName, timeZone: DEFAULT_TIME_ZONE, modules: null };

async function checkCalendar(browser, origin, role) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    const user = { id: 'persona-' + role, name: 'Persona de muestra', role, modulePermissions: { actividad: true, bria: role === 'ADMIN' } };
    await context.addInitScript(person => {
      localStorage.setItem('authToken', 'fixture.' + btoa(JSON.stringify({ exp: 4102444800 })) + '.fixture');
      localStorage.setItem('currentUser', JSON.stringify(person));
    }, user);

    const page = await context.newPage();
    const errors = [];
    const mailCalls = [];
    page.on('pageerror', error => errors.push(error.message));
    await context.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.startsWith('/api/')) return route.continue();

      if (url.pathname.startsWith('/api/bria/mail/')) mailCalls.push([request.method(), url.pathname]);
      if (url.pathname === '/api/client-errors') errors.push(request.postDataJSON().message);
      const responses = {
        '/api/agency-config': agency,
        '/api/auth/me': user,
        '/api/user/profile': user,
        '/api/manager/decisions/pulse': { keys: [] },
        '/api/activity/google-calendar/status': { connected: false, connections: [] },
        [mailboxPath]: { accounts: [mailbox] },
        [mailboxPath + '/' + mailbox.id + '/test']: { ok: true }
      };
      return route.fulfill({ json: responses[url.pathname] ?? [] });
    });

    await page.goto(origin + '/actividad', { waitUntil: 'domcontentloaded' });
    await page.getByRole('tab', { name: 'Calendario Operativo' }).click();
    await page.waitForURL('**/actividad?vista=calendario');
    const nextMonth = page.getByRole('button', { name: 'Mes siguiente' });
    const screenError = page.getByRole('heading', { name: 'Algo falló en esta pantalla' });
    await nextMonth.or(screenError).first().waitFor();
    assert.equal(await screenError.isVisible(), false, 'Error al abrir el calendario de ' + role + ': ' + errors.join(', '));

    const card = page.getByRole('region', { name: 'Buzones que lee Bria' });
    if (role === 'ADMIN') {
      await card.getByText(mailbox.email, { exact: false }).waitFor();
      await card.getByRole('button', { name: 'Probar', exact: true }).click();
      await page.getByText('Entró a ' + mailbox.email + ' sin problema').first().waitFor();
      assert.ok(mailCalls.some(([method, path]) => method === 'POST' && path === mailboxPath + '/' + mailbox.id + '/test'));
      await card.getByRole('button', { name: 'Conectar buzón' }).click();
      await card.getByLabel('Correo del buzón').waitFor();
      assert.equal(await card.getByLabel('Contraseña de aplicación').inputValue(), '');
      await card.getByRole('button', { name: 'Cancelar' }).click();
      await card.getByRole('button', { name: 'Conectar buzón' }).waitFor();
    }

    const month = page.getByRole('tabpanel').getByRole('heading', { level: 2 });
    await page.locator('[data-operational-calendar]').getByText(/^\d{1,2}$/).first().waitFor();
    const oldMonth = await month.innerText();
    const [events] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === eventPath && response.ok()),
      nextMonth.click()
    ]);
    assert.ok(new URL(events.url()).searchParams.has('start'));
    assert.notEqual(await month.innerText(), oldMonth);
    if (role === 'VIEWER') {
      assert.equal(await card.count(), 0);
      assert.deepEqual(mailCalls, []);
    }
    assert.equal(await screenError.isVisible(), false);
    assert.deepEqual(errors, []);
    console.log('Calendario operativo verificado en Chromium para ' + role);
  } finally {
    await context.close();
  }
}

const cacheDir = await mkdtemp(join(process.cwd(), '.vite-calendar-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  await server.listen();
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  for (const role of ['ADMIN', 'VIEWER']) await checkCalendar(browser, origin, role);
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
