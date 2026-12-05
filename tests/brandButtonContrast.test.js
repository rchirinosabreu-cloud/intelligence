import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Rodny, 5 de diciembre de 2026: «¿por qué siguen apareciendo botones oscuros con textos negros? ¿no se supone que
// tenemos un sistema de diseño que evita eso?». Un botón relleno con el cian de la marca lleva texto blanco: es el
// `Button` de `@/components/ui/button`. Nadie lo arma a mano con texto oscuro.
const files = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : path.endsWith('.jsx') ? [path] : [];
});

test('ningún botón relleno de cian lleva texto oscuro', () => {
  const offenders = [];
  for (const file of files('src')) {
    readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
      if (/bg-brand-cyan[ "'`]/.test(line) && /(^|[ "'`])text-(zinc-900|zinc-950|black|slate-900)([ "'`]|$)/.test(line)) offenders.push(`${file}:${index + 1}`);
    });
  }
  assert.deepEqual(offenders, []);
});

test('el aviso de piezas de otra parrilla usa el botón del sistema y mueve solas las pendientes', () => {
  const notice = readFileSync('src/components/modules/ContentPlan/PlanMisplacedNotice.jsx', 'utf8');
  assert.match(notice, /import \{ Button \} from '@\/components\/ui\/button'/);
  assert.doesNotMatch(notice, /<button/);
  assert.match(notice, /statusOf\.get\(row\.id\) !== 'PUBLICADO'/);
  assert.match(notice, /realign\.mutate\(pending\)/);
  assert.match(readFileSync('src/routes/api/content.js', 'utf8'), /onlyIds: Array\.isArray\(req\.body\?\.itemIds\)/);
});
