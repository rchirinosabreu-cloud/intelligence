import React, { useState } from 'react';
import { getApiBaseUrl } from '@/lib/apiBaseUrl';
import './agencyBrand.css';

export { agencyBrandAttributes } from '@/lib/agencyBranding';

/** The server provides a fixed asset path. A failed request leaves the agency name or the supplied mark in place. */
export function AgencyLogo({ agency, alt = '', className, fallback = null }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const path = agency.branding?.logoUrl;
  const url = path && `${getApiBaseUrl()}${path}`;
  if (!url || url === failedUrl) return fallback;
  return <img src={url} alt={alt} className={className} onError={() => setFailedUrl(url)} />;
}

/** Password and MFA setup share the same identity before the signed-in navigation is visible. */
export function FirstAccessBrand({ agency, logoClassName }) {
  if (agency.branding) return <div className="mb-7 space-y-2">
    <AgencyLogo agency={agency} className="h-14 w-auto max-w-full object-contain object-left" />
    <p className="break-words text-sm font-semibold [overflow-wrap:anywhere]">{agency.name}</p>
  </div>;
  return agency.originalBrand && <img src="/brainstudio-logo.png" alt={agency.name} className={logoClassName} />;
}
