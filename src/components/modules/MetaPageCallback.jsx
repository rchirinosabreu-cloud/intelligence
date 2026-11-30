import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { FacebookLogo } from '@/components/ui/SocialBrandLogos';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { filterSocialPages } from '@/lib/socialPublishing';

const post = (route, body) => axios.post(`${getApiBaseUrl()}/api/social/meta/${route}`, body, {
  headers: { Authorization: `Bearer ${localStorage.getItem('authToken')}` }
});

export default function MetaPageCallback() {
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
      setError('Meta no completó la autorización. Puedes volver a la ficha y conectarla de nuevo.');
      return;
    }
    // A Meta code is single-use even when React replays effects in development.
    if (exchange.current?.code !== code) exchange.current = { code, request: post('exchange', { code, state }) };
    exchange.current.request.then(({ data }) => {
      if (mounted) setConnection(data);
    }).catch(err => { if (mounted) setError(err.response?.data?.error || 'No se pudo completar la autorización.'); });
    return () => { mounted = false; };
  }, [params]);

  const visible = filterSocialPages(connection?.pages || [], search);
  const selected = visible.find(page => page.pageId === chosen);
  const back = () => navigate(connection?.clientId ? `/cliente/${connection.clientId}` : '/clientes', { replace: true });
  const link = async () => {
    if (!selected || saving) return;
    setSaving(true);
    try {
      await post('link', { pending: connection.pending, pageId: selected.pageId });
      await queryClient.invalidateQueries({ queryKey: ['social-accounts', connection.clientId] });
      toast.success(selected.instagram ? 'Facebook e Instagram conectados' : 'Facebook conectado');
      back();
    } catch (err) { toast.error(err.response?.data?.error || 'No se pudo conectar la página.'); }
    finally { setSaving(false); }
  };

  return (
    <main className="mx-auto w-full max-w-lg space-y-4 px-4 py-8">
      <h1 className="flex items-center gap-2 text-xl font-bold"><FacebookLogo className="h-6 w-6" />{connection ? `Redes de ${connection.clientName}` : 'Conectar Meta'}</h1>
      {error ? <p role="alert" className="text-destructive">{error}</p> : !connection ? <p role="status">Consultando tus páginas en Meta…</p>
        : !connection.pages.length ? <p>Meta no entregó ninguna página disponible. Revisa el acceso a la página en tu negocio de Meta.</p> : (
          <>
            <p>Elige la página de Facebook. Si tiene un Instagram profesional vinculado, se conectará también.</p>
            <input type="search" aria-label="Buscar página" placeholder="Buscar página o Instagram" value={search} onChange={e => setSearch(e.target.value)} className="w-full rounded-lg border bg-transparent px-3 py-2" />
            <fieldset className="max-h-[45vh] space-y-2 overflow-y-auto">
              <legend className="sr-only">Páginas disponibles</legend>
              {visible.map(page => <label key={page.pageId} className="flex min-w-0 items-center gap-3 rounded-xl border p-3">
                <input type="radio" name="meta-page" value={page.pageId} checked={chosen === page.pageId} onChange={() => setChosen(page.pageId)} />
                <span className="break-words">{page.pageName}{page.instagram && <small className="block">Instagram · {page.instagram.username || page.instagram.id}</small>}</span>
              </label>)}
              {!visible.length && <p>No hay páginas con ese nombre.</p>}
            </fieldset>
          </>
        )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={back} disabled={saving}>Volver</Button>
        {connection?.pages.length > 0 && <Button onClick={link} disabled={!selected || saving}>{saving ? 'Conectando…' : 'Conectar página'}</Button>}
      </div>
    </main>
  );
}
