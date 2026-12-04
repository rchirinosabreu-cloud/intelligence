// El subproceso monta el router en modo test, sin importar server.js ni reutilizar los
// secretos del entorno del operador. La carpeta temporal no contiene el .env del proyecto.
import { mkdtempSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { inspectMountedRoutes, directServerRoutes } from './permission-matrix-router.mjs';
import { PLATFORM_MODULES, presetModulePermissions } from '../src/lib/platformModules.js';

const document = new URL('../docs/MATRIZ_DE_PERMISOS.md', import.meta.url);
const serverFile = new URL('../server.js', import.meta.url);

const unauthenticatedPolicy = (method, path) => {
  if (path.startsWith('/public/parrilla/')) return 'Enlace de la parrilla compartida';
  if (path.startsWith('/quotations/public/')) return 'Enlace de la cotización compartida';
  if (path.startsWith('/team-chat-media/')) return 'Pase del mensaje y adjunto';
  if (path.startsWith('/announcement-files/')) return 'Pase personal del archivo';
  return ({
    'GET /agency-config': 'Pública · perfil de la instalación',
    'GET /agency-logo': 'Pública · logo de la instalación',
    'GET /health': 'Pública · estado del servicio',
    'GET /health/ai': 'Pública · estado de IA',
    'POST /public/commercial-request': 'Formulario público · consentimiento',
    'GET /public/commercial-request/config': 'Pública · aviso de privacidad del formulario',
    'POST /login': 'Credenciales de ingreso',
    'POST /login/mfa': 'Desafío de ingreso y segundo factor',
    'POST /password-reset/request': 'Solicitud pública de recuperación',
    'POST /password-reset/confirm': 'Código de recuperación',
    'GET /services-catalog': 'Redirección al catálogo autenticado',
    'POST /minutes/fireflies/webhook': 'Firma del proveedor',
    'POST /activity/google-calendar/webhook': 'Canal vigente y token de Google',
    'GET /whatsapp/webhook': 'Token de verificación del proveedor',
    'POST /whatsapp/webhook': 'Firma del proveedor',
    'GET /meta/webhook': 'Token de verificación del proveedor',
    'POST /meta/webhook': 'Firma del proveedor'
  })[`${method} ${path}`];
};

function identity(row, authenticateToken) {
  if (!row.handlers?.includes(authenticateToken)) {
    const policy = unauthenticatedPolicy(row.method, row.path);
    if (!policy) throw new Error(`Documentar la entrada sin sesión: ${row.method} ${row.path}`);
    return policy;
  }
  if (['/clients/:clientId/logo-image', '/talent-radar/member/:memberId/avatar-image'].includes(row.path)) {
    return 'Lectura de imagen sin sesión¹';
  }
  if (row.method === 'GET' && row.path === '/content/items/:id/final-assets/:assetId') return 'Sesión o pase de reproducción';
  return 'Sesión';
}

function routePolicy(row, fullGuard) {
  const contract = new Set();
  const grants = new Set();
  const { path, method, handlers = [] } = row;
  for (const handler of handlers) {
    if (handler === fullGuard) contract.add('completo');
    if (handler.agencyModule) contract.add(handler.agencyModule);
    if (handler.directoryPermission) grants.add(`en parcial: ${handler.directoryPermission}`);
    if (handler.resourcePolicy) grants.add(handler.resourcePolicy);
    const permission = handler.permission;
    if (permission?.module) grants.add(`módulo ${permission.module}`);
    for (const key of permission?.modules || []) grants.add(`casilla ${key}`);
    if (permission?.role) grants.add(handler.name === 'requireClientOperations' ? 'MANAGER o casilla clientes-operacion' : permission.role);
    if (permission?.financial) grants.add(`finanzas ${permission.financial}`);
    if (handler.name === 'requireManager' && path.startsWith('/social/')) grants.add('MANAGER');
    if ((handler.name === 'isAdmin' && path.startsWith('/feedback')) || handler.name === 'adminRegistry') grants.add('ADMIN');
    if (handler.name === 'authorizeInput' && path.startsWith('/bria/conversations/')) grants.add('autorización del servicio Bria');
  }
  // Algunos controles viven en el controlador o servicio, fuera del middleware etiquetado.
  const key = `${method} ${path}`;
  if (['POST /team', 'PUT /team/:id', 'DELETE /team/:id', 'POST /team/:id/initial-access', 'POST /users',
    'GET /user/profile/:userId', 'PUT /user/profile/:userId', 'POST /user/mfa/reset/:userId', 'DELETE /content/plans/:id'].includes(key)) grants.add('ADMIN');
  if (['GET /team', 'GET /clients', 'GET /db/clients'].includes(key)) {
    return { contract: 'directorio o selector²', grant: 'directorio o selector²' };
  }
  if (['GET /auth/me', 'GET /user/profile', 'PUT /user/profile'].includes(key) || /^\/user\/notes(?:\/|$)/.test(path)) {
    grants.add('cuenta propia');
  }
  if (key === 'POST /incident-reports') grants.add('miembro activo');
  return { contract: [...contract].join(' + ') || '—', grant: [...grants].join(' + ') || '—' };
}

async function generate() {
  const { default: api } = await import('../src/routes/index.js');
  const { authenticateToken } = await import('../src/middlewares/authMiddleware.js');
  const { requireFullAgencyCatalog } = await import('../src/config/agencyModules.js');
  const rows = [...inspectMountedRoutes(api), ...directServerRoutes(readFileSync(serverFile, 'utf8'))]
    .map(row => ({ ...row, identity: identity(row, authenticateToken), ...routePolicy(row, requireFullAgencyCatalog) }));
  rows.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : a.method.localeCompare(b.method, 'en'));
  const unique = new Set(rows.map(r => r.method + ' ' + r.path));
  if (unique.size !== rows.length) throw new Error('Hay métodos y rutas duplicados. Revisar el orden y documentar cuál responde.');

  const roles = ['ADMIN', 'PROJECT_MANAGER', 'EDITOR', 'VIEWER'];
  const lines = [
    '# Matriz de permisos de la plataforma', '',
    'El inventario recorre los routers Express montados bajo `/api` y los endpoints literales registrados directamente en `server.js`. Lee el orden de montaje, los prefijos, la sesión, los guardianes y la configuración del catálogo. Cada fila corresponde a un método registrado. Express también atiende HEAD para las lecturas GET y gestiona el preflight de CORS.', '',
    `Hay **${rows.length} operaciones**. **${rows.filter(r => r.identity === 'Sesión' && r.grant === '—').length}** pasan por sesión sin un permiso personal identificado en la tabla. Un guion en esa columna exige revisar el controlador y su servicio antes de conceder acceso nuevo. El inventario incluye controles por recurso conocidos y deja visible la cobertura pendiente.`, '',
    '## Permisos al asignar un cargo', '',
    'Estas son las casillas que Equipo propone al elegir el cargo. Una persona con PROJECT_MANAGER, EDITOR o VIEWER recibe los permisos que quedaron guardados en su cuenta. ADMIN tiene acceso a los módulos del catálogo contratado. Bria requiere dirección y su casilla. La liga y la edición de pautas tienen casillas individuales incluso para ADMIN.', '',
    '| Módulo | ADMIN | PROJECT_MANAGER | EDITOR | VIEWER |', '| --- | --- | --- | --- | --- |',
    ...PLATFORM_MODULES.map(m => `| ${m.label} (\`${m.key}\`) | ${roles.map(role => presetModulePermissions(role)[m.key] ? 'Sí' : '—').join(' | ')} |`),
    '', '## Cómo leer las rutas', '',
    '- **Identidad.** Sesión comprueba cuenta y ficha de equipo activas, versión de la sesión, cambio de contraseña y política MFA. Las rutas públicas o con credencial propia indican qué acepta la entrada. En «Sesión o pase de reproducción» se vuelve a comprobar la cuenta y su permiso para Parrillas.',
    '- **Instalación.** Se muestran los filtros adicionales registrados por prefijo. «completo» exige el catálogo íntegro. Los guardianes de módulo y de finanzas en la columna personal también comprueban la contratación. La instalación histórica sin AGENCY_MODULES equivale al catálogo completo.',
    '- **Permiso personal.** MANAGER significa ADMIN o PROJECT_MANAGER. Los requisitos separados por + se acumulan. El nivel financiero efectivo se verifica en el servidor. Las lecturas, escrituras, aprobaciones y administración tienen umbrales distintos.',
    '- **¹ Imágenes.** El middleware de sesión admite GET y HEAD en esas dos rutas exactas. En instalaciones parciales siguen aplicándose las reglas del directorio al que pertenecen.',
    '- **² Directorios.** En un catálogo parcial, los listados de Equipo y Clientes entregan la ficha completa sólo con el módulo contratado y el permiso personal. Quien tenga acceso efectivo a otro módulo contratado recibe el selector limitado. Sin acceso efectivo se deniega. Las demás rutas de esos directorios siguen el permiso personal en parcial y mantienen el comportamiento histórico en completo.', '',
    '## Reglas que dependen del registro', '',
    '- **Tareas privadas.** El guardián comprueba la tarea antes de entregar detalle, comentarios y adjuntos. La visibilidad depende de creador, ejecutor y participantes autorizados. [Política y pruebas](../tests/taskPrivacyRoutes.test.js).',
    '- **Equipo y cuenta.** Crear usuarios, administrar miembros y preparar accesos iniciales exige ADMIN. Cualquier miembro con sesión vigente puede leer su propia ficha en `GET /auth/me`. La vista de inactivos es de dirección y las notas pertenecen a la cuenta en sesión. [Equipo](../src/routes/api/team.js) · [Perfil y notas](../src/routes/api/user.js).',
    '- **Clientes.** Crear, renombrar y archivar pide dirección. La operación completa permite el cargo de dirección o la casilla clientes-operacion. Hay decisiones adicionales por función y proyecto. [Operación](../src/routes/api/clientOperations.js).',
    '- **Parrillas y redes.** El portal usa el token del plan. Las conexiones sociales requieren dirección y Parrillas. La lectura de estado de una conexión y la programación de piezas tienen reglas distintas. [Rutas sociales](../src/routes/api/socialPublishing.js) · [Portal](../src/controllers/publicController.js).',
    '- **Bóveda y medios.** La bóveda comprueba el acceso al registro solicitado. Los archivos de anuncios y chat tienen pases de archivo con comprobaciones en el servicio. [Bóveda](../src/routes/api/vault.js) · [Anuncios](../src/services/announcementFileService.js) · [Chat](../src/routes/api/teamChat.js).',
    '- **Gobierno y privacidad.** Reportar un incidente con una cuenta activa es independiente del permiso para consultar el registro. [Registro de incidentes](../src/routes/api/incidentReports.js) · [Reglas de privacidad](reglas/privacidad.md).', '',
    '## Inventario HTTP', '', '| Método | Ruta bajo /api | Identidad | Instalación adicional | Permiso personal identificado |',
    '| --- | --- | --- | --- | --- |',
    ...rows.map(r => `| ${r.method} | \`${r.path}\` | ${r.identity} | ${r.contract} | ${r.grant} |`),
    '', '## Reproducir la matriz', '',
    'Ejecuta `node scripts/permission-matrix.mjs` para regenerar este documento y `node scripts/permission-matrix.mjs --check` para comparar con el árbol actual. La verificación devuelve error si cambia una fila, la política descrita o un valor predeterminado. Las pruebas de permisos del piloto se ejecutan con `node --test tests/pilotRoutePermissions.test.js`. Los permisos evaluados dentro de los servicios requieren sus respectivas pruebas de comportamiento.', ''
  ];
  return lines.join('\n');
}

