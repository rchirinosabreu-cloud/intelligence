import React from 'react';
import { cn } from '@/lib/utils';
import { useFestive } from '@/context/ThemeContext';

// Las fotos viven en public/navidad: rutas fijas, sin pasar por el empaquetador.
export const FESTIVE_HAT_SRC = '/navidad/gorro.webp';
const garland = '/navidad/guirnalda.webp';
const bow = '/navidad/lazo.webp';
const hat = FESTIVE_HAT_SRC;

// Adornos del modo navideño (Rodny, 1 de diciembre de 2026): fotos reales con fondo transparente, pocos y en sitios
// fijos, para que se vea como una oficina decorada y no como un juguete. Solo se pintan con el modo encendido, nunca
// reciben clics ni los leen los lectores de pantalla. El panel que los lleva necesita posición (relative o el vidrio).
const SOURCES = { guirnalda: garland, lazo: bow };

// Clases completas (Tailwind no ve las que se arman con plantillas). La guirnalda sube un 18 % de su alto para que sus
// puntas toquen el borde de arriba del panel, como si estuviera colgada de él. En el teléfono la del centro se corre a
// la derecha y se achica, para no tapar el título.
const PLACEMENTS = {
  'guirnalda-arriba': 'right-16 top-0 w-24 -translate-y-[18%] sm:left-1/2 sm:right-auto sm:w-52 sm:-translate-x-1/2',
  'guirnalda-derecha': 'right-4 top-0 w-28 -translate-y-[18%] sm:right-8 sm:w-40',
  'guirnalda-izquierda': 'left-4 top-0 w-28 -translate-y-[18%] sm:left-8 sm:w-40',
  'lazo-derecha': 'right-2 top-1.5 w-8 rotate-6 sm:w-9',
  'lazo-izquierda': 'left-2 top-1.5 w-8 -rotate-6 sm:w-9'
};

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
      className={cn('pointer-events-none absolute z-10 h-auto select-none drop-shadow-sm', PLACEMENTS[`${kind}-${position}`], className)}
    />
  );
}

// Gorro sobre un avatar: el avatar queda igual y el gorro se apoya inclinado en la parte de arriba.
export function FestiveHat({ children, fill = false }) {
  const festive = useFestive();
  if (!festive) return children;
  return (
    <span data-festive-hat className={cn('relative inline-flex shrink-0 align-middle', fill && 'h-full w-full')}>
      {children}
      <img
        src={hat}
        alt=""
        aria-hidden="true"
        draggable="false"
        className="pointer-events-none absolute -left-[4%] -top-[38%] z-10 h-auto w-[70%] max-w-none -rotate-[14deg] select-none drop-shadow-sm"
      />
    </span>
  );
}
