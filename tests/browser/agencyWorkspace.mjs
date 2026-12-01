import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

// Las pantallas y el enrutador son del producto. La API local de prueba autoriza
// contratos y permisos personales independientes sin cuentas externas ni credenciales reales.
const scenarios = [
  {
    width: 390, name: 'Agencia Horizonte Internacional', timeZone: 'Europe/Madrid',
    modules: ['clientes', 'parrillas', 'equipo'], links: ['Dashboard', 'Parrillas', 'Clientes', 'Equipo']
  },
  {
    width: 1440, name: 'Agencia Pacífico', timeZone: 'America/Los_Angeles',
    modules: ['crm', 'clientes'], links: ['Dashboard', 'CRM', 'Clientes']
  },
  {
    width: 768, name: 'Faro Creativo', timeZone: 'America/Lima',
    modules: ['clientes', 'parrillas', 'equipo', 'financiero'], links: ['Dashboard', 'Clientes'],
    permissions: { clientes: true, gestion: true }
  }
];

const server = await createServer({ cacheDir: process.env.VITE_CACHE_DIR, server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const localChromium = !process.env.CI && existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || localChromium });
  const out = path.resolve(process.env.SCREENSHOT_DIR || 'output/piloto-agencia');
  await mkdir(out, { recursive: true });
  const password = 'clave-de-prueba';
  const token = `fixture.${Buffer.from(JSON.stringify({ exp: 4102444800 })).toString('base64url')}.fixture`;
  const client = { id: 'cliente-local', slug: 'marca-ejemplo', name: 'Marca de muestra', links: [] };

  for (const { width, name, timeZone, modules, links, permissions } of scenarios) {
    const user = { id: 'persona-local', name: 'Ana de muestra', email: 'ana@example.test',
      role: permissions ? 'EDITOR' : 'ADMIN', modulePermissions: permissions || {} };
    const granted = modules.filter(key => !permissions || permissions[key]);
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const calls = [];
    await page.route('**/api/**', route => {
      const request = route.request();
      const requestPath = new URL(request.url()).pathname;
      calls.push(requestPath);
      if (requestPath === '/api/login') {
        const form = request.method() === 'POST' && request.postDataJSON();
        return form.email === user.email && form.password === password
          ? route.fulfill({ json: { token, user } })
          : route.fulfill({ status: 401, json: { message: 'Credenciales incorrectas' } });
      }
      const responses = {
        '/api/agency-config': { name, timeZone, modules },
        '/api/auth/me': user,
        '/api/user/profile': user,
        [`/api/dashboard/personal/${user.id}`]: {
          member: user, reminders: [], moduleCounts: Object.fromEntries(granted.map(key => [key, 2])),
          access: { full: false, clients: true, team: granted.includes('equipo'), plans: granted.includes('parrillas'), tasks: false, activity: false }
        },
        '/api/db/clients/marca-ejemplo': client,
        '/api/social/accounts': { accounts: [] }
      };
      return route.fulfill({ json: responses[requestPath] ?? [] });
    });
    await page.goto(`${origin}/login`);
    const submit = page.getByRole('button', { name: 'Acceder' });
    await submit.waitFor();
    assert.equal(await page.title(), name);
    assert.equal(calls.filter(url => url === '/api/agency-config').length, 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    if (width === 390) await page.screenshot({ path: path.join(out, 'acceso-movil.png'), animations: 'disabled' });

    await page.getByLabel('Correo electrónico').fill(user.email);
    await page.getByLabel('Contraseña', { exact: true }).fill(password);
    await submit.click();
    await page.getByRole('heading', { name: 'Hola, Ana' }).waitFor();
    assert.equal(calls.filter(url => url === '/api/login').length, 1);
    const summary = page.getByRole('region', { name: 'Resumen de módulos' });
    await summary.getByRole('button', { name: /Clientes activos/ }).waitFor();
    assert.equal(await summary.getByRole('button', { name: /Personas en el equipo/ }).count(), Number(granted.includes('equipo')));
    assert.equal(await summary.getByRole('button', { name: /Parrillas/ }).count(), Number(granted.includes('parrillas')));
    assert.equal(await page.getByRole('region', { name: 'Resumen de tareas' }).count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Ver gestión' }).count(), 0);
    assert.doesNotMatch(await page.getByRole('main').innerText(), /Brainstudio|Soy Bria/);
    assert.equal(calls.includes('/api/team'), granted.includes('equipo'));
    assert.equal(calls.includes('/api/clients'), granted.includes('equipo'));
    const nav = page.getByRole('navigation', { name: 'Módulos de la agencia' });
    if (width === 390) await page.screenshot({ path: path.join(out, 'inicio-movil.png'), animations: 'disabled' });
    if (width < 1024) await page.getByRole('button', { name: 'Abrir menú', exact: true }).click();
    assert.deepEqual(await nav.getByRole('link').allTextContents(), links);
    await page.getByRole('complementary').getByText(name, { exact: true }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    await page.screenshot({ path: path.join(out, 'navegacion-' + width + '.png'), animations: 'disabled' });

    await page.goto(`${origin}/financiero`);
    await page.getByRole('heading', { name: 'Hola, Ana' }).waitFor();
    assert.equal(new URL(page.url()).pathname, '/');
    await page.goto(`${origin}/cliente/marca-ejemplo`);
    await page.getByRole('heading', { name: 'Redes conectadas' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
    if (width === 1440) await page.screenshot({ path: path.join(out, 'redes.png'), animations: 'disabled' });
    await page.goto(`${origin}/cotizaciones/ver/demo`);
    await page.getByRole('heading', { name: 'Página no disponible' }).waitFor();
    assert.ok(calls.includes(`/api/dashboard/personal/${user.id}`));
    const excluded = /^\/api\/(?:dashboard\/operational|(?:notifications|bria|league|recognitions|announcements|team-chat|general-chat|tasks|financials|quotations|metrics)(?:\/|$))/;
    assert.deepEqual(calls.filter(url => excluded.test(url)), []);
    console.log(`Recorrido verificado en ${width}px para ${name}.`);
    await page.close();
  }

  // El aviso sigue pendiente cuando la persona abre el menú para cambiar de módulo.
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const member = { id: 'admin-avisos', name: 'Ana de muestra', role: 'ADMIN' };
  const notice = { id: 'cierre-local', kind: 'OPERACION_CICLO', level: 'IMPORTANTE', label: 'Cierre de cuenta',
    message: 'Revisa contenidos, jornadas y servicios contratados antes del cierre.', effect: 'El aviso se quita al confirmar el cierre.',
    url: '/clientes', cycleStart: '2026-11-01' };
  const writes = [];
  await mobile.route('**/api/**', route => {
    const key = new URL(route.request().url()).pathname;
    if (route.request().method() !== 'GET') writes.push(key);
    const fixtures = {
      '/api/agency-config': { name: 'Agencia Faro', timeZone: 'America/Bogota', modules: null },
      '/api/auth/me': member, '/api/user/profile': member,
      '/api/important-notices/current': { notice },
      [`/api/dashboard/personal/${member.id}`]: { member, stats: {}, reminders: [] },
    };
    return route.fulfill({ json: fixtures[key] ?? [] });
  });
  await mobile.addInitScript(({ token, member }) => {
    localStorage.setItem('authToken', token);
    localStorage.setItem('currentUser', JSON.stringify(member));
  }, { token, member });
  await mobile.goto(origin);
  const important = mobile.getByRole('region', { name: 'Aviso importante' });
  await important.waitFor();
  const openMenu = mobile.getByRole('button', { name: 'Abrir menú', exact: true });
  await openMenu.tap();
  const link = mobile.getByRole('navigation', { name: 'Módulos de la agencia' }).getByRole('link', { name: 'Financiero', exact: true });
  await link.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await mobile.waitForFunction(() => document.querySelector('aside').getBoundingClientRect().x >= 0);
  assert.equal(await important.isVisible(), false, 'la banda de cierre debe dejar libre el menú móvil');
  await mobile.screenshot({ path: path.join(out, 'menu-movil-con-aviso-pendiente.png'), animations: 'disabled' });
  assert.equal(await link.evaluate(el => {
    const b = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
  }), true);
  await link.tap();
  await mobile.waitForURL('**/financiero');
  await important.waitFor();
  assert.deepEqual(writes.filter(key => key.startsWith('/api/important-notices/')), ['/api/important-notices/cierre-local/shown']);
  await mobile.close();
} finally {
  await browser?.close();
  await server.close();
}
