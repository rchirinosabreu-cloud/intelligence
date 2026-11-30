import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const logo = await readFile(new URL('../../deploy/agency/mark.png', import.meta.url));
const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  for (const [width, name, accentColor, expectedButton, expectedText] of [
    [390, 'Taller del Río', '#FAEEDD', 'rgb(250, 238, 221)', 'rgb(0, 0, 0)'],
    [1440, 'Estudio Norte', '#302060', 'rgb(48, 32, 96)', 'rgb(255, 255, 255)']
  ]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.route('**/api/**', route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/agency-logo') return route.fulfill({ body: logo, contentType: 'image/png' });
      if (url.pathname === '/api/agency-config') return route.fulfill({ json: {
        name, timeZone: 'America/Bogota', modules: ['cotizaciones'], branding: { accentColor, logoUrl: '/api/agency-logo' }
      } });
      if (url.pathname === '/api/quotations/public/muestra') return route.fulfill({ json: {
        consecutive: 4, consecutive_formatted: 'COT-0004', emisor_type: 'BRAIN_STUDIO', status: 'ACTIVA',
        emisor_data: { agencyIssuer: true, razonSocial: name + ' S.A.S.', nit: '123456789-0', email: 'ofertas@agencia.example' },
        client_name: 'Cliente de muestra', created_at: '2026-11-30', expires_at: '2026-12-15', currency: 'COP',
        items: [{ name: 'Diseño', price: 1000000, quantity: 1 }], is_tax_exempt: true
      } });
      return route.fulfill({ status: 404, json: {} });
    });
    await page.goto(`${origin}/cotizaciones/ver/muestra`);
    await page.getByRole('heading', { name: 'Cliente de muestra' }).waitFor();
    await page.getByText(name, { exact: true }).first().waitFor();
    await page.waitForFunction(() => document.querySelector('header img')?.naturalWidth > 0);
    const accept = page.getByRole('button', { name: 'Aceptar cotización' });
    const [background, color] = await accept.evaluate(el => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color]);
    assert.equal(background, expectedButton);
    assert.equal(color, expectedText);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.close();
  }
} finally { await browser?.close(); await server.close(); }
