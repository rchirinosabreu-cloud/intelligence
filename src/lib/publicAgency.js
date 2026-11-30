import { LEGAL_ENTITY } from '../components/public/legalEntity.js';
import { MODULE_KEYS, PLATFORM_MODULES, hasModuleAccess } from './platformModules.js';
import { hasFullAgencyCatalog, installationHasModule } from './agencyModules.js';
import { readAgencyBranding } from './agencyBranding.js';
import { CRM_TIMEZONE } from './crmRules.js';

export function readPublicAgency(value) {
  const { name, timeZone, modules } = value || {};
  if (typeof name !== 'string' || !name.trim() || typeof timeZone !== 'string' || !timeZone.trim()
    || (modules !== null && !(Array.isArray(modules) && modules.every(key => MODULE_KEYS.includes(key))))) {
    throw new Error('No se pudo leer la configuración de la agencia.');
  }
  new Intl.DateTimeFormat('es', { timeZone });
  const branding = readAgencyBranding(value.branding);
  return {
    ...(branding && { branding }),
    name: name.trim(), timeZone, modules,
    originalBrand: !LEGAL_ENTITY.agencyInstallation && name.trim() === LEGAL_ENTITY.shortName,
    partial: !hasFullAgencyCatalog(modules)
  };
}

export const defaultAgency = readPublicAgency({ name: LEGAL_ENTITY.shortName, timeZone: CRM_TIMEZONE, modules: null });

export function availableAgencyModules(agency, user) {
  return PLATFORM_MODULES.filter(({ key }) => installationHasModule(agency.modules, key) && hasModuleAccess(user, key));
}
