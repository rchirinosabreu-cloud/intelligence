import React, { useEffect, useRef } from 'react';
import { useFestive } from '@/context/ThemeContext';

// Nevada suave del modo navideño (Rodny, 2 de diciembre de 2026: «algo suave de caída de nieve, que no moleste»).
// Pocos copos, difuminados y lentos, pintados en un lienzo que no recibe clics. No son puntos dibujados con CSS (eso
// se descartó por irreal): cada copo es una mancha de luz con borde suave, de tamaño y nitidez distintos según lo
// lejos que está. Se detiene con la pestaña oculta y no se pinta si la persona pidió menos movimiento.
const FLAKES_PER_100K_PX = 2.4;
const MAX_FLAKES = 46;

function makeFlake(width, height, anywhere) {
  const depth = Math.random();
  return {
    x: Math.random() * width,
    y: anywhere ? Math.random() * height : -12,
    radius: 1.1 + depth * 2.6,
    speed: 9 + depth * 20,
    sway: 6 + Math.random() * 14,
    phase: Math.random() * Math.PI * 2,
    rate: 0.25 + Math.random() * 0.45,
    alpha: 0.3 + depth * 0.4,
  };
}

export default function FestiveSnow() {
  const festive = useFestive();
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!festive || !canvas) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const context = canvas.getContext('2d');
    if (!context) return undefined;

    let width = 0;
    let height = 0;
    let flakes = [];
    let frame = 0;
    let last = 0;

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const wanted = Math.min(MAX_FLAKES, Math.round((width * height) / 100000 * FLAKES_PER_100K_PX));
      while (flakes.length < wanted) flakes.push(makeFlake(width, height, true));
      flakes.length = wanted;
    };

    const draw = (now) => {
      const elapsed = Math.min((now - last) / 1000, 0.05);
      last = now;
      const dark = document.documentElement.classList.contains('dark');
      context.clearRect(0, 0, width, height);
      for (let index = 0; index < flakes.length; index += 1) {
        const flake = flakes[index];
        flake.y += flake.speed * elapsed;
        flake.phase += flake.rate * elapsed;
        if (flake.y - flake.radius * 3 > height) flakes[index] = makeFlake(width, height, false);
        const x = flake.x + Math.sin(flake.phase) * flake.sway;
        const halo = flake.radius * 2.4;
        const glow = context.createRadialGradient(x, flake.y, 0, x, flake.y, halo);
        if (dark) {
          glow.addColorStop(0, `rgba(255,255,255,${flake.alpha})`);
          glow.addColorStop(0.45, `rgba(255,255,255,${flake.alpha * 0.5})`);
          glow.addColorStop(1, 'rgba(255,255,255,0)');
        } else {
          // Sobre fondo claro un copo blanco no se ve: es una mancha azul hielo muy leve, sin borde.
          glow.addColorStop(0, `rgba(168,198,222,${flake.alpha + 0.3})`);
          glow.addColorStop(0.5, `rgba(168,198,222,${(flake.alpha + 0.3) * 0.45})`);
          glow.addColorStop(1, 'rgba(168,198,222,0)');
        }
        context.fillStyle = glow;
        context.beginPath();
        context.arc(x, flake.y, halo, 0, Math.PI * 2);
        context.fill();
      }
      frame = requestAnimationFrame(draw);
    };

    const start = () => {
      cancelAnimationFrame(frame);
      if (document.hidden) return;
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };

    resize();
    start();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', start);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', start);
    };
  }, [festive]);

  if (!festive) return null;
  return <canvas ref={canvasRef} data-festive-snow aria-hidden="true" className="pointer-events-none fixed inset-0 z-[45] h-full w-full" />;
}
