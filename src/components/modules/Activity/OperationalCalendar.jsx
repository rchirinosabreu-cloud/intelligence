import { COORDINATOR_EMAIL, SHARED_MAILBOXES } from '../../../../config/installation.js';
import Select from '@/components/ui/Select';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Plus,
  PlusCircle,
  Sparkles,
  Trash2,
  Video,
  X
} from '@/components/ui/icons';
import {
  addDays,
  addMonths,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths
} from 'date-fns';
import { es } from 'date-fns/locale';
import DatePicker from 'react-datepicker';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { brainDatePickerProps } from '@/lib/brainDatePicker';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';
import { toast } from 'react-hot-toast';
import TeamAvatar from '@/components/ui/TeamAvatar';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import CalendarDateTimePicker from './CalendarDateTimePicker';
import MailboxConnections from './MailboxConnections';
import { hasBriaAccess } from '@/lib/platformModules';
import ProductionDayStatus from './ProductionDayStatus';
import { suggestedClientIds } from '@/lib/productionDays';
import {
  addExternalEmailTags,
  combineBogotaDateAndTime,
  createCalendarRequestIdentity,
  explainGoogleSyncError,
  formatActivityEventSchedule,
  formatBogotaClock,
  getBogotaCalendarFormRange,
  getCalendarEventBounds,
  getCalendarSaveFeedback,
  getCalendarStartValidationError,
  getCalendarPopoverPosition,
  getDayEventDisplay,
  getExternalAttendeeEmails,
  getGoogleConnectionHealth,
  getInitialBogotaCalendarRange,
  moveBogotaCalendarStart,
  normalizeCalendarDescription,
  parseCalendarDateInput,
  serializeBogotaCalendarEventDates,
  summarizeGoogleSyncResults,
  toBogotaCalendarDate
} from './calendarPresentation';

const EVENT_TYPES = [
  { value: 'PRODUCTION', label: 'Producción' },
  { value: 'PROJECT', label: 'Proyecto' },
  { value: 'MEETING', label: 'Reunión' },
  { value: 'ABSENCE', label: 'Ausencia' },
  { value: 'BREAK', label: 'Descanso' }
];

const getAuthHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('authToken')}`
});

const getEventTypeStyles = (type) => {
  switch (type) {
    case 'PRODUCTION':
      return 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200 dark:bg-fuchsia-500/10 dark:text-fuchsia-200 dark:border-fuchsia-500/20';
    case 'PROJECT':
      return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-200 dark:border-blue-500/20';
    case 'MEETING':
      return 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/10 dark:text-violet-200 dark:border-violet-500/20';
    case 'ABSENCE':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-200 dark:border-rose-500/20';
    case 'BREAK':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-200 dark:border-emerald-500/20';
    default:
      return 'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-white/5 dark:text-zinc-200 dark:border-white/10';
  }
};

const getTypeLabel = (type) => EVENT_TYPES.find(item => item.value === type)?.label || type;

// `createRequest` (Rodny, 12 de noviembre de 2026: «si le doy click a su estado podría abrirse allí el panel del
// calendario»): otra pantalla puede abrir **este mismo formulario** de evento —sin el calendario alrededor— para agendar
// una jornada con el cliente ya elegido ({ date: 'AAAA-MM-DD', clientId, clientName }). Al cerrarlo o guardarlo se
// llama `onClose`. No hay una segunda copia del formulario.
const OperationalCalendar = ({ createRequest = null, onClose } = {}) => {
  const { currentUser } = useAuth();
  const queryClient = useQueryClient();
  // Un aviso puede traer `?evento=<id>&fecha=AAAA-MM-DD` (jornadas sin evidencia, 10 de noviembre de 2026): el
  // calendario abre en el mes de esa fecha y, cuando llegan los eventos, abre el evento. Se lee una sola vez.
  const deepLinkRef = useRef(null);
  if (deepLinkRef.current === null) {
    const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
    deepLinkRef.current = { eventId: params.get('evento') || '', date: /^\d{4}-\d{2}-\d{2}$/.test(params.get('fecha') || '') ? params.get('fecha') : '' };
  }
  const [currentDate, setCurrentDate] = useState(() => toBogotaCalendarDate(deepLinkRef.current.date ? new Date(`${deepLinkRef.current.date}T12:00:00-05:00`) : new Date()));
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState(null);
  const [isGeneratingLink, setIsGeneratingLink] = useState(false);
  const [hoveredEvent, setHoveredEvent] = useState(null);
  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [selectedDayAgenda, setSelectedDayAgenda] = useState(null);
  const [reconciliationPreview, setReconciliationPreview] = useState(null);
  const [googleErrorConnection, setGoogleErrorConnection] = useState(null);
  const [googleRetryError, setGoogleRetryError] = useState('');
  const [selectedReconciliationIds, setSelectedReconciliationIds] = useState([]);
  const [reconciliationConnectionId, setReconciliationConnectionId] = useState('');
  const [isLoadingReconciliation, setIsLoadingReconciliation] = useState(false);
  const [externalEmailDraft, setExternalEmailDraft] = useState('');
  const [externalEmailError, setExternalEmailError] = useState('');
  const [dateDrafts, setDateDrafts] = useState({});
  const [dateInputErrors, setDateInputErrors] = useState({});
  const hoverCloseTimerRef = useRef(null);
  const saveInFlightRef = useRef(false);
  const createRequestIdentityRef = useRef(createCalendarRequestIdentity());
  const originalEventDatesRef = useRef(null);
  const lastCreationAttemptRef = useRef(null);
  const [formData, setFormData] = useState({
    title: '',
    type: 'PRODUCTION',
    ...getInitialBogotaCalendarRange(),
    isAllDay: false,
    memberIds: [],
    recurrence: 'NONE',
    recurrenceEnd: null,
    meetingLink: '',
    googleMeetSpaceName: '',
    description: '',
    attendeeEmails: [],
    googleConnectionId: '',
    productionClientId: '',
    productionLocation: '',
    productionScriptUrl: ''
  });

  const isAdmin = currentUser?.role === 'ADMIN' || currentUser?.role === 'PROJECT_MANAGER';

  const monthRange = useMemo(() => ({
    start: startOfWeek(startOfMonth(currentDate), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(currentDate), { weekStartsOn: 1 })
  }), [currentDate]);

  const monthCalendarDays = useMemo(() => {
    const days = [];
    let cursor = monthRange.start;
    while (cursor <= monthRange.end) {
      if (cursor.getDay() !== 0 && cursor.getDay() !== 6) days.push(cursor);
      cursor = addDays(cursor, 1);
    }
    return days;
  }, [monthRange]);

  const { data: team = [] } = useQuery({
    queryKey: ['team-members'],
    queryFn: async () => {
      const res = await fetch(`${getApiBaseUrl()}/api/team`, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error('Failed to fetch team');
      return res.json();
    }
  });

  const { data: events = [], isLoading, isError: eventsLoadFailed, error: eventsLoadError, refetch: refetchEvents } = useQuery({
    queryKey: ['operational-events', combineBogotaDateAndTime(monthRange.start), combineBogotaDateAndTime(monthRange.end, '23:59:59')],
    queryFn: async () => {
      const res = await fetch(`${getApiBaseUrl()}/api/activity/events?start=${encodeURIComponent(combineBogotaDateAndTime(monthRange.start))}&end=${encodeURIComponent(combineBogotaDateAndTime(monthRange.end, '23:59:59'))}`, {
        headers: getAuthHeaders()
      });
      if (!res.ok) {
        throw new Error('Failed to fetch events');
      }
      return res.json();
    },
    enabled: !createRequest,
    refetchInterval: 15_000
  });

  const { data: googleCalendarStatus, isError: googleStatusLoadFailed, refetch: refetchGoogleStatus } = useQuery({
    queryKey: ['google-calendar-status'],
    queryFn: async () => {
      const res = await fetch(`${getApiBaseUrl()}/api/activity/google-calendar/status`, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error('Failed to fetch Google Calendar status');
      return res.json();
    },
    refetchInterval: 15_000
  });

  // Jornada de producción (10 de noviembre de 2026): el cliente se elige en el mismo formulario, junto al tipo.
  const isProductionForm = isModalOpen && formData.type === 'PRODUCTION';
  const { data: productionClients = [] } = useQuery({
    queryKey: ['production-day-clients'],
    enabled: isProductionForm && isAdmin,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const res = await fetch(`${getApiBaseUrl()}/api/production-days/clients`, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error('No se pudieron leer los clientes');
      return res.json();
    }
  });
  const { data: productionDayView } = useQuery({
    queryKey: ['production-day', editingEventId],
    enabled: Boolean(isProductionForm && editingEventId),
    queryFn: async () => {
      const res = await fetch(`${getApiBaseUrl()}/api/production-days/by-event/${encodeURIComponent(editingEventId)}`, { headers: getAuthHeaders() });
      if (!res.ok) throw new Error('No se pudo leer la jornada');
      return res.json();
    }
  });
  // Al abrir un evento ya ligado, el desplegable arranca en su cliente; una sola vez por evento.
  const syncedProductionEventRef = useRef(null);
  useEffect(() => {
    if (!editingEventId || !productionDayView || productionDayView.eventId !== editingEventId) return;
    if (syncedProductionEventRef.current === editingEventId) return;
    syncedProductionEventRef.current = editingEventId;
    setFormData(current => ({
      ...current,
      productionClientId: productionDayView.productionDay?.client?.id || '',
      productionLocation: productionDayView.productionDay?.location || '',
      productionScriptUrl: productionDayView.productionDay?.scriptUrl || ''
    }));
  }, [editingEventId, productionDayView]);
  const productionClientOptions = useMemo(() => {
    const suggested = suggestedClientIds(formData.title, productionClients);
    return [
      ...suggested.map(id => productionClients.find(client => client.id === id)).filter(Boolean).map(client => ({ ...client, suggested: true })),
      ...productionClients.filter(client => !suggested.includes(client.id))
    ];
  }, [formData.title, productionClients]);

  const googleConnections = useMemo(() => [...(googleCalendarStatus?.connections || [])]
    .sort((left, right) => String(left.email).localeCompare(String(right.email)) || String(left.id).localeCompare(String(right.id))), [googleCalendarStatus?.connections]);
  const selectedGoogleConnection = googleConnections.find(connection => connection.id === formData.googleConnectionId);
  const hasValidGoogleSelection = !googleStatusLoadFailed && Boolean(selectedGoogleConnection && selectedGoogleConnection.isActive !== false && !selectedGoogleConnection.reconnectRequired);
  const hasInvalidCreationAccount = !editingEventId && !hasValidGoogleSelection;
  const isGoogleAccountConnected = email => googleConnections.some(connection => !connection.reconnectRequired && connection.isActive !== false && connection.email.toLowerCase() === email.toLowerCase());

  const eventsByDay = useMemo(() => {
    const grouped = new Map();
    for (const event of events) {
      const bounds = getCalendarEventBounds(event);
      if (!bounds) continue;
      const { eventStart, exclusiveEnd, finalDay } = bounds;
      let segmentLabelAssigned = false;
      let cursor = new Date(eventStart);
      cursor.setHours(0, 0, 0, 0);
      if (cursor < monthRange.start) cursor = new Date(monthRange.start);

      while (cursor <= finalDay && cursor <= monthRange.end) {
        const key = format(cursor, 'yyyy-MM-dd');
        const isDisplayedWorkday = cursor.getDay() !== 0 && cursor.getDay() !== 6;
        const segment = {
          ...event,
          displayStartAt: eventStart,
          displayEndAt: exclusiveEnd,
          segmentStartsHere: isSameDay(cursor, eventStart),
          segmentEndsHere: isSameDay(cursor, finalDay),
          segmentShowsLabel: isDisplayedWorkday && !segmentLabelAssigned
        };
        grouped.set(key, [...(grouped.get(key) || []), segment]);
        if (isDisplayedWorkday) segmentLabelAssigned = true;
        cursor = addDays(cursor, 1);
      }
    }
    for (const [key, dayEvents] of grouped.entries()) {
      grouped.set(key, dayEvents.sort((a, b) => Number(b.isAllDay) - Number(a.isAllDay) || new Date(a.startAt) - new Date(b.startAt)));
    }
    return grouped;
  }, [events, monthRange]);

  const connectGoogleCalendar = async (email = '') => {
    try {
      const query = email ? `?email=${encodeURIComponent(email)}` : '';
      const res = await fetch(`${getApiBaseUrl()}/api/activity/google-calendar/auth-url${query}`, { headers: getAuthHeaders() });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.details || error.error || 'No se pudo iniciar la conexión');
      }
      const data = await res.json();
      if (email) sessionStorage.setItem('googleCalendarRequestedEmail', email);
      window.location.href = data.url;
    } catch (error) {
      console.error('Google Calendar auth URL error:', error);
      toast.error(error.message || 'No se pudo conectar Google Calendar');
    }
  };

  const openReconciliation = async () => {
    setIsLoadingReconciliation(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/activity/google-calendar/reconciliation`, { headers: getAuthHeaders() });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.details || error.error || 'No se pudo consultar la reconciliación');
      }
      const preview = await res.json();
      setReconciliationPreview(preview);
      setSelectedReconciliationIds([]);
      setReconciliationConnectionId(googleConnections[0]?.id || '');
    } catch (error) {
      console.error('Google Calendar reconciliation preview error:', error);
      toast.error(error.message || 'No se pudo consultar la reconciliación');
    } finally {
      setIsLoadingReconciliation(false);
    }
  };

  const reconciliationMutation = useMutation({
    mutationFn: async (selection) => {
      const res = await fetch(`${getApiBaseUrl()}/api/activity/google-calendar/reconciliation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ eventIds: selection?.eventIds || selectedReconciliationIds, connectionId: selection?.connectionId || reconciliationConnectionId })
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.details || error.error || 'No se pudieron reconciliar los eventos');
      }
      return res.json();
    },
    onSuccess: result => {
      queryClient.invalidateQueries({ queryKey: ['operational-events'] });
      queryClient.invalidateQueries({ queryKey: ['google-calendar-status'] });
      if (result.failed) {
        const diagnostic = result.results?.find(item => item.status === 'ERROR')?.error || 'Google no aceptó la sincronización.';
        setGoogleRetryError(diagnostic);
        toast.error('El evento sigue sin sincronizar. Revisa la causa indicada.');
        return;
      }
      if (result.pending) {
        setReconciliationPreview(null);
        toast.error('La conciliación sigue pendiente de confirmar en Google Calendar.', { duration: 8000 });
        return;
      }
      setReconciliationPreview(null);
      setGoogleErrorConnection(null);
      setGoogleRetryError('');
      toast.success(`${result.synced} evento(s) sincronizados${result.failed ? `, ${result.failed} con error` : ''}`);
    },
    onError: error => {
      console.error('Google Calendar reconciliation error:', error);
      toast.error(error.message || 'No se pudieron reconciliar los eventos');
    }
  });

  const linkedRetryMutation = useMutation({
    mutationFn: async eventId => {
      const res = await fetch(`${getApiBaseUrl()}/api/activity/google-calendar/errors/${eventId}/retry`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ connectionId: googleErrorConnection?.id || null })
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.details || error.error || 'No se pudo reintentar la sincronización');
      }
      return res.json();
    },
    onSuccess: (result, eventId) => {
      queryClient.invalidateQueries({ queryKey: ['operational-events'] });
      queryClient.invalidateQueries({ queryKey: ['google-calendar-status'] });
      if (!['SYNCED', 'DELETED'].includes(result.googleSyncStatus)) {
        setGoogleRetryError(result.googleSyncError || 'La sincronización sigue pendiente de confirmación en Google Calendar.');
        toast.error('La sincronización sigue pendiente de confirmación en Google Calendar.');
        return;
      }
      setGoogleRetryError('');
      setGoogleErrorConnection(current => {
        if (!current) return null;
        const syncErrors = (current.syncErrors || []).filter(event => event.id !== eventId);
        return syncErrors.length
          ? { ...current, syncErrors, errorCount: Math.max(0, (current.errorCount || 0) - 1) }
          : null;
      });
      toast.success(result.googleSyncStatus === 'DELETED' ? 'Eliminación confirmada en Google Calendar' : 'Evento sincronizado con Google Calendar');
    },
    onError: error => {
      console.error('Google Calendar linked event retry failed:', error);
      setGoogleRetryError(error.message || 'Google no aceptó la sincronización.');
      toast.error('El evento sigue sin sincronizar. Revisa la causa indicada.');
    }
  });

  const dismissGoogleErrorMutation = useMutation({
    mutationFn: async eventId => {
      const res = await fetch(`${getApiBaseUrl()}/api/activity/google-calendar/errors/${eventId}/dismiss`, {
        method: 'PATCH',
        headers: getAuthHeaders()
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.details || error.error || 'No se pudo descartar el error');
      }
      return res.json();
    },
    onSuccess: (_result, eventId) => {
      setGoogleErrorConnection(current => {
        if (!current) return null;
        const syncErrors = (current.syncErrors || []).filter(event => event.id !== eventId);
        return syncErrors.length ? { ...current, syncErrors, errorCount: Math.max(0, (current.errorCount || 0) - 1) } : null;
      });
      queryClient.invalidateQueries({ queryKey: ['google-calendar-status'] });
      toast.success('Error descartado');
    },
    onError: error => {
      console.error('Google Calendar error dismissal failed:', error);
      toast.error(error.message || 'No se pudo descartar el error');
    }
  });

  const dismissReconciliationMutation = useMutation({
    mutationFn: async eventId => {
      const res = await fetch(`${getApiBaseUrl()}/api/activity/google-calendar/reconciliation/${eventId}/dismiss`, {
        method: 'PATCH',
        headers: getAuthHeaders()
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.details || error.error || 'No se pudo descartar de conciliación');
      }
      return res.json();
    },
    onSuccess: (_result, eventId) => {
      setSelectedReconciliationIds(current => current.filter(id => id !== eventId));
      setReconciliationPreview(current => {
        if (!current) return null;
        const events = current.events.filter(event => event.id !== eventId);
        return events.length ? { ...current, events, total: Math.max(0, current.total - 1) } : null;
      });
      queryClient.invalidateQueries({ queryKey: ['google-calendar-status'] });
      toast.success('Evento descartado de conciliación');
    },
    onError: error => {
      console.error('Google Calendar reconciliation dismissal failed:', error);
      toast.error(error.message || 'No se pudo descartar de conciliación');
    }
  });

  const manualSyncMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${getApiBaseUrl()}/api/activity/google-calendar/sync`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...getAuthHeaders() } });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.details || error.error || 'No se pudo sincronizar Google Calendar');
      }
      return res.json();
    },
    onSuccess: results => {
      const summary = summarizeGoogleSyncResults(results);
      queryClient.invalidateQueries({ queryKey: ['operational-events'] });
      queryClient.invalidateQueries({ queryKey: ['google-calendar-status'] });
      if (summary.failed) {
        toast.error(`Sincronización incompleta: ${summary.failed} fallo(s). Revisa las cuentas.`);
        return;
      }
      toast.success(`Sincronizado: ${summary.imported} nuevos y ${summary.updated} actualizados.`);
    },
    onError: error => {
      console.error('Google Calendar manual sync error:', error);
      toast.error(error.message || 'No se pudo sincronizar Google Calendar');
    }
  });

  const eventMutation = useMutation({
    mutationFn: async ({ eventData, eventId }) => {
      const url = eventId
        ? `${getApiBaseUrl()}/api/activity/events/${eventId}`
        : `${getApiBaseUrl()}/api/activity/events`;

      const res = await fetch(url, {
        method: eventId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify(eventData)
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw Object.assign(new Error(error.details || error.error || 'Failed to save event'), {
          serverData: error, eventId: error.eventId, preserveLocal: error.preserveLocal
        });
      }
      return res.json();
    },
    onSuccess: (event, { eventId }) => {
      queryClient.invalidateQueries({ queryKey: ['operational-events'] });
      queryClient.invalidateQueries({ queryKey: ['team-activity-status'] });
      queryClient.invalidateQueries({ queryKey: ['google-calendar-status'] });
      setIsModalOpen(false);
      setEditingEventId(null);
      createRequestIdentityRef.current.reset();
      queryClient.invalidateQueries({ queryKey: ['client-operations'] });
      queryClient.invalidateQueries({ queryKey: ['production-day'] });
      queryClient.invalidateQueries({ queryKey: ['production-days-month'] });
      const feedback = getCalendarSaveFeedback(event, Boolean(eventId));
      if (feedback.success) toast.success(feedback.message);
      else toast.error(feedback.message, { duration: 8000 });
      if (event?.productionLinkError) toast.error(`Evento guardado; no se ligó al cliente: ${event.productionLinkError}`, { duration: 8000 });
    },
    onError: (error) => {
      console.error('Operational event save error:', error.serverData || error);
      if (error.eventId && error.preserveLocal) {
        const connection = googleConnections.find(item => item.id === formData.googleConnectionId);
        setIsModalOpen(false);
        setEditingEventId(null);
        setGoogleRetryError('');
        setGoogleErrorConnection({
          ...connection,
          id: formData.googleConnectionId || connection?.id,
          syncErrors: [{
            id: error.eventId,
            title: formData.title,
            startAt: combineBogotaDateAndTime(formData.startAt, formData.isAllDay ? '00:00' : formData.startTime),
            googleSyncStatus: error.serverData?.googleSyncStatus || 'PENDING',
            googleSyncError: error.message
          }]
        });
        queryClient.invalidateQueries({ queryKey: ['operational-events'] });
        queryClient.invalidateQueries({ queryKey: ['google-calendar-status'] });
      }
      toast.error(error.message || 'No se pudo guardar el evento');
    },
    onSettled: () => {
      saveInFlightRef.current = false;
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (id) => {
      const res = await fetch(`${getApiBaseUrl()}/api/activity/events/${id}`, { method: 'DELETE', headers: getAuthHeaders() });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.details || error.error || 'Failed to delete event');
      }
      return res.json();
    },
    onSuccess: result => {
      queryClient.invalidateQueries({ queryKey: ['operational-events'] });
      queryClient.invalidateQueries({ queryKey: ['team-activity-status'] });
      queryClient.invalidateQueries({ queryKey: ['google-calendar-status'] });
      setIsModalOpen(false);
      setEditingEventId(null);
      setDeleteCandidate(null);
      if (result.googleSyncStatus === 'PENDING_DELETE') {
        toast.error('Eliminación pendiente de confirmar en Google Calendar.', { duration: 8000 });
        return;
      }
      toast.success('Evento eliminado');
    },
    onError: (error) => {
      console.error('Deletion error:', error);
      toast.error(error.message || 'No se pudo eliminar el evento');
    }
  });

  const openCreateModal = (date = currentDate, type = 'PRODUCTION', prefill = {}) => {
    if (saveInFlightRef.current) return;
    createRequestIdentityRef.current.reset();
    originalEventDatesRef.current = null;
    lastCreationAttemptRef.current = null;
    setFormData({
      title: '',
      type,
      ...getInitialBogotaCalendarRange(date),
      isAllDay: false,
      memberIds: [],
      recurrence: 'NONE',
      recurrenceEnd: null,
      meetingLink: '',
      googleMeetSpaceName: '',
      description: '',
      attendeeEmails: [],
      googleConnectionId: googleConnections.find(connection => connection.isActive !== false && !connection.reconnectRequired)?.id || '',
      productionClientId: '',
      productionLocation: '',
      productionScriptUrl: '',
      ...prefill
    });
    setExternalEmailDraft('');
    setExternalEmailError('');
    setDateDrafts({});
    setDateInputErrors({});
    setEditingEventId(null);
    setIsModalOpen(true);
  };

  // Abierto desde otra pantalla: el formulario sale en cuanto se sabe con qué cuenta de Google se crea, ya con la
  // jornada, el cliente y el día propuestos; y al cerrarse —guardado o no— devuelve el control a esa pantalla.
  const embeddedOpenedRef = useRef(false);
  useEffect(() => {
    if (!createRequest || embeddedOpenedRef.current) return;
    if (!googleCalendarStatus && !googleStatusLoadFailed) return;
    embeddedOpenedRef.current = true;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(createRequest.date || '') ? toBogotaCalendarDate(new Date(`${createRequest.date}T12:00:00-05:00`)) : currentDate;
    openCreateModal(day, 'PRODUCTION', {
      title: createRequest.clientName ? `Jornada de producción ${createRequest.clientName}` : 'Jornada de producción',
      productionClientId: createRequest.clientId || ''
    });
  }, [createRequest, googleCalendarStatus, googleStatusLoadFailed]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (createRequest && embeddedOpenedRef.current && !isModalOpen && !googleErrorConnection) onClose?.();
  }, [createRequest, isModalOpen, googleErrorConnection]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleEmptyDayClick = (day) => {
    if (!isAdmin) return;
    openCreateModal(day);
  };

  const handleEdit = (event) => {
    syncedProductionEventRef.current = null;
    setEditingEventId(event.id);
    lastCreationAttemptRef.current = null;
    originalEventDatesRef.current = {
      startAt: event.seriesStartAt || event.startAt,
      endAt: event.seriesEndAt || event.endAt,
      recurrence: event.recurrence,
      recurrenceEnd: event.recurrenceEnd,
      isAllDay: event.isAllDay
    };
    setFormData({
      title: event.title,
      type: event.type,
      ...getBogotaCalendarFormRange(event.seriesStartAt || event.startAt, event.seriesEndAt || event.endAt),
      isAllDay: Boolean(event.isAllDay),
      memberIds: event.memberIds || [],
      recurrence: event.recurrence || 'NONE',
      recurrenceEnd: event.recurrenceEnd ? toBogotaCalendarDate(event.recurrenceEnd) : null,
      meetingLink: event.meetingLink || '',
      googleMeetSpaceName: event.googleMeetSpaceName || '',
      description: normalizeCalendarDescription(event.description || ''),
      attendeeEmails: getExternalAttendeeEmails(event.attendeeEmails || [], team),
      googleConnectionId: event.googleConnectionId || '',
      productionClientId: '',
      productionLocation: '',
      productionScriptUrl: ''
    });
    setExternalEmailDraft('');
    setExternalEmailError('');
    setDateDrafts({});
    setDateInputErrors({});
    setIsModalOpen(true);
  };

  useEffect(() => {
    const target = deepLinkRef.current?.eventId;
    if (!target || !events.length) return;
    const event = events.find(item => item.id === target);
    if (!event) return;
    deepLinkRef.current = { ...deepLinkRef.current, eventId: '' };
    handleEdit(event);
  }, [events]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDateRawInput = (field, event) => {
    const raw = event?.target?.value;
    if (typeof raw !== 'string') return;
    setDateDrafts(current => ({ ...current, [field]: raw }));
    const valid = (field === 'recurrenceEnd' && !raw) || parseCalendarDateInput(raw);
    setDateInputErrors(current => ({ ...current, [field]: valid ? '' : 'Escribe la fecha completa en formato DD/MM/AAAA.' }));
  };

  const acceptCalendarDate = (field, date) => {
    setDateDrafts(current => ({ ...current, [field]: undefined }));
    setDateInputErrors(current => ({ ...current, [field]: '' }));
    if (!date) return null;
    const noon = new Date(date);
    noon.setHours(12, 0, 0, 0);
    return noon;
  };

  const updateCalendarDateTime = (field, { date, time }, clearDraft = true) => {
    if (clearDraft) acceptCalendarDate(field, date);
    if (field === 'startAt') {
      setDateDrafts(current => ({ ...current, endAt: undefined }));
      setDateInputErrors(current => ({ ...current, endAt: '' }));
    }
    setFormData(current => {
      if (field === 'startAt') return { ...current, ...moveBogotaCalendarStart(current, date, time) };
      if (current.isAllDay) return { ...current, endAt: addDays(date < current.startAt ? current.startAt : date, 1) };
      return { ...current, endAt: date, endTime: time };
    });
  };

  const handleDateTimeRawInput = (field, raw, parsed) => {
    setDateDrafts(current => ({ ...current, [field]: raw }));
    setDateInputErrors(current => ({ ...current, [field]: parsed ? '' : formData.isAllDay
      ? 'Escribe la fecha completa en formato DD/MM/AAAA.'
      : 'Escribe la fecha y hora completas en formato DD/MM/AAAA HH:mm.' }));
    if (parsed) updateCalendarDateTime(field, parsed, false);
  };

  const hasDateInputErrors = Object.values(dateInputErrors).some(Boolean);
  const isUnchangedCreationRetry = () => !editingEventId && lastCreationAttemptRef.current === JSON.stringify([formData, externalEmailDraft]);
  const startValidationError = isUnchangedCreationRetry() ? '' : getCalendarStartValidationError(formData, originalEventDatesRef.current);
  const meetStartValidationError = getCalendarStartValidationError(formData);

  const commitExternalEmailTags = () => {
    if (!externalEmailDraft.trim()) return;
    const result = addExternalEmailTags(formData.attendeeEmails, externalEmailDraft);
    setFormData(current => ({ ...current, attendeeEmails: result.emails }));
    setExternalEmailError(result.invalid.length ? `Correo no válido: ${result.invalid.join(', ')}` : '');
    if (!result.invalid.length) setExternalEmailDraft('');
  };

  const removeExternalEmailTag = emailToRemove => {
    setFormData(current => ({
      ...current,
      attendeeEmails: current.attendeeEmails.filter(email => email !== emailToRemove)
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (saveInFlightRef.current || eventMutation.isPending) return;
    if (hasInvalidCreationAccount) return;
    if (hasDateInputErrors) return;
    const currentStartError = isUnchangedCreationRetry() ? '' : getCalendarStartValidationError(formData, originalEventDatesRef.current);
    if (currentStartError) {
      setFormData(current => ({ ...current }));
      return;
    }
    const result = addExternalEmailTags(formData.attendeeEmails, externalEmailDraft);
    if (result.invalid.length) {
      setExternalEmailError(`Correo no válido: ${result.invalid.join(', ')}`);
      return;
    }
    const eventData = {
      ...formData,
      ...serializeBogotaCalendarEventDates(formData, originalEventDatesRef.current),
      attendeeEmails: result.emails
    };
    delete eventData.startTime;
    delete eventData.endTime;
    if (!editingEventId) eventData.requestId = createRequestIdentityRef.current.forPayload(eventData);
    if (!editingEventId) lastCreationAttemptRef.current = JSON.stringify([formData, externalEmailDraft]);
    saveInFlightRef.current = true;
    eventMutation.mutate({ eventData, eventId: editingEventId });
  };

  const generateMeetLink = async () => {
    if (!hasValidGoogleSelection) return;
    if (hasDateInputErrors) return;
    const currentStartError = getCalendarStartValidationError(formData);
    if (currentStartError) {
      setFormData(current => ({ ...current }));
      return;
    }
    if (!formData.title || !formData.startAt || !formData.endAt) {
      toast.error('Completa el título y las fechas para generar el enlace');
      return;
    }

    setIsGeneratingLink(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/activity/events/generate-meet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          title: formData.title,
          startAt: combineBogotaDateAndTime(formData.startAt, formData.startTime),
          endAt: combineBogotaDateAndTime(formData.endAt, formData.endTime),
          description: formData.description,
          googleConnectionId: formData.googleConnectionId
        })
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.details || error.error || 'No se pudo generar el link');
      }
      const data = await res.json();
      setFormData(current => ({ ...current, meetingLink: data.meetingLink, googleMeetSpaceName: data.googleMeetSpaceName || '' }));
      toast.success('Google Meet generado');
    } catch (err) {
      console.error(err);
      toast.error(err.message || 'No se pudo generar el link');
    } finally {
      setIsGeneratingLink(false);
    }
  };

  const selectedMembers = team.filter(member => formData.memberIds.includes(member.id));

  const closeModal = () => {
    if (saveInFlightRef.current) return;
    setIsModalOpen(false);
    setEditingEventId(null);
    setDeleteCandidate(null);
  };

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') {
        if (deleteCandidate) {
          setDeleteCandidate(null);
          return;
        }
        if (isModalOpen) closeModal();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [deleteCandidate, isModalOpen]);

  const handleEventMouseEnter = (event, calendarEvent) => {
    if (hoverCloseTimerRef.current) clearTimeout(hoverCloseTimerRef.current);
    const rect = event.currentTarget.getBoundingClientRect();
    const position = getCalendarPopoverPosition(rect, { width: window.innerWidth, height: window.innerHeight });
    setHoveredEvent({
      event: calendarEvent,
      position
    });
  };

  const handleEventMouseLeave = () => {
    if (hoverCloseTimerRef.current) clearTimeout(hoverCloseTimerRef.current);
    hoverCloseTimerRef.current = setTimeout(() => setHoveredEvent(null), 180);
  };

  const handleRequestDelete = () => {
    setDeleteCandidate({ id: editingEventId, title: formData.title });
    setIsModalOpen(false);
  };

  const handleCancelDelete = () => {
    setDeleteCandidate(null);
    setIsModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {!createRequest && (<>
      <div className="flex flex-col gap-6 rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-zinc-900 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50 text-center dark:border-white/10 dark:bg-white/5">
            <span className="bg-zinc-100 py-1 text-xs font-medium text-zinc-500 dark:bg-white/10 dark:text-zinc-400">
              {format(currentDate, 'MMM', { locale: es })}
            </span>
            <span className="flex-1 text-lg font-semibold text-zinc-900 dark:text-white">
              {format(toBogotaCalendarDate(new Date()), 'd')}
            </span>
          </div>
          <div>
            <h2 className="text-2xl font-bold capitalize text-zinc-950 dark:text-white">
              {format(currentDate, 'MMMM yyyy', { locale: es })}
            </h2>
            <p className="text-sm text-zinc-500">
              {format(startOfMonth(currentDate), 'd MMM', { locale: es })} - {format(endOfMonth(currentDate), 'd MMM yyyy', { locale: es })}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 xl:items-end">
          {isAdmin && !googleStatusLoadFailed && (
            googleConnections.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2" aria-label="Estado de cuentas de Google Calendar">
                  {googleConnections.map(connection => {
                    const health = getGoogleConnectionHealth(connection);
                    return (
                      <button type="button" key={connection.id} onClick={() => { if (health.status === 'reconnect') connectGoogleCalendar(connection.email); else if (['error', 'pending'].includes(health.status)) { setGoogleRetryError(''); setGoogleErrorConnection(connection); } }} disabled={!['error', 'reconnect', 'pending'].includes(health.status)} title={connection.lastSyncedAt ? `Última actualización: ${format(toBogotaCalendarDate(connection.lastSyncedAt), 'd MMM', { locale: es }) + ', ' + formatBogotaClock(connection.lastSyncedAt)}` : 'Sin sincronización registrada'} className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-zinc-100 px-3 py-1 text-xs font-bold text-zinc-600 transition hover:bg-zinc-200 disabled:cursor-default dark:bg-white/10 dark:text-zinc-300 dark:hover:bg-white/15">
                        <span className={cn('h-2 w-2 rounded-full', health.status === 'healthy' ? 'bg-emerald-500' : ['error', 'reconnect'].includes(health.status) ? 'bg-destructive' : 'bg-amber-500')} />
                        {connection.email.split('@')[0]} · {health.label}
                      </button>
                    );
                  })}
                  {(googleCalendarStatus?.reconciliation?.pendingCount || 0) > 0 && (
                    <button type="button" onClick={openReconciliation} disabled={isLoadingReconciliation} className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700 transition hover:bg-amber-100 disabled:opacity-60 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20" title="Revisar eventos históricos que todavía no tienen enlace con Google Calendar">
                      {googleCalendarStatus.reconciliation.pendingCount} pendientes de reconciliar
                    </button>
                  )}
                  {COORDINATOR_EMAIL && !isGoogleAccountConnected(COORDINATOR_EMAIL) && (
                    <button type="button" onClick={() => connectGoogleCalendar(COORDINATOR_EMAIL)} className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-bold text-zinc-700 transition hover:text-violet-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">Conectar coordinador</button>
                  )}
                  {SHARED_MAILBOXES[0] && !isGoogleAccountConnected(SHARED_MAILBOXES[0]) && (
                    <button type="button" onClick={() => connectGoogleCalendar(SHARED_MAILBOXES[0])} className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-bold text-zinc-700 transition hover:text-violet-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300">Conectar social</button>
                  )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => connectGoogleCalendar(COORDINATOR_EMAIL)}
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-bold text-zinc-700 transition hover:border-indigo-200 hover:text-indigo-600 dark:border-white/10 dark:bg-white/5 dark:text-zinc-300"
              >
                <CalendarIcon className="h-4 w-4" />
                {COORDINATOR_EMAIL ? 'Conectar coordinador' : 'Conectar Google Calendar'}
              </button>
            )
          )}

          <div className="flex flex-wrap items-center gap-3">
          {isAdmin && googleCalendarStatus?.connected && (
            <button type="button" onClick={() => manualSyncMutation.mutate()} disabled={manualSyncMutation.isPending} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-bold text-zinc-700 transition hover:border-violet-200 hover:text-violet-600 disabled:opacity-60 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200">
              {manualSyncMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarIcon className="h-4 w-4" />}
              Sincronizar
            </button>
          )}
          <div className="inline-flex overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-white/10 dark:bg-white/5">
            <button type="button" onClick={() => setCurrentDate(subMonths(currentDate, 1))} className="p-2.5 hover:bg-zinc-50 dark:hover:bg-white/10" aria-label="Mes anterior" title="Mes anterior">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => setCurrentDate(toBogotaCalendarDate(new Date()))} className="border-x border-zinc-200 px-4 text-xs font-bold dark:border-white/10">
              Hoy
            </button>
            <button type="button" onClick={() => setCurrentDate(addMonths(currentDate, 1))} className="p-2.5 hover:bg-zinc-50 dark:hover:bg-white/10" aria-label="Mes siguiente" title="Mes siguiente">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={() => openCreateModal(currentDate)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm shadow-indigo-600/20 transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
            >
              <Plus className="h-4 w-4" />
              Evento
            </button>
          )}
          </div>
        </div>
      </div>

      {eventsLoadFailed && (
        <div data-calendar-load-error="status" role="alert" className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-destructive/35 bg-white p-4 text-sm dark:bg-zinc-900 sm:flex-row sm:items-center">
          <div>
            <p className="font-bold text-destructive">No pudimos cargar el calendario</p>
            <p className="mt-1 text-zinc-600 dark:text-zinc-300">{eventsLoadError?.message || 'Comprueba la conexión e inténtalo de nuevo.'}</p>
          </div>
          <button type="button" onClick={() => refetchEvents()} className="brain-danger-button min-h-10 rounded-xl px-4 text-xs font-bold">Reintentar</button>
        </div>
      )}

      {isAdmin && googleStatusLoadFailed && (
        <div role="alert" className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-destructive/35 bg-white p-4 text-sm dark:bg-zinc-900 sm:flex-row sm:items-center">
          <p className="text-destructive">No pudimos verificar la sincronización con Google Calendar.</p>
          <button type="button" onClick={() => refetchGoogleStatus()} className="brain-danger-button min-h-10 rounded-xl px-4 text-xs font-bold">Consultar estado</button>
        </div>
      )}

      {/* Buzones compartidos que lee Bria (11 de octubre de 2026): la lista la ven quienes dirigen; conectar es de administradores. */}
      {/* Los buzones los lee Bria: sin Bria la lista respondería «sin permiso» (12 de noviembre de 2026). */}
      {isAdmin && hasBriaAccess(currentUser) && <MailboxConnections isAdmin={currentUser?.role === 'ADMIN'} />}

      <div data-operational-calendar="traditional-month-grid" className="hidden overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-sm dark:border-white/10 dark:bg-zinc-900 md:block">
        <div className="grid grid-cols-5 border-b border-zinc-200 bg-zinc-50/80 dark:border-white/10 dark:bg-white/5">
          {['Lun', 'Mar', 'Mié', 'Jue', 'Vie'].map(day => (
            <div key={day} className="px-3 py-3 text-center text-xs font-bold text-zinc-500">
              {day}
            </div>
          ))}
        </div>

        {eventsLoadFailed ? null : isLoading ? (
          <div className="flex h-96 items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
          </div>
        ) : (
          <div className="grid grid-cols-5">
            {monthCalendarDays.map(day => {
              const dayKey = format(day, 'yyyy-MM-dd');
              const dayEvents = eventsByDay.get(dayKey) || [];
              const { visible: visibleEvents, overflow } = getDayEventDisplay(dayEvents);
              return (
                <div
                  key={dayKey}
                  onDoubleClick={() => handleEmptyDayClick(day)}
                  className={cn(
                    'group min-h-[132px] border-b border-r border-zinc-100 p-2 transition hover:bg-zinc-50 dark:border-white/5 dark:hover:bg-white/5',
                    !isSameMonth(day, currentDate) && 'bg-zinc-50/60 text-zinc-400 dark:bg-zinc-950/30',
                    isSameDay(day, toBogotaCalendarDate(new Date())) && 'bg-indigo-50/40 dark:bg-indigo-500/10'
                  )}
                >
                  <div className="mb-2 flex items-center justify-between">
                    <span className={cn(
                      'flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold',
                      isSameDay(day, toBogotaCalendarDate(new Date())) ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/20 dark:bg-indigo-500' : 'text-zinc-600 dark:text-zinc-300'
                    )}>
                      {format(day, 'd')}
                    </span>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => handleEmptyDayClick(day)}
                        className="rounded-lg p-1 text-zinc-300 opacity-0 transition hover:bg-white hover:text-indigo-600 group-hover:opacity-100 md:opacity-0"
                        aria-label="Crear evento"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {visibleEvents.map(event => (
                      <button
                        key={event.occurrenceKey || event.id}
                        type="button"
                        onMouseEnter={(e) => handleEventMouseEnter(e, event)}
                        onMouseLeave={handleEventMouseLeave}
                        onFocus={(e) => handleEventMouseEnter(e, event)}
                        onBlur={handleEventMouseLeave}
                        onClick={() => {
                          setHoveredEvent(null);
                          handleEdit(event);
                        }}
                        className={cn(
                          'flex min-h-6 w-full items-center gap-1.5 rounded-md border px-2 py-1 text-left text-xs font-bold leading-tight shadow-sm transition hover:shadow',
                          getEventTypeStyles(event.type),
                          !event.segmentStartsHere && '-ml-[9px] w-[calc(100%+9px)] rounded-l-none border-l-0 pl-[17px]',
                          !event.segmentEndsHere && '-mr-[9px] w-[calc(100%+9px)] rounded-r-none border-r-0 pr-[17px]'
                        )}
                        title={event.title}
                      >
                        {event.segmentShowsLabel && (
                          <>
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                            <span className="min-w-0 flex-1 truncate">{event.title}</span>
                            {!event.isAllDay && <span className="shrink-0 font-medium opacity-80">{formatBogotaClock(event.startAt)}</span>}
                          </>
                        )}
                      </button>
                    ))}
                    {overflow > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedDayAgenda(day)}
                        className="px-2 text-xs font-medium text-zinc-500 hover:text-indigo-600"
                      >
                        {overflow} más
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className={cn('space-y-3 md:hidden', eventsLoadFailed && 'hidden')} aria-label="Agenda mensual">
        {monthCalendarDays.filter(day => isSameMonth(day, currentDate)).map(day => {
          const dayKey = format(day, 'yyyy-MM-dd');
          const dayEvents = eventsByDay.get(dayKey) || [];
          if (!dayEvents.length) return null;
          return (
            <section key={dayKey} className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-white/10 dark:bg-zinc-900">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold capitalize text-zinc-900 dark:text-white">{format(day, 'EEEE d', { locale: es })}</h3>
                {isAdmin && <button type="button" onClick={() => handleEmptyDayClick(day)} className="min-h-11 min-w-11 rounded-xl text-indigo-600 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/10" aria-label={`Crear evento el ${format(day, 'd MMMM', { locale: es })}`}><Plus className="mx-auto h-4 w-4" /></button>}
              </div>
              <div className="space-y-2">
                {dayEvents.map(event => (
                  <button key={event.occurrenceKey || event.id} type="button" onClick={() => handleEdit(event)} className={cn('flex min-h-11 w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-bold', getEventTypeStyles(event.type))}>
                    <span className="h-2 w-2 shrink-0 rounded-full bg-current" />
                    <span className="min-w-0 flex-1 truncate">{event.title}</span>
                    <span className="shrink-0 font-medium opacity-80">{event.isAllDay ? 'Todo el día' : formatBogotaClock(event.startAt)}</span>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>
      </>)}

      {selectedDayAgenda && (
        <Dialog open={!!selectedDayAgenda} onOpenChange={open => { if (!open) setSelectedDayAgenda(null); }}>
          <DialogContent data-operational-day-agenda="dialog" role="dialog" aria-modal="true" className="max-h-[82vh] max-w-2xl gap-0 overflow-hidden rounded-2xl border-zinc-200 bg-white p-0 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
            <DialogHeader className="border-b border-zinc-100 bg-zinc-50/50 px-6 py-4 text-left dark:border-zinc-800 dark:bg-zinc-900/50">
              <div>
                <p className="text-xs font-medium text-violet-600 dark:text-violet-300">Agenda del día</p>
                <DialogTitle id="operational-day-agenda-title" className="mt-1 text-lg font-semibold capitalize text-zinc-950 dark:text-white">{format(selectedDayAgenda, 'EEEE d MMMM', { locale: es })}</DialogTitle>
                <DialogDescription className="sr-only">Eventos programados para el día seleccionado.</DialogDescription>
              </div>
            </DialogHeader>
            <div className="min-h-0 overscroll-contain overflow-y-auto p-6" data-calendar-scroll-container="agenda">
            <div className="grid gap-2 sm:grid-cols-2">
              {(eventsByDay.get(format(selectedDayAgenda, 'yyyy-MM-dd')) || []).map(event => (
                <button key={event.occurrenceKey || event.id} type="button" onClick={() => { setSelectedDayAgenda(null); handleEdit(event); }} className={cn('flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-xs font-bold', getEventTypeStyles(event.type))}>
                  <span className="h-2 w-2 shrink-0 rounded-full bg-current" />
                  <span className="min-w-0 flex-1"><span className="block truncate">{event.title}</span><span className="mt-1 block font-medium opacity-75">{event.isAllDay ? 'Todo el día' : `${formatBogotaClock(event.startAt)} – ${formatBogotaClock(event.endAt)}`}</span></span>
                </button>
              ))}
            </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {hoveredEvent && (
        <div
          data-operational-event-popover="preview"
          className="brain-popover-surface pointer-events-none fixed z-[90] w-[300px] overflow-hidden p-4 text-sm"
          style={{ left: hoveredEvent.position.left, top: hoveredEvent.position.top }}
        >
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{getTypeLabel(hoveredEvent.event.type)}</p>
              <h4 className="mt-1 line-clamp-2 font-semibold leading-5">{hoveredEvent.event.title}</h4>
            </div>
            <span className={cn('mt-1 h-2.5 w-2.5 shrink-0 rounded-full border', getEventTypeStyles(hoveredEvent.event.type))} />
          </div>
          <div className="space-y-2 text-xs text-zinc-600 dark:text-zinc-300">
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-indigo-500" />
              <span>
                {formatActivityEventSchedule(hoveredEvent.event)}
              </span>
            </div>
            {hoveredEvent.event.meetingLink && (
              <div className="flex items-center gap-2">
                <Video className="h-3.5 w-3.5 text-indigo-500" />
                <span>Google Meet disponible</span>
              </div>
            )}
            {hoveredEvent.event.description && (
              <p className="line-clamp-3 border-t border-zinc-100 pt-2 leading-5 text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">
                {normalizeCalendarDescription(hoveredEvent.event.description)}
              </p>
            )}
          </div>
        </div>
      )}

      <Dialog open={!!googleErrorConnection} onOpenChange={open => { if (!open) setGoogleErrorConnection(null); }}>
        <DialogContent data-google-calendar-errors="dialog" className="max-w-xl rounded-2xl border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <DialogHeader className="text-left">
            <DialogTitle>Sincronización con Google Calendar</DialogTitle>
            <DialogDescription>{googleErrorConnection?.email ? `${googleErrorConnection.email}. ` : ''}Estos cambios todavía no están confirmados en Google. Puedes reintentar su sincronización.</DialogDescription>
          </DialogHeader>
          <div className="max-h-[50vh] space-y-2 overflow-y-auto overscroll-contain">
            {googleRetryError && (
              <div className="rounded-xl border border-destructive/35 bg-white p-3 text-xs text-destructive dark:bg-zinc-900">
                <p className="font-bold">No se pudo completar la sincronización</p>
                <p className="mt-1 leading-relaxed">{explainGoogleSyncError(googleRetryError)}</p>
                <details className="mt-2">
                  <summary className="cursor-pointer font-semibold">Ver detalles técnicos</summary>
                  <p className="mt-2 break-words rounded-lg bg-white/70 p-2 font-mono text-xs dark:bg-black/20">{googleRetryError}</p>
                </details>
              </div>
            )}
            {(googleErrorConnection?.syncErrors || []).map(event => (
              <div key={event.id} className="rounded-xl border border-destructive/35 bg-white p-3 dark:bg-zinc-900">
                <p className="font-semibold text-zinc-950 dark:text-white">{event.title}</p>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">{format(toBogotaCalendarDate(event.startAt), 'd MMM yyyy', { locale: es }) + ', ' + formatBogotaClock(event.startAt)}</p>
                {['PENDING', 'PENDING_DELETE'].includes(event.googleSyncStatus) && (
                  <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-300">{event.googleSyncStatus === 'PENDING_DELETE' ? 'Eliminación pendiente de confirmar en Google.' : 'Evento guardado; sincronización pendiente en Google.'} El sistema volverá a intentarlo automáticamente.</p>
                )}
                {event.googleSyncError ? (
                  <div className="mt-2 text-xs text-destructive">
                    <p className="leading-relaxed">{explainGoogleSyncError(event.googleSyncError, event.googleSyncStatus)}</p>
                    <details className="mt-2">
                      <summary className="cursor-pointer font-semibold">Ver detalles técnicos</summary>
                      <p className="mt-2 break-words rounded-lg bg-white/70 p-2 font-mono text-xs dark:bg-black/20">{event.googleSyncError}</p>
                    </details>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-destructive">Aún no hay diagnóstico guardado. Pulsa Reintentar para obtener la causa actual de Google.</p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => linkedRetryMutation.mutate(event.id)} disabled={linkedRetryMutation.isPending} className="brain-danger-button inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-xs font-bold disabled:opacity-60">
                    {linkedRetryMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />} Reintentar
                  </button>
                  {!['PENDING', 'PENDING_DELETE'].includes(event.googleSyncStatus) && <button type="button" onClick={() => dismissGoogleErrorMutation.mutate(event.id)} disabled={dismissGoogleErrorMutation.isPending} className="brain-danger-button-outline inline-flex min-h-10 items-center gap-2 rounded-xl border bg-white px-3 text-xs font-bold disabled:opacity-60 dark:bg-white/5">
                    {dismissGoogleErrorMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />} Descartar
                  </button>}
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!reconciliationPreview} onOpenChange={open => { if (!open) setReconciliationPreview(null); }}>
        <DialogContent showCloseButton={false} overlayClassName="z-[115]" className="z-[116] max-h-[calc(100dvh-1rem)] max-w-2xl gap-0 overflow-y-auto rounded-3xl border-zinc-200 bg-white p-4 shadow-2xl dark:border-white/10 dark:bg-zinc-900 sm:max-h-[85dvh] sm:p-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-amber-600 dark:text-amber-300">Reconciliación controlada</p>
                <DialogTitle className="mt-1 text-lg font-bold text-zinc-950 dark:text-white">Eventos pendientes de Google Calendar</DialogTitle>
                <DialogDescription className="sr-only">Selecciona los eventos vigentes que deben sincronizarse con Google Calendar.</DialogDescription>
              </div>
              <button type="button" onClick={() => setReconciliationPreview(null)} className="flex h-11 w-11 items-center justify-center rounded-xl text-zinc-500 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-white/10" aria-label="Cerrar reconciliación"><X className="h-5 w-5" /></button>
            </div>
            <p className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">Confirma únicamente eventos vigentes: sincronizarlos puede enviar invitaciones a sus asistentes.</p>
            <label className="mt-4 block text-xs font-bold text-zinc-500 dark:text-zinc-400">
              Cuenta organizadora
              <Select value={reconciliationConnectionId} onChange={event => setReconciliationConnectionId(event.target.value)} className="mt-1 w-full rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-900 dark:border-white/10 dark:bg-white/5 dark:text-white">
                {googleConnections.map(connection => <option key={connection.id} value={connection.id}>{connection.email}</option>)}
              </Select>
            </label>
            <div className="mt-4 space-y-2">
              {(reconciliationPreview?.events || []).map(event => (
                <div key={event.id} className="flex items-center gap-2 rounded-xl border border-zinc-200 p-3 hover:bg-zinc-50 dark:border-white/10 dark:hover:bg-white/5">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
                    <input type="checkbox" className="mt-1 h-4 w-4 rounded border-zinc-300 text-violet-600 focus:ring-violet-600" checked={selectedReconciliationIds.includes(event.id)} onChange={input => setSelectedReconciliationIds(input.target.checked ? [...selectedReconciliationIds, event.id] : selectedReconciliationIds.filter(id => id !== event.id))} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-zinc-900 dark:text-white">{event.title}</span>
                      <span className="mt-1 block text-xs text-zinc-500 dark:text-zinc-400">{format(toBogotaCalendarDate(event.startAt), 'd MMM yyyy', { locale: es }) + ', ' + formatBogotaClock(event.startAt)}{event.attendeeEmails?.length ? ` · ${event.attendeeEmails.length} invitado(s)` : ''}</span>
                    </span>
                  </label>
                  <button type="button" onClick={() => dismissReconciliationMutation.mutate(event.id)} disabled={dismissReconciliationMutation.isPending} className="brain-danger-button-outline brain-destructive-text inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-bold disabled:opacity-60" aria-label={`Descartar ${event.title} de conciliación`} title="Descartar de conciliación">
                    {dismissReconciliationMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                    <span className="hidden sm:inline">Descartar de conciliación</span>
                  </button>
                </div>
              ))}
            </div>
            <button type="button" onClick={() => reconciliationMutation.mutate()} disabled={!selectedReconciliationIds.length || !reconciliationConnectionId || reconciliationMutation.isPending} className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-violet-600 px-4 text-xs font-medium text-white transition hover:bg-violet-700 disabled:opacity-50">
              {reconciliationMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirmar y sincronizar
            </button>
        </DialogContent>
      </Dialog>

      {isModalOpen && (
        <Dialog open={isModalOpen} onOpenChange={open => { if (!open) closeModal(); }}>
          <DialogContent data-operational-event-form="dialog" onEscapeKeyDown={event => {
            if (document.querySelector('[data-calendar-date-time-popup]')) event.preventDefault();
          }} className="flex max-h-[calc(100dvh-1rem)] max-w-3xl flex-col gap-0 overflow-hidden rounded-2xl border-zinc-200 bg-white p-0 shadow-xl dark:border-zinc-800 dark:bg-zinc-900 sm:max-h-[90dvh]">
            <DialogHeader className="border-b border-zinc-100 bg-zinc-50/50 px-6 py-4 text-left dark:border-zinc-800 dark:bg-zinc-900/50">
              <DialogTitle className="text-lg font-semibold text-zinc-950 dark:text-white">{editingEventId ? 'Editar evento' : 'Nuevo evento'}</DialogTitle>
              <DialogDescription className="sr-only">Formulario para crear o editar un evento del calendario.</DialogDescription>
            </DialogHeader>

            <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <div data-calendar-scroll-container="event-form" className="grid min-h-0 flex-1 auto-rows-min grid-cols-1 gap-4 overflow-y-auto overscroll-contain px-4 pb-6 pt-5 sm:px-6 sm:pt-6 md:grid-cols-2">
              <div className="space-y-1.5 md:col-span-2">
                <label htmlFor="operational-event-title" className="text-xs font-bold text-zinc-500">Título del evento</label>
                <input
                  id="operational-event-title"
                  type="text"
                  required
                  placeholder="Ej.: Reunión de tráfico"
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-indigo-600/20 dark:border-white/10 dark:bg-white/5"
                  value={formData.title}
                  onChange={e => setFormData({ ...formData, title: e.target.value })}
                />
              </div>

              {/* Título, tipo y —si es Producción— el cliente, en ese orden (Rodny, 10 de noviembre de 2026). */}
              <div className={cn('grid grid-cols-1 gap-4 md:col-span-2', formData.type === 'PRODUCTION' ? 'md:grid-cols-3' : 'md:grid-cols-2')}>
                <div className="space-y-1.5">
                  <label htmlFor="operational-event-type" className="text-xs font-bold text-zinc-500">Tipo</label>
                  <Select
                    id="operational-event-type"
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-indigo-600/20 dark:border-white/10 dark:bg-white/5"
                    value={formData.type}
                    onChange={e => setFormData({ ...formData, type: e.target.value })}
                  >
                    {EVENT_TYPES.map(type => (
                      <option key={type.value} value={type.value}>{type.label}</option>
                    ))}
                  </Select>
                </div>
                {formData.type === 'PRODUCTION' && (
                  <div className="space-y-1.5" data-production-client-field>
                    <label htmlFor="operational-event-client" className="text-xs font-bold text-zinc-500">Cliente de la jornada</label>
                    {isAdmin ? (
                      <Select
                        id="operational-event-client"
                        className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-indigo-600/20 dark:border-white/10 dark:bg-white/5"
                        value={formData.productionClientId}
                        onChange={e => setFormData({ ...formData, productionClientId: e.target.value })}
                      >
                        <option value="">No es de un cliente</option>
                        {productionClientOptions.map(client => (
                          <option key={client.id} value={client.id}>{client.suggested ? `${client.name} · sugerido` : client.name}</option>
                        ))}
                      </Select>
                    ) : (
                      <p id="operational-event-client" className="flex min-h-[2.75rem] items-center rounded-xl border border-zinc-200 bg-zinc-50 px-4 text-sm text-zinc-700 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200">
                        {productionDayView?.productionDay?.client?.name || 'Sin cliente'}
                      </p>
                    )}
                  </div>
                )}
                <div className="space-y-1.5">
                  <label htmlFor="operational-event-recurrence" className="text-xs font-bold text-zinc-500">Recurrencia</label>
                  <Select
                    id="operational-event-recurrence"
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-indigo-600/20 dark:border-white/10 dark:bg-white/5"
                    value={formData.recurrence}
                    onChange={e => setFormData({ ...formData, recurrence: e.target.value })}
                  >
                    <option value="NONE">Única vez</option>
                    <option value="WEEKLY">Semanal</option>
                    {formData.recurrence === 'GOOGLE' && <option value="GOOGLE">Personalizada en Google</option>}
                  </Select>
                  {formData.recurrence === 'GOOGLE' && <p className="text-xs text-zinc-500 dark:text-zinc-400">Esta serie conserva su regla avanzada de Google Calendar.</p>}
                </div>
              </div>
              {formData.type === 'PRODUCTION' && (
                // Lugar y guion de la jornada (12 de noviembre de 2026): lo que se anotaba en el Excel de jornadas.
                <div className="grid grid-cols-1 gap-4 md:col-span-2 md:grid-cols-2" data-production-details>
                  <div className="space-y-1.5">
                    <label htmlFor="operational-event-location" className="text-xs font-bold text-zinc-500">Lugar <span className="font-normal text-zinc-400">(opcional)</span></label>
                    <input id="operational-event-location" type="text" maxLength={200} disabled={!isAdmin} placeholder="Ej.: Laguna Club, Bocagrande"
                      className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-indigo-600/20 disabled:opacity-70 dark:border-white/10 dark:bg-white/5"
                      value={formData.productionLocation} onChange={e => setFormData({ ...formData, productionLocation: e.target.value })} />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="operational-event-script" className="text-xs font-bold text-zinc-500">Guion <span className="font-normal text-zinc-400">(enlace, opcional)</span></label>
                    <input id="operational-event-script" type="url" disabled={!isAdmin} placeholder="https://docs.google.com/document/d/…"
                      className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-indigo-600/20 disabled:opacity-70 dark:border-white/10 dark:bg-white/5"
                      value={formData.productionScriptUrl} onChange={e => setFormData({ ...formData, productionScriptUrl: e.target.value })} />
                  </div>
                </div>
              )}
              {editingEventId && formData.type === 'PRODUCTION' && productionDayView?.productionDay && (
                <div className="md:col-span-2"><ProductionDayStatus view={productionDayView} /></div>
              )}

              {formData.recurrence === 'WEEKLY' && (
                <div className="space-y-1.5">
                  <label htmlFor="operational-event-recurrence-end" className="text-xs font-bold text-zinc-500">Hasta cuándo</label>
                  <DatePicker
                    id="operational-event-recurrence-end"
                    {...brainDatePickerProps}
                    strictParsing
                    selected={formData.recurrenceEnd}
                    value={dateDrafts.recurrenceEnd}
                    onChangeRaw={event => handleDateRawInput('recurrenceEnd', event)}
                    onChange={date => setFormData({ ...formData, recurrenceEnd: acceptCalendarDate('recurrenceEnd', date) })}
                    dateFormat="dd/MM/yyyy"
                    placeholderText="Seleccionar fecha fin"
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-indigo-600/20 dark:border-white/10 dark:bg-white/5"
                    wrapperClassName="w-full"
                  />
                  {dateInputErrors.recurrenceEnd && <p className="brain-destructive-text text-xs text-destructive" role="alert">{dateInputErrors.recurrenceEnd}</p>}
                </div>
              )}

              <label className="flex min-h-min shrink-0 cursor-pointer items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 dark:border-zinc-800 dark:bg-zinc-950 md:col-span-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-zinc-800 dark:text-zinc-100">Todo el día</span>
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400">El evento se mostrará sin horas en Brain Studio y Google Calendar.</span>
                </span>
                <input
                  type="checkbox"
                  checked={formData.isAllDay}
                  onChange={event => {
                    const isAllDay = event.target.checked;
                    setDateDrafts(current => ({ ...current, startAt: undefined, endAt: undefined }));
                    setDateInputErrors(current => ({ ...current, startAt: '', endAt: '' }));
                    setFormData({ ...formData, isAllDay, ...(isAllDay
                      ? { endAt: addDays(formData.startAt, 1) }
                      : getInitialBogotaCalendarRange(formData.startAt)) });
                  }}
                  className="h-4 w-4 shrink-0 rounded border-zinc-300 text-primary focus:ring-primary"
                />
              </label>

              <div className="grid grid-cols-1 gap-4 md:col-span-2 md:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="operational-event-start" className="text-xs font-bold text-zinc-500">{formData.isAllDay ? 'Desde' : 'Inicio'}</label>
                  <CalendarDateTimePicker
                    id="operational-event-start"
                    selected={formData.startAt}
                    time={formData.startTime}
                    isAllDay={formData.isAllDay}
                    draft={dateDrafts.startAt}
                    onRawChange={(raw, parsed) => handleDateTimeRawInput('startAt', raw, parsed)}
                    onChange={value => updateCalendarDateTime('startAt', value)}
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-indigo-600/20 dark:border-white/10 dark:bg-white/5"
                  />
                  {dateInputErrors.startAt && <p className="brain-destructive-text text-xs text-destructive" role="alert">{dateInputErrors.startAt}</p>}
                  {startValidationError && <p className="brain-destructive-text text-xs text-destructive" role="alert">{startValidationError}</p>}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="operational-event-end" className="text-xs font-bold text-zinc-500">{formData.isAllDay ? 'Hasta' : 'Fin'}</label>
                  <CalendarDateTimePicker
                    id="operational-event-end"
                    selected={formData.isAllDay ? addDays(formData.endAt, -1) : formData.endAt}
                    time={formData.endTime}
                    isAllDay={formData.isAllDay}
                    draft={dateDrafts.endAt}
                    onRawChange={(raw, parsed) => handleDateTimeRawInput('endAt', raw, parsed)}
                    onChange={value => updateCalendarDateTime('endAt', value)}
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm outline-none transition focus:ring-2 focus:ring-indigo-600/20 dark:border-white/10 dark:bg-white/5"
                  />
                  {dateInputErrors.endAt && <p className="brain-destructive-text text-xs text-destructive" role="alert">{dateInputErrors.endAt}</p>}
                </div>
              </div>

              {(
                <div className="space-y-1.5">
                  <label htmlFor="operational-event-google-account" className="text-xs font-bold text-zinc-500 dark:text-zinc-400">Cuenta de Google</label>
                  <Select
                    id="operational-event-google-account"
                    className="w-full rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm text-zinc-900 outline-none transition focus:ring-2 focus:ring-indigo-600/20 dark:border-white/10 dark:bg-white/5 dark:text-zinc-100"
                    value={formData.googleConnectionId}
                    disabled={Boolean(editingEventId) || googleStatusLoadFailed}
                    onChange={event => setFormData({ ...formData, googleConnectionId: event.target.value })}
                  >
                    <option value="" disabled>{editingEventId ? 'Calendario de origen no identificado' : 'Selecciona una cuenta de Google'}</option>
                    {editingEventId && formData.googleConnectionId && !selectedGoogleConnection && <option value={formData.googleConnectionId}>Cuenta de origen no disponible</option>}
                    {googleConnections.map(connection => (
                      <option key={connection.id} value={connection.id} disabled={connection.isActive === false || connection.reconnectRequired}>{connection.email}{connection.isActive === false || connection.reconnectRequired ? ' · Requiere reconexión' : ''}</option>
                    ))}
                  </Select>
                  <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">{editingEventId ? 'El evento conserva su calendario de origen.' : 'Se guardará en el calendario principal de esta cuenta.'}</p>
                </div>
              )}

              <div className="space-y-1.5" data-operational-external-guests="tags">
                <label htmlFor="operational-event-external-guest" className="text-xs font-bold text-zinc-500 dark:text-zinc-400">Invitados externos</label>
                <div className="flex h-11 flex-nowrap items-center gap-1.5 overflow-x-auto overflow-y-hidden overscroll-x-contain rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-2 transition [scrollbar-width:none] focus-within:ring-2 focus-within:ring-primary/50 [&::-webkit-scrollbar]:hidden dark:border-zinc-800 dark:bg-zinc-950">
                  {formData.attendeeEmails.map(email => (
                    <span key={email} className="inline-flex max-w-full shrink-0 items-center gap-1.5 rounded-lg bg-violet-100 px-2 py-1 text-xs font-medium text-violet-700 dark:bg-violet-500/15 dark:text-violet-200">
                      <span className="truncate">{email}</span>
                      <button type="button" onClick={() => removeExternalEmailTag(email)} className="brain-danger-button-icon rounded p-0.5" aria-label={`Eliminar invitado ${email}`}><X className="h-3 w-3" /></button>
                    </span>
                  ))}
                  <input
                    id="operational-event-external-guest"
                    type="email"
                    inputMode="email"
                    placeholder={formData.attendeeEmails.length ? 'Añadir otro correo' : 'cliente@empresa.com'}
                    className="min-w-[12rem] flex-1 shrink-0 border-0 bg-transparent px-1 py-1 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 dark:text-zinc-100 dark:placeholder:text-zinc-600"
                    value={externalEmailDraft}
                    onChange={event => { setExternalEmailDraft(event.target.value); setExternalEmailError(''); }}
                    onBlur={commitExternalEmailTags}
                    onKeyDown={event => {
                      if (['Enter', ',', ';'].includes(event.key)) {
                        event.preventDefault();
                        commitExternalEmailTags();
                      }
                      if (event.key === 'Backspace' && !externalEmailDraft && formData.attendeeEmails.length) removeExternalEmailTag(formData.attendeeEmails.at(-1));
                    }}
                    onPaste={event => {
                      const pasted = event.clipboardData.getData('text');
                      if (!/[;,\n]/.test(pasted)) return;
                      event.preventDefault();
                      const result = addExternalEmailTags(formData.attendeeEmails, pasted);
                      setFormData(current => ({ ...current, attendeeEmails: result.emails }));
                      setExternalEmailError(result.invalid.length ? `Correo no válido: ${result.invalid.join(', ')}` : '');
                    }}
                  />
                </div>
                {externalEmailError && <p className="text-xs font-medium text-destructive" role="alert">{externalEmailError}</p>}
              </div>

              {formData.type === 'MEETING' && (
                <div className="space-y-4 rounded-xl border border-violet-500/10 bg-violet-500/5 p-4 md:col-span-2">
                  {/* Fireflies ya no se pregunta (Rodny, 6 de octubre de 2026): toda reunión
                      lo lleva. Se avisa, no se ofrece: quien entra a la llamada tiene derecho
                      a saber que se va a transcribir. */}
                  <p data-fireflies-always className="flex min-h-11 items-center gap-2 rounded-xl border border-brand-cyan/20 bg-white px-4 py-3 text-xs leading-relaxed text-zinc-600 dark:border-brand-cyan/20 dark:bg-zinc-900 dark:text-zinc-300">
                    <Sparkles className="h-4 w-4 shrink-0 text-brand-cyan" />
                    <span><span className="font-semibold text-zinc-900 dark:text-white">Fireflies entra a esta reunión.</span> Fred se añade como invitado y genera la transcripción.</span>
                  </p>
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="operational-event-meet-link" className="text-xs font-bold text-indigo-600 dark:text-indigo-300">Google Meet</label>
                    <button
                      type="button"
                      onClick={generateMeetLink}
                      disabled={isGeneratingLink || !hasValidGoogleSelection || hasDateInputErrors || Boolean(meetStartValidationError)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3 py-1 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {isGeneratingLink ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                      Generar
                    </button>
                  </div>
                  <div className="relative">
                    <Video className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-500" />
                    <input
                      id="operational-event-meet-link"
                      type="url"
                      placeholder="https://meet.google.com/..."
                      className="w-full rounded-xl border border-indigo-200 bg-white py-2 pl-11 pr-4 text-xs font-medium outline-none focus:ring-2 focus:ring-indigo-600/20 dark:border-indigo-500/20 dark:bg-zinc-900"
                      value={formData.meetingLink}
                      onChange={e => setFormData({ ...formData, meetingLink: e.target.value })}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5 md:col-span-2">
                <label htmlFor="operational-event-description" className="text-xs font-bold text-zinc-500">Descripción</label>
                <textarea
                  id="operational-event-description"
                  rows={3}
                  placeholder="Contexto adicional para el equipo..."
                  className="w-full resize-none rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm text-zinc-900 outline-none transition placeholder:text-zinc-400 focus:ring-2 focus:ring-primary/50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-600"
                  value={formData.description}
                  onChange={e => setFormData({ ...formData, description: e.target.value })}
                />
              </div>

              <div className="space-y-2 md:col-span-2">
                <label className="text-xs font-bold text-zinc-500">Equipo involucrado</label>
                <div className="grid max-h-36 grid-cols-2 gap-2 overflow-y-auto rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-white/10 dark:bg-white/5">
                  {team.map(member => (
                    <label key={member.id} className="flex cursor-pointer items-center gap-2 rounded-lg border border-transparent p-2 transition hover:border-zinc-200 hover:bg-white dark:hover:border-white/10 dark:hover:bg-white/5">
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-600"
                        checked={formData.memberIds.includes(member.id)}
                        onChange={e => {
                          const newIds = e.target.checked
                            ? [...formData.memberIds, member.id]
                            : formData.memberIds.filter(id => id !== member.id);
                          setFormData({ ...formData, memberIds: newIds });
                        }}
                      />
                      <TeamAvatar member={member} showTitle={false} className="h-5 w-5" />
                      <span className="truncate text-xs font-bold text-zinc-600 dark:text-zinc-300">{member.name}</span>
                    </label>
                  ))}
                </div>
                {selectedMembers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedMembers.map(member => (
                      <span key={member.id} className="rounded-full bg-zinc-100 px-2 py-1 text-xs font-bold text-zinc-500 dark:bg-white/10">
                        {member.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              </div>

              <div data-calendar-form-footer="event-form" className="flex shrink-0 flex-col gap-3 border-t border-zinc-100 bg-white px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] dark:border-zinc-800 dark:bg-zinc-900 sm:px-6 md:flex-row">
                {editingEventId && (
                  <button
                    type="button"
                    onClick={handleRequestDelete}
                    disabled={deleteMutation.isPending}
                    className="brain-danger-button-outline inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition disabled:opacity-60"
                  >
                    {deleteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                    Eliminar
                  </button>
                )}
                <button
                  type="submit"
                  disabled={eventMutation.isPending || hasInvalidCreationAccount || hasDateInputErrors || Boolean(startValidationError)}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-medium text-primary-foreground shadow-sm transition hover:bg-primary/90 disabled:opacity-60"
                >
                  {eventMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlusCircle className="h-4 w-4" />}
                  {editingEventId ? 'Actualizar evento' : 'Guardar evento'}
                </button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={!!deleteCandidate} onOpenChange={open => { if (!open && !deleteMutation.isPending) handleCancelDelete(); }}>
        <DialogContent
          data-operational-delete-dialog="event"
          showCloseButton={false}
          overlayClassName="z-[120]"
          className="z-[121] max-w-sm gap-0 rounded-3xl border-zinc-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-zinc-900"
          onEscapeKeyDown={event => { if (deleteMutation.isPending) event.preventDefault(); }}
          onPointerDownOutside={event => { if (deleteMutation.isPending) event.preventDefault(); }}
        >
            <div className="mb-5">
              <DialogTitle className="text-lg font-bold text-zinc-950 dark:text-white">Eliminar evento</DialogTitle>
              <DialogDescription className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
                Esta acción eliminará “{deleteCandidate?.title || 'este evento'}” del calendario operativo.
              </DialogDescription>
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={handleCancelDelete}
                className="flex-1 rounded-2xl border border-zinc-200 px-4 py-3 text-xs font-bold text-zinc-600 transition hover:bg-zinc-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => deleteMutation.mutate(deleteCandidate.id)}
                disabled={deleteMutation.isPending}
                className="brain-danger-button inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold transition disabled:opacity-60"
              >
                {deleteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                Eliminar
              </button>
            </div>
        </DialogContent>
      </Dialog>

    </div>
  );
};

export default OperationalCalendar;
