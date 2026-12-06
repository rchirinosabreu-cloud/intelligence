# Matriz de permisos de la plataforma

El inventario recorre los routers Express montados bajo `/api` y los endpoints literales registrados directamente en `server.js`. Lee el orden de montaje, los prefijos, la sesión, los guardianes y la configuración del catálogo. Cada fila corresponde a un método registrado. Express también atiende HEAD para las lecturas GET y gestiona el preflight de CORS.

Hay **657 operaciones**. **90** pasan por sesión sin un permiso personal identificado en la tabla. Un guion en esa columna exige revisar el controlador y su servicio antes de conceder acceso nuevo. El inventario incluye controles por recurso conocidos y deja visible la cobertura pendiente.

## Permisos al asignar un cargo

Estas son las casillas que Equipo propone al elegir el cargo. Una persona con PROJECT_MANAGER, EDITOR o VIEWER recibe los permisos que quedaron guardados en su cuenta. ADMIN tiene acceso a los módulos del catálogo contratado. Bria requiere dirección y su casilla. La liga y la edición de pautas tienen casillas individuales incluso para ADMIN.

| Módulo | ADMIN | PROJECT_MANAGER | EDITOR | VIEWER |
| --- | --- | --- | --- | --- |
| Manager (`manager`) | Sí | Sí | — | — |
| Gestión (Tareas) (`gestion`) | Sí | Sí | Sí | — |
| Actividad (`actividad`) | Sí | Sí | Sí | — |
| Reportes (`reportes`) | Sí | Sí | Sí | Sí |
| Inspiración (`inspiracion`) | Sí | Sí | Sí | Sí |
| Parrillas (`parrillas`) | Sí | Sí | Sí | Sí |
| Proyectos Especiales (`proyectos`) | Sí | Sí | — | — |
| Pautas (`pautas`) | Sí | Sí | — | — |
| Minutas (`minutas`) | Sí | Sí | Sí | Sí |
| Drive (`drive`) | Sí | Sí | Sí | Sí |
| CRM (`crm`) | Sí | Sí | — | — |
| Cotizaciones (`cotizaciones`) | Sí | Sí | — | — |
| Financiero (`financiero`) | Sí | Sí | — | — |
| Radar de Mérito (`radar`) | Sí | Sí | — | — |
| Clientes (`clientes`) | Sí | Sí | Sí | Sí |
| Equipo (`equipo`) | Sí | Sí | — | — |

## Cómo leer las rutas

- **Identidad.** Sesión comprueba cuenta y ficha de equipo activas, versión de la sesión, cambio de contraseña y política MFA. Las rutas públicas o con credencial propia indican qué acepta la entrada. En «Sesión o pase de reproducción» se vuelve a comprobar la cuenta y su permiso para Parrillas.
- **Instalación.** Se muestran los filtros adicionales registrados por prefijo. «completo» exige el catálogo íntegro. Los guardianes de módulo y de finanzas en la columna personal también comprueban la contratación. La instalación histórica sin AGENCY_MODULES equivale al catálogo completo.
- **Permiso personal.** MANAGER significa ADMIN o PROJECT_MANAGER. Los requisitos separados por + se acumulan. El nivel financiero efectivo se verifica en el servidor. Las lecturas, escrituras, aprobaciones y administración tienen umbrales distintos.
- **¹ Imágenes.** El middleware de sesión admite GET y HEAD en esas dos rutas exactas. En instalaciones parciales siguen aplicándose las reglas del directorio al que pertenecen.
- **² Directorios.** En un catálogo parcial, los listados de Equipo y Clientes entregan la ficha completa sólo con el módulo contratado y el permiso personal. Quien tenga acceso efectivo a otro módulo contratado recibe el selector limitado. Sin acceso efectivo se deniega. Las demás rutas de esos directorios siguen el permiso personal en parcial y mantienen el comportamiento histórico en completo.

## Reglas que dependen del registro

- **Tareas privadas.** El guardián comprueba la tarea antes de entregar detalle, comentarios y adjuntos. La visibilidad depende de creador, ejecutor y participantes autorizados. [Política y pruebas](../tests/taskPrivacyRoutes.test.js).
- **Equipo y cuenta.** Crear usuarios, administrar miembros y preparar accesos iniciales exige ADMIN. Cualquier miembro con sesión vigente puede leer su propia ficha en `GET /auth/me`. La vista de inactivos es de dirección y las notas pertenecen a la cuenta en sesión. [Equipo](../src/routes/api/team.js) · [Perfil y notas](../src/routes/api/user.js).
- **Clientes.** Crear, renombrar y archivar pide dirección. La operación completa permite el cargo de dirección o la casilla clientes-operacion. Hay decisiones adicionales por función y proyecto. [Operación](../src/routes/api/clientOperations.js).
- **Parrillas y redes.** El portal usa el token del plan. Las conexiones sociales requieren dirección y Parrillas. La lectura de estado de una conexión y la programación de piezas tienen reglas distintas. [Rutas sociales](../src/routes/api/socialPublishing.js) · [Portal](../src/controllers/publicController.js).
- **Bóveda y medios.** La bóveda comprueba el acceso al registro solicitado. Los archivos de anuncios y chat tienen pases de archivo con comprobaciones en el servicio. [Bóveda](../src/routes/api/vault.js) · [Anuncios](../src/services/announcementFileService.js) · [Chat](../src/routes/api/teamChat.js).
- **Gobierno y privacidad.** Reportar un incidente con una cuenta activa es independiente del permiso para consultar el registro. [Registro de incidentes](../src/routes/api/incidentReports.js) · [Reglas de privacidad](reglas/privacidad.md).

## Inventario HTTP

