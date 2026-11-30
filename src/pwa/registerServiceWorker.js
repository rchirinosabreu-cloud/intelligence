export const registerAgencyServiceWorker = (agencyName = null) => {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;

  const register = async () => {
    try {
      const params = new URLSearchParams({ v: __BUILD_SHA__ });
      if (agencyName) params.set('agency', agencyName);
      const registration = await navigator.serviceWorker.register(`/sw.js?${params}`, {
        scope: '/',
        updateViaCache: 'none'
      });

      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            window.dispatchEvent(new CustomEvent('brainstudio-update-ready'));
          }
        });
      });
    } catch (error) {
      console.error('[PWA] Service worker registration failed:', error);
    }
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
};
