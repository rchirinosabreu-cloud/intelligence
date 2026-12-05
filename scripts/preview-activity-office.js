import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';
import { dashboardDemoTeam, dashboardDemoUser } from '../tests/fixtures/dashboardPreviewData.js';
import { officePreview } from '../tests/fixtures/activityOfficePreviewData.js';

// Muestra local de la oficina virtual de Actividad (5 de diciembre de 2026): la pantalla real con datos de ejemplo.
// Sin .env, sin base de datos y sin contacto con producción.
//   node scripts/preview-activity-office.js [--port=3853]
// En el navegador: /actividad?escena=dia|noche|finde|cerrada y `&dark` para el tema oscuro.

export async function createActivityOfficePreview({ port = 3853 } = {}) {
  // Tailwind busca las clases relativo a la carpeta de trabajo: desde otra carpeta las clases nuevas no existirían.
  process.chdir(path.resolve(import.meta.dirname, '..'));

  const server = await createServer({
    configFile: false,
    root: path.resolve(import.meta.dirname, '..'),
    envDir: path.resolve(import.meta.dirname, '../tests/fixtures'),
    cacheDir: path.resolve(import.meta.dirname, `../output/.vite-activity-office-${port || process.pid}`),
    appType: 'mpa',
    optimizeDeps: { entries: ['tests/fixtures/activity-office-preview.html'] },
    esbuild: { jsx: 'automatic' },
    define: { __BUILD_SHA__: JSON.stringify('local-activity-office'), 'import.meta.env.VITE_API_URL': 'window.location.origin' },
    resolve: { alias: { '@': path.resolve(import.meta.dirname, '../src') } },
    logLevel: 'warn',
    server: { host: '127.0.0.1', port, strictPort: true, proxy: {} },
    plugins: [{ name: 'isolated-activity-office-preview', configureServer(vite) {
      vite.middlewares.use((req, res, next) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        if (pathname.startsWith('/api/')) {
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Cache-Control', 'no-store');
          const preview = officePreview(new URL(req.url, 'http://localhost').searchParams.get('escena') || 'dia');
          const user = { ...dashboardDemoUser, modulePermissions: { ...dashboardDemoUser.modulePermissions, actividad: true } };
          const routes = {
            '/api/auth/me': user,
            '/api/user/profile': user,
            '/api/user/onboarding': { user, autoOnboarding: false, progress: { welcome: true, cotizaciones: true } },
            '/api/team': dashboardDemoTeam,
            '/api/activity/status': preview.status,
            '/api/activity/office': preview.office,
            '/api/activity/events': [],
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
        if (req.headers.accept?.includes('text/html') && !pathname.includes('.')) req.url = '/tests/fixtures/activity-office-preview.html';
        next();
      });
    } }],
  });
  await server.listen();
  return { origin: `http://127.0.0.1:${server.httpServer.address().port}`, close: () => server.close() };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const arg = (name) => process.argv.find((item) => item.startsWith(`--${name}=`))?.split('=')[1];
  const preview = await createActivityOfficePreview({ port: Number(arg('port') || 3853) });
  console.log(`Oficina virtual (muestra): ${preview.origin}/actividad?escena=noche\nDatos de ejemplo. No hay conexión a producción.`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await preview.close(); process.exit(0); });
}
