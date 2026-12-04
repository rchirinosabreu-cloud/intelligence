import React from 'react';
import { cn } from '@/lib/utils';
import { useFestive } from '@/context/ThemeContext';

// Adornos del modo navideño (Rodny, 1 de diciembre de 2026): fotos reales con fondo transparente en public/navidad
// (rutas fijas, sin pasar por el empaquetador). Solo se pintan con el modo encendido, nunca reciben clics ni los leen
// los lectores de pantalla. Cada pieza va donde iría de verdad: la guirnalda acostada sobre el borde de arriba, las
// esferas colgando de él, la rama abrazando una esquina, el regalo parado encima y el resto junto al título.
export const FESTIVE_HAT_SRC = '/navidad/gorro.webp';
const SOURCES = {
  guirnalda: '/navidad/guirnalda.webp',
  esferas: '/navidad/esferas.webp',
  rama: '/navidad/rama.webp',
  lazo: '/navidad/lazo.webp',
  regalo: '/navidad/regalo.webp',
  campanas: '/navidad/campanas.webp',
  baston: '/navidad/baston.webp'
};

// Clases completas (Tailwind no ve las que se arman con plantillas). El panel anfitrión necesita posición.
const PLACEMENTS = {
  // Acostada sobre el borde: casi la mitad queda por fuera, como apoyada en una repisa.
  'guirnalda-arriba': 'left-1/2 top-0 w-[min(56%,15rem)] -translate-x-1/2 -translate-y-[44%] sm:w-[min(46%,19rem)]',
  // Cuelgan del borde de arriba, por dentro: sirven también en paneles que recortan su contenido.
  'esferas-derecha': 'right-5 top-0 w-8 sm:right-6',
  'esferas-izquierda': 'left-5 top-0 w-8 sm:left-6',
  // Abraza una esquina saliéndose un poco del panel (la favorita de Rodny): la misma foto, volteada para cada esquina.
  'rama-esquina': '-left-3 -top-3 w-12 sm:-left-4 sm:-top-4 sm:w-16',
  'rama-arriba-derecha': '-right-3 -top-3 w-12 -scale-x-100 sm:-right-4 sm:-top-4 sm:w-16',
  'rama-abajo-izquierda': '-bottom-3 -left-3 w-12 -scale-y-100 sm:-bottom-4 sm:-left-4 sm:w-16',
  'rama-abajo-derecha': '-bottom-3 -right-3 w-12 rotate-180 sm:-bottom-4 sm:-right-4 sm:w-16',
  'lazo-derecha': 'right-2 top-1.5 w-8 rotate-6 sm:w-9',
  'lazo-izquierda': 'left-2 top-1.5 w-8 -rotate-6 sm:w-9',
  // Parado encima del panel.
  'regalo-encima': 'bottom-full right-4 -mb-1 w-9'
};

const baseImage = 'pointer-events-none select-none h-auto max-w-none';

export default function FestiveDecor({ kind = 'guirnalda', position = 'arriba', className }) {
  const festive = useFestive();
  if (!festive) return null;
  return (
    <img
      src={SOURCES[kind]}
      alt=""
      aria-hidden="true"
      draggable="false"
      data-festive-decor={kind}
      className={cn(baseImage, 'absolute z-10 drop-shadow-sm', PLACEMENTS[kind + '-' + position], className)}
    />
  );
}

// Adorno pequeño al lado de un título: cada módulo recibe uno distinto y siempre el mismo.
const TITLE_KINDS = ['baston', 'campanas', 'regalo', 'lazo'];
export function FestiveTitleAccent({ seed = '', kind }) {
  const festive = useFestive();
  if (!festive) return null;
  const picked = kind || TITLE_KINDS[[...String(seed)].reduce((sum, char) => sum + char.charCodeAt(0), 0) % TITLE_KINDS.length];
  return (
    <img
      src={SOURCES[picked]}
      alt=""
      aria-hidden="true"
      draggable="false"
      data-festive-decor={picked}
      className={cn(baseImage, 'ml-2 inline-block h-[1.05em] w-auto -translate-y-[0.08em] align-middle drop-shadow-sm')}
    />
  );
}

// Gorro sobre un avatar: el avatar queda igual y el gorro va puesto, con el borde de piel sobre la parte alta del
// círculo y un poco ladeado, sin flotar por fuera. El envoltorio mide lo mismo que el avatar (h-fit w-fit): si el
// contenedor es un flex que estira a sus hijos (comentarios, tarjetas), el gorro no se va lejos del avatar.
export function FestiveHat({ children, fill = false }) {
  const festive = useFestive();
  if (!festive) return children;
  return (
    <span data-festive-hat className={cn('relative inline-flex shrink-0 align-middle', fill ? 'h-full w-full' : 'h-fit w-fit')}>
      {children}
      <img
        src={FESTIVE_HAT_SRC}
        alt=""
        aria-hidden="true"
        draggable="false"
        className={cn(baseImage, 'absolute -top-[50%] left-0 z-10 w-[92%] -rotate-[16deg] drop-shadow-sm')}
      />
    </span>
  );
}
