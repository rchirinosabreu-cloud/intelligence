import { LEGAL_ENTITY } from '../components/public/legalEntity.js';
import { CRM_TIMEZONE } from '../lib/crmRules.js';
import { configuredAgencyModules } from './agencyModules.js';

export const isAgencyInstallation = (env = process.env) =>
  ['AGENCY_NAME', 'AGENCY_TIMEZONE', 'AGENCY_MODULES'].some(key => env[key] !== undefined);

export function publicAgencyConfig(env = process.env) {
  const name = (env.AGENCY_NAME ?? LEGAL_ENTITY.shortName).trim();
  if (!name || name.length > 100 || [...name].some(char => char < ' ' || char.charCodeAt(0) === 127)) throw new Error('AGENCY_NAME debe contener un nombre visible de hasta 100 caracteres.');
  const timeZone = env.AGENCY_TIMEZONE ?? CRM_TIMEZONE;
  try {
    new Intl.DateTimeFormat('es', { timeZone });
  } catch {
    throw new Error('AGENCY_TIMEZONE debe identificar una zona horaria IANA válida.');
  }
  return { name, timeZone, modules: configuredAgencyModules(env) };
}
