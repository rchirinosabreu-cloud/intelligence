import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/context/ThemeContext';
import { FESTIVE_HAT_SRC } from '@/components/festive/FestiveDecor';

const SEEN_KEY = 'festive-notice';

// Aviso de una sola vez (Rodny, 2 de diciembre de 2026: «que haya como un anuncio que diga dónde lo pueden
// desactivar»): el modo navideño llega encendido para todos y aquí se dice cómo quitarlo. Se cierra para siempre
// en este navegador con cualquiera de los dos botones.
export default function FestiveNotice() {
  const { festive, toggleFestive } = useTheme();
  const [seen, setSeen] = useState(() => {
    try { return localStorage.getItem(SEEN_KEY) === 'visto'; } catch { return false; }
  });
  // El aviso es para personas: en un navegador automatizado (los recorridos de prueba) no sale, porque taparía los
  // botones que el recorrido va a tocar.
  if (!festive || seen || navigator.webdriver) return null;

  const close = () => {
    try { localStorage.setItem(SEEN_KEY, 'visto'); } catch { /* sin almacenamiento: vuelve a salir en la próxima visita */ }
    setSeen(true);
  };

  return (
    <section data-festive-notice role="status" aria-labelledby="festive-notice-title" className="fixed bottom-4 left-1/2 z-[70] flex w-[min(calc(100vw-2rem),26rem)] -translate-x-1/2 items-start gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-xl dark:border-white/10 dark:bg-zinc-900">
      <img src={FESTIVE_HAT_SRC} alt="" aria-hidden="true" draggable="false" className="mt-0.5 h-9 w-9 shrink-0 object-contain" />
      <div className="min-w-0 flex-1">
        <h2 id="festive-notice-title" className="text-sm font-semibold text-zinc-950 dark:text-white">Llegó la Navidad a Intelligence</h2>
        <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">Si prefieres trabajar sin adornos, toca el gorrito que está en el menú, junto al botón de claro y oscuro. Puedes volver a ponerlos cuando quieras.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={close}>Entendido</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => { toggleFestive(); close(); }}>Quitar adornos</Button>
        </div>
      </div>
    </section>
  );
}
