import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { activeCrmFilters } from '@/lib/crmFilterSession';

const authHeaders = () => {
  const token = typeof localStorage !== 'undefined' ? localStorage.getItem('authToken') : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
};

/** Every CRM request goes through here so errors carry the server message. */
export async function crmRequest(path, { method = 'GET', body, params, signal } = {}) {
  const query = params ? new URLSearchParams(activeCrmFilters(params)).toString() : '';
  const url = `${getApiBaseUrl()}/api/crm${path}${query ? `?${query}` : ''}`;
  const response = await fetch(url, {
    signal,
    method,
    cache: 'no-store',
    headers: { ...authHeaders(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'No pudimos completar la operación.');
  return payload;
}

export const crmKeys = {
  all: ['crm'],
  catalogs: ['crm', 'catalogs'],
  team: ['crm', 'team'],
  leads: filters => ['crm', 'leads', activeCrmFilters(filters)],
  lead: id => ['crm', 'lead', id],
  followUps: filters => ['crm', 'followups', activeCrmFilters(filters)],
  metrics: filters => ['crm', 'metrics', activeCrmFilters(filters)],
  followUpAlertDays: ['crm', 'follow-up-alerts'],
  whatsapp: id => ['crm', 'whatsapp', id],
  metaChannel: ['crm', 'meta-channel']
};

// Los días de las alertas comerciales (26 de octubre de 2026): los lee quien usa el CRM, los cambia un administrador.
export const useCrmFollowUpAlertDays = () => useQuery({ queryKey: crmKeys.followUpAlertDays, queryFn: () => crmRequest('/follow-up-alerts'), staleTime: 60_000 });

export const useCrmTeam = () => useQuery({
  queryKey: crmKeys.team,
  queryFn: async () => {
    const response = await fetch(`${getApiBaseUrl()}/api/team`, { headers: authHeaders(), cache: 'no-store' });
    if (!response.ok) throw new Error('No pudimos cargar el equipo.');
    const members = await response.json();
    return (Array.isArray(members) ? members : []).filter(member => member.isActive !== false);
  },
  staleTime: 60_000
});

export const useCrmLeads = filters => useQuery({ queryKey: crmKeys.leads(filters), queryFn: () => crmRequest('/leads', { params: filters }) });
export const useCrmLead = id => useQuery({ queryKey: crmKeys.lead(id), queryFn: () => crmRequest(`/leads/${id}`), enabled: Boolean(id) });
// La conversación de WhatsApp de un prospecto: se refresca sola mientras la ficha está abierta.
export const useCrmWhatsApp = id => useQuery({ queryKey: crmKeys.whatsapp(id), queryFn: () => crmRequest(`/leads/${id}/whatsapp`), enabled: Boolean(id), refetchInterval: 15_000, refetchOnWindowFocus: true });
export const useCrmFollowUps = filters => useQuery({ queryKey: crmKeys.followUps(filters), queryFn: () => crmRequest('/followups', { params: filters }) });
export const useCrmMetrics = filters => useQuery({ queryKey: crmKeys.metrics(filters), queryFn: () => crmRequest('/metrics', { params: filters }) });

const useCrmMutation = (mutationFn, options = {}) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    ...options,
    onSuccess: async (...args) => {
      await queryClient.invalidateQueries({ queryKey: crmKeys.all });
      return options.onSuccess?.(...args);
    }
  });
};

export const useCreateLead = options => useCrmMutation(payload => crmRequest('/leads', { method: 'POST', body: payload }), options);
export const useUpdateLead = options => useCrmMutation(({ id, ...payload }) => crmRequest(`/leads/${id}`, { method: 'PATCH', body: payload }), options);
export const useChangeStage = options => useCrmMutation(({ id, ...payload }) => crmRequest(`/leads/${id}/stage`, { method: 'POST', body: payload }), options);
export const useAddActivity = options => useCrmMutation(({ id, ...payload }) => crmRequest(`/leads/${id}/activities`, { method: 'POST', body: payload }), options);
export const useSetTrafficLight = options => useCrmMutation(({ id, ...payload }) => crmRequest(`/leads/${id}/traffic-light`, { method: 'POST', body: payload }), options);
export const useArchiveLead = options => useCrmMutation(({ id }) => crmRequest(`/leads/${id}/archive`, { method: 'POST' }), options);
export const useUnarchiveLead = options => useCrmMutation(({ id }) => crmRequest(`/leads/${id}/unarchive`, { method: 'POST' }), options);
export const useArchiveLeads = options => useCrmMutation(({ ids }) => crmRequest('/leads/archive', { method: 'POST', body: { ids } }), options);
export const useSaveFollowUpAlertDays = options => useCrmMutation(payload => crmRequest('/follow-up-alerts', { method: 'PUT', body: payload }), options);
export const useCreateQuotationDraft =options => useCrmMutation(({ id }) => crmRequest(`/leads/${id}/quotations`, { method: 'POST' }), options);
export const useSendWhatsApp = options => useCrmMutation(({ id, text }) => crmRequest(`/leads/${id}/whatsapp`, { method: 'POST', body: { text } }), options);
// La página de Facebook y su Instagram conectados al CRM (4 de diciembre de 2026).
export const useCrmMetaChannel = (options = {}) => useQuery({ queryKey: crmKeys.metaChannel, queryFn: () => crmRequest('/meta-channel'), staleTime: 30_000, ...options });
export const useStartMetaChannel = options => useMutation({ mutationFn: () => crmRequest('/meta-channel/start', { method: 'POST' }), ...options });
export const useDisconnectMetaChannel = options => useCrmMutation(() => crmRequest('/meta-channel', { method: 'DELETE' }), options);
export const useSetWhatsAppBria = options => useCrmMutation(({ id, active }) => crmRequest(`/leads/${id}/whatsapp/bria`, { method: 'POST', body: { active } }), options);
