import { agencyModuleDenied, configuredAgencyModules, requireAgencyModule, requireFullAgencyCatalog } from '../config/agencyModules.js';
import { hasFullAgencyCatalog } from '../lib/agencyModules.js';
import { hasModuleAccess } from '../lib/platformModules.js';

// Some entry points serve public links, provider callbacks or role-only operations. Register
// their installation gate before the endpoint; its original user/token/signature checks still run.
export function registerAgencyRoutes(router) {
  router.use('/public/parrilla', requireAgencyModule('parrillas'));
  router.use('/public/commercial-request', requireAgencyModule('crm'));
  router.use(['/quotations', '/services', '/services-catalog'], requireAgencyModule('cotizaciones'));
  router.use('/minutes/fireflies/webhook', requireAgencyModule('minutas'));
  router.use('/activity/google-calendar/webhook', requireAgencyModule('actividad'));

  router.use(['/financials', '/client-profitability'], requireAgencyModule('financiero'));
  router.use(['/metrics/quality-streak', '/manager/task-analytics', '/manager/rhythm'], requireAgencyModule('gestion'));
  router.use('/manager/meeting-tasks', requireAgencyModule('minutas'));
  router.use('/manager/meeting-tasks', requireAgencyModule('gestion'));

  // These handlers combine data or execute actions across modules. Personal dashboards
  // have a dedicated query for partial installations, restricted before querying the data.
  router.use([
    '/dashboard/announcements', '/global-announcements', '/announcement-files',
    '/dashboard/operational-health', '/dashboard/operational-trace',
    '/bria', '/whatsapp', '/league', '/recognitions', '/important-notices', '/notifications', '/push',
    '/manager/bria-memory', '/manager/observer-signals', '/manager/decisions', '/manager/rhythm/reading',
    '/ai-governance', '/service-health', '/platform-health', '/vault', '/openai',
    '/client-profitability', '/client-operations'
  ], requireFullAgencyCatalog);
}

// These older directory handlers also serve users who only need a name for a selector.
function requireDirectoryPermission(module) {
  const guard = (req, res, next) => {
    if (!hasFullAgencyCatalog(configuredAgencyModules()) && !hasModuleAccess(req.user, module)) {
      return res.status(403).json({ error: 'Tu cuenta no tiene acceso a este módulo.' });
    }
    return next();
  };
  guard.directoryPermission = module;
  return [requireAgencyModule(module), guard];
}

// The other modules need names to select clients and assignees even when the
// agency hasn't purchased the full client directory or staff administration.
export function registerAgencyDirectories(router, db) {
  for (const [module, paths] of [['clientes', ['/clients', '/db/clients']], ['equipo', ['/team']]]) {
    router.use(paths, async (req, res, next) => {
      if (!['GET', 'HEAD'].includes(req.method) || req.path !== '/') return next();
      const modules = configuredAgencyModules();
      if (hasFullAgencyCatalog(modules) || (modules.includes(module) && hasModuleAccess(req.user, module))) return next();
      if (!modules.some(key => hasModuleAccess(req.user, key))) return agencyModuleDenied(res, module);
      try {
        if (module === 'equipo') {
          return res.json(await db.teamMember.findMany({
            where: { isActive: true },
            select: { id: true, name: true, userId: true, avatarUrl: true },
            orderBy: { name: 'asc' }
          }));
        }
        const where = req.query.isArchived === 'all' ? {} : { isArchived: req.query.isArchived === 'true' };
        if (req.query.responsibleId) where.responsibleId = req.query.responsibleId;
        return res.json(await db.client.findMany({
          where, select: { id: true, slug: true, name: true, isArchived: true }, orderBy: { name: 'asc' }
        }));
      } catch (error) {
        return next(error);
      }
    });
    router.use(paths, ...requireDirectoryPermission(module));
  }
  router.use(['/db/links', '/dashboard/clients'], ...requireDirectoryPermission('clientes'));
  router.use('/dashboard/clients', ...requireDirectoryPermission('equipo'));
  router.use('/talent-radar', ...requireDirectoryPermission('radar'));
  router.use('/user/profile/:userId', ...requireDirectoryPermission('equipo'));
}
