import { hasFullAgencyCatalog, installationHasModule } from './agencyModules.js';
import { hasModuleAccess } from './platformModules.js';

export function dashboardAccess(modules, user) {
  const allowed = key => installationHasModule(modules, key) && hasModuleAccess(user, key);
  return {
    full: hasFullAgencyCatalog(modules),
    tasks: allowed('gestion'),
    activity: allowed('actividad'),
    clients: allowed('clientes'),
    team: allowed('equipo'),
    plans: allowed('parrillas')
  };
}