if (process.argv[2] === '--render') {
  // Los módulos también escriben avisos al cargarse; la matriz viaja por un descriptor dedicado.
  writeFileSync(3, await generate());
} else {
  if (process.argv.slice(2).some(arg => arg !== '--check')) throw new Error('Uso: node scripts/permission-matrix.mjs [--check]');
  const directory = mkdtempSync(join(tmpdir(), 'permission-matrix-'));
  try {
    const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--render'], {
      cwd: directory, stdio: ['ignore', 'pipe', 'inherit', 'pipe'], encoding: 'utf8',
      env: { NODE_ENV: 'test', JWT_SECRET: randomBytes(32).toString('hex'), DOTENV_CONFIG_QUIET: 'true' }
    });
    if (child.error || child.status !== 0) throw child.error || new Error('No se pudo leer el montaje de la API.');
    const actual = child.output[3];
    if (process.argv[2] === '--check') {
      if (readFileSync(document, 'utf8') !== actual) throw new Error('La matriz cambió. Ejecuta node scripts/permission-matrix.mjs y revisa las diferencias.');
      console.log('Matriz de permisos vigente.');
    } else {
      writeFileSync(document, actual);
      console.log('Matriz de permisos generada.');
    }
  } finally {
    rmdirSync(directory);
  }
}
