# Salud de Intelligence y preparación para venderla a otras agencias

**30 de noviembre de 2026 · Revisión de `main` en `61b1d484` · 5,2/10 · 25 de 47 criterios cumplidos**

**Seguimiento del mismo día, en la copia de trabajo.** Tras organizar las reglas por módulo y separar responsabilidades en Perfil y Chat, Organización del código pasó de 3,3 a **5,0/10** y el indicador general de 5,2 a **5,4/10** (26 de 47). Quedan 16 archivos por encima de 800 líneas y 72 scripts de esquema en el arranque. La tabla siguiente conserva la medición inicial para comparar versiones. [Índice de reglas](../AGENTS.md)

Intelligence tiene una base para un piloto asistido. Ya cuenta con catálogo de módulos, permisos personales, una demo con datos ficticios y flujos para conectar cuentas sociales. **La entrega comercial repetible sigue pendiente.** Hoy hay tres obstáculos inmediatos. El paquete de instalación incluye material propio de Brain Studio, el catálogo de módulos carece de una selección por agencia y la conexión inicial de Meta depende de una credencial global del despliegue.

**Después de implementar las migraciones y los controles de CI**, la copia de trabajo alcanza **8,3/10 en Organización y 5,9/10 en total** (28 de 47). El arranque comprueba el historial y aplica cero ajustes de esquema. En PostgreSQL 15 se verificaron instalación desde cero, adopción de una copia poblada, reintentos y ejecución concurrente. El ensayo independiente restauró un respaldo sintético del esquema anterior de `06db3f7a`, conservó usuario e historial y verificó la protección de auditoría. Siguen pendientes la activación en Railway y la confirmación de protección de `main` en GitHub. [Procedimiento](MIGRACIONES_DE_DESPLIEGUE.md)

**Preparación de la fusión.** El candidato incorpora los avisos de cierre y facturación de `main` en `71951008`. La migración `0004-project-delivery.sql` añade los datos de entrega de un proyecto y conserva los primeros 75 recibos del historial. La publicación en producción depende de configurar el comando previo de Railway y verificar los controles de la solicitud de fusión.

## Qué mide el 5,2

Ejecuté el medidor completo sobre 1.013 archivos de código de `src/` y `server.js`. Consultó además el lockfile, los scripts, CI y las confirmaciones registradas. Cada área pesa lo mismo en la nota general. El resultado coincide con las capturas del 28 de noviembre. Un criterio puede sumar por la presencia de un archivo de implementación o prueba. Una comprobación que no se puede ejecutar queda pendiente. [Medidor](../scripts/health-score.mjs) · [Metodología](HEALTH_SCORE.md) · [Confirmaciones](../scripts/health-score-manual.json)

| Área | Nota | Cumplidos | Evidencia que falta para cerrar la brecha |
|---|---:|---:|---|
| Producto | 6,7 | 4/6 | Guía de uso por módulo y alta de una agencia en un día sin tocar código. |
| Pruebas | 6,0 | 3/5 | Ejecutar recorridos críticos de navegador en cada cambio y medir la cobertura con alcance explícito. El umbral del proyecto es 80 %. |
| Permisos | 5,0 | 3/6 | Clasificar las rutas, documentar la matriz y comprobar denegaciones por rol, módulo y recurso. La captura anterior contaba 154 de 593 sin guardián clasificado. El entorno actual no pudo cargar el enrutador completo para actualizar esa cifra. Una ruta puede comprobar permisos dentro del servicio. |
| Seguridad | 8,0 | 8/10 | Falta acreditar una restauración reciente y una revisión externa sin hallazgos graves abiertos. |
| Organización del código | 3,3 | 2/6 | Hay 18 archivos sobre 800 líneas, 577.618 caracteres en las reglas del proyecto y 72 scripts de ajuste de base en el arranque. Falta un proceso de migraciones versionadas probado para actualizar varias instalaciones. |
| Operación | 3,8 | 3/8 | Falta evidencia vigente de despliegue automático, aviso externo recibido, procesos separados, dos réplicas sin interrupción y entorno estable de pruebas. |
| Lista para otro cliente | 3,3 | 2/6 | El medidor encuentra marca fija en 99 archivos y zona horaria fija en 80. Faltan una plantilla de alta y una segunda agencia configurada sin editar el código. |

Responsividad, accesibilidad, rendimiento percibido, contenido del paquete entregado, planes comerciales y autonomía por red quedan fuera de esas siete notas. Para estas dimensiones se indica qué se observó y qué falta medir.

## Qué recibiría otra agencia

