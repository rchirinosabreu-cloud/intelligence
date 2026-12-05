import React, { useLayoutEffect, useRef, useState } from 'react';
import RunnerAvatar from '@/components/league/RunnerAvatar';
import { pixelPoseSheets } from '@/components/league/pixelPoseSheets';
import { cn } from '@/lib/utils';
import { activityPresence, officeRoomName } from '@/lib/activityOffice';
import { OFFICE_AVATAR_HEIGHT, officeArt, officeLayout } from './officeArt';

// Una sala de la oficina virtual: el dibujo de fondo, las personas en sus puestos y, encima, lo que las tapa
// (el escritorio de quien está sentado detrás). Todo se mide contra el ancho real de la sala, así el mismo dibujo
// sirve en el plano completo y apilado en el celular.

export const PRESENCE_DOT = {
  Disponible: 'bg-brand-green',
  Trabajando: 'bg-brand-cyan',
  'Trabajando fuera de horario': 'bg-brand-cyan',
  'En foco': 'bg-brand-magenta',
  'En reunión': 'bg-brand-yellow',
  'En producción': 'bg-brand-coral',
};
export const presenceDot = (presence) => PRESENCE_DOT[presence] || 'bg-zinc-400';

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'Sin nombre';
/** Con menos de esto entre dos vecinos, los nombres se pisan: se muestran al pasar el cursor. */
const LABEL_ROOM_PX = 60;

function Person({ member, seat, room, scale, office, compact, active, isSelf, onEnter, onLeave }) {
  const ref = useRef(null);
  const presence = activityPresence(member, office);
  const hasPixel = Object.hasOwn(pixelPoseSheets, member.pixelAvatarKey);
  const size = Math.max(22, Math.round((hasPixel ? OFFICE_AVATAR_HEIGHT : 30) * scale));
  // Quien está detrás de un escritorio se para un poco más abajo: el mueble le tapa las piernas y su nombre va
  // en el frente del escritorio, como una placa. Quien está de pie lleva el nombre a los pies.
  const left = `${(seat.x / room.width) * 100}%`, top = `${(seat.y / room.height) * 100}%`;
  const labelTop = `${((seat.y + (seat.front ? 1 : 9)) / room.height) * 100}%`;
  const handlePointerEnter = () => { if (ref.current) onEnter(member, ref.current.getBoundingClientRect()); };
  const lit = office.night && member.place !== 'fuera' && member.place !== 'permiso';
  return <>
    {lit && <span aria-hidden="true" className="pointer-events-none absolute rounded-full"
      style={{ left, top, width: 84 * scale, height: 64 * scale, transform: 'translate(-50%, -72%)', zIndex: 4, background: 'radial-gradient(closest-side, rgba(255, 226, 150, 0.5), rgba(255, 226, 150, 0.16) 60%, transparent)' }} />}
    <button ref={ref} type="button" data-office-person={member.id} data-office-place={member.place}
      aria-label={`${member.name}: ${presence}`}
      onPointerEnter={handlePointerEnter} onPointerLeave={onLeave} onFocus={handlePointerEnter} onBlur={onLeave} onClick={handlePointerEnter}
      className={cn('absolute rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring', !hasPixel && 'rounded-full', member.place === 'fuera' && !office.open && 'opacity-80')}
      style={{ left, top, transform: 'translate(-50%, -100%)', zIndex: seat.front ? 30 + Math.round(seat.y / 4) : 10 }}>
      <RunnerAvatar person={member} size={size} title="" />
    </button>
    <span aria-hidden="true" data-office-label
      className={cn('pointer-events-none absolute flex max-w-[9rem] items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-px text-xs font-medium shadow-sm transition-opacity',
        isSelf ? 'border-brand-cyan bg-brand-cyan text-white' : 'border-zinc-200 bg-white/95 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900/95 dark:text-zinc-100',
        compact && !active ? 'opacity-0' : 'opacity-100')}
      style={{ left, top: labelTop, transform: 'translateX(-50%)', zIndex: active ? 95 : 60 }}>
      <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', isSelf ? 'bg-white' : presenceDot(presence))} />
      <span className="truncate">{isSelf ? 'Tú' : firstName(member.name)}</span>
    </span>
    {active && <span aria-hidden="true" className="pointer-events-none absolute h-0 w-0 border-x-4 border-t-[6px] border-x-transparent border-t-brand-cyan"
      style={{ left, top, transform: `translate(-50%, calc(-100% - ${size + 2}px))`, zIndex: 96 }} />}
  </>;
}

export default function OfficeRoom({ place, seated = [], extra = [], office, icon: Icon, activeId, selfId, onEnter, onLeave, className, style }) {
  const room = officeLayout[place];
  const count = seated.length + extra.length;
  const rooms = officeArt[place];
  // De noche, una sala vacía tiene la luz apagada.
  const art = office.night ? ((count === 0 && rooms.oscuro) || rooms.noche) : rooms.dia;
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    setWidth(node.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const scale = width / room.width;
  const compact = seated.some((a) => seated.some((b) => a !== b && Math.abs(a.seat.y - b.seat.y) < 16 && Math.abs(a.seat.x - b.seat.x) * scale < LABEL_ROOM_PX));
  const name = officeRoomName(place, office);
  const closedOffice = place === 'central' && !office.open;
  return (
    <section ref={ref} data-office-room={place} data-office-light={office.night ? 'noche' : 'dia'} aria-label={`${name}: ${count} ${count === 1 ? 'persona' : 'personas'}`}
      className={cn('relative select-none', className)} style={{ aspectRatio: `${room.width} / ${room.height}`, ...style }}>
      <img src={art.base} alt="" draggable={false} className="absolute inset-0 h-full w-full [image-rendering:pixelated]" />
      {scale > 0 && seated.map(({ member, seat }) => (
        <Person key={member.id} member={member} seat={seat} room={room} scale={scale} office={office} compact={compact}
          active={activeId === member.id} isSelf={selfId === member.id} onEnter={onEnter} onLeave={onLeave} />
      ))}
      <img src={art.front} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full [image-rendering:pixelated]" style={{ zIndex: 20 }} />
      <div className="pointer-events-none absolute left-1.5 top-1.5 flex max-w-[calc(100%-0.75rem)] items-center gap-1.5 rounded-full border border-zinc-200 bg-white/95 px-2 py-0.5 text-xs font-medium text-zinc-700 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/95 dark:text-zinc-200" style={{ zIndex: 70 }}>
        {Icon && <Icon className={cn('h-3.5 w-3.5 shrink-0', closedOffice ? 'text-brand-yellow-deep dark:text-brand-yellow' : 'text-zinc-400')} />}
        <span className="truncate">{name}</span>
        <span className="rounded-full bg-zinc-100 px-1.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">{count}</span>
      </div>
      {extra.length > 0 && <div className="pointer-events-none absolute bottom-1.5 right-1.5 rounded-full border border-zinc-200 bg-white/95 px-2 py-0.5 text-xs font-medium text-zinc-700 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/95 dark:text-zinc-200" style={{ zIndex: 70 }}>
        +{extra.length} más
      </div>}
      {closedOffice && count === 0 && <p className="pointer-events-none absolute left-1/2 top-1/2 w-max max-w-[86%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-zinc-200 bg-white/95 px-3 py-1 text-center text-xs font-medium text-zinc-700 shadow-sm dark:border-zinc-700 dark:bg-zinc-900/95 dark:text-zinc-200" style={{ zIndex: 70 }}>
        Oficina cerrada. Nadie está trabajando a esta hora.
      </p>}
    </section>
  );
}