| Método | Ruta bajo /api | Identidad | Instalación adicional | Permiso personal identificado |
| --- | --- | --- | --- | --- |
| GET | `/activity/events` | Sesión | — | módulo actividad |
| POST | `/activity/events` | Sesión | — | módulo actividad + MANAGER |
| DELETE | `/activity/events/:id` | Sesión | — | módulo actividad + MANAGER |
| PATCH | `/activity/events/:id` | Sesión | — | módulo actividad + MANAGER |
| POST | `/activity/events/generate-meet` | Sesión | — | módulo actividad + MANAGER |
| PATCH | `/activity/google-calendar/active-calendar` | Sesión | — | módulo actividad + MANAGER |
| GET | `/activity/google-calendar/auth-url` | Sesión | — | módulo actividad + MANAGER |
| GET | `/activity/google-calendar/calendars` | Sesión | — | módulo actividad + MANAGER |
| GET | `/activity/google-calendar/connections` | Sesión | — | módulo actividad + MANAGER |
| PATCH | `/activity/google-calendar/errors/:id/dismiss` | Sesión | — | módulo actividad + MANAGER |
| POST | `/activity/google-calendar/errors/:id/retry` | Sesión | — | módulo actividad + MANAGER |
| POST | `/activity/google-calendar/oauth-callback` | Sesión | — | módulo actividad + MANAGER |
| GET | `/activity/google-calendar/reconciliation` | Sesión | — | módulo actividad + MANAGER |
| POST | `/activity/google-calendar/reconciliation` | Sesión | — | módulo actividad + MANAGER |
| PATCH | `/activity/google-calendar/reconciliation/:id/dismiss` | Sesión | — | módulo actividad + MANAGER |
| GET | `/activity/google-calendar/status` | Sesión | — | módulo actividad |
| POST | `/activity/google-calendar/sync` | Sesión | — | módulo actividad + MANAGER |
| POST | `/activity/google-calendar/webhook` | Canal vigente y token de Google | actividad | — |
| GET | `/activity/status` | Sesión | — | módulo actividad |
| GET | `/ad-budgets` | Sesión | — | módulo pautas |
| POST | `/ad-budgets` | Sesión | — | módulo pautas + módulo pautas_editar |
| DELETE | `/ad-budgets/:id` | Sesión | — | módulo pautas + módulo pautas_editar |
| GET | `/ad-budgets/:id` | Sesión | — | módulo pautas |
| PATCH | `/ad-budgets/:id` | Sesión | — | módulo pautas + módulo pautas_editar |
| POST | `/ad-budgets/:id/campaigns` | Sesión | — | módulo pautas + módulo pautas_editar |
| DELETE | `/ad-budgets/:id/campaigns/:campaignId` | Sesión | — | módulo pautas + módulo pautas_editar |
| PATCH | `/ad-budgets/:id/campaigns/:campaignId` | Sesión | — | módulo pautas + módulo pautas_editar |
| DELETE | `/ad-budgets/:id/carry-over` | Sesión | — | módulo pautas + módulo pautas_editar |
| PUT | `/ad-budgets/:id/carry-over` | Sesión | — | módulo pautas + módulo pautas_editar |
| POST | `/ad-budgets/:id/cycles/:cycleKey/reopen` | Sesión | — | módulo pautas + módulo pautas_editar |
| GET | `/ad-budgets/:id/meta-budgets` | Sesión | — | módulo pautas |
| PUT | `/ad-budgets/:id/meta-campaigns` | Sesión | — | módulo pautas + módulo pautas_editar |
| GET | `/ad-budgets/:id/meta-suggestions` | Sesión | — | módulo pautas |
| DELETE | `/ad-budgets/:id/readings/:readingId` | Sesión | — | módulo pautas + módulo pautas_editar |
| PATCH | `/ad-budgets/:id/readings/:readingId` | Sesión | — | módulo pautas + módulo pautas_editar |
| POST | `/ad-budgets/:id/spend` | Sesión | — | módulo pautas + módulo pautas_editar |
| GET | `/ad-budgets/meta` | Sesión | — | módulo pautas |
| POST | `/ad-budgets/meta/campaigns/:campaignId/ignore` | Sesión | — | módulo pautas + módulo pautas_editar |
| POST | `/ad-budgets/meta/sync` | Sesión | — | módulo pautas |
| GET | `/ad-budgets/options` | Sesión | — | módulo pautas |
| GET | `/agency-config` | Pública · perfil de la instalación | — | — |
| GET | `/agency-logo` | Pública · logo de la instalación | — | — |
| GET | `/ai-governance/:kind` | Sesión | completo | — |
| POST | `/ai-governance/:kind` | Sesión | completo | — |
| PATCH | `/ai-governance/:kind/:id` | Sesión | completo | — |
| GET | `/ai-governance/:kind/:id/history` | Sesión | completo | — |
| GET | `/ai-governance/data-requests` | Sesión | completo | — |
| POST | `/ai-governance/data-requests` | Sesión | completo | — |
| PATCH | `/ai-governance/data-requests/:id` | Sesión | completo | — |
| GET | `/ai-governance/documents/:id` | Sesión | completo | — |
| GET | `/ai-governance/options` | Sesión | completo | — |
| PUT | `/ai-governance/policy/:clientId` | Sesión | completo | — |
| GET | `/ai-governance/usage` | Sesión | completo | — |
| GET | `/ai-governance/usage/export` | Sesión | completo | — |
| GET | `/ai-governance/usage/summary` | Sesión | completo | — |
| POST | `/ai/completions` | Sesión | completo | módulo manager |
| POST | `/ai/transcriptions` | Sesión | completo | módulo minutas |
| GET | `/announcement-files/:id` | Pase personal del archivo | — | — |
| GET | `/auth/me` | Sesión | — | cuenta propia |
| GET | `/boards` | Sesión | — | módulo inspiracion |
| POST | `/boards` | Sesión | — | módulo inspiracion |
| DELETE | `/boards/:boardId` | Sesión | — | módulo inspiracion |
| GET | `/boards/:boardId` | Sesión | — | módulo inspiracion |
| GET | `/boards/:boardId/items` | Sesión | — | módulo inspiracion |
| POST | `/boards/:boardId/items` | Sesión | — | módulo inspiracion |
| DELETE | `/boards/:boardId/items/:itemId` | Sesión | — | módulo inspiracion |
| PATCH | `/boards/:boardId/items/:itemId` | Sesión | — | módulo inspiracion |
| GET | `/boards/:boardId/storage/signed-url` | Sesión | — | módulo inspiracion |
| POST | `/boards/unfurl` | Sesión | — | módulo inspiracion |
| GET | `/brands` | Sesión | — | módulo clientes |
| GET | `/brands/:clientId` | Sesión | — | módulo clientes |
| PUT | `/brands/:clientId` | Sesión | — | módulo clientes |
| POST | `/brands/:clientId/files` | Sesión | — | módulo clientes |
| DELETE | `/brands/:clientId/files/:fileId` | Sesión | — | módulo clientes |
| GET | `/brands/:clientId/files/:fileId` | Sesión | — | módulo clientes |
| GET | `/brands/:clientId/fonts/download` | Sesión | — | módulo clientes |
| POST | `/bria/ask` | Sesión | completo | — |
| GET | `/bria/conversations` | Sesión | completo | — |
| POST | `/bria/conversations` | Sesión | completo | — |
| DELETE | `/bria/conversations/:id` | Sesión | completo | — |
| GET | `/bria/conversations/:id` | Sesión | completo | — |
| GET | `/bria/conversations/:id/attachments/:fileId` | Sesión | completo | — |
| POST | `/bria/conversations/:id/messages` | Sesión | completo | autorización del servicio Bria |
| POST | `/bria/conversations/:id/rating` | Sesión | completo | — |
| POST | `/bria/conversations/dictation` | Sesión | completo | autorización del servicio Bria |
| POST | `/bria/conversations/dictation/preview` | Sesión | completo | autorización del servicio Bria |
| GET | `/bria/knowledge` | Sesión | completo | ADMIN |
| POST | `/bria/knowledge` | Sesión | completo | — |
| GET | `/bria/knowledge/:id/history` | Sesión | completo | ADMIN |
| POST | `/bria/knowledge/:id/revoke` | Sesión | completo | — |
| POST | `/bria/knowledge/:id/undo` | Sesión | completo | — |
| GET | `/bria/living/inbox` | Sesión | completo | — |
| PATCH | `/bria/living/inbox/:id` | Sesión | completo | — |
| GET | `/bria/living/overview` | Sesión | completo | — |
| GET | `/bria/living/search` | Sesión | completo | — |
| GET | `/bria/mail/accounts` | Sesión | completo | casilla bria + MANAGER |
| POST | `/bria/mail/accounts` | Sesión | completo | casilla bria + MANAGER + ADMIN |
| DELETE | `/bria/mail/accounts/:id` | Sesión | completo | casilla bria + MANAGER + ADMIN |
| POST | `/bria/mail/accounts/:id/test` | Sesión | completo | casilla bria + MANAGER + ADMIN |
| POST | `/bria/mail/reply` | Sesión | completo | casilla bria + MANAGER |
| GET | `/bria/nudges` | Sesión | completo | casilla bria + MANAGER |
| POST | `/bria/nudges/dismiss` | Sesión | completo | casilla bria + MANAGER |
| POST | `/bria/nudges/permission-requests/:id/decision` | Sesión | completo | casilla bria + MANAGER |
| GET | `/bria/voice` | Sesión | completo | casilla bria |
| POST | `/bria/voice/speak` | Sesión | completo | casilla bria |
| GET | `/bria/waiting` | Sesión | completo | casilla bria |
| DELETE | `/bria/whatsapp` | Sesión | completo | casilla bria |
| GET | `/bria/whatsapp` | Sesión | completo | casilla bria |
| PATCH | `/bria/whatsapp/alerts` | Sesión | completo | casilla bria |
| POST | `/bria/whatsapp/link-code` | Sesión | completo | casilla bria |
| POST | `/client-errors` | Sesión | — | — |
| GET | `/client-knowledge/:clientId` | Sesión | — | módulo clientes |
| PUT | `/client-knowledge/:clientId` | Sesión | — | módulo clientes |
| POST | `/client-knowledge/:clientId/draft` | Sesión | — | módulo clientes |
| POST | `/client-knowledge/:clientId/products` | Sesión | — | módulo clientes |
| DELETE | `/client-knowledge/:clientId/products/:productId` | Sesión | — | módulo clientes |
| PUT | `/client-knowledge/:clientId/products/:productId` | Sesión | — | módulo clientes |
| POST | `/client-knowledge/:clientId/sections/:key/approve` | Sesión | — | módulo clientes |
| GET | `/client-operations` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| DELETE | `/client-operations/:clientId/closes/:year/:month` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| POST | `/client-operations/:clientId/closes/:year/:month` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| POST | `/client-operations/:clientId/continuity` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| POST | `/client-operations/:clientId/external-plan/refresh` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| POST | `/client-operations/:clientId/observations` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| DELETE | `/client-operations/:clientId/observations/:observationId` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| DELETE | `/client-operations/:clientId/pieces/:itemId/published` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| POST | `/client-operations/:clientId/pieces/:itemId/published` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| PUT | `/client-operations/:clientId/profile` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| GET | `/client-operations/:clientId/projects` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| PUT | `/client-operations/:clientId/projects/:projectId` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| POST | `/client-operations/:clientId/projects/:projectId/delivery` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| PUT | `/client-operations/:clientId/reports/:year/:month` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| DELETE | `/client-operations/:clientId/suspension` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| POST | `/client-operations/:clientId/suspension` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| POST | `/client-operations/:clientId/work-authorizations` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| GET | `/client-operations/:slug` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| GET | `/client-operations/jornadas` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| PUT | `/client-operations/team/:memberId/highlight` | Sesión | completo | módulo clientes + MANAGER o casilla clientes-operacion |
| GET | `/client-profitability` | Sesión | financiero + completo | ADMIN |
| GET | `/clients` | Sesión | directorio o selector² | directorio o selector² |
| POST | `/clients` | Sesión | clientes | en parcial: clientes + MANAGER |
| GET | `/clients/:clientId/announcements` | Sesión | clientes | en parcial: clientes |
| POST | `/clients/:clientId/announcements` | Sesión | clientes | en parcial: clientes + MANAGER |
| GET | `/clients/:clientId/files` | Sesión | clientes | en parcial: clientes + módulo clientes |
| POST | `/clients/:clientId/files` | Sesión | clientes | en parcial: clientes + módulo clientes |
| DELETE | `/clients/:clientId/files/:fileId` | Sesión | clientes | en parcial: clientes + módulo clientes |
| GET | `/clients/:clientId/files/:fileId/download` | Sesión | clientes | en parcial: clientes + módulo clientes |
| GET | `/clients/:clientId/flow` | Sesión | clientes | en parcial: clientes |
| POST | `/clients/:clientId/flow` | Sesión | clientes | en parcial: clientes |
| GET | `/clients/:clientId/logo-image` | Lectura de imagen sin sesión¹ | clientes | en parcial: clientes |
| GET | `/clients/:clientId/storage/signed-url` | Sesión | clientes | en parcial: clientes + módulo clientes |
| PATCH | `/clients/:id` | Sesión | clientes | en parcial: clientes + MANAGER |
| PATCH | `/clients/:id/archive` | Sesión | clientes | en parcial: clientes + MANAGER |
| GET | `/content/external-plans` | Sesión | — | módulo parrillas |
| GET | `/content/external-plans/:slug/:period` | Sesión | — | módulo parrillas |
| POST | `/content/external-plans/:slug/:period/comments/:commentId/replies` | Sesión | — | módulo parrillas |
| PATCH | `/content/external-plans/:slug/:period/pieces/:row/status` | Sesión | — | módulo parrillas |
| GET | `/content/external-plans/:slug/periods` | Sesión | — | módulo parrillas |
| POST | `/content/external-plans/:slug/refresh` | Sesión | — | módulo parrillas |
| GET | `/content/items` | Sesión | — | módulo parrillas |
| POST | `/content/items` | Sesión | — | módulo parrillas |
| DELETE | `/content/items/:id` | Sesión | — | módulo parrillas |
| PATCH | `/content/items/:id` | Sesión | — | módulo parrillas |
| DELETE | `/content/items/:id/cover` | Sesión | — | módulo parrillas |
| GET | `/content/items/:id/cover` | Sesión | — | módulo parrillas |
| POST | `/content/items/:id/cover` | Sesión | — | módulo parrillas |
| GET | `/content/items/:id/delivery` | Sesión | — | módulo parrillas |
| POST | `/content/items/:id/delivery/confirm` | Sesión | — | módulo parrillas |
| POST | `/content/items/:id/delivery/direct-upload` | Sesión | — | módulo parrillas |
| POST | `/content/items/:id/delivery/replace` | Sesión | — | módulo parrillas |
| POST | `/content/items/:id/delivery/restore` | Sesión | — | módulo parrillas |
| POST | `/content/items/:id/final-assets` | Sesión | — | módulo parrillas |
| DELETE | `/content/items/:id/final-assets/:assetId` | Sesión | — | módulo parrillas |
| GET | `/content/items/:id/final-assets/:assetId` | Sesión o pase de reproducción | — | módulo parrillas |
| POST | `/content/items/:id/final-assets/confirm` | Sesión | — | módulo parrillas |
| POST | `/content/items/:id/final-assets/direct-upload` | Sesión | — | módulo parrillas |
| POST | `/content/items/:id/final-assets/drive` | Sesión | — | módulo parrillas |
| PUT | `/content/items/:id/final-assets/order` | Sesión | — | módulo parrillas |
| GET | `/content/items/:id/location` | Sesión | — | módulo parrillas |
| POST | `/content/items/:id/request-revision` | Sesión | — | módulo parrillas |
| POST | `/content/items/:id/send-to-kanban` | Sesión | — | módulo parrillas |
| GET | `/content/items/:id/text-versions` | Sesión | — | módulo parrillas |
| GET | `/content/items/period-preview` | Sesión | — | módulo parrillas |
| POST | `/content/media-ticket` | Sesión | — | módulo parrillas |
| GET | `/content/plans` | Sesión | — | módulo parrillas |
| POST | `/content/plans` | Sesión | — | módulo parrillas |
| GET | `/content/plans/:clientSlug/:month-:year` | Sesión | — | módulo parrillas |
| DELETE | `/content/plans/:id` | Sesión | — | módulo parrillas + ADMIN |
| GET | `/content/plans/:id` | Sesión | — | módulo parrillas |
| PATCH | `/content/plans/:id` | Sesión | — | módulo parrillas |
| GET | `/content/plans/:id/bria-review` | Sesión | — | módulo parrillas |
| POST | `/content/plans/:id/bria-review` | Sesión | — | módulo parrillas |
| PATCH | `/content/plans/:id/bria-review/findings/:findingId` | Sesión | — | módulo parrillas |
| POST | `/content/plans/:id/bria-review/findings/:findingId/fix` | Sesión | — | módulo parrillas |
| POST | `/content/plans/:id/realign` | Sesión | — | módulo parrillas |
| POST | `/content/plans/:id/request-revision` | Sesión | — | módulo parrillas |
| POST | `/content/plans/:id/share-token` | Sesión | — | módulo parrillas |
| GET | `/content/plans/:planId/criteria` | Sesión | — | módulo parrillas |
| POST | `/content/plans/:planId/criteria` | Sesión | — | módulo parrillas |
| DELETE | `/content/plans/:planId/criteria/:criterionId` | Sesión | — | módulo parrillas |
| PATCH | `/content/plans/:planId/criteria/:criterionId` | Sesión | — | módulo parrillas |
| PATCH | `/content/plans/:planId/criteria/:criterionId/draft` | Sesión | — | módulo parrillas |
| POST | `/content/plans/:planId/criteria/discover` | Sesión | — | módulo parrillas |
| GET | `/content/plans/:planId/criteria/discovery` | Sesión | — | módulo parrillas |
| GET | `/crm/activity-suggestions` | Sesión | — | módulo crm |
| GET | `/crm/catalogs` | Sesión | — | módulo crm |
| GET | `/crm/follow-up-alerts` | Sesión | — | módulo crm |
| PUT | `/crm/follow-up-alerts` | Sesión | — | módulo crm |
| GET | `/crm/followups` | Sesión | — | módulo crm |
| GET | `/crm/leads` | Sesión | — | módulo crm |
| POST | `/crm/leads` | Sesión | — | módulo crm |
| GET | `/crm/leads/:leadId` | Sesión | — | módulo crm |
| PATCH | `/crm/leads/:leadId` | Sesión | — | módulo crm |
| POST | `/crm/leads/:leadId/activities` | Sesión | — | módulo crm |
| PATCH | `/crm/leads/:leadId/activities/:activityId` | Sesión | — | módulo crm |
| POST | `/crm/leads/:leadId/archive` | Sesión | — | módulo crm |
| POST | `/crm/leads/:leadId/quotations` | Sesión | — | módulo crm |
| POST | `/crm/leads/:leadId/stage` | Sesión | — | módulo crm |
| POST | `/crm/leads/:leadId/traffic-light` | Sesión | — | módulo crm |
| POST | `/crm/leads/:leadId/unarchive` | Sesión | — | módulo crm |
| GET | `/crm/leads/:leadId/whatsapp` | Sesión | — | módulo crm |
| POST | `/crm/leads/:leadId/whatsapp` | Sesión | — | módulo crm |
| POST | `/crm/leads/:leadId/whatsapp/bria` | Sesión | — | módulo crm |
| POST | `/crm/leads/archive` | Sesión | — | módulo crm |
| DELETE | `/crm/meta-channel` | Sesión | — | módulo crm |
| GET | `/crm/meta-channel` | Sesión | — | módulo crm |
| POST | `/crm/meta-channel/exchange` | Sesión | — | módulo crm |
| POST | `/crm/meta-channel/link` | Sesión | — | módulo crm |
| POST | `/crm/meta-channel/start` | Sesión | — | módulo crm |
| GET | `/crm/metrics` | Sesión | — | módulo crm |
| POST | `/dashboard/announcements` | Sesión | — | — |
| GET | `/dashboard/announcements/:id/history` | Sesión | — | — |
| GET | `/dashboard/announcements/:id/preview` | Sesión | — | — |
| POST | `/dashboard/announcements/:id/response` | Sesión | — | — |
| DELETE | `/dashboard/announcements/:scope/:id` | Sesión | — | — |
| PATCH | `/dashboard/announcements/:scope/:id` | Sesión | — | — |
| POST | `/dashboard/announcements/files` | Sesión | — | — |
| PATCH | `/dashboard/clients/:clientId/responsible` | Sesión | clientes | en parcial: clientes |
| GET | `/dashboard/operational-health` | Sesión | completo | ADMIN |
| GET | `/dashboard/operational-trace` | Sesión | completo | ADMIN |
| GET | `/dashboard/personal` | Sesión | completo | — |
| GET | `/dashboard/personal/:userId` | Sesión | completo | — |
| GET | `/db/clients` | Sesión | directorio o selector² | directorio o selector² |
| GET | `/db/clients/:clientId/links` | Sesión | clientes | en parcial: clientes |
| POST | `/db/clients/:clientId/links` | Sesión | clientes | en parcial: clientes |
| GET | `/db/clients/:id` | Sesión | clientes | en parcial: clientes |
| DELETE | `/db/links/:linkId` | Sesión | clientes | en parcial: clientes |
| GET | `/drive/contents` | Sesión | — | módulo drive |
| GET | `/drive/files` | Sesión | — | módulo drive |
| DELETE | `/drive/files/:id` | Sesión | — | módulo drive |
| PATCH | `/drive/files/:id` | Sesión | — | módulo drive |
| PATCH | `/drive/files/:id/restore` | Sesión | — | módulo drive |
| GET | `/drive/files/:meetingId/:kind` | Sesión | — | módulo drive |
| POST | `/drive/folders` | Sesión | — | módulo drive |
| DELETE | `/drive/folders/:id` | Sesión | — | módulo drive |
| PATCH | `/drive/folders/:id` | Sesión | — | módulo drive |
| POST | `/drive/folders/:id/lock` | Sesión | — | módulo drive |
| PUT | `/drive/folders/:id/password` | Sesión | — | módulo drive |
| PATCH | `/drive/folders/:id/restore` | Sesión | — | módulo drive |
| POST | `/drive/folders/:id/unlock` | Sesión | — | módulo drive |
| GET | `/drive/managed-files/:id/content` | Sesión | — | módulo drive |
| POST | `/drive/upload` | Sesión | — | módulo drive |
| POST | `/feedback` | Sesión | — | ADMIN |
| GET | `/feedback/:collaboratorId` | Sesión | — | — |
| DELETE | `/feedback/:id` | Sesión | — | ADMIN |
| PATCH | `/feedback/:id` | Sesión | — | ADMIN |
| GET | `/financials/accounts` | Sesión | financiero | finanzas read |
| POST | `/financials/accounts` | Sesión | financiero | finanzas approve |
| PATCH | `/financials/accounts/:accountId` | Sesión | financiero | finanzas approve |
| GET | `/financials/accounts/:accountId/statement` | Sesión | financiero | finanzas read |
| GET | `/financials/barters/:paymentId` | Sesión | financiero | finanzas read |
| POST | `/financials/barters/:paymentId/destination` | Sesión | financiero | finanzas write |
| POST | `/financials/barters/:paymentId/reverse` | Sesión | financiero | finanzas write |
| PATCH | `/financials/client-links/:sourceClientId` | Sesión | financiero | finanzas write |
| GET | `/financials/client-reconciliation` | Sesión | financiero | finanzas read |
| GET | `/financials/clients` | Sesión | financiero | finanzas read |
| POST | `/financials/clients` | Sesión | financiero | finanzas write |
| GET | `/financials/clients/:clientId/statement` | Sesión | financiero | finanzas read |
| GET | `/financials/clients/:clientId/statement/document` | Sesión | financiero | finanzas read |
| DELETE | `/financials/clients/:id` | Sesión | financiero | finanzas write |
| PATCH | `/financials/clients/:id` | Sesión | financiero | finanzas write |
| GET | `/financials/collection-activities` | Sesión | financiero | finanzas read |
| POST | `/financials/collection-activities` | Sesión | financiero | finanzas write |
| GET | `/financials/collection-alerts` | Sesión | financiero | finanzas read |
| PUT | `/financials/collection-alerts` | Sesión | financiero | finanzas read |
| GET | `/financials/dashboard` | Sesión | financiero | finanzas read |
| GET | `/financials/exchange-rate` | Sesión | financiero | finanzas read |
| GET | `/financials/formalizations` | Sesión | financiero | finanzas read |
| PUT | `/financials/formalizations/:id/advance` | Sesión | financiero | finanzas read |
| POST | `/financials/formalizations/:id/documents` | Sesión | financiero | finanzas read |
| POST | `/financials/formalizations/:id/documents/:documentId/extend-contract` | Sesión | financiero | finanzas read |
| GET | `/financials/formalizations/:id/documents/:documentId/file` | Sesión | financiero | finanzas read |
| POST | `/financials/formalizations/:id/documents/:documentId/void` | Sesión | financiero | finanzas read |
| POST | `/financials/formalizations/:id/exception` | Sesión | financiero | finanzas read |
| PUT | `/financials/formalizations/:id/requirements` | Sesión | financiero | finanzas read |
| GET | `/financials/formalizations/access` | Sesión | financiero | finanzas read |
| POST | `/financials/formalizations/adopt` | Sesión | financiero | finanzas read |
| GET | `/financials/formalizations/adoptable` | Sesión | financiero | finanzas read |
| POST | `/financials/loans` | Sesión | financiero | finanzas write |
| POST | `/financials/loans/:receivableId/correction` | Sesión | financiero | finanzas write |
| GET | `/financials/offsets/:paymentId` | Sesión | financiero | finanzas read |
| GET | `/financials/offsets/:paymentId/legacy-options` | Sesión | financiero | finanzas read |
| POST | `/financials/offsets/:paymentId/link` | Sesión | financiero | finanzas write |
| POST | `/financials/offsets/:paymentId/reverse` | Sesión | financiero | finanzas write |
| GET | `/financials/parties/commercial` | Sesión | financiero | finanzas read |
| POST | `/financials/parties/profile` | Sesión | financiero | finanzas write |
| POST | `/financials/parties/prospects/:leadId/client` | Sesión | financiero | finanzas write |
| GET | `/financials/parties/team` | Sesión | financiero | finanzas read |
| GET | `/financials/party-merges/:id` | Sesión | financiero | finanzas read |
| POST | `/financials/party-merges/:id/reverse` | Sesión | financiero | finanzas write |
| POST | `/financials/payable-payments/:paymentId/reverse` | Sesión | financiero | finanzas write |
| POST | `/financials/payables` | Sesión | financiero | finanzas write |
| GET | `/financials/payables-ledger` | Sesión | financiero | finanzas read |
| PATCH | `/financials/payables/:id` | Sesión | financiero | finanzas write |
| POST | `/financials/payables/:id/documents` | Sesión | financiero | finanzas write |
| GET | `/financials/payables/:id/documents/:documentId/file` | Sesión | financiero | finanzas read |
| POST | `/financials/payables/:id/payments` | Sesión | financiero | finanzas write |
| POST | `/financials/payables/:id/void` | Sesión | financiero | finanzas write |
| GET | `/financials/payment-corrections/:kind/:paymentId` | Sesión | financiero | finanzas read |
| POST | `/financials/payment-corrections/:kind/:paymentId` | Sesión | financiero | finanzas write |
| POST | `/financials/payroll-adjustments/:id/reverse` | Sesión | financiero | finanzas approve |
| POST | `/financials/payroll-adjustments/:id/reverse-addition` | Sesión | financiero | finanzas write |
| POST | `/financials/payroll-contracts` | Sesión | financiero | finanzas write |
| PATCH | `/financials/payroll-contracts/:id` | Sesión | financiero | finanzas write |
| GET | `/financials/payroll-contracts/:id/periods` | Sesión | financiero | finanzas read |
| POST | `/financials/payroll-contracts/:id/periods` | Sesión | financiero | finanzas write |
| GET | `/financials/payroll-ledger` | Sesión | financiero | finanzas read |
| PATCH | `/financials/payroll-payments/:paymentId` | Sesión | financiero | finanzas write |
| POST | `/financials/payroll-payments/:paymentId/reverse` | Sesión | financiero | finanzas approve |
| POST | `/financials/payroll-payments/:paymentId/split` | Sesión | financiero | finanzas approve |
| GET | `/financials/payroll-transactions/:id/additions` | Sesión | financiero | finanzas read |
| POST | `/financials/payroll-transactions/:id/additions` | Sesión | financiero | finanzas write |
| POST | `/financials/payroll-transactions/:id/approve` | Sesión | financiero | finanzas approve |
| GET | `/financials/payroll-transactions/:id/loan-deductions` | Sesión | financiero | finanzas read |
| POST | `/financials/payroll-transactions/:id/loan-deductions` | Sesión | financiero | finanzas approve |
| POST | `/financials/payroll-transactions/:id/pay` | Sesión | financiero | finanzas approve |
| GET | `/financials/payroll-transactions/:id/payment-candidates` | Sesión | financiero | finanzas read |
| POST | `/financials/payroll-transactions/:id/reprice` | Sesión | financiero | finanzas write |
| POST | `/financials/payroll-transactions/:id/reverse-period` | Sesión | financiero | finanzas approve |
| PATCH | `/financials/payroll-transactions/:id/service-period` | Sesión | financiero | finanzas approve |
| POST | `/financials/payroll-transactions/:id/sync-contract` | Sesión | financiero | finanzas write |
| POST | `/financials/payroll/periods` | Sesión | financiero | finanzas write |
| GET | `/financials/periods` | Sesión | financiero | finanzas read |
| POST | `/financials/periods/close` | Sesión | financiero | finanzas approve |
| POST | `/financials/periods/reopen` | Sesión | financiero | finanzas admin |
| POST | `/financials/person-links/:id/reverse` | Sesión | financiero | finanzas write |
| GET | `/financials/receivable-adjustments` | Sesión | financiero | finanzas read |
| PATCH | `/financials/receivable-payments/:paymentId` | Sesión | financiero | finanzas write |
| POST | `/financials/receivable-payments/:paymentId/documents` | Sesión | financiero | finanzas write |
| GET | `/financials/receivable-payments/:paymentId/documents/:documentId/file` | Sesión | financiero | finanzas read |
| POST | `/financials/receivable-payments/:paymentId/reverse` | Sesión | financiero | finanzas write |
| POST | `/financials/receivables` | Sesión | financiero | finanzas write |
| GET | `/financials/receivables-ledger` | Sesión | financiero | finanzas read |
| DELETE | `/financials/receivables/:id` | Sesión | financiero | finanzas write |
| PATCH | `/financials/receivables/:id` | Sesión | financiero | finanzas write |
| GET | `/financials/receivables/:id/barter-options` | Sesión | financiero | finanzas read |
| POST | `/financials/receivables/:id/collection-archive` | Sesión | financiero | finanzas write |
| GET | `/financials/receivables/:id/document` | Sesión | financiero | finanzas read |
| PUT | `/financials/receivables/:id/document` | Sesión | financiero | finanzas write |
| POST | `/financials/receivables/:id/external-document` | Sesión | financiero | finanzas write |
| POST | `/financials/receivables/:id/issue` | Sesión | financiero | finanzas write |
| GET | `/financials/receivables/:id/offset-options` | Sesión | financiero | finanzas read |
| POST | `/financials/receivables/:id/payments` | Sesión | financiero | finanzas write |
| POST | `/financials/receivables/:id/settlements` | Sesión | financiero | finanzas write |
| GET | `/financials/records` | Sesión | financiero | finanzas read |
| POST | `/financials/records` | Sesión | financiero | finanzas write |
| PATCH | `/financials/records/:id` | Sesión | financiero | finanzas write |
| PUT | `/financials/records/:id/allocations` | Sesión | financiero | finanzas write |
| POST | `/financials/records/:id/documents` | Sesión | financiero | finanzas write |
| GET | `/financials/records/:id/documents/:documentId/file` | Sesión | financiero | finanzas read |
| POST | `/financials/records/:id/documents/:documentId/void` | Sesión | financiero | finanzas write |
| POST | `/financials/records/:id/void` | Sesión | financiero | finanzas write |
| GET | `/financials/third-parties` | Sesión | financiero | finanzas read |
| POST | `/financials/third-parties` | Sesión | financiero | finanzas write |
| PATCH | `/financials/third-parties/:id` | Sesión | financiero | finanzas write |
| POST | `/financials/third-parties/:id/merge` | Sesión | financiero | finanzas write |
| GET | `/financials/third-parties/:id/merge-review` | Sesión | financiero | finanzas read |
| GET | `/financials/third-parties/:id/person` | Sesión | financiero | finanzas read |
| POST | `/financials/third-parties/:id/person` | Sesión | financiero | finanzas write |
| POST | `/fireflies/graphql` | Sesión | — | módulo minutas |
| GET | `/general-chat` | Sesión | — | — |
| POST | `/general-chat` | Sesión | — | — |
| GET | `/global-announcements` | Sesión | — | — |
| POST | `/global-announcements` | Sesión | — | MANAGER |
| DELETE | `/global-announcements/:id` | Sesión | — | MANAGER |
| GET | `/health` | Pública · estado del servicio | — | — |
| GET | `/health/ai` | Pública · estado de IA | — | — |
| POST | `/important-notices/:id/acknowledge` | Sesión | completo | — |
| POST | `/important-notices/:id/close` | Sesión | completo | — |
| POST | `/important-notices/:id/follow-up` | Sesión | completo | — |
| POST | `/important-notices/:id/schedule-follow-up` | Sesión | completo | — |
| POST | `/important-notices/:id/shown` | Sesión | completo | — |
| POST | `/important-notices/:id/snooze` | Sesión | completo | — |
| GET | `/important-notices/current` | Sesión | completo | — |
| POST | `/incident-reports` | Sesión | — | miembro activo |
| GET | `/league` | Sesión | completo | — |
| POST | `/league/kudos` | Sesión | completo | — |
| POST | `/league/meetings` | Sesión | completo | — |
| POST | `/league/meetings/cameras` | Sesión | completo | — |
| GET | `/league/recognitions` | Sesión | completo | — |
| POST | `/login` | Credenciales de ingreso | — | — |
| POST | `/login/mfa` | Desafío de ingreso y segundo factor | — | — |
| GET | `/manager/bria-memory` | Sesión | completo | módulo manager + MANAGER |
| GET | `/manager/bria-memory/search` | Sesión | completo | módulo manager + MANAGER |
| POST | `/manager/bria-memory/sync` | Sesión | completo | módulo manager + MANAGER |
| GET | `/manager/decisions` | Sesión | completo | módulo manager + MANAGER |
| GET | `/manager/decisions/pulse` | Sesión | completo | módulo manager + MANAGER |
| POST | `/manager/decisions/respond` | Sesión | completo | módulo manager + MANAGER |
| GET | `/manager/meeting-tasks` | Sesión | minutas + gestion | módulo manager + MANAGER |
| POST | `/manager/meeting-tasks/discard` | Sesión | minutas + gestion | módulo manager + MANAGER |
| GET | `/manager/observer-signals` | Sesión | completo | módulo manager + MANAGER |
| PATCH | `/manager/observer-signals/:id` | Sesión | completo | módulo manager + MANAGER |
| POST | `/manager/observer-signals/sync` | Sesión | completo | módulo manager + MANAGER |
| GET | `/manager/rhythm` | Sesión | gestion | módulo manager + MANAGER |
| POST | `/manager/rhythm/assignment-preview` | Sesión | gestion | módulo manager + MANAGER |
| GET | `/manager/rhythm/load` | Sesión | gestion | módulo manager + MANAGER |
| GET | `/manager/rhythm/reading` | Sesión | gestion + completo | módulo manager + MANAGER |
| POST | `/manager/rhythm/reading` | Sesión | gestion + completo | módulo manager + MANAGER |
| GET | `/manager/task-analytics` | Sesión | gestion | módulo manager + MANAGER |
| GET | `/meta/webhook` | Token de verificación del proveedor | — | — |
| POST | `/meta/webhook` | Firma del proveedor | — | — |
| GET | `/metrics/quality-streak` | Sesión | gestion | — |
| GET | `/minutes` | Sesión | — | módulo minutas |
| DELETE | `/minutes/:id` | Sesión | — | módulo minutas + MANAGER |
| GET | `/minutes/:id` | Sesión | — | módulo minutas |
| DELETE | `/minutes/:id/permanent` | Sesión | — | módulo minutas + MANAGER |
| PATCH | `/minutes/:id/restore` | Sesión | — | módulo minutas + MANAGER |
| POST | `/minutes/fireflies/webhook` | Firma del proveedor | minutas | — |
| POST | `/minutes/sync` | Sesión | — | módulo minutas + MANAGER |
| GET | `/minutes/trash` | Sesión | — | módulo minutas + MANAGER |
| GET | `/notifications` | Sesión | completo | — |
| POST | `/notifications` | Sesión | completo | MANAGER |
| PATCH | `/notifications/:id/read` | Sesión | completo | — |
| PATCH | `/notifications/preferences` | Sesión | completo | — |
| POST | `/notifications/read-all` | Sesión | completo | — |
| POST | `/password-reset/confirm` | Código de recuperación | — | — |
| POST | `/password-reset/request` | Solicitud pública de recuperación | — | — |
| GET | `/platform-health` | Sesión | completo | ADMIN |
| GET | `/production-days/by-event/:eventId` | Sesión | — | módulo actividad |
| PUT | `/production-days/by-event/:eventId/client` | Sesión | — | módulo actividad |
| PUT | `/production-days/by-event/:eventId/evidence` | Sesión | — | módulo actividad |
| GET | `/production-days/by-task/:taskId` | Sesión | — | módulo gestion |
| PUT | `/production-days/by-task/:taskId/evidence` | Sesión | — | módulo gestion |
| GET | `/production-days/clients` | Sesión | — | módulo actividad |
| POST | `/public/commercial-request` | Formulario público · consentimiento | crm | — |
| GET | `/public/commercial-request/config` | Pública · aviso de privacidad del formulario | crm | — |
| GET | `/public/parrilla/:token` | Enlace de la parrilla compartida | parrillas | — |
| POST | `/public/parrilla/:token/items/:id/approve` | Enlace de la parrilla compartida | parrillas | — |
| POST | `/public/parrilla/:token/items/:id/comment` | Enlace de la parrilla compartida | parrillas | — |
| GET | `/public/parrilla/:token/items/:id/final-assets/:assetId` | Enlace de la parrilla compartida | parrillas | — |
| GET | `/push/status` | Sesión | completo | — |
| DELETE | `/push/subscriptions` | Sesión | completo | — |
| POST | `/push/subscriptions` | Sesión | completo | — |
| PATCH | `/push/subscriptions/preferences` | Sesión | completo | — |
| GET | `/quotations` | Sesión | cotizaciones | módulo cotizaciones |
| POST | `/quotations` | Sesión | cotizaciones | módulo cotizaciones |
| DELETE | `/quotations/:id` | Sesión | cotizaciones | módulo cotizaciones |
| GET | `/quotations/:id` | Sesión | cotizaciones | módulo cotizaciones |
| PUT | `/quotations/:id` | Sesión | cotizaciones | módulo cotizaciones |
| POST | `/quotations/:id/accept` | Sesión | cotizaciones | módulo cotizaciones |
| GET | `/quotations/:id/email-draft` | Sesión | cotizaciones | módulo cotizaciones |
| GET | `/quotations/:id/files/:fileId` | Sesión | cotizaciones | módulo cotizaciones |
| DELETE | `/quotations/:id/internal-review` | Sesión | cotizaciones | módulo cotizaciones |
| GET | `/quotations/:id/internal-review` | Sesión | cotizaciones | módulo cotizaciones |
| POST | `/quotations/:id/internal-review` | Sesión | cotizaciones | módulo cotizaciones |
| POST | `/quotations/:id/internal-review/answer` | Sesión | cotizaciones | módulo cotizaciones |
| DELETE | `/quotations/:id/lock` | Sesión | cotizaciones | módulo cotizaciones |
| POST | `/quotations/:id/lock` | Sesión | cotizaciones | módulo cotizaciones |
| GET | `/quotations/:id/pdf` | Sesión | cotizaciones | módulo cotizaciones |
| POST | `/quotations/:id/reject` | Sesión | cotizaciones | módulo cotizaciones |
| POST | `/quotations/:id/reopen` | Sesión | cotizaciones | módulo cotizaciones |
| POST | `/quotations/:id/restore` | Sesión | cotizaciones | módulo cotizaciones |
| POST | `/quotations/:id/send` | Sesión | cotizaciones | módulo cotizaciones |
| DELETE | `/quotations/:id/working-copy` | Sesión | cotizaciones | módulo cotizaciones |
| GET | `/quotations/:id/working-copy` | Sesión | cotizaciones | módulo cotizaciones |
| PUT | `/quotations/:id/working-copy` | Sesión | cotizaciones | módulo cotizaciones |
| GET | `/quotations/catalog` | Sesión | cotizaciones | módulo cotizaciones |
| GET | `/quotations/exchange-rate` | Sesión | cotizaciones | módulo cotizaciones |
| POST | `/quotations/files` | Sesión | cotizaciones | módulo cotizaciones |
| GET | `/quotations/issuer` | Sesión | cotizaciones | módulo cotizaciones |
| GET | `/quotations/public/:uuid_slug` | Enlace de la cotización compartida | cotizaciones | — |
| POST | `/quotations/public/:uuid_slug/accept` | Enlace de la cotización compartida | cotizaciones | — |
| GET | `/quotations/public/:uuid_slug/files/:fileId` | Enlace de la cotización compartida | cotizaciones | — |
| POST | `/quotations/review` | Sesión | cotizaciones | módulo cotizaciones |
| GET | `/quotations/reviewers` | Sesión | cotizaciones | módulo cotizaciones |
| GET | `/quotations/trash-access` | Sesión | cotizaciones | módulo cotizaciones |
| POST | `/recognitions/:id/acknowledge` | Sesión | completo | — |
| POST | `/recognitions/claim` | Sesión | completo | — |
| POST | `/report-pdf/render` | Sesión | — | módulo minutas |
| GET | `/reports` | Sesión | — | módulo reportes |
| GET | `/reports/:reportId` | Sesión | — | módulo reportes |
| POST | `/reports/:reportId/analyze` | Sesión | — | módulo reportes |
| POST | `/reports/:reportId/generate-narrative` | Sesión | — | módulo reportes |
| PATCH | `/reports/:reportId/metrics` | Sesión | — | módulo reportes |
| PATCH | `/reports/:reportId/observations` | Sesión | — | módulo reportes |
| GET | `/reports/:reportId/pdf` | Sesión | — | módulo reportes |
| GET | `/reports/:reportId/preview` | Sesión | — | módulo reportes |
| POST | `/reports/:reportId/publish` | Sesión | — | módulo reportes |
| POST | `/reports/:reportId/reopen` | Sesión | — | módulo reportes |
| POST | `/reports/extract-metrics` | Sesión | — | módulo reportes |
| POST | `/reports/generate` | Sesión | — | módulo reportes |
| GET | `/reports/image-proxy` | Sesión | — | módulo reportes |
| POST | `/reports/meta/ad-accounts` | Sesión | — | módulo reportes + MANAGER |
| GET | `/reports/meta/ad-accounts/:adAccountId/campaigns` | Sesión | — | módulo reportes + MANAGER |
| DELETE | `/reports/meta/ad-accounts/:id` | Sesión | — | módulo reportes + MANAGER |
| GET | `/reports/meta/ad-accounts/available` | Sesión | — | módulo reportes + MANAGER |
| GET | `/reports/meta/sources` | Sesión | — | módulo reportes |
| GET | `/reports/pipeline-status` | Sesión | — | módulo reportes |
| GET | `/service-health` | Sesión | completo | ADMIN |
| POST | `/service-health/run` | Sesión | completo | ADMIN |
| GET | `/service-health/summary` | Sesión | completo | ADMIN |
| GET | `/services` | Sesión | cotizaciones | módulo cotizaciones |
| POST | `/services` | Sesión | cotizaciones | MANAGER |
| GET | `/services-catalog` | Redirección al catálogo autenticado | cotizaciones | — |
| DELETE | `/services/:id` | Sesión | cotizaciones | MANAGER |
| PUT | `/services/:id` | Sesión | cotizaciones | MANAGER |
| GET | `/services/export` | Sesión | cotizaciones | MANAGER |
| POST | `/services/import` | Sesión | cotizaciones | MANAGER |
| POST | `/services/import/preview` | Sesión | cotizaciones | MANAGER |
| GET | `/social/accounts` | Sesión | — | módulo parrillas |
| DELETE | `/social/accounts/:accountId` | Sesión | — | módulo parrillas + MANAGER |
| GET | `/social/accounts/available` | Sesión | — | módulo parrillas + MANAGER |
| POST | `/social/accounts/link` | Sesión | — | módulo parrillas + MANAGER |
| PUT | `/social/items/:itemId/pages` | Sesión | — | módulo parrillas |
| POST | `/social/linkedin/exchange` | Sesión | — | módulo parrillas + MANAGER |
| POST | `/social/linkedin/link` | Sesión | — | módulo parrillas + MANAGER |
| POST | `/social/linkedin/start` | Sesión | — | módulo parrillas + MANAGER |
| GET | `/social/linkedin/status` | Sesión | — | módulo parrillas + MANAGER |
| POST | `/social/meta/exchange` | Sesión | — | módulo parrillas + MANAGER |
| POST | `/social/meta/link` | Sesión | — | módulo parrillas + MANAGER |
| POST | `/social/meta/start` | Sesión | — | módulo parrillas + MANAGER |
| GET | `/social/meta/status` | Sesión | — | módulo parrillas + MANAGER |
| GET | `/social/publications` | Sesión | — | módulo parrillas |
| POST | `/social/publications` | Sesión | — | módulo parrillas |
| DELETE | `/social/publications/:publicationId` | Sesión | — | módulo parrillas |
| POST | `/social/publications/:publicationId/reopen` | Sesión | — | módulo parrillas |
| POST | `/social/publications/:publicationId/retry` | Sesión | — | módulo parrillas |
| GET | `/social/tiktok/creator-info` | Sesión | — | módulo parrillas |
| POST | `/social/tiktok/exchange` | Sesión | — | módulo parrillas + MANAGER |
| POST | `/social/tiktok/link` | Sesión | — | módulo parrillas + MANAGER |
| POST | `/social/tiktok/start` | Sesión | — | módulo parrillas + MANAGER |
| GET | `/social/tiktok/status` | Sesión | — | módulo parrillas + MANAGER |
| GET | `/special-projects` | Sesión | — | módulo proyectos |
| POST | `/special-projects` | Sesión | — | módulo proyectos |
| DELETE | `/special-projects/:projectId` | Sesión | — | módulo proyectos |
| GET | `/special-projects/:projectId` | Sesión | — | módulo proyectos |
| PUT | `/special-projects/:projectId` | Sesión | — | módulo proyectos |
| POST | `/special-projects/:projectId/blockers` | Sesión | — | módulo proyectos |
| DELETE | `/special-projects/:projectId/blockers/:blockerId` | Sesión | — | módulo proyectos |
| POST | `/special-projects/:projectId/blockers/:blockerId/resolved` | Sesión | — | módulo proyectos |
| POST | `/special-projects/:projectId/milestones` | Sesión | — | módulo proyectos |
| DELETE | `/special-projects/:projectId/milestones/:milestoneId` | Sesión | — | módulo proyectos |
| PUT | `/special-projects/:projectId/milestones/:milestoneId` | Sesión | — | módulo proyectos |
| POST | `/special-projects/:projectId/milestones/:milestoneId/done` | Sesión | — | módulo proyectos |
| GET | `/special-projects/:projectId/task-search` | Sesión | — | módulo proyectos |
| POST | `/special-projects/:projectId/tasks` | Sesión | — | módulo proyectos |
| DELETE | `/special-projects/:projectId/tasks/:taskId` | Sesión | — | módulo proyectos |
| GET | `/special-projects/options` | Sesión | — | módulo proyectos |
| GET | `/talent-radar/member/:memberId` | Sesión | radar | en parcial: radar + MANAGER |
| POST | `/talent-radar/member/:memberId/ai-insights` | Sesión | radar | en parcial: radar + MANAGER |
| PUT | `/talent-radar/member/:memberId/avatar` | Sesión | radar | en parcial: radar + MANAGER |
| GET | `/talent-radar/member/:memberId/avatar-image` | Lectura de imagen sin sesión¹ | radar | en parcial: radar |
| GET | `/talent-radar/summary` | Sesión | radar | en parcial: radar + MANAGER |
| GET | `/tasks` | Sesión | — | módulo gestion |
| POST | `/tasks` | Sesión | — | módulo gestion |
| DELETE | `/tasks/:taskId` | Sesión | — | módulo gestion + visibilidad de la tarea |
| GET | `/tasks/:taskId` | Sesión | — | módulo gestion + visibilidad de la tarea |
| PATCH | `/tasks/:taskId` | Sesión | — | módulo gestion + visibilidad de la tarea |
| POST | `/tasks/:taskId/alert-interaction` | Sesión | — | módulo gestion |
| GET | `/tasks/:taskId/attachments/:attachmentId/download` | Sesión | — | módulo gestion + visibilidad de la tarea |
| GET | `/tasks/:taskId/attachments/:attachmentId/file` | Sesión | — | módulo gestion + visibilidad de la tarea |
| GET | `/tasks/:taskId/comments` | Sesión | — | módulo gestion + visibilidad de la tarea |
| POST | `/tasks/:taskId/comments` | Sesión | — | módulo gestion + visibilidad de la tarea |
| DELETE | `/tasks/:taskId/comments/:commentId` | Sesión | — | módulo gestion + visibilidad de la tarea |
| PATCH | `/tasks/:taskId/comments/:commentId` | Sesión | — | módulo gestion + visibilidad de la tarea |
| GET | `/tasks/:taskId/comments/:commentId/download` | Sesión | — | módulo gestion + visibilidad de la tarea |
| GET | `/tasks/:taskId/comments/:commentId/file` | Sesión | — | módulo gestion + visibilidad de la tarea |
| POST | `/tasks/:taskId/comments/:commentId/reactions` | Sesión | — | módulo gestion + visibilidad de la tarea |
| POST | `/tasks/:taskId/declared-time` | Sesión | — | módulo gestion + visibilidad de la tarea |
| GET | `/tasks/:taskId/deliverables` | Sesión | — | módulo gestion + visibilidad de la tarea |
| POST | `/tasks/:taskId/deliverables` | Sesión | — | módulo gestion + visibilidad de la tarea |
| GET | `/tasks/:taskId/deliverables/:fileId/download` | Sesión | — | módulo gestion + visibilidad de la tarea |
| GET | `/tasks/:taskId/deliverables/:fileId/file` | Sesión | — | módulo gestion + visibilidad de la tarea |
| POST | `/tasks/:taskId/deliverables/confirm` | Sesión | — | módulo gestion + visibilidad de la tarea |
| POST | `/tasks/:taskId/deliverables/direct-upload` | Sesión | — | módulo gestion + visibilidad de la tarea |
| PUT | `/tasks/:taskId/deliverables/order` | Sesión | — | módulo gestion + visibilidad de la tarea |
| POST | `/tasks/:taskId/focus-extension` | Sesión | — | módulo gestion + visibilidad de la tarea |
| GET | `/tasks/:taskId/follow-status` | Sesión | — | módulo gestion |
| GET | `/tasks/:taskId/history` | Sesión | — | módulo gestion + visibilidad de la tarea |
| PATCH | `/tasks/:taskId/participants/:memberId` | Sesión | — | módulo gestion + visibilidad de la tarea |
| POST | `/tasks/:taskId/returned-reminder/snooze` | Sesión | — | módulo gestion + visibilidad de la tarea |
| POST | `/tasks/:taskId/toggle-follow` | Sesión | — | módulo gestion |
| POST | `/tasks/:taskId/trace-open` | Sesión | — | módulo gestion |
| POST | `/tasks/:taskId/work-confirmation` | Sesión | — | módulo gestion + visibilidad de la tarea |
| GET | `/tasks/:taskId/work-history` | Sesión | — | módulo gestion + visibilidad de la tarea |
| POST | `/tasks/:taskId/work-sessions/:sessionId/correction` | Sesión | — | módulo gestion + visibilidad de la tarea |
| POST | `/tasks/:taskId/work/pause` | Sesión | — | módulo gestion + visibilidad de la tarea |
| POST | `/tasks/:taskId/work/start` | Sesión | — | módulo gestion + visibilidad de la tarea |
| GET | `/tasks/:taskId/work/team` | Sesión | — | módulo gestion + visibilidad de la tarea |
| GET | `/tasks/completed` | Sesión | — | módulo gestion |
| POST | `/tasks/reorder` | Sesión | — | módulo gestion |
| GET | `/tasks/returned-alerts` | Sesión | — | módulo gestion |
| POST | `/tasks/upload-temp` | Sesión | — | módulo gestion |
| GET | `/tasks/work-alerts` | Sesión | — | módulo gestion |
| GET | `/team` | Sesión | directorio o selector² | directorio o selector² |
| POST | `/team` | Sesión | equipo | en parcial: equipo + ADMIN |
| GET | `/team-chat-media/:messageId/:attachmentId` | Pase del mensaje y adjunto | — | — |
| GET | `/team-chat/channels` | Sesión | — | — |
| POST | `/team-chat/channels` | Sesión | — | — |
| PATCH | `/team-chat/channels/:id` | Sesión | — | — |
| POST | `/team-chat/channels/:id/forward` | Sesión | — | — |
| GET | `/team-chat/channels/:id/members` | Sesión | — | — |
| GET | `/team-chat/channels/:id/messages` | Sesión | — | — |
| POST | `/team-chat/channels/:id/messages` | Sesión | — | — |
| PUT | `/team-chat/channels/:id/muted` | Sesión | — | — |
| POST | `/team-chat/channels/:id/read` | Sesión | — | — |
| POST | `/team-chat/channels/:id/uploads` | Sesión | — | — |
| GET | `/team-chat/events` | Sesión | — | — |
| DELETE | `/team-chat/messages/:id` | Sesión | — | — |
| GET | `/team-chat/messages/:id` | Sesión | — | — |
| PATCH | `/team-chat/messages/:id` | Sesión | — | — |
| PUT | `/team-chat/messages/:id/reactions` | Sesión | — | — |
| POST | `/team-chat/messages/:messageId/attachments/:attachmentId/access` | Sesión | — | — |
| GET | `/team-chat/roster` | Sesión | — | — |
| DELETE | `/team/:id` | Sesión | equipo | en parcial: equipo + ADMIN |
| PUT | `/team/:id` | Sesión | equipo | en parcial: equipo + ADMIN |
| POST | `/team/:id/initial-access` | Sesión | equipo | en parcial: equipo + ADMIN |
| PATCH | `/team/member/status-message` | Sesión | equipo | en parcial: equipo |
| PUT | `/user/avatar` | Sesión | — | — |
| DELETE | `/user/mfa` | Sesión | — | — |
| GET | `/user/mfa` | Sesión | — | — |
| POST | `/user/mfa/confirm` | Sesión | — | — |
| POST | `/user/mfa/recovery-codes` | Sesión | — | — |
| POST | `/user/mfa/reset/:userId` | Sesión | — | ADMIN |
| POST | `/user/mfa/setup` | Sesión | — | — |
| GET | `/user/notes` | Sesión | — | cuenta propia |
| POST | `/user/notes` | Sesión | — | cuenta propia |
| DELETE | `/user/notes/:id` | Sesión | — | cuenta propia |
| PUT | `/user/notes/:id` | Sesión | — | cuenta propia |
| GET | `/user/onboarding` | Sesión | — | — |
| POST | `/user/onboarding` | Sesión | — | — |
| PUT | `/user/password` | Sesión | — | — |
| GET | `/user/profile` | Sesión | — | cuenta propia |
| PUT | `/user/profile` | Sesión | — | cuenta propia |
| GET | `/user/profile/:userId` | Sesión | equipo | en parcial: equipo + ADMIN |
| PUT | `/user/profile/:userId` | Sesión | equipo | en parcial: equipo + ADMIN |
| POST | `/users` | Sesión | — | ADMIN |
| GET | `/vault/credentials` | Sesión | completo | MANAGER |
| POST | `/vault/credentials` | Sesión | completo | MANAGER |
| GET | `/vault/credentials/:id` | Sesión | completo | MANAGER |
| PATCH | `/vault/credentials/:id` | Sesión | completo | MANAGER |
| POST | `/vault/credentials/:id/retire` | Sesión | completo | MANAGER |
| POST | `/vault/credentials/:id/reveal` | Sesión | completo | MANAGER |
| GET | `/vault/credentials/:id/reveals` | Sesión | completo | MANAGER |
| POST | `/vault/requests/:id/decision` | Sesión | completo | MANAGER |
| GET | `/whatsapp/webhook` | Token de verificación del proveedor | completo | — |
| POST | `/whatsapp/webhook` | Firma del proveedor | completo | — |

## Reproducir la matriz

Ejecuta `node scripts/permission-matrix.mjs` para regenerar este documento y `node scripts/permission-matrix.mjs --check` para comparar con el árbol actual. La verificación devuelve error si cambia una fila, la política descrita o un valor predeterminado. Las pruebas de permisos del piloto se ejecutan con `node --test tests/pilotRoutePermissions.test.js`. Los permisos evaluados dentro de los servicios requieren sus respectivas pruebas de comportamiento.
