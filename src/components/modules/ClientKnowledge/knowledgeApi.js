import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';

// Conocimiento del cliente: lecturas y escrituras contra `/api/client-knowledge`.

const KEY = ['client-knowledge'];

async function request(path, options = {}) {
    const response = await fetch(`${getApiBaseUrl()}/api/client-knowledge${path}`, {
        ...options,
        headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
        console.error('[Conocimiento] El servidor rechazó la petición:', response.status, body);
        throw Object.assign(new Error(body.error || 'No se pudo completar la operación. Inténtalo de nuevo.'), { status: response.status, body });
    }
    return body;
}

const id = (value) => encodeURIComponent(value);

export function useClientKnowledge(clientId) {
    return useQuery({ queryKey: [...KEY, clientId], queryFn: () => request(`/${id(clientId)}`), enabled: Boolean(clientId), staleTime: 15_000 });
}

function useKnowledgeMutation(mutationFn) {
    const queryClient = useQueryClient();
    return useMutation({ mutationFn, onSuccess: (data) => { if (data?.client?.id) queryClient.setQueryData([...KEY, data.client.id], data); } });
}

export const useSaveKnowledge = () => useKnowledgeMutation(({ clientId, input }) =>
    request(`/${id(clientId)}`, { method: 'PUT', body: JSON.stringify(input) }));

export const useApproveSection = () => useKnowledgeMutation(({ clientId, key }) =>
    request(`/${id(clientId)}/sections/${id(key)}/approve`, { method: 'POST' }));

export const useSaveProduct = () => useKnowledgeMutation(({ clientId, productId, input }) =>
    request(productId ? `/${id(clientId)}/products/${id(productId)}` : `/${id(clientId)}/products`, { method: productId ? 'PUT' : 'POST', body: JSON.stringify(input) }));

export const useRemoveProduct = () => useKnowledgeMutation(({ clientId, productId }) =>
    request(`/${id(clientId)}/products/${id(productId)}`, { method: 'DELETE' }));

export const useDraftKnowledge = () => useKnowledgeMutation(({ clientId }) =>
    request(`/${id(clientId)}/draft`, { method: 'POST' }));
