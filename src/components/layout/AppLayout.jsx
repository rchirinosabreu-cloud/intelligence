import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { RouteErrorBoundary } from '@/components/errors/ApplicationErrorBoundary';
import TeamChat from '@/components/chat/TeamChat';
import Sidebar from './Sidebar';
import DemoBadge from './DemoBadge';
import BriaAssistant from '@/components/bria/BriaAssistant';
import { Menu, Bell, Search, MessageSquare, Loader2, RotateCcw, CheckCircle2, Zap, Star, Check, Eye, Clock, Users, Activity, AlertTriangle } from '@/components/ui/icons';
import { useAgency } from '@/context/AgencyContext';
import { installationHasModule } from '@/lib/agencyModules';
import { hasModuleAccess } from '@/lib/platformModules';
import { useAuth } from '@/context/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { openBriaConversation } from '@/lib/briaAsk';
import { getNotificationDisplayParts } from '@/utils/notificationUtils';
import toast from 'react-hot-toast';
import PushNotificationControl from '@/components/notifications/PushNotificationControl';
import TeamCompletionsControl from '@/components/notifications/TeamCompletionsControl';
import ImportantNoticeBand from '@/components/notifications/ImportantNoticeBand';
import LeagueInvitation from '@/components/league/LeagueInvitation';
import { notificationPanelControls } from '@/lib/teamNotifications';
import ExcessiveTaskAlertDialog from '@/components/tasks/ExcessiveTaskAlertDialog';
import DeclaredTimeDialog from '@/components/tasks/DeclaredTimeDialog';
import ReturnedTaskAlertDialog from '@/components/tasks/ReturnedTaskAlertDialog';
import { useRecognitionExperience } from '@/components/recognitions/RecognitionContext';
import RecognitionRuntime from '@/components/recognitions/RecognitionRuntime';
import { canUseLeague } from '@/lib/leagueVisibility';
import { OnboardingProvider } from '@/components/onboarding/OnboardingProvider';
import BackToOrigin, { useNavigateFrom, useScrollMemory } from './BackToOrigin';