**El primer bloqueo está en la entrega.** El Dockerfile usa `COPY . .` y el repositorio carece de un `.dockerignore` raíz. El inventario rastreado contiene dos libros identificados como finanzas de Brain Studio, un tarifario, 13 archivos de manuales de marca y 33 activos de marca. Esta comprobación se hizo por nombre y ruta. Fuera del modo demo, el arranque también intenta importar fichas de marcas de Brain Studio para clientes cuyos nombres coincidan. Antes de entregar una imagen o dar acceso al código, hay que delimitar los archivos redistribuibles, separar la importación y verificar el contenido efectivo del artefacto. [Dockerfile](../Dockerfile) · [Datos del proyecto](../data) · [Arranque](../server.js) · [Importador](../src/services/clientBrandImport.js)

**Para la primera venta recomiendo una instalación aislada por agencia, creada desde la misma versión.** La demo ya demuestra el patrón de código común y base separada. Correos de usuario y códigos de cliente tienen unicidad global en la base actual. Una instalación por agencia permite conservar esos supuestos mientras se prueba el producto. La plantilla debe asignar base, almacenamiento privado, llaves, dominio, copias de seguridad y conexiones propios. Una prueba concreta es registrar el mismo correo y el mismo código de cliente en dos agencias ficticias y verificar que cada una mantiene sus archivos, reportes, notificaciones y publicaciones. [Esquema](../prisma/schema.prisma) · [Demo](VERSION_DEMO.md)

**Los 15 módulos del catálogo son un buen punto de partida para los planes.** Hoy se conceden por rol o persona. Para vender, por ejemplo, Gestión y Parrillas a una agencia, el acceso efectivo debe exigir **módulo contratado por la agencia y permiso de la persona**. Aplicarlo al menú, rutas directas, API, exportaciones y trabajos automáticos. El administrador de una agencia puede repartir lo contratado. Probar también qué ocurre con datos existentes y publicaciones pendientes al retirar un módulo. [Catálogo y permisos](../src/lib/platformModules.js) · [Contratos del catálogo](../tests/platformModules.test.js)

La configuración inicial debe cubrir marca, logotipos, dominio, emisor legal, moneda, idioma y zona horaria. La PWA, los correos, las cotizaciones y los PDF forman parte de la marca que recibe el cliente. Conviene distinguir la zona horaria operativa de la jurisdicción que determina festivos, plazos legales y reglas de nómina. Cambiar la primera no valida la segunda. [Manifiesto PWA](../public/manifest.webmanifest) · [Identidad legal](../src/components/public/legalEntity.js) · [Calendario colombiano](../src/lib/colombiaBusinessDays.js)

## Cuánto puede hacer la agencia con sus propias redes

| Red ofertada | Qué tiene hoy | Qué demostrar antes de incluirla en el contrato |
|---|---|---|
| Facebook | La ficha de cliente permite elegir páginas, programar contenido y seguir el resultado. La lista de páginas depende de un token global documentado como personal en la instalación actual. | La agencia autoriza sus propios activos, selecciona una página y publica una pieza aprobada. Reportes y Pautas usan únicamente los permisos que ella concedió. |
| Instagram | Comparte la conexión de Meta y requiere una cuenta profesional vinculada a una página de Facebook. | Mostrar qué cuenta quedará vinculada, explicar cómo corregir una vinculación incompleta y comprobar una publicación y su estado desde la cuenta piloto. |
| LinkedIn | Hay OAuth, selección explícita de página de empresa y gestión de vencimiento. La renovación automática depende del permiso concedido por el proveedor. | Registrar el retorno de la instalación y verificar autorización, primera publicación real y reconexión. La documentación deja pendientes las métricas en Reportes y la autorización del cliente mediante enlace sin usuario. |
| TikTok | Hay OAuth del dueño, confirmación de la cuenta, renovación y publicación de vídeo. | Verificar permisos, dominio, aprobación para publicación pública y una publicación autorizada. Fotos, carruseles y métricas en Reportes quedan fuera del alcance documentado actual. |

La documentación de Meta señala **el 30 de diciembre de 2026** como fin de acceso a datos que debía revisarse para la credencial actual. Verificar esa fecha con el titular protege la continuidad de Brain Studio mientras se prepara la conexión independiente. La desconexión implementada desactiva la cuenta y cancela publicaciones programadas, pero conserva la credencial cifrada. Completar la retirada de credenciales y la revocación donde el proveedor la admita, incluyendo qué pasa si el proveedor está caído. Las autorizaciones y publicaciones reales de las redes requieren cuentas de prueba del titular. [Estado por red y configuración](SOCIAL_PUBLISHING.md) · [Desconexión](../src/services/socialAccountService.js) · [Reportes de Meta](../src/services/metaReportService.js) · [Pautas](../src/services/adBudgetMetaService.js)

