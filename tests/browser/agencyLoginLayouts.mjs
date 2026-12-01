import assert from 'node:assert/strict';
import { join } from 'node:path';
import { DEFAULT_TIME_ZONE, LEGAL_ENTITY } from '../../config/installation.js';

const profiles = [
  { name: LEGAL_ENTITY.shortName, modules: null, screenshot: 'operador' },
  { name: 'Agencia Faro', modules: null, screenshot: 'faro' },
  { name: 'Taller Naranja', modules: ['clientes'], branding: { accentColor: '#FFE280' }, screenshot: 'plan-parcial' }
];

/** Compara la misma página real con la configuración de cada instalación. */
export async function checkAgencyLoginLayouts(browser, origin, out) {
  for (const width of [1440, 390]) {
    let originalLayout;
    for (const profile of profiles) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
      try {
        const operator = profile.name === LEGAL_ENTITY.shortName;
        const operatorImages = [];
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.origin !== origin) return route.abort();
          if (/\/brainstudio-[^/]*\.png$/.test(url.pathname)) operatorImages.push(url.pathname);
          if (url.pathname === '/api/agency-config') {
            const { name, modules, branding } = profile;
            return route.fulfill({ json: { name, timeZone: DEFAULT_TIME_ZONE, modules, branding } });
          }
          if (url.pathname.startsWith('/api/')) return route.fulfill({ status: 404, json: {} });
          return route.continue();
        });
        await page.goto(origin + '/login', { waitUntil: 'domcontentloaded' });
        const main = page.getByRole('main');
        const form = main.locator('form');
        const submit = form.getByRole('button', { name: 'Acceder' });
        await submit.waitFor();
        const panel = page.locator('section[aria-label="Espacio de trabajo"]');
        assert.equal(await panel.isVisible(), width >= 1024);
        const layout = await form.evaluate(node => {
          const { x, width } = node.getBoundingClientRect();
          return { left: x, width };
        });
        if (operator) {
          originalLayout = layout;
          assert.ok(await main.getByRole('link', { name: 'Privacidad' }).isVisible());
          await page.getByRole('heading', { name: /La plataforma con la que una agencia/ }).waitFor();
          if (width >= 1024) assert.ok(operatorImages.includes('/brainstudio-login-hero.png'));
        } else {
          assert.deepEqual(layout, originalLayout, 'El formulario conserva su columna en ' + profile.name);
          await main.getByText(profile.name, { exact: true }).waitFor();
          if (width >= 1024) await panel.getByRole('heading', { name: 'Espacio de ' + profile.name }).waitFor();
          assert.doesNotMatch(await page.locator('body').innerText(), /brain\s*studio/i);
          assert.equal(await main.getByRole('link', { name: 'Privacidad' }).count(), 0);
          assert.equal(await page.locator('#producto').count(), 0);
          assert.deepEqual(operatorImages, []);
        }
        if (profile.branding) {
          assert.deepEqual(await submit.evaluate(node => [getComputedStyle(node).backgroundColor, getComputedStyle(node).color]), ['rgb(255, 226, 128)', 'rgb(0, 0, 0)']);
        }
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0);
        if (out) await page.screenshot({ path: join(out, 'acceso-' + profile.screenshot + '-' + width + '.png'), animations: 'disabled' });
        await main.getByRole('button', { name: 'Olvidé mi contraseña' }).click();
        await main.getByRole('heading', { name: 'Recupera tu acceso' }).waitFor();
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    }
  }
}
