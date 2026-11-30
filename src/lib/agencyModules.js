import { EXTRA_PERMISSIONS, MODULE_KEYS, PLATFORM_MODULES } from './platformModules.js';

const moduleFor = new Map(PLATFORM_MODULES.flatMap(({ key, aliases = [] }) =>
  [key, ...aliases].map(name => [name, key])));
for (const extra of EXTRA_PERMISSIONS) {
  if (extra.requiresModule) moduleFor.set(extra.key, extra.requiresModule);
}

export function parseAgencyModules(value) {
  if (value == null) return null;
  if (value.trim() === '') return [];
  const keys = value.split(',').map(part => part.trim().toLowerCase());
  if (keys.some(key => !MODULE_KEYS.includes(key))) {
    throw new Error(`AGENCY_MODULES admite claves separadas por coma: ${MODULE_KEYS.join(', ')}.`);
  }
  return [...new Set(keys)];
}

export function hasFullAgencyCatalog(modules) {
  return modules == null || MODULE_KEYS.every(key => modules.includes(key));
}

export function installationHasModule(modules, name) {
  if (hasFullAgencyCatalog(modules)) return true;
  const key = String(name).toLowerCase();
  if (key === 'dashboard') return true;
  return modules.includes(moduleFor.get(key));
}