const AppLayout = ({ children }) => {
  const recognitionExperience = useRecognitionExperience();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  // Desktop only: the person can collapse the sidebar to a narrow rail (icons and photo stay visible,
  // Rodny, 21 September 2026); the choice is remembered on this device.
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try { return localStorage.getItem('brain:sidebar-collapsed') === '1'; } catch { return false; }
  });
  const toggleSidebarCollapsed = () => setIsSidebarCollapsed((current) => {
    const next = !current;
    try { localStorage.setItem('brain:sidebar-collapsed', next ? '1' : '0'); } catch { /* per-device convenience only */ }
    return next;
  });
  const [chatDockWidth, setChatDockWidth] = useState(0);
  const [chatTriggerContainer, setChatTriggerContainer] = useState(null);
  const [briaDockWidth, setBriaDockWidth] = useState(0);
  const onBriaOpenChange = useCallback(open => {
    if (open) { setIsSidebarCollapsed(true); setIsSidebarOpen(false); }
  }, []);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [hasImportantNotice, setHasImportantNotice] = useState(false);
  const [importantNoticeHeight, setImportantNoticeHeight] = useState(0);
  const [isReturnedTaskAlertBlocking, setIsReturnedTaskAlertBlocking] = useState(true);
  const [isOnboardingBlocking, setIsOnboardingBlocking] = useState(true);
  const { currentUser } = useAuth();
  const agency = useAgency();
  const navigate = useNavigate();
  // Lo que se abre desde una notificación lleva de dónde se salió: la pantalla de llegada ofrece volver (30 de octubre de 2026).
  const navigateFrom = useNavigateFrom();
  useScrollMemory();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = isSidebarOpen ? 'hidden' : '';

    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setIsSidebarOpen(false);
    };
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeOnDesktop = () => { if (desktop.matches) setIsSidebarOpen(false); };
    desktop.addEventListener('change', closeOnDesktop);
    window.addEventListener('keydown', closeOnEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      desktop.removeEventListener('change', closeOnDesktop);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [isSidebarOpen]);

  // --- REACT QUERY: USER DATA (To sync avatar globaly) ---
  const { data: userData } = useQuery({
    queryKey: ['user-data', currentUser?.id],
    queryFn: async () => {
      if (!currentUser?.id) return null;
      const res = await fetch(`${getApiBaseUrl()}/api/user/profile`);
      if (!res.ok) throw new Error("Failed to fetch user profile");
      return await res.json();
    },
    enabled: !!currentUser?.id,
    staleTime: 60000 // 1 minute
  });

  // Keep local storage synchronized with latest backend profile permissions
  useEffect(() => {
    if (userData?.id && userData.id === currentUser?.id) {
      localStorage.setItem('currentUser', JSON.stringify(userData));
      sessionStorage.setItem('currentUser', JSON.stringify(userData));
    }
  }, [userData, currentUser?.id]);

  const displayUser = userData?.id && userData.id === currentUser?.id ? userData : currentUser;
  const canUseTaskManagement = installationHasModule(agency.modules, 'gestion') && hasModuleAccess(currentUser, 'gestion');
  const notificationsEnabled = Boolean(currentUser?.id) && !agency.partial;
  const previewParams = new URLSearchParams(window.location.search);
  const showReturnedTaskAlertPreview = import.meta.env.DEV
    && previewParams.get('previewReturnedAlert') === '1';
  const returnedTaskAlertPreview = showReturnedTaskAlertPreview
    ? [{
        id: previewParams.get('previewTaskId') || 'preview-returned-task',
        title: 'Ajustar titulares y fotografías',
        clientName: agency.name,
        returnedAt: 'preview-returned-at',
        elapsedMs: 2 * 60 * 60 * 1000 + 17 * 60 * 1000,
      }]
    : null;

  // --- REACT QUERY: NOTIFICATIONS ---
  // El panel traía los últimos 20 y nada más, así que con 30 sin leer diez no se podían
  // alcanzar (Rodny, 26 de octubre de 2026). Ahora se pide de 20 en 20, se puede ver solo
  // lo que falta por leer, y el contador lo cuenta el servidor sobre todo el historial.
  const [unreadOnly, setUnreadOnly] = useState(false);
  const notificationsKey = React.useMemo(() => ['notifications', unreadOnly ? 'unread' : 'all'], [unreadOnly]);

  const {
    data: notificationsData,
    isLoading: loadingNotifications,
    refetch: refetchNotifications,
    fetchNextPage: fetchMoreNotifications,
    hasNextPage: hasMoreNotifications,
    isFetchingNextPage: loadingMoreNotifications
  } = useInfiniteQuery({
    queryKey: notificationsKey,
    initialPageParam: null,
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams();
      if (pageParam) params.set('cursor', pageParam);
      if (unreadOnly) params.set('unread', '1');
      const res = await fetch(`${getApiBaseUrl()}/api/notifications?${params.toString()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error("Failed to fetch notifications");
      const data = await res.json();
      // Las muestras locales responden con un arreglo suelto; se acepta sin romper.
      if (Array.isArray(data)) {
        return { items: data, nextCursor: null, unreadCount: data.filter((n) => !n.isRead).length, preferences: null };
      }
      return {
        items: Array.isArray(data?.items) ? data.items : [],
        nextCursor: data?.nextCursor ?? null,
        unreadCount: Number(data?.unreadCount) || 0,
        preferences: data?.preferences ?? null
      };
    },
    getNextPageParam: (lastPage) => lastPage?.nextCursor ?? undefined,
    enabled: notificationsEnabled,
    refetchInterval: notificationsEnabled ? () => (document.hidden ? false : 60000) : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
  });

  const notifications = React.useMemo(
    () => (notificationsData?.pages || []).flatMap((page) => page?.items || []),
    [notificationsData]
  );
  const unreadCount = notificationsData?.pages?.[0]?.unreadCount ?? 0;
  const notificationPreferences = notificationsData?.pages?.[0]?.preferences ?? null;

  // La campana es para leer avisos, no para configurarlos (Rodny, 26 de octubre de 2026).
  // Cada interruptor se ofrece aquí **una vez**: en cuanto se enciende o se descarta, pasa
  // a vivir en Perfil y el panel se queda con las notificaciones.
  const panelControls = React.useMemo(
    () => notificationPanelControls({ preferences: notificationPreferences }),
    [notificationPreferences]
  );

  const dismissNotificationControl = useCallback(async (key) => {
    try {
      const response = await fetch(`${getApiBaseUrl()}/api/notifications/preferences`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(notificationPreferences || {}), [key]: true })
      });
      if (!response.ok) throw new Error(`Preferences failed with ${response.status}`);
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      toast.success('Listo. Lo encuentras en tu perfil');
    } catch (error) {
      console.error('[AppLayout] Could not dismiss notification control:', error);
      toast.error('No se pudo guardar tu preferencia de avisos');
    }
  }, [notificationPreferences, queryClient]);

  /**
   * Corrige lo que se ve mientras el servidor confirma; el refetch trae la verdad. El
   * contador se corrige con la misma mano: si no, al marcar todas como leídas la campana
   * seguía diciendo «Sin leer (30)» hasta el siguiente refetch.
   */
  const patchNotifications = useCallback((patch, nextUnreadCount) => {
    queryClient.setQueryData(notificationsKey, (prev) => (prev ? {
      ...prev,
      pages: prev.pages.map((page, index) => ({
        ...page,
        items: (page?.items || []).map(patch),
        ...(index === 0 && typeof nextUnreadCount === 'number' ? { unreadCount: Math.max(0, nextUnreadCount) } : {})
      }))
    } : prev));
  }, [queryClient, notificationsKey]);

  useEffect(() => {
    if (!notificationsEnabled) return;
    const params = new URLSearchParams(window.location.search);
    const notificationId = params.get('pushNotificationId');
    if (!notificationId) return;

    const markOpenedPushAsRead = async () => {
      try {
        const response = await fetch(`${getApiBaseUrl()}/api/notifications/${notificationId}/read`, { method: 'PATCH' });
        if (!response.ok) throw new Error(`Notification read failed with ${response.status}`);
        params.delete('pushNotificationId');
        const nextSearch = params.toString();
        window.history.replaceState({}, '', `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`);
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
      } catch (error) {
        console.error('[AppLayout] Could not mark opened push as read:', error);
      }
    };
    markOpenedPushAsRead();
  }, [notificationsEnabled, queryClient]);

  useEffect(() => {
    if (!('setAppBadge' in navigator)) return;
    const badgeUpdate = unreadCount > 0
      ? navigator.setAppBadge(unreadCount)
      : navigator.clearAppBadge?.();
    Promise.resolve(badgeUpdate).catch((error) => {
      console.error('[AppLayout] Could not update app badge:', error);
    });
  }, [unreadCount]);

  useEffect(() => {
    const handleNotificationsRead = () => {
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
    };

    window.addEventListener('notifications-read', handleNotificationsRead);
    return () => {
        window.removeEventListener('notifications-read', handleNotificationsRead);
    };
  }, [queryClient]);

  const markAllAsRead = async () => {
      if (unreadCount === 0) return;
      patchNotifications((n) => ({ ...n, isRead: true }), 0);
      try {
          await fetch(`${getApiBaseUrl()}/api/notifications/read-all`, { method: 'POST' });
      } catch (error) {
          console.error("Error marking as read:", error);
      } finally {
          queryClient.invalidateQueries({ queryKey: ['notifications'] });
      }
  };

  const handleNotificationClick = async (notif) => {
    setIsNotificationsOpen(false);

    if (!notif.isRead) {
        try {
            await fetch(`${getApiBaseUrl()}/api/notifications/${notif.id}/read`, { method: 'PATCH' });
            patchNotifications((n) => (n.id === notif.id ? { ...n, isRead: true } : n));
            queryClient.invalidateQueries({ queryKey: ['notifications'] });
        } catch (e) {
            console.error("Error marking notification as read:", e);
        }
    }

    if (notif.type === 'GENERAL_CHAT_MENTION') {
        const chatUrl = new URL(notif.url || '/', window.location.origin);
        window.dispatchEvent(new CustomEvent('open-general-chat', { detail: { channelId: chatUrl.searchParams.get('chatChannel') || 'general', messageId: notif.relatedId } }));
    } else if (notif.type === 'CAMPFIRE_MENTION') {
        navigateFrom(`/cliente/${notif.relatedId}?openChat=true`);
    } else if (notif.type === 'ANNOUNCEMENT_CLIENT') {
        navigateFrom(`/cliente/${notif.relatedId}`);
    } else if (notif.type === 'ANNOUNCEMENT_GLOBAL') {
        navigateFrom(`/`);
    } else if (notif.type === 'TASK_RETURNED') {
        navigateFrom(`/gestion?showReturned=true&taskId=${notif.relatedId}`);
    } else if (notif.type === 'TASK_CORRECTED' || notif.type === 'TASK_UPDATED' || notif.type === 'TASK_ASSIGNED' || notif.type === 'TASK_MENTION' || notif.type === 'TASK_COMMENT' || notif.type === 'TASK_COMMENT_REPLY'
        || notif.type === 'TASK_FOCUS_SET' || notif.type === 'TASK_FOCUS_OVERDUE' || notif.type === 'TASK_FOCUS_EXTENSION'
        || notif.type === 'TASK_COLLABORATOR_ADDED') {
        // Compromiso con hora: the notice opens the task (the manager adjusts the hour there with the clock).
        navigateFrom(`/gestion?taskId=${notif.taskId || notif.relatedId}`);
    } else if (notif.type === 'SOCIAL_PUBLICATION_PUBLISHED' || notif.type === 'SOCIAL_PUBLICATION_FAILED') {
        // La publicación en redes abre la pieza en su parrilla (`resourceId` es la parrilla, `relatedId` la pieza).
        const target = notif.url && notif.url.startsWith('/') ? notif.url : (notif.resourceId ? `/parrillas/${notif.resourceId}?item=${notif.relatedId}` : '/parrillas');
        navigateFrom(target);
    } else if (notif.type === 'SERVICE_HEALTH_DOWN' || notif.type === 'SERVICE_HEALTH_RECOVERED') {
        // Semáforo de servicios (5 de octubre de 2026): el aviso lleva al tablero de servicios.
        navigateFrom('/salud-operativa');
    } else if (notif.type === 'SECURITY_INCIDENT_REPORTED') {
        // Reporte de incidente del equipo (12 de octubre de 2026): abre los incidentes de Gobierno de IA.
        navigateFrom('/gobierno-ia?tab=incidents');
    } else if (notif.type === 'BRIA_FOCO_SEMANAL' || notif.type === 'BRIA_CIERRE_DEL_DIA' || notif.type === 'BRIA_LECTURA_MANANA' || notif.type === 'BRIA_REVISION_MES') {
        // El foco de la semana (10 de octubre de 2026), el cierre del día (14 de octubre) y la lectura de la mañana
        // (19 de octubre): abren el chat donde Bria lo dejó.
        openBriaConversation(notif.relatedId);
    } else if (notif.type === 'MODULE_ACCESS_GRANTED' && typeof notif.url === 'string' && notif.url.startsWith('/') && !notif.url.startsWith('//')) {
        // Acceso a un módulo recién concedido (15 de octubre de 2026): se abre recargando, para que el menú lea el permiso.
        window.location.assign(notif.url);
    } else if (typeof notif.url === 'string' && notif.url.startsWith('/') && !notif.url.startsWith('//')) {
        // Cualquier otro aviso que traiga su destino va a él (Elisa, 13 de noviembre de 2026: «me llega notificación
        // pero no me redirige a nada»). «Trabajo sin propuesta», el resumen de cartera y los avisos de pautas llegaban
        // con destino guardado y el clic solo los marcaba como leídos, porque esta lista no los conocía.
        // Solo direcciones internas: nunca una de fuera.
        navigateFrom(notif.url);
    }
  };

  return (
    <OnboardingProvider key={currentUser?.id} userId={currentUser?.id} pathname={pathname}
      blocked={isSidebarOpen || isNotificationsOpen} onBlockingChange={setIsOnboardingBlocking}>
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 selection:bg-primary/20 relative transition-colors duration-300 font-sans">
      {/* Sidebar - z-[60] (Internal) */}
      <Sidebar isOpen={isSidebarOpen} collapsed={isSidebarCollapsed} onClose={() => setIsSidebarOpen(false)} />
      {!agency.partial && <RecognitionRuntime userId={currentUser?.id} leagueEnabled={canUseLeague(currentUser)} disabled={Boolean(recognitionExperience) || isOnboardingBlocking} />}
      <ReturnedTaskAlertDialog
        userId={displayUser?.id}
        userName={displayUser?.name}
        enabled={canUseTaskManagement && !isOnboardingBlocking}
        previewTasks={returnedTaskAlertPreview}
        onBlockingChange={setIsReturnedTaskAlertBlocking}
      />
      {canUseTaskManagement && <DeclaredTimeDialog />}
      <ExcessiveTaskAlertDialog
        userId={displayUser?.id}
        userName={displayUser?.name}
        enabled={canUseTaskManagement && !isReturnedTaskAlertBlocking && !isOnboardingBlocking}
      />

      {/* Header - z-50 */}
      <header className={cn("h-16 fixed top-0 left-0 right-0 z-50 bg-white/35 dark:bg-zinc-950/35 backdrop-blur-md border-b border-zinc-200/60 dark:border-white/5 transition-all", isSidebarCollapsed ? 'lg:pl-20' : 'lg:pl-64')}>
        <div className="h-full px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-4">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label="Abrir menú"
              onClick={() => setIsSidebarOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="hidden lg:inline-flex"
              aria-label={isSidebarCollapsed ? 'Expandir menú' : 'Recoger menú'}
              title={isSidebarCollapsed ? 'Expandir menú' : 'Recoger menú'}
              aria-pressed={isSidebarCollapsed}
              onClick={toggleSidebarCollapsed}
            >
              <Menu className="w-5 h-5" />
            </Button>

            {!agency.originalBrand && <span className="min-w-0 truncate text-sm font-semibold lg:hidden">{agency.name}</span>}
            <DemoBadge />

            {canUseTaskManagement && <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-zinc-100 dark:bg-white/5 text-zinc-400 border border-transparent focus-within:border-primary/20 transition-all">
              <Search className="w-4 h-4" />
              <input
                type="text"
                placeholder="Buscar tareas…"
                aria-label={`Buscar en ${agency.name}`}
                title="Busca entre las tareas. Las oportunidades del CRM se buscan en su propio módulo."
                onChange={(e) => {
                    window.dispatchEvent(new CustomEvent('global-search-changed', { detail: { query: e.target.value } }));
                }}
                className="bg-transparent border-none outline-none text-xs text-zinc-900 dark:text-zinc-100 w-48"
              />
            </div>}
          </div>

          {!agency.partial && <div className="flex items-center gap-2 lg:gap-4">
            <BriaAssistant key={currentUser?.id} currentUser={currentUser} navigationOpen={isSidebarOpen} onDockWidthChange={setBriaDockWidth} onOpenChange={onBriaOpenChange} />
            <div ref={setChatTriggerContainer} data-team-chat-header className="flex h-11 w-11 shrink-0 items-center justify-center" />
            <DropdownMenu open={isNotificationsOpen} onOpenChange={async (open) => {
                setIsNotificationsOpen(open);
                if (open) {
                    await refetchNotifications();
                }
            }}>
              <DropdownMenuTrigger asChild>
                <Button
                    variant="ghost"
                    size="icon"
                    className="rounded-full relative h-11 w-11"
                    aria-label="Abrir notificaciones"
                >
                    <Bell className="w-4 h-4" />
                    {unreadCount > 0 && (
                      <span className="absolute top-2 right-2 w-2 h-2 bg-primary rounded-full border-2 border-white dark:border-zinc-950 animate-pulse shadow-[0_0_8px_rgba(var(--primary),0.5)]" />
                    )}
                </Button>
              </DropdownMenuTrigger>
              {/*
                * El menú compartido limita a 360 px de alto, y la cabecera más los
                * interruptores dejaban la lista en una franja recortada (Rodny, 26 de
                * octubre de 2026: «se ve incompleto el panel»). Aquí el alto lo manda la
                * ventana, el contenedor no se desplaza y la lista se queda con lo que
                * sobre: sin `min-h-0` un hijo flexible no se encoge por debajo de su
                * contenido y vuelve a desbordar.
                */}
              <DropdownMenuContent
                align="end"
                className="flex w-80 flex-col overflow-y-hidden p-0 max-h-[min(78vh,40rem)]"
              >
                <div className="shrink-0 p-4 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50">
                    <div className="flex items-center justify-between gap-2">
                        <h4 className="text-sm font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                            <Bell className="w-4 h-4 text-primary" />
                            Notificaciones
                        </h4>
                        {unreadCount > 0 && (
                            <button
                                type="button"
                                data-notifications-mark-all
                                onClick={(event) => { event.preventDefault(); markAllAsRead(); }}
                                className="rounded-lg px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/10"
                            >
                                Marcar todas como leídas
                            </button>
                        )}
                    </div>
                    {/* El contador lo cuenta el servidor sobre todo el historial, no sobre la página visible. */}
                    <div className="mt-3 flex items-center gap-1" role="group" aria-label="Filtrar notificaciones">
                        {[
                            { id: 'all', label: 'Todas', active: !unreadOnly },
                            { id: 'unread', label: unreadCount > 0 ? `Sin leer (${unreadCount})` : 'Sin leer', active: unreadOnly }
                        ].map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                data-notifications-filter={tab.id}
                                aria-pressed={tab.active}
                                onClick={(event) => { event.preventDefault(); setUnreadOnly(tab.id === 'unread'); }}
                                className={cn(
                                    'rounded-lg px-2.5 py-1 text-xs font-semibold transition',
                                    tab.active
                                        ? 'bg-primary/10 text-primary'
                                        : 'text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800'
                                )}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>
                {/* Se ofrecen solo mientras la persona no ha decidido; después viven en Perfil. */}
                {panelControls.push && (
                    <PushNotificationControl onDismiss={() => dismissNotificationControl('pushDismissed')} />
                )}
                {panelControls.teamCompletions && (
                    <TeamCompletionsControl
                        preferences={notificationPreferences}
                        onSaved={() => queryClient.invalidateQueries({ queryKey: ['notifications'] })}
                        onDismiss={() => dismissNotificationControl('teamCompletionsDismissed')}
                    />
                )}
                <div className="min-h-0 flex-1 overflow-y-auto">
                    {loadingNotifications && notifications.length === 0 ? (
                        <div className="p-8 text-center"><Loader2 className="w-5 h-5 animate-spin text-zinc-400 mx-auto" /></div>
                    ) : notifications.length === 0 ? (
                        <div className="p-12 text-center">
                            <div className="w-12 h-12 rounded-full bg-zinc-50 dark:bg-zinc-800/50 flex items-center justify-center mx-auto mb-3">
                                <Bell className="w-6 h-6 text-zinc-300 dark:text-zinc-600" />
                            </div>
                            <p className="text-xs text-zinc-400">
                                {unreadOnly ? 'No te queda nada por leer' : 'No hay notificaciones nuevas'}
                            </p>
                        </div>
                    ) : (
                        notifications.map((notif) => {
                            const display = getNotificationDisplayParts(notif);
                            let Icon = MessageSquare;
                            let bgColor = "bg-primary/10";
                            let iconColor = "text-primary";

                            if (notif.type === 'TASK_RETURNED') {
                                Icon = RotateCcw;
                                bgColor = "bg-red-500/10";
                                iconColor = "text-red-500";
                            } else if (notif.type === 'TASK_FOCUS_OVERDUE') {
                                Icon = Clock;
                                bgColor = "bg-destructive/10";
                                iconColor = "text-destructive";
                            } else if (notif.type === 'SERVICE_HEALTH_DOWN') {
                                Icon = Activity;
                                bgColor = "bg-destructive/10";
                                iconColor = "text-destructive";
                            } else if (notif.type === 'SECURITY_INCIDENT_REPORTED') {
                                Icon = AlertTriangle;
                                bgColor = "bg-destructive/10";
                                iconColor = "text-destructive";
                            } else if (notif.type === 'SERVICE_HEALTH_RECOVERED') {
                                Icon = Activity;
                                bgColor = "bg-status-positive/10";
                                iconColor = "text-status-positive-fg";
                            } else if (notif.type === 'TASK_COLLABORATOR_ADDED') {
                                Icon = Users;
                                bgColor = "bg-brand-cyan/10";
                                iconColor = "text-brand-cyan-deep dark:text-brand-cyan";
                            } else if (notif.type === 'TASK_FOCUS_SET' || notif.type === 'TASK_FOCUS_EXTENSION') {
                                Icon = Clock;
                                bgColor = "bg-brand-cyan/10";
                                iconColor = "text-brand-cyan-deep dark:text-brand-cyan";
                            } else if (notif.type === 'TASK_CORRECTED' || notif.type === 'TASK_COMPLETED') {
                                Icon = CheckCircle2;
                                bgColor = "bg-emerald-500/10";
                                iconColor = "text-emerald-500";
                            } else if (notif.type === 'TASK_ASSIGNED' && notif.message.includes('PRIORITARIA')) {
                                Icon = Zap;
                                bgColor = "bg-orange-500/10";
                                iconColor = "text-orange-500";
                            } else if (notif.type === 'TASK_ASSIGNED' && notif.message.includes('ESPECIAL')) {
                                Icon = Star;
                                bgColor = "bg-purple-500/10";
                                iconColor = "text-purple-500";
                            } else if (notif.type === 'TASK_UPDATED') {
                                if (notif.message.includes('PRIORITARIA')) {
                                    Icon = Zap;
                                    bgColor = "bg-orange-500/10";
                                    iconColor = "text-orange-500";
                                } else if (notif.message.includes('ESPECIAL')) {
                                    Icon = Star;
                                    bgColor = "bg-purple-500/10";
                                    iconColor = "text-purple-500";
                                }
                            }

                            return (
                                <DropdownMenuItem
                                    key={notif.id}
                                    onClick={() => handleNotificationClick(notif)}
                                    className={cn(
                                        "p-4 focus:bg-zinc-50 dark:focus:bg-zinc-800/50 cursor-pointer border-b border-zinc-50 dark:border-zinc-800/30 last:border-0 relative group/item",
                                        notif.isRead ? "opacity-60" : "bg-primary/[0.02]"
                                    )}
                                >
                                    <div className="flex gap-3 items-start w-full pr-12">
                                        {!notif.isRead && (
                                            <div className="w-2 h-2 rounded-full bg-primary shrink-0 mt-2 animate-pulse" />
                                        )}
                                        <div className={cn("p-1.5 rounded-xl shrink-0 mt-0.5", bgColor)}>
                                            <Icon className={cn("w-3.5 h-3.5", iconColor)} />
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="space-y-0.5">
                                                <p className={cn(
                                                    "text-xs leading-snug transition-colors font-semibold",
                                                    notif.isRead ? "text-zinc-600 dark:text-zinc-300" : "text-zinc-900 dark:text-white"
                                                )}>
                                                    {display.title}
                                                </p>
                                                {display.context && (
                                                    <p className={cn(
                                                        "text-xs leading-snug font-semibold line-clamp-2",
                                                        notif.isRead ? "text-zinc-500 dark:text-zinc-500" : "text-zinc-700 dark:text-zinc-300"
                                                    )}>
                                                        {display.context}
                                                    </p>
                                                )}
                                                {display.body && (
                                                    <p className={cn(
                                                        "text-xs leading-snug font-medium line-clamp-2",
                                                        notif.isRead ? "text-zinc-400 dark:text-zinc-500" : "text-zinc-600 dark:text-zinc-400"
                                                    )}>
                                                        {display.body}
                                                    </p>
                                                )}
                                            </div>
                                            <span className="text-xs text-zinc-400 mt-1 block font-medium">
                                                {new Date(notif.createdAt).toLocaleDateString('es-ES', { timeZone: agency.timeZone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                                            </span>
                                        </div>
                                    </div>

                                    {/* Inline Actions */}
                                    <div className="absolute right-4 top-1/2 -translate-y-1/2 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover/item:opacity-100 sm:group-focus-within/item:opacity-100 transition-opacity">
                                        {notif.taskId && (
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="min-w-11 min-h-11 rounded-full bg-white dark:bg-zinc-800 shadow-sm border border-zinc-100 dark:border-zinc-700"
                                                aria-label="Ver tarea"
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    e.preventDefault();
                                                    setIsNotificationsOpen(false);
                                                    navigateFrom(`/gestion?taskId=${notif.taskId}`);
                                                }}
                                                title="Ver tarea"
                                            >
                                                <Eye className="w-3.5 h-3.5 text-zinc-500" />
                                            </Button>
                                        )}
                                        {!notif.isRead && (
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="min-w-11 min-h-11 rounded-full bg-white dark:bg-zinc-800 shadow-sm border border-zinc-100 dark:border-zinc-700"
                                                aria-label="Marcar notificación como leída"
                                                onClick={async (e) => {
                                                    e.stopPropagation();
                                                    e.preventDefault();
                                                    try {
                                                        await fetch(`${getApiBaseUrl()}/api/notifications/${notif.id}/read`, { method: 'PATCH' });
                                                        patchNotifications((n) => (n.id === notif.id ? { ...n, isRead: true } : n));
                                                        queryClient.invalidateQueries({ queryKey: ['notifications'] });
                                                    } catch (err) {
                                                        console.error("Error marking as read:", err);
                                                    }
                                                }}
                                                title="Marcar como leída"
                                            >
                                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                                            </Button>
                                        )}
                                    </div>
                                </DropdownMenuItem>
                            );
                        })
                    )}
                    {hasMoreNotifications && (
                        <button
                            type="button"
                            data-notifications-load-more
                            disabled={loadingMoreNotifications}
                            onClick={(event) => { event.preventDefault(); fetchMoreNotifications(); }}
                            className="min-h-11 w-full border-t border-zinc-100 px-4 py-3 text-xs font-semibold text-primary hover:bg-primary/5 disabled:opacity-60 dark:border-zinc-800"
                        >
                            {loadingMoreNotifications ? 'Cargando…' : 'Ver más'}
                        </button>
                    )}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* The account menu (Perfil, Ajustes, Cerrar sesión) lives in the sidebar profile block. */}
          </div>}
        </div>
      </header>

      {/* Overlay for mobile sidebar */}
      {isSidebarOpen && (
        <div
            className="fixed inset-0 z-[55] bg-black/50 backdrop-blur-sm lg:hidden transition-all duration-300"
            onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Main Content Area - z-0 (above background) */}
      {/* Con un aviso importante abajo, la página guarda espacio al final para que nada quede tapado. */}
      <main className={cn("relative z-0 min-h-screen min-w-0 overflow-x-clip px-4 pb-4 pt-20 transition-all md:px-8 md:pb-8", isSidebarCollapsed ? 'lg:ml-20' : 'lg:ml-64', hasImportantNotice && 'pb-56 md:pb-48')} style={{ marginRight: Math.max(chatDockWidth, briaDockWidth), paddingBottom: hasImportantNotice && importantNoticeHeight ? `calc(${importantNoticeHeight + 32}px + env(safe-area-inset-bottom))` : undefined }}>
        {/* A short entrance, not a 700ms wash: the page should look loaded, not fading in (Rodny, 21 September 2026). */}
        <div className="mx-auto min-w-0 max-w-7xl space-y-8 animate-in fade-in duration-200">
          {!agency.partial && recognitionExperience?.controls}
          {/* «Volver a …» cuando se llegó desde otra pantalla por un enlace de la plataforma (30 de octubre de 2026). */}
          <BackToOrigin />
          {/* Un error de una pantalla se queda en esa pantalla: el menú y el header siguen en
              pie (5 de octubre de 2026). Y mientras un módulo carga, se espera aquí dentro. */}
          <RouteErrorBoundary>
            <Suspense fallback={<p className="py-16 text-center text-sm font-medium text-zinc-500 dark:text-zinc-400">Cargando...</p>}>
              {children}
            </Suspense>
          </RouteErrorBoundary>
        </div>
      </main>
      {/* La banda y la liga siguen montadas: abrir el menú no decide el aviso ni pierde su estado. */}
      <div hidden={isSidebarOpen}>
        {!agency.partial && currentUser?.id && <ImportantNoticeBand key={`notice-${currentUser.id}`} enabled={!isOnboardingBlocking} onVisibleChange={setHasImportantNotice} onHeightChange={setImportantNoticeHeight} />}
        {!agency.partial && currentUser?.id && <LeagueInvitation key={`league-${currentUser.id}`} enabled={!isOnboardingBlocking} />}
      </div>
      {!agency.partial && currentUser?.id && <TeamChat key={currentUser.id} currentUser={displayUser} onDockWidthChange={setChatDockWidth} triggerContainer={chatTriggerContainer}
        blocked={isSidebarOpen || isNotificationsOpen || isOnboardingBlocking || isReturnedTaskAlertBlocking} />}
    </div>
    </OnboardingProvider>
  );
};

export default AppLayout;
