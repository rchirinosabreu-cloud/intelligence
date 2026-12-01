import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { checkAgencyLoginLayouts } from './agencyLoginLayouts.mjs';

// La API simulada solo entrega identidad y sesión. Las páginas y sus estilos son los de Vite.
const logoPng = await readFile(new URL('../../deploy/agency/mark.png', import.meta.url));
const server = await createServer({ cacheDir: process.env.VITE_CACHE_DIR, server: { host: '127.0.0.1', port: 0 } });
const out = path.resolve(process.env.SCREENSHOT_DIR || 'output/marca-agencia');
const agencies = [
  { name: 'Faro Creativo', branding: { accentColor: '#FFFF00', logoUrl: '/api/agency-logo' }, color: 'rgb(255, 255, 0)', ink: 'rgb(0, 0, 0)' },
  { name: 'Estudio Noche', branding: { accentColor: '#16052D' }, color: 'rgb(22, 5, 45)', ink: 'rgb(255, 255, 255)' }
];
let browser;
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || (process.env.CI ? undefined : '/usr/bin/chromium') });
  await mkdir(out, { recursive: true });
  await checkAgencyLoginLayouts(browser, origin, out);
  for (const agency of agencies) for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const user = { id: 'admin-local', role: 'ADMIN', name: 'Ana de muestra' };
    let modules = ['clientes', 'crm'];
    let logoFails = false;
    let logoRequests = 0;
    page.setDefaultTimeout(45000);
    await page.route('**/api/**', route => {
      const key = new URL(route.request().url()).pathname;
      if (key === '/api/agency-logo') {
        logoRequests++;
        return logoFails ? route.fulfill({ status: 404 }) : route.fulfill({
          contentType: 'image/png', body: logoPng
        });
      }
      const fixtures = {
        '/api/agency-config': { name: agency.name, branding: agency.branding, timeZone: 'America/Lima', modules },
        '/api/auth/me': user,
        '/api/user/profile': user,
        [`/api/dashboard/personal/${user.id}`]: { member: user, reminders: [], access: { full: false, clients: true }, moduleCounts: { clientes: 2 } },
        '/api/metrics/quality-streak': { currentStreak: 0, maxStreak: 0, currentStreakDays: 0, currentReturnedTasksCount: 0 }
      };
      return route.fulfill({ json: fixtures[key] ?? [] });
    });
    const logo = page.locator('img[src$="/api/agency-logo"]:visible');
    const checkIdentity = async () => {
      await page.getByText(agency.name, { exact: true }).first().waitFor();
      if (agency.branding.logoUrl && !logoFails) {
        await logo.waitFor();
        await logo.evaluate(img => img.decode());
      } else assert.equal(await logo.count(), 0);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    };
    const checkColors = async control => {
      assert.deepEqual(await control.evaluate(node => [getComputedStyle(node).backgroundColor, getComputedStyle(node).color]), [agency.color, agency.ink]);
    };
    const shot = async view => page.screenshot({ path: path.join(out, `${agency.name.split(' ').at(-1)}-${view}-${width}.png`), animations: 'disabled' });
    await page.goto(`${origin}/login`);
    const login = page.getByRole('button', { name: 'Acceder' });
    await login.waitFor();
    await checkIdentity();
    await checkColors(login);
    await shot('acceso');
    await page.emulateMedia({ forcedColors: 'active' });
    assert.notEqual(await login.evaluate(node => getComputedStyle(node).backgroundColor), agency.color);
    await page.emulateMedia({ forcedColors: 'none' });
    if (agency.branding.logoUrl) {
      logoFails = true;
      await page.reload();
      await login.waitFor();
      await page.waitForFunction(() => !document.querySelector('img[src$="/api/agency-logo"]'));
      await checkIdentity();
      logoFails = false;
    }
    const session = async () => page.evaluate(person => {
      localStorage.setItem('authToken', `fixture.${btoa(JSON.stringify({ exp: 4102444800 }))}.fixture`);
      localStorage.setItem('currentUser', JSON.stringify(person));
    }, user);
    user.mustChangePassword = true;
    await session();
    await page.goto(`${origin}/cambiar-password`);
    await page.getByRole('heading', { name: 'Actualiza tu contraseña' }).waitFor();
    await checkIdentity();
    await checkColors(page.getByRole('button', { name: 'Guardar nueva contraseña' }));
    await shot('primer-acceso');
    user.mustChangePassword = false;
    await session();
    await page.goto(origin);
    await page.getByRole('heading', { name: 'Hola, Ana' }).waitFor();
    if (width === 390) await page.getByRole('button', { name: 'Abrir menú', exact: true }).click();
    const nav = page.getByRole('navigation', { name: 'Módulos de la agencia' });
    const home = nav.getByRole('link', { name: 'Dashboard' });
    await home.waitFor();
    await checkIdentity();
    await checkColors(home);
    await shot('inicio');
    await page.getByRole('button', { name: 'Cambiar tema' }).click();
    await checkColors(home);
    if (agency.branding.logoUrl) {
      modules = null;
      await page.goto(`${origin}/clientes`);
      if (width === 390) await page.getByRole('button', { name: 'Abrir menú', exact: true }).click();
      const sidebar = page.getByRole('complementary').filter({ has: page.getByText(agency.name, { exact: true }) });
      const selected = sidebar.getByRole('link', { name: 'Clientes' });
      await selected.scrollIntoViewIfNeeded();
      await checkIdentity();
      await checkColors(selected);
      await shot('menu-completo');
    } else assert.equal(logoRequests, 0);
    await page.close();
  }
} catch (error) {
  console.error(error);
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
