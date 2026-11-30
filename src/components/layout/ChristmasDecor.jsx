import React from 'react';
import { cn } from '@/lib/utils';

/**
 * Modo navideño (Rodny, 30 de noviembre de 2026; eligió «B, Nieve y luces» entre tres opciones): nieve suave, una tira
 * de luces con los colores de la marca bajo el header y un gorrito sobre el logo. Cada persona lo enciende o lo apaga
 * con el copo de nieve junto al botón de claro/oscuro (`festive` en ThemeContext). No cambia los colores con los que
 * se leen las tareas. Todo es decorativo: sin eventos del puntero, oculto a los lectores de pantalla, y con «reducir
 * movimiento» la nieve no aparece y las luces no titilan (estilos `.christmas-*` en src/index.css).
 */

// Nombres completos (no armados con plantillas) para que Tailwind los encuentre y no los descarte al compilar.
const LIGHT_COLORS = ['christmas-light-coral', 'christmas-light-green', 'christmas-light-yellow', 'christmas-light-cyan', 'christmas-light-magenta'];
const LIGHT_COUNT = 60;
const SNOWFLAKE_COUNT = 36;

// Valores fijos (no aleatorios) para que la nieve sea igual en cada render y no haga saltar nada.
const snowflakes = Array.from({ length: SNOWFLAKE_COUNT }, (_, index) => ({
  left: `${(index * 37) % 100}%`,
  size: 3 + ((index * 7) % 5),
  duration: `${9 + ((index * 13) % 9)}s`,
  delay: `${-((index * 1.7) % 12)}s`,
  drift: `${((index % 5) - 2) * 14}px`,
  opacity: 0.5 + (index % 4) / 8
}));

export const ChristmasSnow = () => (
  <div className="christmas-snow" aria-hidden="true" data-christmas-snow>
    {snowflakes.map((flake, index) => (
      <i
        key={index}
        style={{
          left: flake.left,
          width: flake.size,
          height: flake.size,
          opacity: flake.opacity,
          animationDuration: flake.duration,
          animationDelay: flake.delay,
          '--christmas-drift': flake.drift
        }}
      />
    ))}
  </div>
);

export const ChristmasLights = ({ className }) => (
  <div className={cn('christmas-lights', className)} aria-hidden="true" data-christmas-lights>
    {Array.from({ length: LIGHT_COUNT }, (_, index) => (
      <i
        key={index}
        className={LIGHT_COLORS[index % LIGHT_COLORS.length]}
        style={{ animationDelay: `${-(index % LIGHT_COLORS.length) * 0.6}s` }}
      />
    ))}
  </div>
);

export const ChristmasHat = () => (
  <svg className="christmas-hat" viewBox="0 0 40 32" width="24" height="19" aria-hidden="true" data-christmas-hat>
    <path d="M4 24 C8 10 18 2 30 6 C34 8 36 14 35 18 L32 16 C31 12 28 10 24 12 C18 15 14 20 13 24 Z" className="fill-brand-coral" />
    <rect x="2" y="22" width="20" height="7" rx="3.5" fill="white" />
    <circle cx="34" cy="19" r="4" fill="white" />
  </svg>
);