## Seguridad, operación y licencias

- **Dependencias.** La auditoría del lockfile de producción informó 0 paquetes afectados por avisos críticos, 0 por altos y 10 por moderados. La lista de excepciones está vacía. La comprobación de licencias pasó con el inventario documental desactualizado y 15 entradas pendientes de decisión, principalmente binarios asociados a libvips y `web-push`. Al elegir entre servicio alojado y entrega de una imagen, revisar las obligaciones de la modalidad elegida y los derechos sobre los activos incluidos. [Política de licencias](../scripts/license-policy.json) · [Inventario](INVENTARIO_DE_LICENCIAS.md)
- **Acceso y credenciales.** Hay MFA, bóveda cifrada, auditoría y limitación de intentos. La obligatoriedad de MFA depende de la configuración y los contadores de intentos viven por proceso. La sesión web guarda credenciales de sesión en Web Storage. Antes del piloto, verificar MFA obligatorio para administradores, vencimiento y revocación de sesiones, y rotación de claves con lectura de registros previos. Las credenciales sociales usan un helper de cifrado distinto al de la bóveda. Revisar su integridad criptográfica y su plan de rotación. [Política MFA](../src/lib/mfaPolicy.js) · [Limitación de intentos](../src/lib/authRateLimit.js) · [Sesión](../src/context/AuthContext.jsx) · [Cifrado de integraciones](../src/utils/encryption.js)
- **Recuperación y privacidad.** Restaurar base, objetos privados y las claves necesarias en un entorno aislado. Abrir un adjunto y un registro cifrado, verificar que las colas restauradas no reenvían publicaciones, cronometrar la recuperación y registrar cuántos datos se perderían. Acordar por agencia plazos de conservación, exportación y baja, así como responsables de atender incidentes y solicitudes de titulares. [Confirmaciones operativas](../scripts/health-score-manual.json) · [Programa de seguridad](seguridad-ia/01-programa.md)
- **Disponibilidad.** Existe un vigilante externo programado cada diez minutos. Falta constancia de recepción del aviso. La API verifica PostgreSQL al iniciar, pero `/api/health` devuelve `ok` sin volver a consultar la base en cada petición. Probar una interrupción controlada distinguiendo proceso vivo, servicio listo y recorrido de usuario. Muchos trabajos programados arrancan dentro de cada proceso HTTP. Publicación social ya dispone de un mecanismo para reclamar trabajos. Verificar el resto antes de aumentar las réplicas. [Vigilante](../.github/workflows/uptime.yml) · [Servidor](../server.js) · [Publicador](../src/services/socialPublishingScheduler.js)

## Renovación visual, móvil y rendimiento

La plataforma ya tiene componentes reutilizables, temas claro y oscuro y rutas cargadas bajo demanda. Se puede renovar desde el sistema compartido y conservar el comportamiento conocido de los módulos. El panel de las capturas usa botones de área, informa del estado expandido y escribe «Cumplido» o «Pendiente». El botón principal compartido, en cambio, presenta texto blanco sobre cian a **3,19:1** en reposo y **3,97:1** al pasar el puntero. Con su texto normal de 14 px, WCAG AA pide **4,5:1**. Corregir el par de colores en el componente tiene alcance transversal. [Botón](../src/components/ui/button.jsx) · [Panel](../src/components/modules/PlatformHealthScorePanel.jsx) · [Rutas](../src/App.jsx)

Probé en Chromium el **inicio de sesión original y el panel de tus capturas**, con sus componentes React y CSS de Tailwind, en 320, 390, 768 y 1440 px, en claro y oscuro. Las siete tarjetas abrieron por teclado en las ocho combinaciones (56 aperturas). En la entrada funcionó abrir «Olvidé mi contraseña» y volver. Ambas pantallas quedaron dentro del ancho disponible. El panel usó una sesión de muestra y el JSON del medidor local. La prueba de entrada cubrió navegación y presentación. El envío de credenciales y la recuperación por correo requieren validación con el backend. [Inicio de sesión](../src/components/Login.jsx) · [Panel](../src/components/modules/PlatformHealthScorePanel.jsx)

