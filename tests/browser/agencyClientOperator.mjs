import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { MODULE_KEYS } from '../../src/lib/platformModules.js';

// Use the product's router, directory, operational sheet and editor. A stale API
// row with an old operator exercises the UI independently of the server projection.
const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  await server.listen();
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || (process.env.CI ? undefined : '/usr/bin/chromium') });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(20_000);
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const name = 'Agencia Violeta';
  const user = { id: 'admin', role: 'ADMIN', name: 'Persona de prueba' };
  const client = {
    id: 'demo', slug: 'demo', name: 'Cuenta de muestra', agency: 'MIO', cycles: {}, observations: [], openTasks: [],
    evaluation: { level: 'gray', reasons: [] },
    contract: { serviceType: 'SERVICIOS', status: 'ACTIVO', startDate: '2026-01-01', cutDay: 1, deliverables: [] }
  };
  let saved;
  let modules = MODULE_KEYS;
  await page.addInitScript(person => {
    localStorage.setItem('authToken', 'test.' + btoa(JSON.stringify({ exp: 4102444800 })) + '.test');
    localStorage.setItem('currentUser', JSON.stringify(person));
  }, user);
  await page.route('**/api/**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === '/api/client-operations/demo/profile' && request.method() === 'PUT') {
      saved = request.postDataJSON();
      return route.fulfill({ json: client });
    }
    const responses = {
      '/api/agency-config': { name, timeZone: 'UTC', modules },
      '/api/auth/me': user,
      '/api/clients': [client],
      '/api/db/clients': [client],
      '/api/client-operations': [client],
      '/api/client-operations/demo': client
    };
    return route.fulfill({ json: responses[path] ?? [] });
  });
  await page.goto(origin + '/clientes?tab=operacion', { waitUntil: 'domcontentloaded' });
  const row = page.getByRole('button').filter({ hasText: client.name });
  await row.waitFor();
  assert.match(await row.textContent(), /Agencia Violeta/);
  assert.equal(await page.getByRole('combobox', { name: 'Agencia', exact: true }).count(), 0);
  await row.click();
  const profile = page.getByRole('region', { name: 'Ficha operativa' });
  await profile.getByText(name, { exact: true }).waitFor();
  await profile.getByRole('button', { name: 'Editar', exact: true }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Agencia', { exact: true }).waitFor();
  assert.equal(await form.getByLabel('Agencia', { exact: true }).textContent(), name);
  assert.doesNotMatch(await form.textContent(), /Brain Studio|\bMIO\b/i);
  await Promise.all([
    page.waitForResponse(response => response.url().endsWith('/api/client-operations/demo/profile')),
    form.getByRole('button', { name: 'Guardar ficha' }).click()
  ]);
  assert.ok(saved);
  assert.equal(Object.hasOwn(saved, 'agency'), false);
  // The smaller Clientes plan has its directory, creation and identity editing.
  modules = ['clientes'];
  await page.goto(origin + '/clientes', { waitUntil: 'domcontentloaded' });
  await page.getByText(`Tus clientes y los de ${name}, con su espacio de trabajo y su parrilla del mes.`).waitFor();
  await page.getByRole('button', { name: 'Nuevo cliente' }).click();
  await page.getByRole('dialog', { name: 'Crear cliente en ' + name }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Opciones de ' + client.name }).click();
  await page.getByRole('menuitem', { name: 'Editar cliente' }).click();
  assert.match(await page.getByRole('dialog').textContent(), /Cuenta de Agencia Violeta/);
  console.log('Clientes: tablero, ficha y guardado con el operador de la instalación.');
} finally {
  await browser?.close();
  await server.close();
}
