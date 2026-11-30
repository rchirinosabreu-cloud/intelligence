import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Modo navideño (Rodny, 30 de noviembre de 2026): cada persona lo enciende o lo apaga, como el claro y el oscuro.
test('el modo navideño es una preferencia de cada persona, apagada por defecto y recordada', () => {
  const theme = readFileSync('src/context/ThemeContext.jsx', 'utf8');
  assert.match(theme, /localStorage\.getItem\('festive'\) === 'navidad'/, 'arranca apagado salvo que la persona lo haya encendido');
  assert.match(theme, /toggleFestive/, 'se puede encender y apagar');
  assert.match(theme, /startsWith\('\/compartir\/'\)/, 'el enlace del cliente no se decora');
});

test('el copo de nieve junto al botón de tema enciende la nieve, las luces y el gorrito', () => {
  const sidebar = readFileSync('src/components/layout/Sidebar.jsx', 'utf8');
  const layout = readFileSync('src/components/layout/AppLayout.jsx', 'utf8');
  assert.match(sidebar, /data-sidebar-festive-toggle/);
  assert.match(sidebar, /aria-pressed=\{festive\}/, 'el botón anuncia si está encendido');
  assert.match(sidebar, /festive && <ChristmasHat/);
  assert.match(layout, /festive && <ChristmasLights/);
  assert.match(layout, /festive && <ChristmasSnow/);
});

test('la decoración no estorba: sin puntero, oculta a lectores de pantalla y quieta con «reducir movimiento»', () => {
  const decor = readFileSync('src/components/layout/ChristmasDecor.jsx', 'utf8');
  const css = readFileSync('src/index.css', 'utf8');
  assert.equal((decor.match(/aria-hidden="true"/g) || []).length, 3);
  assert.doesNotMatch(decor, /christmas-light-\$\{/, 'clases completas, para que Tailwind no las descarte');
  assert.match(css, /prefers-reduced-motion: reduce\)\s*\{\s*\.christmas-snow \{ display: none; \}/);
  assert.match(css, /@keyframes christmas-fall[\s\S]*?translate3d/, 'la nieve solo se mueve con transform');
});
