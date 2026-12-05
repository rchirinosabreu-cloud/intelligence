import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';

// Proyectos Especiales: lecturas y escrituras contra `/api/special-projects`. Lo que cambia en pantalla espera la
// respuesta del servidor; cada escritura devuelve el proyecto completo y con eso se actualiza la ficha.

const KEY = ['special-projects'];

async function request(path, options = {}) {
  const response = await fetch(`${getApiBaseUrl()}/api/special-projects${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error('[Proyectos Especiales] El servidor rechazó la petición:', body);
    throw Object.assign(new Error(body.error || 'No se pudo completar la operación. Inténtalo de nuevo.'), { status: response.status });
  }
  return body;
}
const send = (method, path, body) => request(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const at = (id) => `/${encodeURIComponent(id)}`;

export function useSpecialProjects({ includeFinished = false } = {}) {
  return useQuery({ queryKey: [...KEY, 'list', includeFinished], queryFn: () => request(includeFinished ? '?terminados=1' : ''), staleTime: 15_000 });
}

export function useSpecialProject(id) {
  return useQuery({ queryKey: [...KEY, 'detail', id], queryFn: () => request(at(id)), enabled: Boolean(id), staleTime: 10_000, retry: false });
}

export function useSpecialProjectOptions({ enabled = true } = {}) {
  return useQuery({ queryKey: [...KEY, 'options'], queryFn: () => request('/options'), enabled, staleTime: 60_000 });
}

export function useSpecialProjectTaskSearch(id, words) {
  const query = words.trim();
  return useQuery({
    queryKey: [...KEY, 'task-search', id, query], queryFn: () => request(`${at(id)}/task-search?q=${encodeURIComponent(query)}`),
    enabled: Boolean(id) && query.length >= 2, staleTime: 5_000,
  });
}

/** Una escritura que devuelve `{ project }`: deja la ficha al día y marca el tablero para volver a leerse. */
function useProjectMutation(mutationFn) {
  const client = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (data) => {
      if (data?.project) client.setQueryData([...KEY, 'detail', data.project.id], data);
      client.invalidateQueries({ queryKey: [...KEY, 'list'] });
      client.invalidateQueries({ queryKey: [...KEY, 'task-search'] });
    },
  });
}

export const useSaveSpecialProject = () => useProjectMutation(({ id, data }) => (id ? send('PUT', at(id), data) : send('POST', '', data)));
export const useSaveMilestone = () => useProjectMutation(({ projectId, milestoneId, data }) => (milestoneId
  ? send('PUT', `${at(projectId)}/milestones/${encodeURIComponent(milestoneId)}`, data)
  : send('POST', `${at(projectId)}/milestones`, data)));
export const useSetMilestoneDone = () => useProjectMutation(({ projectId, milestoneId, done }) => send('POST', `${at(projectId)}/milestones/${encodeURIComponent(milestoneId)}/done`, { done }));
export const useDeleteMilestone = () => useProjectMutation(({ projectId, milestoneId }) => send('DELETE', `${at(projectId)}/milestones/${encodeURIComponent(milestoneId)}`));
export const useAddBlocker = () => useProjectMutation(({ projectId, data }) => send('POST', `${at(projectId)}/blockers`, data));
export const useSetBlockerResolved = () => useProjectMutation(({ projectId, blockerId, resolved }) => send('POST', `${at(projectId)}/blockers/${encodeURIComponent(blockerId)}/resolved`, { resolved }));
export const useDeleteBlocker = () => useProjectMutation(({ projectId, blockerId }) => send('DELETE', `${at(projectId)}/blockers/${encodeURIComponent(blockerId)}`));
export const useLinkTask = () => useProjectMutation(({ projectId, taskId }) => send('POST', `${at(projectId)}/tasks`, { taskId }));
export const useUnlinkTask = () => useProjectMutation(({ projectId, taskId }) => send('DELETE', `${at(projectId)}/tasks/${encodeURIComponent(taskId)}`));

export function useDeleteSpecialProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id) => send('DELETE', at(id)),
    onSuccess: (_data, id) => {
      client.removeQueries({ queryKey: [...KEY, 'detail', id] });
      client.invalidateQueries({ queryKey: [...KEY, 'list'] });
    },
  });
}