En esa prueba, el texto de 16 px de **«Acceder»** también presentó un contraste de **3,19:1**. En móvil de 390 px y con caché fría, Chromium descargó **1.621.428 bytes** de la imagen de portada de escritorio, aunque su contenedor estaba oculto. Dos mejoras con aceptación directa son usar una combinación que alcance 4,5:1 y hacer que en móvil se solicite solo la imagen que se muestra. Esta medición identifica la transferencia evitable. La latencia de producción queda por medir. [Entrada y portada](../src/components/Login.jsx)

La página pública sin conexión pasó las mismas ocho combinaciones. Cargó su icono y el botón de reintento recibió foco con Tab y tuvo 44 px de alto. También pasaron 15 pruebas de contratos de diseño y accesibilidad. Quedan por medir más pantallas autenticadas con datos representativos, zoom, navegación con lector de pantalla y Safari móvil. [Pantalla sin conexión](../public/offline.html) · [Pruebas de navegador](../tests/browser)

Para la renovación empezaría por **iniciar sesión → elegir cliente → abrir parrilla → conectar una red → programar una pieza → leer el resultado**. Es el recorrido que una agencia compradora necesita entender de principio a fin. Repetirlo con dos marcas, nombres largos, datos vacíos y poblados, errores recuperables, teclado y táctil. Verificar que sigue siendo posible llegar al botón principal en un teléfono pequeño y que el foco y los mensajes explican qué ocurrió. Añadir un segundo recorrido de tareas o finanzas para incluir tablas, filtros y formularios densos.

Rendimiento global queda **sin medir**. Como objetivos propuestos para ese piloto, usar LCP ≤ 2,5 s, INP ≤ 200 ms y CLS ≤ 0,1 en el percentil 75, por separado en móvil y escritorio cuando haya tráfico suficiente. Antes, establecer una línea base de laboratorio reproducible para las dos rutas elegidas y registrar el tiempo hasta poder interactuar y hasta que se confirme la operación. Una captura de escritorio por sí sola no permite estimar esos valores.

## Orden de trabajo y evidencia de cierre

| Prioridad | Entrega | Cuándo darla por hecha |
|---|---|---|
| 1 · Antes de compartir código, imagen o accesos | Paquete limpio y primera agencia aislada | Inspección del artefacto sin archivos internos de Brain Studio, aprovisionamiento desde una etiqueta común, secretos y almacenamiento propios. Una restauración recupera datos ficticios y archivos legibles. |
| 2 · Antes de vender módulos | Configuración de agencia, plan y matriz de permisos | A y B tienen identidades y módulos distintos. Una ruta directa, una llamada a la API y un trabajo automático respetan el plan. El administrador de B solo ve sus recursos y puede dar acceso a su equipo. |
| 3 · Antes de prometer una red | Conexión breve y verificable por proveedor | Un administrador nuevo completa la conexión con la guía. Registrar minutos, pasos externos y ayuda humana. Publicar una pieza consentida, verificar el resultado en el proveedor, desconectar y reconectar. Dejar por escrito formatos y métricas ofrecidos. |
| 4 · Durante el piloto visual | Identidad configurable y recorridos completos | Dos marcas pasan las pantallas acordadas en móvil y escritorio, claro y oscuro, con teclado, zoom y comprobaciones WCAG AA. Los recorridos críticos se ejecutan automáticamente en CI y el equipo puede comparar rendimiento por versión. |
| 5 · Antes de una oferta repetible | Operación, actualización y salida del cliente | Un segundo operador instala la agencia en un día con la guía. Actualiza una instancia poblada, verifica que se puede volver a servir tras un fallo, recibe la alerta y ensaya exportación y baja. Registrar objetivos de recuperación, revisión externa y revisión de licencias. |

Las evidencias para el piloto deberían identificar versión, fecha, alcance, persona que verificó y resultado. El tablero actual permite seguir los 47 criterios históricos. Llevar junto a él los resultados de accesibilidad, rendimiento, aislamiento, planes y conexiones por proveedor permite a ventas saber exactamente qué puede ofrecer.

## Comprobaciones y límites de esta revisión

### Metas de organización y de la plataforma

Organización tiene seis criterios con el mismo peso. Al planear este cambio cumplía tres (estilo y compilación en CI, detección de código sin uso en CI e índice corto de reglas). Los siguientes resultados posibles son 6,7 con cuatro, 8,3 con cinco y 10 con seis. Las dos líneas de trabajo pueden avanzar en paralelo.

