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

test('the scheduled cycle reviews a plan on its own once it has been quiet, and only archives when switched off', async () => {
  const { initBriaContentPlanReviewScheduler, automaticReviewSettings, BRIA_REVIEW_AUTO_QUIET_MS } = await import('../src/services/briaContentPlanReviewScheduler.js');
  assert.deepEqual(automaticReviewSettings({}), { enabled: true, quietMs: BRIA_REVIEW_AUTO_QUIET_MS });
  assert.deepEqual(automaticReviewSettings({ BRIA_REVIEW_AUTO: 'off', BRIA_REVIEW_AUTO_QUIET_MIN: '30' }), { enabled: false, quietMs: 30 * 60 * 1000 });
  const timer = () => ({ unref() {} });
  const queries = [];
  const db = (scan) => ({
    contentPlan: {
      findMany: async (query) => { if (!scan) throw new Error('Switched off, the scheduler must not scan reviews'); queries.push(query); return []; },
      updateMany: async () => ({ count: 1 })
    },
    contentPlanReviewFinding: { updateMany: async () => ({ count: 1 }) }
  });
  const on = initBriaContentPlanReviewScheduler({ db: db(true), settings: { enabled: true, quietMs: 600000 }, setTimeoutFn: timer, setIntervalFn: timer, logger: { info() {}, error() {} } });
  assert.deepEqual(await on.run(), []);
  const after = Date.now();
  const pending = queries[0].where.OR[0];
  assert.equal(queries[0].take, 1, 'one plan per minute, so a backlog never bursts');
  assert.ok(after - pending.briaReviewRequestedAt.lte.getTime() >= 600000, 'waits for the plan to be quiet');
  assert.ok(pending.briaReviewRequestedAt.gte instanceof Date, 'an old backlog is not rescued on its own');
  const off = initBriaContentPlanReviewScheduler({ db: db(false), settings: { enabled: false, quietMs: 600000 }, setTimeoutFn: timer, setIntervalFn: timer, logger: { info() {}, error() {} } });
  assert.deepEqual(await off.run(), { findings: 1, plans: 1 });
});

test('the findings of Bria are shown on the piece itself: list, calendar and editor', async () => {
  const detail = await read('src/components/modules/ContentPlanDetail.jsx');
  const piece = await read('src/components/modules/ContentPlan/PieceBriaFindings.jsx');
  const panel = await read('src/components/modules/ContentPlan/BriaContentPlanReview.jsx');
  assert.equal((detail.match(/<PieceFindingMark /g) || []).length, 2, 'rail and calendar');
  assert.match(detail, /<PieceBriaFindings findings=\{briaFindings\}/);
  assert.match(detail, /onFindings=\{setBriaFindings\}/);
  assert.match(piece, /\['OPEN', 'VERIFYING'\]/, 'only live findings reach the piece');
  assert.match(piece, /min-h-11/, 'full-size targets');
  assert.match(piece, /from '@\/components\/ui\/button'/, 'the buttons are the ones of the design system');
  assert.doesNotMatch(piece, /<button /);
  assert.match(panel, /addEventListener\(REVIEW_DISMISS_EVENT/, 'discarding from the piece asks the reason in the same dialog');
  assert.match(panel, /data-finding-id=\{finding\.id\}/);
});

test('"Corregir con Bria" shows the proposal and only changes the piece when the person applies it', async () => {
  const piece = await read('src/components/modules/ContentPlan/PieceBriaFindings.jsx');
  const panel = await read('src/components/modules/ContentPlan/BriaContentPlanReview.jsx');
  const detail = await read('src/components/modules/ContentPlanDetail.jsx');
  assert.match(piece, /bria-review\/findings\/\$\{finding\.id\}\/fix/);
  const apply = piece.slice(piece.indexOf('const apply'), piece.indexOf('return (', piece.indexOf('const apply')));
  assert.ok(apply.indexOf('/items/') < apply.indexOf("action: 'MARK_CORRECTED'"), 'the text changes first, then the finding goes to verification');
  assert.match(apply, /expectedPlanId: planId/);
  assert.doesNotMatch(piece.slice(piece.indexOf('const propose'), piece.indexOf('const apply')), /axios\.patch/, 'proposing changes nothing');
  assert.match(piece, /FIXABLE = new Set\(\['objective', 'copyText', 'captionText'\]\)/, 'never a date or a format');
  // Una pieza publicada ya no muestra revisión de Bria (Rodny, 5 de diciembre de 2026).
  assert.match(detail, /findingsByItem\(briaFindings, new Set\(orderedPlanItems\.filter\(item => item\.status === 'PUBLICADO'\)/);
  assert.match(panel, /addEventListener\(REVIEW_REFRESH_EVENT/);
});

test('the plan editor is laid out as widgets and Bria is a small one above the publication', async () => {
  const detail = await read('src/components/modules/ContentPlanDetail.jsx');
  const panel = await read('src/components/modules/ContentPlan/BriaContentPlanReview.jsx');
  const { planProgress } = await import('../src/components/modules/ContentPlan/planProgressGroups.js');
  assert.match(detail, /data-plan-widgets/);
  assert.match(detail, /\{briaSlot\}\s+<section aria-label="Publicación"/, 'Bria sits right above the publication widget');
  assert.match(detail, /<BriaContentPlanReview compact /);
  assert.match(panel, /Revisar con Bria/);
  assert.match(panel, /compact \? \(\s+<Dialog open onOpenChange=\{setIsExpanded\}>/, 'the full review opens in a window');
  assert.doesNotMatch(detail, /h-9 w-1 shrink-0 rounded-full/, 'the piece card has a full border, not a left stroke');
  {
    const counts = Object.fromEntries(planProgress([{ status: 'PUBLICADO' }, { status: 'APROBADO' }, { status: 'RARO' }]).map((group) => [group.key, group.count]));
    assert.deepEqual(counts, { published: 1, scheduled: 0, production: 1, review: 0, returned: 0, draft: 1 });
  }
});
