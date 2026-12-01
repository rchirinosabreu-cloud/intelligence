import { hasFullAgencyCatalog, installationHasModule, parseAgencyModules } from '../lib/agencyModules.js';
import { demoDatabaseProblem } from '../lib/demoMode.js';
import { MODULE_KEYS } from '../lib/platformModules.js';

export const FARO_DEMO_NAME = 'Agencia Faro';

export function isFaroDemoProfile(env) {
  return env.AGENCY_DEMO_PROFILE === 'faro' && env.AGENCY_NAME?.trim() === FARO_DEMO_NAME && !demoDatabaseProblem(env);
}

export function configuredAgencyModules(env = globalThis.process?.env ?? {}) {
  if (env.AGENCY_DEMO_PROFILE === undefined) return parseAgencyModules(env.AGENCY_MODULES);
  if (!isFaroDemoProfile(env)) {
    throw new Error('AGENCY_DEMO_PROFILE=faro requiere Agencia Faro, DEMO_MODE=true y una base PostgreSQL de demo.');
  }
  return [...MODULE_KEYS];
}

export function agencyModuleDenied(res, module) {
  return res.status(403).json({
    code: 'AGENCY_MODULE_DISABLED',
    error: 'Esta función está fuera de los módulos habilitados para la agencia.',
    ...(module && { module })
  });
}

export const requireAgencyModule = module => {
  const guard = (_req, res, next) =>
    installationHasModule(configuredAgencyModules(), module) ? next() : agencyModuleDenied(res, module);
  guard.agencyModule = module;
  return guard;
};

export const requireFullAgencyCatalog = (_req, res, next) =>
  hasFullAgencyCatalog(configuredAgencyModules()) ? next() : agencyModuleDenied(res);
