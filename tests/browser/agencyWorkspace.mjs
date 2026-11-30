import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

// Las páginas y el enrutador son los del producto. Las respuestas locales permiten
// recorrer distintos contratos sin crear usuarios ni autorizar cuentas de proveedores.
const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' });
  const out = path.resolve(process.env.SCREENSHOT_DIR || 'output/piloto-agencia');
  await mkdir(out, { recursive: true });
  const name = 'Agencia Horizonte Internacional';
  const user = { id: 'admin-local', role: 'ADMIN', name: 'Ana de muestra' };
  const client = { id: 'cliente-local', slug: 'marca-ejemplo', name: 'Marca de muestra', links: [] };

  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const calls = [];
    await page.route('**/api/**', route => {
      const requestPath = new URL(route.request().url()).pathname;
      calls.push(requestPath);
      const responses = {
        '/api/agency-config': { name, timeZone: 'Europe/Madrid', modules: ['clientes', 'parrillas'] },
        '/api/auth/me': user,
        '/api/db/clients/marca-ejemplo': client,
        '/api/social/accounts': { accounts: [] }
      };
      return route.fulfill({ json: responses[requestPath] ?? [] });
    });
    await page.goto(`${origin}/login`);
    await page.getByRole('button', { name: 'Acceder' }).waitFor();
    assert.equal(await page.title(), name);
    assert.equal(calls.filter(url => url === '/api/agency-config').length, 1);
    if (width === 390) await page.screenshot({ path: path.join(out, 'acceso-movil.png'), animations: 'disabled' });
    await page.evaluate(person => {
      localStorage.setItem('authToken', `fixture.${btoa(JSON.stringify({ exp: 4102444800 }))}.fixture`);
      localStorage.setItem('currentUser', JSON.stringify(person));
    }, user);

    await page.goto(`${origin}/financiero`);
    await page.getByRole('heading', { name: 'Inicio' }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/');
    const nav = page.getByRole('navigation', { name: 'Módulos de la agencia' });
    assert.deepEqual(await nav.getByRole('link').allTextContents(), ['Inicio', 'Parrillas', 'Clientes']);
    await page.getByText('Europe/Madrid', { exact: false }).waitFor();
    if (width === 390) await page.screenshot({ path: path.join(out, 'inicio-movil.png'), animations: 'disabled' });

    await page.goto(`${origin}/cliente/marca-ejemplo`);
    await page.getByRole('heading', { name: 'Redes conectadas' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    if (width === 1440) await page.screenshot({ path: path.join(out, 'redes.png'), animations: 'disabled' });
    await page.goto(`${origin}/cotizaciones/ver/demo`);
    await page.getByRole('heading', { name: 'Página no disponible' }).waitFor();
    assert.ok(!calls.some(url => url === '/api/dashboard/personal' || url === '/api/tasks' || url.startsWith('/api/quotations')));
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
