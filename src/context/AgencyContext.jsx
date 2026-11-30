import React, { createContext, useContext, useEffect, useState } from 'react';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import { defaultAgency, readPublicAgency } from '@/lib/publicAgency';
import { setBrowserAgencyTimeZone } from '@/lib/agencyTime';
import { registerAgencyServiceWorker } from '@/pwa/registerServiceWorker';
import { LEGAL_ENTITY } from '@/components/public/legalEntity';

const AgencyContext = createContext(defaultAgency);
export const useAgency = () => useContext(AgencyContext);

function AgencyIdentity({ agency, children }) {
  useEffect(() => {
    document.title = agency.originalBrand ? LEGAL_ENTITY.platform : agency.name;
    document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', agency.name);
    const legacyPwa = agency.originalBrand && !agency.partial;
    registerAgencyServiceWorker(legacyPwa ? null : agency.name);
    for (const element of document.querySelectorAll('link[data-agency-href]')) {
      if (legacyPwa) element.href = element.dataset.agencyHref;
      else element.removeAttribute('href');
    }
  }, [agency]);
  return <AgencyContext.Provider value={agency}>{children}</AgencyContext.Provider>;
}

export function AgencyProvider({ children }) {
  const [agency, setAgency] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // La instalación pertenece al origen. Cerrar sesión vacía la caché de datos de la
  // persona y debe dejar disponibles su identidad visual y el formulario de acceso.
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`${getApiBaseUrl()}/api/agency-config`, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error('No se pudo cargar la agencia.');
        const config = readPublicAgency(await response.json());
        if (controller.signal.aborted) return;
        setBrowserAgencyTimeZone(config.timeZone);
        setAgency(config);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    load();
    return () => controller.abort();
  }, [attempt]);

  if (!agency) {
    return <main className="grid min-h-screen place-content-center gap-4 px-6 text-center">
      <p role={failed ? 'alert' : 'status'}>{failed ? 'No se pudo cargar la configuración de la agencia.' : 'Cargando…'}</p>
      {failed && <button type="button" className="min-h-11 rounded-lg border px-4" onClick={() => {
        setFailed(false);
        setAttempt(previous => previous + 1);
      }}>Volver a intentar</button>}
    </main>;
  }
  return <AgencyIdentity agency={agency}>{children}</AgencyIdentity>;
}
