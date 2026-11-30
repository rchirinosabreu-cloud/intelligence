import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

// Ejercita la comunicación entre la sesión, el panel de tarea y quien refresca el tablero.
const server = await createServer({ cacheDir: process.env.VITE_CACHE_DIR, server: { host: '127.0.0.1', port: 0, hmr: false } });
let browser;
try {
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' });
  const page = await browser.newPage({ viewport: { width: 1440, height: 950 }, reducedMotion: 'reduce' });
  const failures = [];
  page.on('pageerror', error => failures.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && message.text().includes('[TaskWorkHistory]')) failures.push(message.text());
  });
  const admin = { id: 'user-demo', name: 'Admin de muestra', role: 'ADMIN' };
  await page.addInitScript(user => {
    localStorage.setItem('currentUser', JSON.stringify(user));
    localStorage.setItem('authToken', `fixture.${btoa(JSON.stringify({ exp: 4102444800 }))}.fixture`);
    window.savedTasks = 0;
    window.addEventListener('preview-task-saved', () => window.savedTasks++);
  }, admin);
  const task = { id: 'task-demo', status: 'PENDIENTE', accumulatedWorkMs: 3600000 };
  const session = { id: 'sesion-demo', startedAt: '2026-10-23T09:00:00Z', endedAt: '2026-10-23T10:00:00Z', durationMs: 3600000, closeReason: 'PAUSED' };
  let writes = 0;
  const comments = [];
  await page.route('https://fonts.*/**', route => route.abort());
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/correction')) {
      assert.equal(route.request().method(), 'POST');
      const { durationMinutes, reason } = route.request().postDataJSON();
      assert.equal(durationMinutes, 30);
      writes++;
      session.durationMs = durationMinutes * 60000;
      task.accumulatedWorkMs = session.durationMs;
      comments.push({ id: 'evento-correccion', type: 'system_time_correction', content: `[TIME_CORRECTION:3600000>1800000]\n${reason}`, createdAt: '2026-10-23T10:01:00Z' });
      return route.fulfill({ json: { label: 'Tiempo corregido', task } });
    }
    const responses = {
      '/api/auth/me': admin,
      '/api/team': [{ id: 'member-demo', name: admin.name, userId: admin.id }],
      '/api/tasks/task-demo/follow-status': { isFollowing: false },
      '/api/tasks/task-demo/trace-open': { success: true },
      '/api/tasks/task-demo/comments': comments,
      '/api/tasks/task-demo/work-history': { task, cycles: [{ id: 'c1', sequence: 1, kind: 'INITIAL', sessions: [session] }] }
    };
    return route.fulfill({ json: responses[url.pathname] ?? [] });
  });
  await page.goto(`${origin}/tests/fixtures/task-attachments.html`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.getByRole('button', { name: 'Ver sesiones' }).click();
  await page.locator('[data-work-session="sesion-demo"] [data-work-session-correct]').click();
  const dialog = page.getByRole('dialog', { name: 'Corregir el tiempo de la sesión' });
  await dialog.getByLabel('Minutos').fill('30');
  await dialog.getByRole('button', { name: 'Corregir tiempo' }).click();
  await dialog.waitFor({ state: 'detached' });
  await page.waitForFunction(() => window.savedTasks === 1, undefined, { timeout: 3000 });
  await page.getByText('Se le olvidó pausar al salir', { exact: true }).waitFor({ timeout: 3000 });
  assert.equal(writes, 1);
  assert.deepEqual(failures, []);
  if (process.env.SCREENSHOT_PATH) await page.screenshot({ path: process.env.SCREENSHOT_PATH, animations: 'disabled' });
} finally {
  await browser?.close();
  await server.close();
}
