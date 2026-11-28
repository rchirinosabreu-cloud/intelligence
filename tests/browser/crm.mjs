import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createCrmPreview } from '../../scripts/preview-crm.js';

// Real screens over the real router/service with an in-memory store. Screenshots land in output/crm.
let preview, browser;
test.before(async () => {
  preview = await createCrmPreview({ port: 0 });
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  await mkdir('output/crm', { recursive: true });
});
test.after(async () => { await browser?.close(); await preview?.close(); });

const open = async (variant, path) => {
  const page = await browser.newPage({ viewport: { width: variant.width, height: variant.height }, isMobile: !!variant.mobile, hasTouch: !!variant.mobile });
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(60000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${preview.origin}${path}${variant.dark ? (path.includes('?') ? '&dark' : '?dark') : ''}`, { waitUntil: 'domcontentloaded' });
  return { page, errors };
};

for (const variant of [
  { name: 'desktop-light', width: 1440, height: 1000 },
  { name: 'desktop-dark', width: 1440, height: 1000, dark: true },
  { name: 'mobile-light', width: 390, height: 844, mobile: true }
]) {
  test(`${variant.name}: dashboard, list and follow-ups render the demo pipeline without overflow`, async () => {
    const { page, errors } = await open(variant, '/crm');
    try {
      await page.getByText('Total de leads').waitFor();
      await page.getByText('Prioridades inmediatas').waitFor();
      assert.match(await page.locator('main').innerText(), /16/);
      await page.screenshot({ path: `output/crm/${variant.name}-dashboard.png`, fullPage: true });

      await page.goto(`${preview.origin}/crm?tab=oportunidades${variant.dark ? '&dark' : ''}`);
      await page.getByText('Calzado Andino').locator('visible=true').first().waitFor();
      assert.match(await page.locator('main').innerText(), /16 oportunidades/);
      await page.screenshot({ path: `output/crm/${variant.name}-oportunidades.png`, fullPage: true });

      await page.goto(`${preview.origin}/crm?tab=seguimientos${variant.dark ? '&dark' : ''}`);
      await page.getByRole('heading', { name: /Vencidos/ }).first().waitFor();
      await page.screenshot({ path: `output/crm/${variant.name}-seguimientos.png`, fullPage: true });

      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no horizontal page scroll');
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  });
}

test('desktop: logging a client answer updates the timeline, the next step and the traffic light', async () => {
  const { page, errors } = await open({ width: 1440, height: 1100 }, '/crm/oportunidades/lead-jaraba');
  try {
    await page.getByRole('heading', { name: 'Jaraba Ingeniería' }).waitFor();
    assert.match(await page.locator('main').innerText(), /Rojo/);
    // The one calendar of the platform: react-datepicker with the brain skin and the hour column.
    await page.getByLabel('Fecha y hora').click();
    await page.locator('.brain-datepicker [data-brain-time-column]').waitFor();
    const currentMonth = await page.evaluate(() => new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'America/Bogota' }).format(new Date()).replace(' de ', ' '));
    assert.equal(await page.locator('.brain-datepicker .react-datepicker__current-month').innerText(), currentMonth);
    await page.screenshot({ path: 'output/crm/desktop-light-calendario.png' });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('input[type="date"], input[type="datetime-local"]').count(), 0, 'no native date fields anywhere on the sheet');
    await page.getByRole('combobox', { name: 'Tipo de gestión' }).click();
    await page.getByRole('option', { name: 'Respuesta del cliente' }).click();
    await page.getByPlaceholder('Ej. Llamé a Catalina, revisamos el alcance del RFP.').fill('Víctor devolvió la llamada.');
    await page.getByPlaceholder('Ej. Enviará el RFP esta semana.').fill('Aprueba el alcance y pide dos cuotas.');
    await page.getByPlaceholder('Qué toca hacer después').fill('Enviar propuesta ajustada.');
    const nextDay = await page.evaluate(() => new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Bogota' }).format(new Date(Date.now() + 86400000)));
    await page.getByLabel('Próximo seguimiento').fill(nextDay);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Registrar gestión' }).click();
    await page.getByText('Gestión registrada').waitFor();
    await page.locator('[data-crm-timeline]').getByText('Víctor devolvió la llamada.').waitFor();
    const text = await page.locator('main').innerText();
    assert.match(text, /Enviar propuesta ajustada\./);
    assert.match(text, /Bitácora · 3 registros/);
    assert.match(text, /Verde/);
    await page.screenshot({ path: 'output/crm/desktop-light-ficha.png', fullPage: true });
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('desktop: the form link is one click away and a form-born lead shows the client request', async () => {
  const { page, errors } = await open({ width: 1440, height: 1100 }, '/crm?tab=oportunidades');
  try {
    const copy = page.getByRole('button', { name: 'Copiar enlace del formulario' });
    await copy.waitFor();
    assert.equal(await copy.getAttribute('title'), `${preview.origin}/solicitud`);
    await page.getByText('Formulario', { exact: true }).first().waitFor();
    await page.goto(`${preview.origin}/crm/oportunidades/lead-solicitud`);
    await page.locator('[data-crm-request]').waitFor();
    const text = await page.locator('[data-crm-request]').innerText();
    assert.match(text, /Solicitud del cliente/);
    assert.match(text, /Abrir la segunda sede/);
    assert.match(text, /Landing page/);
    assert.match(text, /Integración de WhatsApp en sitio web/);
    await page.getByRole('button', { name: /Ver todas las respuestas/ }).click();
    assert.match(await page.locator('[data-crm-request]').innerText(), /AMC Start/);
    await page.screenshot({ path: 'output/crm/desktop-light-solicitud.png', fullPage: true });
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('desktop: losing a lead asks for the reason and records the stage change', async () => {
  const { page, errors } = await open({ width: 1440, height: 1100 }, '/crm/oportunidades/lead-visit');
  try {
    await page.getByRole('heading', { name: 'Visit Milwaukee' }).waitFor();
    await page.getByRole('combobox', { name: 'Etapa comercial' }).click();
    await page.getByRole('option', { name: 'Cliente no aprobó' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByText('Cliente no aprobó').first().waitFor();
    await dialog.getByPlaceholder('Ej. Eligieron otra agencia por precio.').fill('No respondieron a la convocatoria.');
    await dialog.getByRole('button', { name: 'Confirmar cierre' }).click();
    await page.getByText('Se registró que el cliente no aprobó').waitFor();
    await page.locator('[data-crm-timeline]').getByText('No respondieron a la convocatoria.').waitFor();
    assert.match(await page.locator('main').innerText(), /Motivo de no aprobación/);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

test('cliente no aprobó renombra el estado perdido legado sin duplicarlo', async () => {
  const { page, errors } = await open({ width: 1440, height: 1100 }, '/crm/oportunidades/lead-salsipuedes');
  try {
    const selector = page.getByRole('combobox', { name: 'Etapa comercial' });
    await selector.getByText('Cliente no aprobó', { exact: true }).waitFor();
    await selector.click();
    await page.getByRole('option', { name: 'Cliente no aprobó', exact: true }).waitFor();
    await page.keyboard.press('End');
    await page.getByRole('option', { name: 'Cliente no aprobó', exact: true }).focus();
    assert.equal(await page.getByRole('option', { name: 'Cliente no aprobó', exact: true }).count(),1);
    assert.equal(await page.getByRole('option', { name: 'Perdido', exact: true }).count(),0);
    await page.screenshot({ path: 'output/crm/cliente-no-aprobo-selector.png', animations: 'disabled' });
    await page.keyboard.press('Escape');
    await page.reload();
    await page.getByRole('combobox', { name: 'Etapa comercial' }).getByText('Cliente no aprobó', { exact: true }).waitFor();
    await page.getByText('Eligieron una agencia local por presupuesto.', { exact: true }).first().waitFor();
    await page.screenshot({ path: 'output/crm/cliente-no-aprobo-guardado.png' });
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
});

// Chatear desde el celular (28 de noviembre de 2026): «Abrir chat» lleva la conversación a pantalla completa, con la
// caja de respuesta pegada abajo y sin desplazamiento lateral; la flecha vuelve a la ficha. En escritorio no aparece.
test('mobile: the WhatsApp chat opens full screen with the reply box at the bottom', async () => {
  const { page, errors } = await open({ width: 360, height: 740, mobile: true }, '/crm/oportunidades/lead-rous');
  try {
    await page.locator('[data-wa-open-full]').click();
    const dialog = page.getByRole('dialog', { name: 'Conversación de WhatsApp' });
    await dialog.waitFor();
    const box = await dialog.boundingBox();
    assert.deepEqual([box.x, box.y, box.width, box.height], [0, 0, 360, 740]);
    const reply = await dialog.getByLabel('Responder por WhatsApp').boundingBox();
    assert.ok(reply.y + reply.height <= 740 && reply.y > 600, `la caja de respuesta queda abajo (${reply.y})`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
    await page.screenshot({ path: 'output/crm/mobile-whatsapp-full.png' });
    await dialog.getByRole('button', { name: 'Volver a la oportunidad' }).click();
    await page.locator('[data-wa-open-full]').waitFor();
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
  const desktop = await open({ width: 1440, height: 1000 }, '/crm/oportunidades/lead-rous');
  try {
    await desktop.page.locator('[data-crm-whatsapp]').waitFor();
    assert.equal(await desktop.page.locator('[data-wa-open-full]').isVisible(), false);
  } finally { await desktop.page.close(); }
});
