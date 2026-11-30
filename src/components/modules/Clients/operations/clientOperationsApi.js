import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';

// Operación de clientes: lecturas y escrituras contra `/api/client-operations`. Los cambios se reflejan
// en pantalla solo después de que el servidor responde (regla de la verdad de AGENTS.md).

const BOARD_KEY = ['client-operations'];
const clientKey = (slug) => ['client-operations', slug];

async function request(path, options = {}) {
  const response = await fetch(`${getApiBaseUrl()}/api/client-operations${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error('[ClientOperations] El servidor rechazó la petición:', body);
    throw Object.assign(new Error(body.error || 'No se pudo completar la operación. Inténtalo de nuevo.'), { status: response.status, code: body.code || null, errors: body.errors || null });
  }
  return body;
}

export function useClientOperations({ enabled = true } = {}) {
  return useQuery({ queryKey: BOARD_KEY, queryFn: () => request(''), enabled, staleTime: 30_000 });
}

export function useClientOperation(slug) {
  return useQuery({ queryKey: clientKey(slug), queryFn: () => request(`/${encodeURIComponent(slug)}`), enabled: Boolean(slug), staleTime: 15_000 });
}

const projectsKey = (clientId, userId) => ['client-project-operations', clientId, userId];

export function useClientProjects(clientId, userId) {
  return useQuery({
    queryKey: projectsKey(clientId, userId),
    queryFn: () => request(`/${encodeURIComponent(clientId)}/projects`),
    enabled: Boolean(clientId && userId),
    staleTime: 15_000,
  });
}

export function useSaveClientProject(clientId, userId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, input }) => request(`/${encodeURIComponent(clientId)}/projects/${encodeURIComponent(projectId)}`, { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: (saved) => {
      queryClient.setQueryData(projectsKey(clientId, userId), (rows) => (rows || []).map((row) => row.id === saved.id ? saved : row));
      queryClient.invalidateQueries({ queryKey: projectsKey(clientId, userId) });
    },
  });
}

// Marcar un proyecto como entregado le avisa a Administrativa para cobrarlo (30 de noviembre de 2026).
export function useSetProjectDelivered(clientId, userId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ projectId, delivered }) => request(`/${encodeURIComponent(clientId)}/projects/${encodeURIComponent(projectId)}/delivery`, { method: 'POST', body: JSON.stringify({ delivered }) }),
    onSuccess: (saved) => {
      queryClient.setQueryData(projectsKey(clientId, userId), (rows) => (rows || []).map((row) => row.id === saved.id ? saved : row));
      queryClient.invalidateQueries({ queryKey: projectsKey(clientId, userId) });
    },
  });
}

function useRefresh() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: BOARD_KEY });
}

export function useSaveOperationProfile() {
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ clientId, input }) => request(`/${clientId}/profile`, { method: 'PUT', body: JSON.stringify(input) }),
    onSuccess: (saved) => {
      queryClient.setQueryData(clientKey(saved.slug), saved);
      refresh();
    },
  });
}

// El informe del mes: estado, enlace y nota (29 de octubre de 2026).
export function useSetMonthlyReport() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ clientId, year, month, status, link, note }) => request(`/${clientId}/reports/${year}/${month}`, { method: 'PUT', body: JSON.stringify({ status, link, note }) }),
    onSuccess: refresh,
  });
}

// Seguir trabajando sin propuesta aprobada hasta una fecha (Dirección o Administración).
export function useAuthorizeWork() {
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ clientId, until, reason }) => request(`/${clientId}/work-authorizations`, { method: 'POST', body: JSON.stringify({ until, reason }) }),
    onSuccess: (saved) => {
      if (saved?.slug) queryClient.setQueryData(clientKey(saved.slug), saved);
      refresh();
    },
  });
}

// Suspender por cartera y levantarla (Dirección o Administración). Las dos responden la operación ya actualizada.
export function useSuspendClient() {
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ clientId, authorizedBy, reason }) => request(`/${clientId}/suspension`, { method: 'POST', body: JSON.stringify({ authorizedBy, reason }) }),
    onSuccess: (saved) => {
      if (saved?.slug) queryClient.setQueryData(clientKey(saved.slug), saved);
      refresh();
    },
  });
}

export function useLiftSuspension() {
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ clientId, reason }) => request(`/${clientId}/suspension`, { method: 'DELETE', body: JSON.stringify({ reason }) }),
    onSuccess: (saved) => {
      if (saved?.slug) queryClient.setQueryData(clientKey(saved.slug), saved);
      refresh();
    },
  });
}

// Reabrir un cierre confirmado y leer ahora la hoja de MIO; las dos responden la operación ya actualizada.
function useOperationAction(path, method) {
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (args) => request(path(args), { method }),
    onSuccess: (saved) => {
      if (saved?.slug) queryClient.setQueryData(clientKey(saved.slug), saved);
      refresh();
    },
  });
}
export const useReopenMonthlyClose = () => useOperationAction(({ clientId, year, month }) => `/${clientId}/closes/${year}/${month}`, 'DELETE');
export const useRefreshExternalPlan = () => useOperationAction(({ clientId }) => `/${clientId}/external-plan/refresh`, 'POST');

// El project manager confirma el cierre del mes; responde la operación ya actualizada.
export function useConfirmMonthlyClose() {
  const refresh = useRefresh();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ clientId, year, month, note }) => request(`/${clientId}/closes/${year}/${month}`, { method: 'POST', body: JSON.stringify({ note }) }),
    onSuccess: (saved) => {
      if (saved?.slug) queryClient.setQueryData(clientKey(saved.slug), saved);
      refresh();
      // El aviso del cierre se va al confirmarlo: la banda lo vuelve a leer ya, sin esperar su consulta de cada minuto.
      queryClient.invalidateQueries({ queryKey: ['important-notice'] });
    },
  });
}

export function useAddObservation() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ clientId, text }) => request(`/${clientId}/observations`, { method: 'POST', body: JSON.stringify({ text }) }),
    onSuccess: refresh,
  });
}

export function useDeleteObservation() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ clientId, observationId }) => request(`/${clientId}/observations/${observationId}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });
}

export function useSetTeamHighlight() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ memberId, text }) => request(`/team/${memberId}/highlight`, { method: 'PUT', body: JSON.stringify({ text }) }),
    onSuccess: refresh,
  });
}

export function useUndoPiecePublished() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ clientId, itemId }) => request(`/${clientId}/pieces/${itemId}/published`, { method: 'DELETE' }),
    onSuccess: refresh,
  });
}

export function useMarkPiecePublished() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ clientId, itemId }) => request(`/${clientId}/pieces/${itemId}/published`, { method: 'POST' }),
    onSuccess: refresh,
  });
}
