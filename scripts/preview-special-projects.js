import path from 'node:path';
import { pathToFileURL } from 'node:url';
import express from 'express';
import { createServer } from 'vite';
import { dashboardDemoTeam, dashboardDemoUser } from '../tests/fixtures/dashboardPreviewData.js';
import { createSpecialProjectsDb } from '../tests/fixtures/specialProjectsMemoryDb.js';
import { PREVIEW_TODAY, previewSeed } from '../tests/fixtures/specialProjectsPreviewData.js';
import { createSpecialProjectRouter } from '../src/routes/api/specialProjects.js';
import { specialProjectService } from '../src/services/specialProjectService.js';

// Muestra local de Proyectos Especiales (4 de diciembre de 2026): la plataforma real con el servicio y las rutas de
// verdad sobre una base en memoria. Sin .env, sin base de datos y sin contacto con producción.
//   node scripts/preview-special-projects.js [--port=3852] [--hoy=AAAA-MM-DD] [--vacio]
// `POST /api/__preview/rol?rol=EDITOR&usuario=u-melissa` cambia quién mira, para ver la pantalla de quien lleva un proyecto.

export async function createSpecialProjectsPreview({ port = 3852, today = PREVIEW_TODAY, empty = false } = {}) {
  const clock = () => new Date(`${today}T15:00:00Z`);
  // Tailwind busca las clases relativo a la carpeta de trabajo: desde otra carpeta las clases nuevas no existirían.
  process.chdir(path.resolve(import.meta.dirname, '..'));
  const seed = previewSeed();
  const db = createSpecialProjectsDb(empty ? { ...seed, projects: [], milestones: [], blockers: [], links: [] } : seed);
  const viewer = { userId: dashboardDemoUser.id, name: dashboardDemoUser.name, role: 'ADMIN' };

  const api = express();
  api.use(express.json());
  api.use((req, _res, next) => { req.user = { ...viewer, modulePermissions: { proyectos: true } }; next(); });
  api.use(createSpecialProjectRouter({ service: specialProjectService(db, { clock }) }));

  const server = await createServer({
    configFile: false,
    root: path.resolve(import.meta.dirname, '..'),
    envDir: path.resolve(import.meta.dirname, '../tests/fixtures'),
    cacheDir: path.resolve(import.meta.dirname, `../output/.vite-special-projects-${port || process.pid}`),
    appType: 'mpa',
    optimizeDeps: { entries: ['tests/fixtures/special-projects-preview.html'] },
    esbuild: { jsx: 'automatic' },
    define: { __BUILD_SHA__: JSON.stringify('local-special-projects'), 'import.meta.env.VITE_API_URL': 'window.location.origin' },
    resolve: { alias: { '@': path.resolve(import.meta.dirname, '../src') } },
    logLevel: 'warn',
    server: { host: '127.0.0.1', port, strictPort: true, proxy: {} },
    plugins: [{ name: 'isolated-special-projects-preview', configureServer(vite) {
      vite.middlewares.use('/api/special-projects', api);
      vite.middlewares.use((req, res, next) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        if (pathname.startsWith('/api/')) {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          if (pathname === '/api/__preview/rol' && req.method === 'POST') {
            const params = new URL(req.url, 'http://localhost').searchParams;
            viewer.role = params.get('rol') || 'ADMIN';
            viewer.userId = params.get('usuario') || dashboardDemoUser.id;
            res.end(JSON.stringify(viewer));
            return;
          }
          const user = { ...dashboardDemoUser, role: viewer.role, modulePermissions: { ...dashboardDemoUser.modulePermissions, proyectos: true } };
          const routes = {
            '/api/auth/me': user,
            '/api/user/profile': user,
            '/api/user/onboarding': { user, autoOnboarding: false, progress: { welcome: true, cotizaciones: true } },
            '/api/team': dashboardDemoTeam,
            '/api/notifications': [],
            '/api/tasks/returned-alerts': { tasks: [] }, '/api/tasks/work-alerts': { tasks: [] },
            '/api/push/status': { enabled: false, configured: false },
            '/api/important-notices/current': { notice: null },
            '/api/metrics/quality-streak': { currentStreak: 12, maxStreak: 21, currentStreakDays: 12, currentReturnedTasksCount: 0 },
          };
          if (req.method !== 'GET') { res.end('{"ok":true}'); return; }
          if (Object.hasOwn(routes, pathname)) res.end(JSON.stringify(routes[pathname]));
          else { res.statusCode = 404; res.end(JSON.stringify({ error: `Consulta no disponible en esta muestra local: ${pathname}` })); }
          return;
        }
        if (req.headers.accept?.includes('text/html') && !pathname.includes('.')) req.url = '/tests/fixtures/special-projects-preview.html';
        next();
      });
    } }],
  });
  await server.listen();
  return { origin: `http://127.0.0.1:${server.httpServer.address().port}`, db, close: () => server.close() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const arg = (name) => process.argv.find((item) => item.startsWith(`--${name}=`))?.split('=')[1];
  const preview = await createSpecialProjectsPreview({ port: Number(arg('port') || 3852), today: arg('hoy') || PREVIEW_TODAY, empty: process.argv.includes('--vacio') });
  console.log(`Proyectos Especiales (muestra): ${preview.origin}/proyectos\nDatos de ejemplo en memoria. No hay conexión a producción.`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await preview.close(); process.exit(0); });
}
