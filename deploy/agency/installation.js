// This version of the installation profile is the only one in the agency image.
const env = globalThis.process?.env || {};
export const LEGAL_ENTITY = {
  agencyInstallation: true,
  name: env.AGENCY_NAME || 'Agencia', shortName: env.AGENCY_NAME || 'Agencia',
  nit: '', address: '', phone: '', phoneHref: '', email: '',
  platform: env.AGENCY_NAME || 'Plataforma', platformUrl: env.APP_URL || globalThis.location?.origin || ''
};
export const QUOTATION_EMISORES = {
  BRAIN_STUDIO: { razonSocial: '', nit: '', email: '', whatsapp: '' },
  FRANCISCO_VILLA: { nombre: '', identificacion: '', email: '', whatsapp: '' }
};
export const ORIGINAL_ISSUER = { city: '', name: '', documentLabel: '', role: '', signatureLine: '', email: '', bankLine: '' };
export const COORDINATOR_EMAIL = '';
export const SHARED_MAILBOXES = [];
export const RESEARCH_WORKSPACE = 'research:agency';

export const DEFAULT_TIME_ZONE = 'UTC';

export const ORIGINAL_CLIENT_OPERATORS = null;
