import React, { useState, useRef, useLayoutEffect, useMemo } from 'react';
import FestiveDecor from '@/components/festive/FestiveDecor';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Video, Zap, Lock, Monitor, User, Moon, RefreshCw, LogOut } from '@/components/ui/icons';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import RunnerAvatar from '@/components/league/RunnerAvatar';
import { cn } from '@/lib/utils';
import { toast } from 'react-hot-toast';
import { useAuth } from '@/context/AuthContext';
import { getFloatingCardPosition } from '@/lib/floatingCardPosition';
import { OFFICE_PLACES, activityPresence, officeHoursLabel, officeRoomName, officeState, seatOffice } from '@/lib/activityOffice';
import MemberActivityCard from './MemberActivityCard';
import OfficeRoom, { presenceDot } from './OfficeRoom';
import { OFFICE_PLAN, officeLayout } from './officeArt';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';

// Oficina virtual (Rodny, 5 de diciembre de 2026: «algo como lo que hace gather»): un solo piso en pixel art visto
// desde arriba, con pasillos y una sala abierta por estado y cada persona en su puesto con su avatar de la liga. Fuera del horario
// (8:00 a 17:00, días hábiles) la gente está «Fuera de oficina» y quien tiene el cronómetro corriendo se queda en
// la oficina, que de noche se dibuja a oscuras. Quién va en cada sala lo decide el servidor (`place`).

const getAuthHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('authToken')}`
});

const ROOM_ICONS = { central: Monitor, juntas: Lock, foco: Zap, produccion: Video, permiso: User, fuera: LogOut };
/** Desde este ancho el edificio se ve entero; por debajo las salas se apilan a todo el ancho. */
const PLAN_MIN_WIDTH = 640;
const SEATS = Object.fromEntries(Object.entries(officeLayout).map(([place, room]) => [place, room.seats]));

const ActivityMap = () => {
  const confirm = useConfirmDialog();
  const { currentUser } = useAuth();
  const isAdmin = currentUser?.role === 'ADMIN' || currentUser?.role === 'PROJECT_MANAGER';
  const queryClient = useQueryClient();

  const [hoveredMemberId, setHoveredMemberId] = useState(null);
  const [hoveredData, setHoveredData] = useState(null);
  const [activeCardData, setActiveCardData] = useState(null);
  const [isCardOpen, setIsCardOpen] = useState(false);
  const cardRef = useRef(null);
  const closeTimerRef = useRef(null);
  const frameRef = useRef(null);
  const [frameWidth, setFrameWidth] = useState(0);

  const polling = localStorage.getItem('authToken') ? () => (document.hidden ? false : 30000) : false;
  const { data: teamStatus = [], isLoading, isFetching, refetch } = useQuery({
    queryKey: ['team-activity-status'],
    queryFn: async () => {
      const res = await fetch(`${getApiBaseUrl()}/api/activity/status`, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error('Failed to fetch status');
      return res.json();
    },
    refetchInterval: polling,
    refetchIntervalInBackground: false,
  });
  // El horario lo dice el servidor (puede estar configurado); mientras llega vale el de siempre, 8:00 a 17:00.
  const { data: office = officeState() } = useQuery({
    queryKey: ['activity-office'],
    queryFn: async () => {
      const res = await fetch(`${getApiBaseUrl()}/api/activity/office`, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error('Failed to fetch office hours');
      return res.json();
    },
    refetchInterval: polling,
    refetchIntervalInBackground: false,
  });

  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      const res = await fetch(`${getApiBaseUrl()}/api/activity/events/${id}`, { method: 'DELETE', headers: getAuthHeaders() });
      if (!res.ok) throw new Error('Failed to delete event');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries(['team-activity-status']);
      queryClient.invalidateQueries(['operational-events']);
      toast.success('Evento eliminado');
    },
    onError: (error) => {
      console.error('[Actividad] No se pudo eliminar el evento:', error);
      toast.error('No se pudo eliminar el evento');
    }
  });

  const handleDeleteEvent = async (id) => {
    const accepted = await confirm({
      title: 'Eliminar evento',
      description: '¿Deseas eliminar este evento del calendario?',
      confirmLabel: 'Eliminar'
    });
    if (accepted) deleteMutation.mutate(id);
  };

  const keepCardOpen = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const handlePointerLeave = () => {
    keepCardOpen();
    closeTimerRef.current = setTimeout(() => {
      setIsCardOpen(false);
      setHoveredMemberId(null);
      closeTimerRef.current = null;
    }, 300);
  };

  const handleRectUpdate = (member, rect) => {
    const position = getFloatingCardPosition(rect, { width: 288, height: 200 }, { width: window.innerWidth, height: window.innerHeight });
    setHoveredMemberId(member.id);
    setHoveredData({ member, rect });
    setActiveCardData({ member, position });
    setIsCardOpen(true);
    keepCardOpen();
  };

  // Con la tarjeta ya pintada se conoce su alto real: se recoloca para que no se salga de la ventana.
  useLayoutEffect(() => {
    if (!isCardOpen || !hoveredData?.rect || !cardRef.current) return;
    const cardRect = cardRef.current.getBoundingClientRect();
    const position = getFloatingCardPosition(hoveredData.rect, { width: cardRect.width, height: cardRect.height }, { width: window.innerWidth, height: window.innerHeight });
    setActiveCardData({ member: hoveredData.member, position });
  }, [isCardOpen, hoveredData]);

  useLayoutEffect(() => {
    const node = frameRef.current;
    if (!node) return undefined;
    setFrameWidth(node.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => setFrameWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, [isLoading]);

  const rooms = useMemo(() => seatOffice(teamStatus, SEATS), [teamStatus]);
  const selfId = useMemo(() => teamStatus.find(member => member.name && member.name === currentUser?.name)?.id || null, [teamStatus, currentUser?.name]);

  if (isLoading) {
    return (
      <div className="flex h-96 w-full items-center justify-center rounded-3xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand-cyan border-t-transparent" />
      </div>
    );
  }

  const light = office.night ? 'noche' : 'dia';
  const asPlan = frameWidth >= PLAN_MIN_WIDTH;
  const afterHours = office.open ? 0 : rooms.central.seated.length + rooms.central.extra.length;
  const roomProps = (place) => ({
    place, office, icon: place === 'central' && !office.open ? Moon : ROOM_ICONS[place], seated: rooms[place].seated, extra: rooms[place].extra,
    activeId: hoveredMemberId, selfId, onEnter: handleRectUpdate, onLeave: handlePointerLeave,
  });

  return (
    <div className="relative" data-activity-office={office.open ? 'abierta' : 'cerrada'}>
      <FestiveDecor kind="guirnalda" position="arriba" /><FestiveDecor kind="rama" position="abajo-izquierda" className="bottom-0.5 left-0.5 sm:bottom-0.5 sm:left-0.5" /><FestiveDecor kind="rama" position="arriba-derecha" className="right-0.5 top-0.5 sm:right-0.5 sm:top-0.5" />
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p data-office-hours className="flex min-h-9 items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 text-sm text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
          <span className={cn('h-2 w-2 shrink-0 rounded-full', office.open ? 'bg-brand-green' : 'bg-zinc-400')} />
          <span><span className="font-semibold">Oficina</span> {officeHoursLabel(office).replace(/^./, letter => letter.toLowerCase())}</span>
        </p>
        {afterHours > 0 && <p data-office-after-hours className="flex min-h-9 items-center gap-2 rounded-full border border-brand-yellow/50 bg-brand-yellow/10 px-3 text-sm text-zinc-700 dark:text-zinc-200">
          <Moon className="h-4 w-4 shrink-0 text-brand-yellow-deep dark:text-brand-yellow" />
          {afterHours === 1 ? '1 persona trabajando fuera de horario' : `${afterHours} personas trabajando fuera de horario`}
        </p>}
        <button type="button" onClick={() => refetch()} aria-label="Actualizar la oficina" title="Actualizar"
          className="ml-auto flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-500 hover:text-zinc-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring dark:border-zinc-800 dark:bg-zinc-900 dark:hover:text-zinc-100">
          <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} />
        </button>
      </div>

      <div className="grid items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_17rem]">
        <div ref={frameRef} data-office-frame={asPlan ? 'plano' : 'apilado'} className={cn(asPlan && 'overflow-hidden rounded-2xl border border-zinc-200 shadow-sm dark:border-zinc-800')}>
          {frameWidth > 0 && (asPlan ? (
            <div className="relative w-full" style={{ aspectRatio: `${OFFICE_PLAN.width} / ${OFFICE_PLAN.height}` }}>
              <img src={OFFICE_PLAN.art[light]} alt="" draggable={false} className="absolute inset-0 h-full w-full select-none [image-rendering:pixelated]" />
              {OFFICE_PLACES.map(place => (
                <OfficeRoom key={place} {...roomProps(place)} pillAbove={place !== 'fuera' && place !== 'permiso'} className="!absolute" style={{
                  left: `${(OFFICE_PLAN.rooms[place].x / OFFICE_PLAN.width) * 100}%`, top: `${(OFFICE_PLAN.rooms[place].y / OFFICE_PLAN.height) * 100}%`,
                  width: `${(officeLayout[place].width / OFFICE_PLAN.width) * 100}%`,
                }} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {/* Apiladas, las salas vacías no ocupan pantalla: solo la oficina central se queda siempre. */}
              {OFFICE_PLACES.filter(place => place === 'central' || rooms[place].seated.length + rooms[place].extra.length > 0).map(place => <OfficeRoom key={place} {...roomProps(place)} className="w-full overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800" />)}
            </div>
          ))}
        </div>

        <aside data-office-people aria-label="Quién está en cada sala" className="rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900 2xl:max-h-[calc(100vh-13rem)] 2xl:overflow-y-auto">
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-1">
            {OFFICE_PLACES.map(place => {
              const people = [...rooms[place].seated.map(row => row.member), ...rooms[place].extra];
              if (!people.length) return null;
              const Icon = place === 'central' && !office.open ? Moon : ROOM_ICONS[place];
              return (
                <div key={place} className="min-w-0">
                  <h3 className="brain-type-label flex items-center gap-1.5 px-1">
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{officeRoomName(place, office)}</span>
                    <span className="ml-auto">{people.length}</span>
                  </h3>
                  <ul className="mt-1">
                    {people.map(member => {
                      const presence = activityPresence(member, office);
                      // Fuera de oficina no se muestra la tarea que quedó «en curso»: nadie la está trabajando.
                      const doing = (place === 'fuera' ? null : member.currentEvent?.title || member.currentTask?.title) || presence;
                      return (
                        <li key={member.id}>
                          <button type="button" data-office-row={member.id}
                            onPointerEnter={() => setHoveredMemberId(member.id)} onPointerLeave={() => setHoveredMemberId(null)}
                            onFocus={() => setHoveredMemberId(member.id)} onBlur={() => setHoveredMemberId(null)}
                            className={cn('flex min-h-11 w-full items-center gap-2 rounded-lg px-1 text-left hover:bg-zinc-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring dark:hover:bg-zinc-800/60', hoveredMemberId === member.id && 'bg-zinc-50 dark:bg-zinc-800/60')}>
                            <span className="flex h-9 w-8 shrink-0 items-end justify-center overflow-hidden"><RunnerAvatar person={member} size={member.pixelAvatarKey ? 34 : 28} title="" /></span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-1.5 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                                <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', presenceDot(presence))} />
                                <span className="truncate">{member.name}{member.id === selfId ? ' (tú)' : ''}</span>
                              </span>
                              <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">{doing}</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </aside>
      </div>

      {activeCardData && createPortal(
        isCardOpen ? (
          <div style={{ position: 'fixed', left: 0, top: 0, width: '100%', height: '100%', zIndex: 2147483647, pointerEvents: 'none' }}>
            <MemberActivityCard
              isOpen={true}
              member={activeCardData.member.place === 'fuera' ? { ...activeCardData.member, currentTask: null } : activeCardData.member}
              presence={activityPresence(activeCardData.member, office)}
              isAdmin={isAdmin}
              onDeleteEvent={handleDeleteEvent}
              cardRef={cardRef}
              cardPosition={activeCardData.position}
              handlePointerEnter={() => { keepCardOpen(); setIsCardOpen(true); }}
              handlePointerLeave={handlePointerLeave}
            />
          </div>
        ) : null,
        document.body
      )}
    </div>
  );
};

export default ActivityMap;
