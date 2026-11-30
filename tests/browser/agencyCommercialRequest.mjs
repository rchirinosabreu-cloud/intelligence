import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { commercialRequestConfig } from '../../src/config/commercialRequestPrivacy.js';
import { receiveCommercialRequest } from '../../src/services/commercialRequestService.js';
import { createCrmMemoryDb } from '../fixtures/crmMemoryDb.js';

const profile = { name: 'Faro', timeZone: 'Europe/Madrid', modules: ['crm'] };
const env = { AGENCY_NAME: profile.name };
const db = createCrmMemoryDb();
const answers = {
  contactName: 'Contacto piloto', company: 'Ejemplo', email: 'persona@example.test', phone: '5551234567',
  location: 'Madrid', need: 'Campaña', startWhen: 'ASAP', services: ['WEB'], 'web.needs': ['LANDING'],
  'web.hasSite': 'NO', 'budget.has': 'NO', stage: 'PRONTO', 'decision.others': 'NO', 'proposal.when': 'ASAP',
  source: 'INSTAGRAM', workedBefore: 'NO', dataAuthorization: true
};

const cacheDir = await mkdtemp(path.join(tmpdir(), 'agency-commercial-vite-'));
const server = await createServer({ cacheDir, server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const record = async name => {
    if (!process.env.SCREENSHOT_DIR) return;
    await mkdir(process.env.SCREENSHOT_DIR, { recursive: true });
    await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, name + '.png'), fullPage: true, animations: 'disabled' });
  };
  await page.route('**/api/**', async route => {
    const endpoint = new URL(route.request().url()).pathname;
    if (endpoint === '/api/agency-config') return route.fulfill({ json: profile });
    if (endpoint === '/api/public/commercial-request/config') return route.fulfill({ json: commercialRequestConfig(env) });
    if (endpoint === '/api/public/commercial-request' && route.request().method() === 'POST') {
      try {
        const { reference } = await receiveCommercialRequest(db, route.request().postDataJSON(), { env });
        return route.fulfill({ status: 201, json: { ok: true, reference } });
      } catch (error) {
        return route.fulfill({ status: error.statusCode || 500, json: { error: error.message } });
      }
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/solicitud`);
  await page.getByRole('heading', { name: 'Solicitud comercial no disponible' }).waitFor({ timeout: 90000 });
  assert.equal(await page.locator('input').count(), 0);
  await record('no-disponible');
  Object.assign(env, {
    AGENCY_PRIVACY_CONTROLLER: 'Faro Servicios SL', AGENCY_PRIVACY_POLICY_URL: 'https://faro.example/politica',
    AGENCY_PRIVACY_POLICY_VERSION: 'nov-1'
  });
  await page.getByRole('button', { name: 'Volver a comprobar' }).click();
  await page.getByRole('button', { name: 'Comenzar' }).waitFor();
  assert.doesNotMatch(await page.locator('body').innerText(), /Brain ?Studio|seis años/i);
  await page.getByRole('button', { name: 'Comenzar' }).click();
  assert.equal(await page.getByRole('link', { name: 'Leer la política' }).getAttribute('href'), env.AGENCY_PRIVACY_POLICY_URL);
  const consent = page.getByRole('checkbox', { name: /Autorizo a Faro Servicios SL/ });
  await consent.check();
  // Resume a completed local draft, then rotate the public notice while the applicant is on the last step.
  await page.evaluate(({ name, answers, policy }) => {
    sessionStorage.setItem(JSON.stringify(['commercial-request', name]), JSON.stringify({
      answers, stepIndex: 5, notice: JSON.stringify(policy)
    }));
  }, { name: profile.name, answers, policy: commercialRequestConfig(env).policy });
  await page.reload();
  const send = page.getByRole('button', { name: 'Enviar solicitud' });
  await send.waitFor();
  env.AGENCY_PRIVACY_POLICY_VERSION = 'nov-2';
  await send.click();
  await consent.waitFor();
  assert.equal(await consent.isChecked(), false);
  await page.getByText('Versión del aviso: nov-2').waitFor();
  await record('renovacion-del-consentimiento');
  assert.equal(await page.getByLabel('Nombre y apellido').inputValue(), answers.contactName);
  assert.equal(db.state.leads.length, 0);
  await consent.check();
  for (let step = 0; step < 5; step++) {
    const heading = page.getByRole('heading', { level: 2 });
    const previous = await heading.textContent();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('heading', { name: previous, exact: true }).waitFor({ state: 'hidden' });
  }
  await send.click();
  await page.locator('[data-request-thanks]').waitFor();
  const confirmation = await page.locator('[data-request-thanks]').innerText();
  assert.match(confirmation, /Faro/);
  assert.match(confirmation, /Referencia de tu solicitud/);
  assert.doesNotMatch(confirmation, /Brain ?Studio|marketing 360/i);
  assert.equal(db.state.requests[0].meta.dataAuthorization.policyVersion, 'nov-2');
  await record('solicitud-confirmada');
} finally {
  await browser?.close();
  await server.close();
  await rm(cacheDir, { recursive: true, force: true });
}
