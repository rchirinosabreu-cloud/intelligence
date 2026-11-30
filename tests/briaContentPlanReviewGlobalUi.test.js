import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('content-plan review API exposes shared read, rerun and finding lifecycle routes', async () => {
  const routes = await read('src/routes/api/content.js');

  assert.match(routes, /router\.get\('\/plans\/:id\/bria-review'/);
  assert.match(routes, /router\.post\('\/plans\/:id\/bria-review'/);
  assert.match(routes, /findings\/:findingId/);
  assert.match(routes, /MARK_CORRECTED/);
  assert.match(routes, /DISMISS/);
  assert.match(routes, /req\.user\.userId/);
});

test('shared Bria panel uses the AI gradient and navigates findings three cards at a time', async () => {
  const panel = await read('src/components/modules/ContentPlan/BriaContentPlanReview.jsx');

  assert.match(panel, /<Bria3D mood="trabajando"/, 'Bria de cuerpo entero, sentada con su computadora (Rodny, 23 de noviembre de 2026)');
  assert.match(panel, /aria-label="Revisión de Bria"/);
  assert.match(panel, /-my-3 w-\[72px\]/, 'entera dentro de la cabecera');
  assert.doesNotMatch(panel, /-mb-5 w-\[72px\]/, 'con los pies en el borde se veía cortada');
  assert.doesNotMatch(panel, /absolute -bottom-3 right-3 h-24 w-24/);
  assert.doesNotMatch(panel, /Revisión compartida/);
  assert.match(panel, /'Corregido'/);
  assert.match(panel, /Descartar/);
  assert.match(panel, />\s*Ver pieza\s*</);
  assert.match(panel, /absolute right-3 top-3/);
  assert.doesNotMatch(panel, /Usa las flechas para ver todos los hallazgos en grupos de tres/);
  assert.match(panel, /bg-gradient-to-br/);
  assert.doesNotMatch(panel, /className="bg-zinc-950/);
  assert.match(panel, /overflow-x-auto/);
  assert.match(panel, /snap-x/);
  assert.match(panel, /useRef/);
  assert.match(panel, /cardsPerStep\s*=\s*3/);
  assert.match(panel, /scrollAnimationDuration\s*=\s*420/);
  assert.match(panel, /animateFindingsScroll/);
  assert.match(panel, /prefers-reduced-motion/);
  // El carril se mide al montarse, no solo al cambiar el número de hallazgos (Rodny, 15 de
  // octubre de 2026): el panel abre cerrado, así que con la revisión ya cargada se medía un
  // carril inexistente y las flechas quedaban deshabilitadas. Un `ref` de función se entera.
  assert.match(panel, /ref=\{attachFindingsRail\}/);
  assert.match(panel, /new ResizeObserver/);
  assert.doesNotMatch(panel, /ref=\{findingsRailRef\}/);
  assert.match(panel, /Hallazgos anteriores/);
  assert.match(panel, /Siguientes hallazgos/);
  assert.match(panel, /\[&::-webkit-scrollbar\]:hidden/);
  assert.match(panel, /scrollIntoView/);
  assert.match(panel, /dark:/);
  assert.match(panel, /min-h-11/);
  assert.match(panel, /aria-live/);
});

test('an existing Bria review exposes rerun as a compact icon button with an accessible tooltip', async () => {
  const panel = await read('src/components/modules/ContentPlan/BriaContentPlanReview.jsx');

  assert.match(panel, /RefreshCw/);
  assert.match(panel, /aria-label="Revisar nuevamente"/);
  assert.match(panel, /title="Revisar nuevamente"/);
  assert.match(panel, /h-11 w-11[\s\S]*rounded-xl/);
  assert.doesNotMatch(panel, />\s*Revisar nuevamente\s*</);
});

test('Bria header keeps compact controls aligned and the disclosure action at the far right', async () => {
  const panel = await read('src/components/modules/ContentPlan/BriaContentPlanReview.jsx');

  assert.match(panel, /<Bria3D /); // Bria va sin caja ni círculo (Rodny, 18 de noviembre de 2026)
  assert.match(panel, /\{result\.review\.score \?\? 0\}\/100/);
  assert.doesNotMatch(panel, />de 100</);
  assert.match(panel, /aria-label="Revisar nuevamente"[\s\S]*aria-label=\{isExpanded \? 'Cerrar' : 'Ver más'\}/);
  assert.match(panel, /title=\{isExpanded \? 'Cerrar' : 'Ver más'\}/);
  assert.match(panel, /aria-controls="bria-content-plan-review-body"[\s\S]*h-11 w-11/);
  assert.doesNotMatch(panel, /w-\[88px\]/);
  assert.match(panel, /ChevronDown/);
  assert.doesNotMatch(panel, />\s*\{isExpanded \? 'Cerrar' : 'Ver más'\}\s*</);
});

test('a failed review shows the technical cause of the last attempt under the human message', async () => {
  const panel = await read('src/components/modules/ContentPlan/BriaContentPlanReview.jsx');
  const service = await read('src/services/briaContentPlanReviewService.js');
  const schema = await read('prisma/schema.prisma');
  const bootstrap = await read('scripts/ensure-content-plan-reviews-schema.js');
  assert.match(panel, /formatReviewDiagnostic/);
  assert.match(panel, /meta\.diagnostics/);
  assert.match(panel, /data-bria-review-diagnostic/);
  assert.match(service, /diagnostics: /);
  assert.match(schema, /briaReviewDiagnostics\s+Json\?/);
  assert.match(bootstrap, /"briaReviewDiagnostics" JSONB/);
});

test('a failed manual rerun answers with a readable message and the panel never shows a raw error code', async () => {
  const routes = await read('src/routes/api/content.js');
  const panel = await read('src/components/modules/ContentPlan/BriaContentPlanReview.jsx');
  assert.match(routes, /status\(422\)/);
  assert.match(routes, /BRIA_REVIEW_INCOMPLETE_BATCH/);
  assert.match(routes, /BRIA_UPSTREAM_UNAVAILABLE/);
  assert.match(panel, /humanizeReviewRequestError/);
  assert.doesNotMatch(panel, /setError\(requestError\.response\?\.data\?\.error \|\|/);
  assert.match(panel, /loadReview\(\{ silent: true \}\)/);
});

test('the project design contract forbids black AI banners globally', async () => {
  const agents = await read('docs/reglas/diseno.md');
  assert.match(agents, /nunca usar banners negros/i);
  assert.match(agents, /superficies.*IA.*degradado/i);
});

test('content mutations mark the global Bria review stale instead of reviewing per browser', async () => {
  const service = await read('src/services/contentService.js');
  const scheduler = await read('src/services/briaContentPlanReviewScheduler.js');

  assert.match(service, /markContentPlanReviewPending/);
  assert.match(scheduler, /initBriaContentPlanReviewScheduler/);
  assert.match(scheduler, /60 \* 1000/);
  assert.match(scheduler, /running/);
});

test('discard reason and explanation use block layout so vertical field spacing is effective', async () => {
  const panel = await read('src/components/modules/ContentPlan/BriaContentPlanReview.jsx');
  const dialog = panel.slice(panel.indexOf('<Dialog open={Boolean(dismissFinding)}'));
  const labels = [...dialog.matchAll(/<label className="([^"]+)"/g)];
  assert.equal(labels.length, 2);
  for (const [, classes] of labels) {
    assert.match(classes, /\bgrid\b/);
    assert.match(classes, /\bgap-2\b/);
  }
  assert.match(dialog, /space-y-5 p-6/);
});

test('the scheduled review cycle only archives stale findings and never scans the AI queue', async () => {
  const { initBriaContentPlanReviewScheduler } = await import('../src/services/briaContentPlanReviewScheduler.js');
  const calls = [];
  const db = {
    contentPlan: {
      findMany: async () => { throw new Error('The scheduler must not scan reviews'); },
      updateMany: async () => { calls.push('plans'); return { count: 1 }; }
    },
    contentPlanReviewFinding: {
      updateMany: async () => { calls.push('findings'); return { count: 1 }; }
    }
  };
  const timer = () => ({ unref() {} });
  const scheduler = initBriaContentPlanReviewScheduler({
    db, setTimeoutFn: timer, setIntervalFn: timer, logger: { info() {}, error() {} }
  });
  assert.deepEqual(await scheduler.run(), { findings: 1, plans: 1 });
  assert.deepEqual(calls, ['findings', 'plans']);
});
