import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// Rodny, 5 de diciembre de 2026: en la vista completa de la pieza final se pasa de un archivo
// a otro con flechas, sin cerrar el visor; y sus botones salen del sistema de diseño.
test('la vista completa de la pieza final pasa de un archivo a otro sin cerrarse', () => {
  const preview = read('src/components/modules/ContentPlan/FinalMediaPreview.jsx');
  assert.match(preview, /aria-label="Ver el archivo anterior"/);
  assert.match(preview, /aria-label="Ver el archivo siguiente"/);
  assert.match(preview, /ArrowLeft[\s\S]{0,80}ArrowRight/);
  assert.doesNotMatch(preview, /<button/, 'los botones del visor usan Button del sistema de diseño');
  const media = read('src/components/modules/ContentPlan/PieceMedia.jsx');
  assert.match(media, /onStep=\{/);
  assert.match(media, /ASSET_ACTION = '[^']*h-11 w-11[^']*sm:h-7 sm:w-7/);
});
