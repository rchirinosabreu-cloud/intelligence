import { hasFullAgencyCatalog, installationHasModule, parseAgencyModules } from '../lib/agencyModules.js';

export const configuredAgencyModules = (env = globalThis.process?.env ?? {}) =>
  parseAgencyModules(env.AGENCY_MODULES);

export function agencyModuleDenied(res, module) {
  return res.status(403).json({
    code: 'AGENCY_MODULE_DISABLED',
    error: 'Esta función está fuera de los módulos habilitados para la agencia.',
    ...(module && { module })
  });
}

export const requireAgencyModule = module => (_req, res, next) =>
  installationHasModule(configuredAgencyModules(), module) ? next() : agencyModuleDenied(res, module);

export const requireFullAgencyCatalog = (_req, res, next) =>
  hasFullAgencyCatalog(configuredAgencyModules()) ? next() : agencyModuleDenied(res);
