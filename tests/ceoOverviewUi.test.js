// Manager → Panorama (5 de diciembre de 2026). Contrato de la pantalla: solo lee, solo administración, claro y oscuro.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const view = readFileSync('src/components/modules/ManagerOverview.jsx', 'utf8');
const shell = readFileSync('src/components/modules/ManagerTaskAnalytics.jsx', 'utf8');
const routes = readFileSync('src/routes/index.js', 'utf8');

test('la pestaña existe solo para administración y Manager sigue abriendo en Decisiones', () => {
  assert.match(shell, /const TABS = \['panorama', 'decisiones'/);
  assert.match(shell, /seesOverview && <button\s+data-bria-tab="panorama"/);
  assert.match(shell, /requestedTab === 'panorama' && !seesOverview \? 'decisiones'/);
  assert.match(shell, /: 'decisiones';/);
  assert.match(routes, /'\/manager\/overview',\s+requireModulePermission\('manager'\),\s+requireManagerRole,\s+ceoOverviewController\.overview/);
});

test('solo lee: un GET, sin avisos de éxito, y Bria recibe el pedido escrito para que la persona lo envíe', () => {
  assert.match(view, /request\('\/api\/manager\/overview'\)/);
  assert.doesNotMatch(view, /method: '(POST|PATCH|PUT|DELETE)'|toast\.success/);
  assert.match(view, /askBria\(item\.ask\)/);
  assert.match(view, /console\.error\([^)]*requestError\.response\?\.data/);
});

test('los seis bloques, el aviso de lectura incompleta y los estados vacíos', () => {
  for (const block of ['urgente', 'decisiones', 'delegar', 'detenido', 'recorrido', 'cuentas', 'equipo', 'cobertura']) assert.match(view, new RegExp(`testId="${block}"`));
  assert.match(view, /este panorama está incompleto/);
  assert.match(view, /coverageUnknown/);
  assert.match(view, /Nada urgente por ahora/);
});

test('claro y oscuro, colores de marca y botones de 44 px', () => {
  assert.doesNotMatch(view, /\b(red|rose|amber|emerald|blue)-\d{2,3}\b/, 'solo tokens de marca');
  assert.match(view, /bg-white dark:border-zinc-800 dark:bg-zinc-950/, 'las tarjetas llevan su par oscuro');
  assert.match(view, /min-h-11/);
  assert.match(view, /bg-bria p-4 text-bria-night/, 'sobre el degradado de Bria el texto es azul noche');
});
