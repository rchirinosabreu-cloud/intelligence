import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigateFrom } from '@/components/layout/BackToOrigin';
import { Edit2, Mic } from '@/components/ui/icons';
import { canUseBria } from '@/lib/briaLivingMemory';
import { onBriaAsk, onBriaOpen, onBriaQuickAsk } from '@/lib/briaAsk';
import { briaGesture } from '@/lib/briaMascotGesture';
import { cn } from '@/lib/utils';
import BriaConversation from './BriaConversation';
import BriaMascot from './BriaMascot';
import BriaNudge from './BriaNudge';
import BriaQuickAsk from './BriaQuickAsk';

// Mounted once in AppLayout: navigating modules never resets the conversation.
export default function BriaAssistant({ currentUser, initialOpen = false, navigationOpen = false, onDockWidthChange, onOpenChange }) {
  const navigate = useNavigateFrom(), trigger = useRef(null);
  const available = !!currentUser?.id && canUseBria(currentUser), key = `bria:panel:${currentUser?.id}`;
  const [open, setOpen] = useState(() => initialOpen || sessionStorage.getItem(key) === 'open');
  const [mascotActivity, setMascotActivity] = useState({ working: false, completionId: null });
  const [fullScreen, setFullScreen] = useState(false), [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  // La consulta rápida detrás de la mascota (Rodny, 11 de octubre de 2026): al pasar el cursor aparecen el lápiz y
  // el micrófono; cualquiera abre la misma caja («write» o «dictate»), ninguno un chat nuevo. Y los gestos: la
  // mascota se levanta al pasar el cursor, se inclina mientras se escribe y se mece mientras escucha.
  const [quickAsk, setQuickAsk] = useState(null), [hovered, setHovered] = useState(false), [typing, setTyping] = useState(false), [listening, setListening] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)'), changed = event => setDesktop(event.matches);
    media.addEventListener('change', changed); return () => media.removeEventListener('change', changed);
  }, []);
  useEffect(() => { onDockWidthChange?.(available && open && !fullScreen && desktop ? 452 : 0); return () => onDockWidthChange?.(0); }, [available, open, fullScreen, desktop, onDockWidthChange]);
  useEffect(() => { sessionStorage.setItem(key, open ? 'open' : 'closed'); }, [key, open]);
  useEffect(() => { onOpenChange?.(available && open); }, [available, open, onOpenChange]);
  // Con el panel abierto no hay mascota ni consulta rápida.
  useEffect(() => { if (open) setQuickAsk(null); }, [open]);
  // Otra pantalla le pide algo a Bria (Ritmo, 10 de octubre de 2026): el panel se abre con el mensaje listo.
  useEffect(() => onBriaAsk(() => { setOpen(true); setFullScreen(false); }), []);
  // Abrir una conversación concreta (el foco de la semana): el panel se abre y el chat la carga.
  useEffect(() => onBriaOpen(() => { setOpen(true); setFullScreen(false); }), []);
  // La consulta rápida escrita o dictada junto a la mascota: el panel se abre y el chat la envía.
  useEffect(() => onBriaQuickAsk(() => { setOpen(true); setFullScreen(false); }), []);
  useEffect(() => {
    if (!open || !fullScreen || !available) return;
    const before = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = before; };
  }, [open, fullScreen, available]);
  // En el celular Bria se abre como una aplicación (Rodny, 20 de noviembre de 2026: «me parece todo feo, raro»): ocupa
  // la pantalla, la página de atrás no se mueve y el panel sigue a la pantalla visible, así el cuadro de escribir queda
  // justo encima del teclado en lugar de que el navegador empuje toda la página.
  const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 639px)').matches);
  useEffect(() => { const media = window.matchMedia('(max-width: 639px)'), update = () => setPhone(media.matches); media.addEventListener('change', update); return () => media.removeEventListener('change', update); }, []);
  const sheet = available && open && phone && !fullScreen;
  useEffect(() => {
    if (!sheet) return undefined;
    const panel = document.getElementById('bria-assistant-panel'), view = window.visualViewport, before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const fit = () => { if (!panel || !view) return; panel.style.top = `${view.offsetTop}px`; panel.style.height = `${view.height}px`; };
    fit(); view?.addEventListener('resize', fit); view?.addEventListener('scroll', fit);
    return () => { document.body.style.overflow = before; view?.removeEventListener('resize', fit); view?.removeEventListener('scroll', fit); if (panel) { panel.style.top = ''; panel.style.height = ''; } };
  }, [sheet]);
  if (!available) return null;
  const close = () => { setOpen(false); requestAnimationFrame(() => trigger.current?.focus()); };
  const closeQuickAsk = () => { setQuickAsk(null); requestAnimationFrame(() => trigger.current?.focus()); };
  const gesture = briaGesture({ hovered, typing, listening, busy: mascotActivity.working });
  const tool = 'flex h-10 w-10 items-center justify-center rounded-full text-zinc-600 transition-colors hover:bg-brand-cyan/10 hover:text-brand-cyan-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan dark:text-zinc-300 dark:hover:text-brand-cyan';
  // Portal avoids the fixed header's backdrop-filter containing block. The pet
  // occupies the bottom-right corner; the team chat now opens from the header.
  return createPortal(<div hidden={navigationOpen}>
    {/* «Bria se adelanta» (10 de octubre de 2026): un aviso discreto encima de la mascota, solo con el panel cerrado y sin consulta abierta. */}
    <BriaNudge userId={currentUser.id} hidden={open || Boolean(quickAsk)} />
    {quickAsk && !open && <BriaQuickAsk userId={currentUser.id} mode={quickAsk} onClose={closeQuickAsk} onTyping={setTyping} onListening={setListening} />}
    <div data-bria-dock data-bria-dock-open={quickAsk ? 'true' : undefined} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} className={cn('bria-dock fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-[49] flex items-center gap-1', open && 'hidden')}>
      <div className="bria-dock-tools brain-popover-surface flex items-center gap-0.5 rounded-full p-1" data-bria-dock-tools>
        <button type="button" aria-label="Escribir una consulta" title="Escribir una consulta" tabIndex={open ? -1 : undefined} onClick={() => setQuickAsk('write')} className={tool}><Edit2 className="h-[18px] w-[18px]" /></button>
        <button type="button" aria-label="Dictar una consulta" title="Dictar una consulta" tabIndex={open ? -1 : undefined} onClick={() => setQuickAsk('dictate')} className={tool}><Mic className="h-[18px] w-[18px]" /></button>
      </div>
      <button ref={trigger} type="button" aria-label="Preguntarle a Bria" title="Preguntarle a Bria" aria-expanded={open} aria-controls="bria-assistant-panel" aria-hidden={open || undefined} tabIndex={open ? -1 : undefined} data-bria-assistant-trigger onClick={() => setOpen(true)} className="flex h-20 w-20 items-center justify-center rounded-xl bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-cyan sm:h-24 sm:w-24"><BriaMascot {...mascotActivity} gesture={gesture} className="h-20 w-20 sm:h-24 sm:w-24" /></button>
    </div>
    {/* Encima de la navegación (60), debajo de los formularios compartidos (70/71).
        El panel permanece montado: abrir un formulario no cierra el chat ni pierde su borrador. */}
    <aside id="bria-assistant-panel" aria-label="Asistente Bria" data-bria-assistant-panel data-bria-mode={fullScreen ? 'fullscreen' : 'docked'} className={cn('fixed z-[65] overflow-hidden border border-bria-line bg-white text-bria-night shadow-[0_30px_60px_-36px_rgba(9,32,56,0.45)] dark:border-white/10 dark:bg-bria-night dark:text-white dark:shadow-[0_30px_60px_-32px_rgba(0,0,0,0.7)]', !open && 'hidden', fullScreen ? 'inset-0' : 'inset-x-0 top-0 h-[100dvh] border-0 sm:inset-x-auto sm:bottom-3 sm:right-3 sm:top-20 sm:h-auto sm:w-[440px] sm:rounded-[28px] sm:border')}>
      <BriaConversation key={currentUser.id} userId={currentUser.id} userName={currentUser.name} userRole={currentUser.role} fullScreen={fullScreen} visible={open} onActivityChange={setMascotActivity} onFullScreen={() => setFullScreen(value => !value)} onClose={close} onOpenSource={source => { setFullScreen(false); if (phone) setOpen(false); navigate(source.url); }} />
    </aside>
  </div>, document.body);
}
