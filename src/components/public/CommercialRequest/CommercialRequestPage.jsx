import React, { useEffect, useState } from 'react';
import { useAgency } from '@/context/AgencyContext';
import { AgencyLogo } from '@/components/agency/AgencyBrand';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import CommercialRequestForm from './CommercialRequestForm';

/**
 * Public page (no login): the commercial request form on the brand ambient.
 * Submits to POST /api/public/commercial-request, which creates the CRM opportunity.
 */
export default function CommercialRequestPage() {
  const agency = useAgency();
  const [config, setConfig] = useState(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`${getApiBaseUrl()}/api/public/commercial-request/config`, { cache: 'no-store', signal: controller.signal })
      .then(response => response.ok ? response.json() : { available: false })
      .then(settings => { if (!controller.signal.aborted) setConfig(settings); })
      .catch(() => { if (!controller.signal.aborted) setConfig({ available: false }); });
    return () => controller.abort();
  }, [revision]);
  const refresh = () => { setConfig(null); setRevision(value => value + 1); };
  const original = agency.originalBrand && config?.available && config.policy === null;
  const submit = async answers => {
    const params = new URLSearchParams(window.location.search);
    const meta = {
      referrer: document.referrer || null,
      campaign: params.get('utm_campaign') || params.get('c') || null,
      source: params.get('utm_source') || null,
      locale: navigator.language || null
    };
    const response = await fetch(`${getApiBaseUrl()}/api/public/commercial-request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers, meta, ...(config.policy && { policyVersion: config.policy.version }) })
    });
    const data = await response.json().catch(() => ({}));
    if (response.status === 409 || response.status === 503) refresh();
    if (!response.ok) throw new Error(data.error || 'No pudimos enviar tu solicitud. Inténtalo de nuevo en un momento.');
    return data;
  };

  return (
    <div className="brain-ambient min-h-screen bg-zinc-50 text-foreground dark:bg-zinc-950">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <a href={original ? "https://brainstudioagencia.com" : "/"} target={original ? "_blank" : undefined} rel="noopener noreferrer" className="flex items-center gap-2">
          <AgencyLogo agency={agency} className="h-8 w-auto max-w-20 object-contain"
            fallback={original && <img src="/brainstudio-logo.png" alt="" className="h-8 w-8 object-contain" />} />
          <span className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100">{agency.name}</span>
        </a>
        <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Solicitud comercial</span>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 sm:px-6">
        {config?.available ? <>
          <CommercialRequestForm key={JSON.stringify(config.policy)} onSubmit={submit} policy={config.policy} agencyName={agency.name} />
          {!config.policy?.demo && <p className="mx-auto mt-6 max-w-3xl text-center text-xs leading-5 text-zinc-500 dark:text-zinc-400">
            Usaremos estos datos únicamente para preparar tu propuesta y contactarte. {config.policy?.controller || 'Brain Studio Agencia Creativa S.A.S.'}
          </p>}
        </> : <section className="mx-auto max-w-3xl space-y-4" aria-live="polite">
          <h1 className="text-2xl font-semibold">{config ? 'Solicitud comercial no disponible' : 'Cargando la solicitud…'}</h1>
          {config && <button type="button" className="min-h-11 underline" onClick={refresh}>Volver a comprobar</button>}
        </section>}
      </main>
    </div>
  );
}
