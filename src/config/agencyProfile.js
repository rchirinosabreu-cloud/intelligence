import { LEGAL_ENTITY } from '../components/public/legalEntity.js';
import { DEFAULT_TIME_ZONE } from '../../config/installation.js';
import { configuredAgencyModules } from './agencyModules.js';

export const isAgencyInstallation = (env = process.env) =>
  ['AGENCY_NAME', 'AGENCY_TIMEZONE', 'AGENCY_MODULES'].some(key => env[key] !== undefined);

export function agencyAccentColor(value) {
  if (typeof value !== 'string' || value.length !== 7 || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('AGENCY_ACCENT_COLOR debe ser un color hexadecimal como #316B5D.');
  return value.toUpperCase();
}

export function publicAgencyConfig(env = process.env) {
  const modules = configuredAgencyModules(env);
  if (env.AGENCY_DISTRIBUTION === 'true') {
    for (const key of ['AGENCY_NAME', 'AGENCY_TIMEZONE']) {
      if (env[key] === undefined) throw new Error(`Falta ${key} en la configuración de esta agencia.`);
    }
    if (modules === null) throw new Error('Falta AGENCY_MODULES en la configuración de esta agencia.');
  }
  const name = (env.AGENCY_NAME ?? LEGAL_ENTITY.shortName).trim();
  if (!name || name.length > 100 || [...name].some(char => char < ' ' || char.charCodeAt(0) === 127)) throw new Error('AGENCY_NAME debe contener un nombre visible de hasta 100 caracteres.');
  const timeZone = env.AGENCY_TIMEZONE ?? DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat('es', { timeZone });
  } catch {
    throw new Error('AGENCY_TIMEZONE debe identificar una zona horaria IANA válida.');
  }
  const profile = { name, timeZone, modules };
  if (env.AGENCY_LOGO_ENABLED !== undefined && !['true', 'false'].includes(env.AGENCY_LOGO_ENABLED)) {
    throw new Error('AGENCY_LOGO_ENABLED debe ser true o false.');
  }
  if (env.AGENCY_ACCENT_COLOR !== undefined || env.AGENCY_LOGO_ENABLED === 'true') {
    profile.branding = {};
    if (env.AGENCY_ACCENT_COLOR !== undefined) profile.branding.accentColor = agencyAccentColor(env.AGENCY_ACCENT_COLOR);
    if (env.AGENCY_LOGO_ENABLED === 'true') profile.branding.logoUrl = '/api/agency-logo';
  }
  return profile;
}
