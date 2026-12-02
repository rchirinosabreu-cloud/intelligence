import React from 'react';
import { useFestive } from '@/context/ThemeContext';

// Nevada suave del modo navideño (Rodny, 2 de diciembre de 2026: «algo suave de caída de nieve, que no moleste»).
// Pocos copos, difuminados y lentos. Cada copo es una mancha de luz con borde suave, de tamaño y nitidez distintos
// según lo lejos que está; no un punto duro. Se mueven solo con `transform`, que el navegador anima en la tarjeta
// gráfica: la caída sigue fluida aunque la página esté ocupada cargando datos (la primera versión, pintada cuadro a
// cuadro en un lienzo, se veía a saltos). No recibe clics, el navegador la detiene con la pestaña oculta y no
// aparece si la persona pidió menos movimiento.
const MAX_FLAKES = 46;
const PHONE_FLAKES = 18;

// Siempre la misma nevada: números repetibles, sin azar en cada pintada.
function seeded(index, salt) {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

const FLAKES = Array.from({ length: MAX_FLAKES }, (_, index) => {
  const depth = seeded(index, 1);
  const size = 5 + depth * 12;
  const fall = 46 - depth * 22 + seeded(index, 2) * 8;
  const sway = 5 + seeded(index, 3) * 4;
  return {
    key: index,
    fall: { left: `${(seeded(index, 4) * 100).toFixed(2)}%`, animationDuration: `${fall.toFixed(1)}s`, animationDelay: `-${(seeded(index, 5) * fall).toFixed(1)}s` },
    flake: {
      width: `${size.toFixed(1)}px`,
      height: `${size.toFixed(1)}px`,
      opacity: (0.35 + depth * 0.45).toFixed(2),
      '--festive-sway': `${(8 + seeded(index, 6) * 16).toFixed(0)}px`,
      animationDuration: `${sway.toFixed(1)}s`,
      animationDelay: `-${(seeded(index, 7) * sway).toFixed(1)}s`,
    },
  };
});

const KEYFRAMES = `
@keyframes festive-snow-fall { from { transform: translate3d(0, -24px, 0); } to { transform: translate3d(0, calc(100vh + 24px), 0); } }
@keyframes festive-snow-sway { from { transform: translate3d(calc(var(--festive-sway) * -1), 0, 0); } to { transform: translate3d(var(--festive-sway), 0, 0); } }
.festive-snow-fall { animation: festive-snow-fall linear infinite; will-change: transform; }
.festive-snow-flake { animation: festive-snow-sway ease-in-out infinite alternate; will-change: transform; background: radial-gradient(circle, rgb(var(--festive-flake)) 0%, rgb(var(--festive-flake) / 0.45) 45%, rgb(var(--festive-flake) / 0) 72%); }
`;

export default function FestiveSnow() {
  const festive = useFestive();
  if (!festive) return null;
  // Sobre fondo claro un copo blanco no se ve: ahí es azul hielo muy leve; en oscuro, blanco.
  return (
    <div data-festive-snow aria-hidden="true" className="pointer-events-none fixed inset-0 z-[45] overflow-hidden [--festive-flake:150_186_214] dark:[--festive-flake:255_255_255] motion-reduce:hidden">
      <style>{KEYFRAMES}</style>
      {FLAKES.map(({ key, fall, flake }) => (
        <span key={key} className={key < PHONE_FLAKES ? 'festive-snow-fall absolute top-0 block' : 'festive-snow-fall absolute top-0 hidden md:block'} style={fall}>
          <span className="festive-snow-flake block rounded-full" style={flake} />
        </span>
      ))}
    </div>
  );
}