| Trabajo pendiente | Evidencia para cerrar el criterio |
|---|---|
| Reducir los 16 archivos que superan 800 líneas | Dividir por responsabilidades, conservar los puntos de entrada y ejecutar las pruebas del comportamiento que se mueve. Cerrar cuando el medidor encuentre cero archivos sobre el límite. En `TaskSidePanel.jsx`, por ejemplo, el visor de medios ya tiene una responsabilidad identificable. |
| Versionar los cambios de esquema | Acordar la transición desde `db push`, inventariar restricciones, índices parciales, disparadores y esquemas auxiliares. Verificar instalación vacía y actualización de una copia poblada con la misma versión, preservando datos e historial. |
| Retirar los ajustes de esquema del arranque de la API | Asignar cada uno de los 72 scripts a una migración, tarea de datos o comprobación según su función. Probar el paso de despliegue, su reintento y la recuperación ante fallo. Arrancar y reiniciar la API sobre el esquema preparado sin que modifique la estructura. Adaptar el medidor al paso real de despliegue, pues hoy busca el comando de Prisma dentro de `start` o `prestart`. |

Conservar el resto de áreas como hoy y llevar Organización a 10 dejaría la nota general en 6,1. Como referencia de planificación, estas combinaciones usan la misma fórmula del tablero. Representan metas, todavía pendientes de evidencia.

| Indicador | Producto /6 | Pruebas /5 | Permisos /6 | Seguridad /10 | Organización /6 | Operación /8 | Otra agencia /6 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5,4 antes de las migraciones | 4 | 3 | 3 | 8 | 3 | 3 | 2 |
| 5,9 con migraciones en la copia de trabajo | 4 | 3 | 3 | 8 | 5 | 3 | 2 |
| 8,2 posible | 5 | 4 | 5 | 9 | 5 | 6 | 5 |
| 9,0 posible | 6 | 5 | 5 | 9 | 6 | 6 | 5 |

### Cómo sostener las reglas

- **Dónde se registra una decisión.** Usar la guía del módulo vinculada desde `AGENTS.md`. Registrar qué comportamiento debe conservarse, por qué se eligió y con qué prueba o recorrido se verifica. Para una regla compartida, enlazar la misma decisión desde los módulos afectados.
- **Qué se comprueba hoy.** En los PR hacia `main` y `master`, CI ejecuta `health:check`, lint, Knip, compilación y pruebas. El medidor rechaza archivos nuevos sobre 800 líneas y nuevos archivos con marca o zona horaria fijas dentro del código que escanea. La comparación con la línea base emite un aviso por crecimiento heredado. El nuevo control compara el cambio con la revisión Git de destino y bloquea nuevo crecimiento.
- **Controles incorporados a los PR.** Comparar contra la rama de destino para impedir que crezca un archivo que ya supera 800 líneas o que se agrande la lista de excepciones. Comprobar el límite de 40.000 caracteres del índice y que sus enlaces a las guías resuelvan. Probar el control con un cambio que deba fallar y otro que deba pasar. `npm run health:update` registra las reducciones.
- **Quién decide al fusionar.** Proponer que `Build and Test` sea obligatorio en GitHub para fusionar en `main`. La protección efectiva se verifica en los ajustes del repositorio. Quien revise un cambio comprueba que cada extracción tenga una responsabilidad clara y conserva la evidencia funcional en el PR. Para el cambio del proceso de base de datos corresponde además la decisión de Rodny registrada en el plan del proyecto. [Flujo de CI](../.github/workflows/ci.yml) · [Plan de salud](HEALTH_SCORE.md)

### Ejecución local

- Medición reproducible con `node scripts/health-score.mjs --json`, `npm run health:check`, `npm run audit:security` y `npm run licenses:check`. La línea base técnica pasó con advertencias por crecimiento de ocho archivos previamente grandes.
- Una selección de nueve archivos de negocio, módulos, publicación y calidad pasó **64/64**. Otra selección de permisos, bóveda, MFA, solicitudes e incidentes pasó **36/38**. Dos casos se detuvieron al importar `pg` o `express`, ausentes en la instancia. Las selecciones se solapan y sus conteos se presentan por separado.
- Hay 782 archivos `*.test.js` y 172 archivos `.mjs` en `tests/browser/`. CI configura dos bases PostgreSQL y ejecuta compilación y pruebas. Los archivos de navegador y la cobertura mínima todavía no forman parte de esa puerta. [CI](../.github/workflows/ci.yml)
- La descarga oficial de SheetJS seguía respondiendo HTTP 403 en este entorno. Quedaron sin repetir la instalación completa, el build, la suite completa y el inventario dinámico de rutas. La revisión usó el repositorio, pruebas locales y las capturas aportadas. Producción, las cuentas de proveedores y la infraestructura del cliente quedaron fuera de la verificación directa.
