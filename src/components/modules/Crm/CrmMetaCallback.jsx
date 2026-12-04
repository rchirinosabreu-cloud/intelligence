import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { FacebookLogo } from '@/components/ui/SocialBrandLogos';
import { filterSocialPages } from '@/lib/socialPublishing';
import { crmRequest, crmKeys } from './crmApi';

// El regreso de Facebook al conectar la página del CRM (4 de diciembre de 2026): se canjea la autorización, se elige la
// página (si hay una sola, igual se confirma) y se vuelve al CRM con la ventana de canales abierta.
export default function CrmMetaCallback() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const exchange = useRef(null);
  const [connection, setConnection] = useState(null);
  const [error, setError] = useState('');
  const [chosen, setChosen] = useState('');
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let mounted = true;
    const code = params.get('code');
    const state = params.get('state');
    if (!code || !state || params.has('error')) {
      setError('Facebook no completó la autorización. Vuelve al CRM y conecta la página de nuevo.');
      return undefined;
    }
    // El código de Meta sirve una sola vez, aunque React repita el efecto en desarrollo.
    if (exchange.current?.code !== code) exchange.current = { code, request: crmRequest('/meta-channel/exchange', { method: 'POST', body: { code, state } }) };
    exchange.current.request
      .then(data => { if (mounted) { setConnection(data); if (data.pages?.length === 1) setChosen(data.pages[0].pageId); } })
      .catch(failure => { if (mounted) setError(failure.message); });
    return () => { mounted = false; };
  }, [params]);

  const visible = filterSocialPages(connection?.pages || [], search);
  const selected = (connection?.pages || []).find(page => page.pageId === chosen);
  const back = () => navigate('/crm?canales=1', { replace: true });
  const link = async () => {
    if (!selected || saving) return;
    setSaving(true);
    try {
      await crmRequest('/meta-channel/link', { method: 'POST', body: { pending: connection.pending, pageId: selected.pageId } });
      await queryClient.invalidateQueries({ queryKey: crmKeys.metaChannel });
      toast.success(selected.instagram ? 'Facebook e Instagram conectados al CRM' : 'Página de Facebook conectada al CRM');
      back();
    } catch (failure) { toast.error(failure.message); }
    finally { setSaving(false); }
  };

  return (
    <main className="mx-auto w-full max-w-lg space-y-4 px-4 py-8" data-crm-meta-callback>
      <h1 className="flex items-center gap-2 text-xl font-bold text-zinc-950 dark:text-zinc-50"><FacebookLogo className="h-6 w-6" /> Conectar el CRM con Facebook</h1>
      {error ? <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
        : !connection ? <p role="status" className="text-sm text-zinc-500">Consultando tus páginas en Meta…</p>
          : !connection.pages.length ? <p className="text-sm">Meta no entregó ninguna página. Revisa que tengas acceso a la página en el portafolio de Meta y vuelve a conectar.</p> : (
            <>
              <p className="text-sm text-zinc-700 dark:text-zinc-300">Elige la página de la agencia. Sus mensajes de Messenger, los de su Instagram profesional y los formularios de sus anuncios entrarán al CRM.</p>
              {connection.pages.length > 6 && <input type="search" aria-label="Buscar página" placeholder="Buscar página o Instagram" value={search} onChange={e => setSearch(e.target.value)} className="w-full rounded-xl border border-zinc-200 bg-transparent px-3 py-2 text-base sm:text-sm dark:border-zinc-800" />}
              <fieldset className="max-h-[50vh] space-y-2 overflow-y-auto">
                <legend className="sr-only">Páginas disponibles</legend>
                {visible.map(page => (
                  <label key={page.pageId} className="flex min-w-0 cursor-pointer items-center gap-3 rounded-xl border border-zinc-200 p-3 dark:border-zinc-800">
                    <input type="radio" name="crm-meta-page" value={page.pageId} checked={chosen === page.pageId} onChange={() => setChosen(page.pageId)} />
                    <span className="min-w-0 break-words text-sm">{page.pageName}{page.instagram && <small className="block text-zinc-500">Instagram · @{page.instagram.username || page.instagram.id}</small>}</span>
                  </label>
                ))}
                {!visible.length && <p className="text-sm">No hay páginas con ese nombre.</p>}
              </fieldset>
            </>
          )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" onClick={back} disabled={saving}>Volver al CRM</Button>
        {connection?.pages?.length > 0 && <Button onClick={link} disabled={!selected || saving}>{saving ? 'Conectando…' : 'Conectar página'}</Button>}
      </div>
    </main>
  );
}
