# Contexto Maestro para Agentes IA (Brain Studio)

Este archivo contiene las reglas y el contexto inmutable del proyecto para evitar regresiones o pérdida de contexto en futuras interacciones. **DEBE SER LEÍDO Y RESPETADO ANTES DE CUALQUIER CAMBIO.**

## Cómo usar estas reglas

**Espacio del cliente en dos filas (4 de diciembre de 2026, Rodny: «extiéndelo más, que sea más alto y esté en línea con el widget de identidad de marca… puedes poner entonces pendientes y enlaces clave en la misma fila»):** fila 1, Conocimiento del cliente (dos tercios, se estira hasta el borde inferior de Identidad de marca) junto a Redes conectadas e Identidad de marca; fila 2, Pendientes junto a Enlaces clave. No volver a meter Conocimiento en la columna derecha ni debajo de Pendientes.

**Conocimiento del cliente sin borradores (4 de diciembre de 2026; Rodny: «no quiero borradores ni la opción de armar borrador, quiero que montes la info del conocimiento de cada cliente, con todo lo que tienes… igual todo eso lo puedo editar yo»):** el widget va arriba de Pendientes, con su mismo ancho (secciones en dos columnas en pantallas anchas, con dos líneas de vista previa). Sin botón de borrador, sin insignias de borrador ni selector de estado en el editor: todo lo guardado queda aprobado. `src/services/clientKnowledgeFill.js` corre 60 s después del arranque (agencia original, no demo; `CLIENT_KNOWLEDGE_AUTOFILL=off` lo apaga): a cada cliente no archivado ni CERRADO sin ficha le arma una con `clientKnowledgeDraftService().draft(id, owner, { approve: true })` y la deja APROBADA; un cliente sin fuentes queda con ficha vacía para no volver a intentarlo; lo que estaba en BORRADOR pasa a aprobado. Lee además observaciones del equipo, servicios contratados y la narrativa de los últimos informes de resultados, y los correos y documentos con la primera persona activa de `BRIA_RESEARCH_OWNER_IDS`. Como lo aprobado lo ve todo el módulo Clientes, el modelo tiene prohibido copiar datos personales, contraseñas o lo que la agencia cobra o paga. No reponer los borradores sin que Rodny lo pida.

**Borrador de conocimiento hecho por Bria (4 de diciembre de 2026; Rodny: «tienes las reuniones, tienes las parrillas históricas, tienes lo que analizaste en gmail»):** «Armar borrador con Bria» en el widget (y `POST /client-knowledge/:clientId/draft`, también para Bria). Lee ficha de marca, `aiInstructions`, criterios editoriales aprobados, reuniones (`searchBriaMemory` con el cliente) y las 3 parrillas más recientes, numerados [F1]…. y los correos y documentos importados que puede leer quien lo pide (`searchAgencyMemory` con su sesión; hoy, dueños de `BRIA_RESEARCH_OWNER_IDS`). Una sección que cite uno de esos documentos se guarda con `restrictedTo` (quien lo pidió): solo esa persona la ve y la aprueba; al aprobarla pasa a verla todo Clientes (Rodny, 4 de diciembre de 2026: «con toda la información que tengas»); el modelo fuerte (`briaPmBrain`, caso de uso `bria.client-knowledge`, con el `clientId` para que aplique la política de IA del cliente) escribe cada sección citando fuentes y `validateDraft` descarta lo que no cite una real. Todo queda en BORRADOR con su fuente; nunca pisa una sección aprobada ni toca el catálogo. La regla de quién ve qué está en `sectionVisibleTo`: los borradores solo los ven quienes dirigen (`isManagerRole`) porque salen de reuniones, y los privados solo su dueño; vale en la pantalla y en `conocimiento_de_cliente`, y quien no ve una sección tampoco la borra al guardar. Uno a la vez por cliente. `src/lib/clientKnowledgeDraft.js`, `src/services/clientKnowledgeDraftService.js`.

**Conocimiento del cliente (4 de diciembre de 2026; jefe de Rodny):** «incluir en la plataforma las estrategias y la información base de los clientes… para que Bria pueda responder solicitudes rápidas». Es un widget del espacio del cliente, debajo de Identidad de marca (Rodny lo quiso ahí, no como pestaña). Secciones genéricas en `src/lib/clientKnowledge.js` (negocio, público, qué comunica, estrategia vigente con fechas, competencia, preguntas frecuentes), cada una con estado BORRADOR o APROBADO y fuente; catálogo de productos aparte (`ClientProduct`). Tablas nuevas en `prisma/releases/0013-client-knowledge.sql`. Bria lo lee con `conocimiento_de_cliente`, que también trae la ficha de marca y `Client.aiInstructions` (antes Bria no leía ninguna de las dos en el chat), y está en la vía rápida. Lo que está en borrador Bria lo dice como tal. Editar: las mismas personas que editan la marca (`canEditBrand`). Una ficha con conocimiento no se borra como duplicado vacío.

**Bria leyendo el calendario (2 de diciembre de 2026; Rodny):** «No pude obtener las reuniones de mañana: el calendario rechazó el rango». El mapa de la plataforma (`src/lib/platformCatalog.js`) decía `from, to` para `GET /activity/events` y la ruta lee `start` y `end`, así que cada lectura del calendario por Bria fallaba con «Selecciona un periodo válido de hasta un año». El mapa ahora dice `start` y `end` y la ruta acepta también `from`/`to`. Al agregar una operación al mapa, copiar los nombres de los campos de la ruta, no suponerlos.

**Horas por mes y fuera de horario (2 de diciembre de 2026; Rodny):** Bria contestó «40 h 8 min fuera del horario configurado» de Melissa sumando totales por día de `ritmo_del_equipo` (solo 90 días, 14 días sueltos y semanas), sin horario ni horas reales, y luego se retractó y lo negó. Ahora `horas_de_persona` (`src/services/briaAssistantTools.js`, cálculo en `src/lib/workSchedule.js`) lee las sesiones del cronómetro de una persona con su hora real, en cualquier rango de hasta 12 meses, y las parte por mes calendario y dentro o fuera del horario de la agencia (`BRIA_WORK_SCHEDULE`, por defecto lunes a viernes hábiles de 8:00 a 17:00 Bogotá; fines de semana y festivos de Colombia cuentan fuera), con las tareas que más tiempo sumaron fuera. Lo declarado al cerrar no tiene hora real y va aparte; solapadas y relojes olvidados no cuentan, como en Ritmo. «Fuera de horario» es un hecho medido, no hora extra aprobada. `buscar_pendientes` con estado realizadas ordena por cierre más reciente y acepta `mes`. La vía rápida pasa al camino completo las preguntas de horas y los reclamos («me dijiste…»).

Lee las reglas generales de este archivo y el documento de cada módulo que toque el cambio. Para cambios de interfaz consulta también Diseño. Para acceso, datos personales, auditoría o uso de IA consulta Acceso y Privacidad. Las rutas entre comillas invertidas en los documentos se resuelven desde la raíz del repositorio.

Los números de sección conservan las referencias de las pruebas y de CI. Al registrar una decisión, actualiza el documento del módulo y conserva la fecha y el contexto de las decisiones que sustituye. Las aprobaciones históricas corresponden al cambio que describe cada entrada.

### Producto y clientes

- [Clientes · directorio, marcas y operación](docs/reglas/clientes.md)
- [CRM · oportunidades y WhatsApp](docs/reglas/crm.md)
- [Cotizaciones y catálogo comercial (§9)](docs/reglas/cotizaciones.md)
- [Finanzas, cartera y nómina (§8)](docs/reglas/finanzas.md)
- [Parrillas · edición, portal y entregas](docs/reglas/parrillas.md)
- [Redes · publicación e informes](docs/reglas/redes.md)
- [Pautas y presupuestos (§24)](docs/reglas/pautas.md)
- [Drive · archivos y carpetas](docs/reglas/drive.md)

### Trabajo del equipo

- [Manager · decisiones y reuniones](docs/reglas/manager.md)
- [Gestión · tareas, historial y adjuntos (§5 y §11)](docs/reglas/tareas.md)
- [Actividad y Google Calendar (§10)](docs/reglas/actividad.md)
- [Dashboard, perfil, anuncios y avisos (§13)](docs/reglas/dashboard.md)
- [Proyectos Especiales · tablero, cronograma y bloqueos](docs/reglas/proyectos.md)
- [Equipo · reconocimientos y ritmo (§12 y §23)](docs/reglas/equipo.md)

### Bria

- [Bria · conversación, voz y herramientas](docs/reglas/bria-conversacion.md)
- [Bria · lectura de la agencia, decisiones y seguimiento](docs/reglas/bria-operacion.md)
- [Bria · revisiones, memoria y observación (§7)](docs/reglas/bria-revisiones.md)
- [Bóveda de accesos](docs/reglas/boveda.md)

### Reglas transversales

- [Diseño y componentes compartidos (§3–4)](docs/reglas/diseno.md)
- [Acceso · cuentas, bienvenida y MFA (§14–16)](docs/reglas/acceso.md)
- [Privacidad, titulares, uso de IA y auditoría (§17–19 y §22)](docs/reglas/privacidad.md)
- [Instalación de demostración (§0)](docs/reglas/demo.md)
- [Salud operativa, dependencias y calidad (§20–21 y §25)](docs/reglas/operacion.md)

## 1. Base de Datos (Prisma)

- **Proveedor:** El proyecto utiliza `postgresql` en producción (Railway). **NUNCA** cambies el provider a `sqlite` ni a ningún otro en `prisma/schema.prisma`.
- **Despliegue del esquema.** Añade cada cambio como migración versionada en `prisma/releases/`. Ejecuta `npm run db:release` en la fase previa al arranque de esa instalación. Prueba tanto la instalación vacía como la actualización de una copia poblada. [Procedimiento de despliegue](docs/MIGRACIONES_DE_DESPLIEGUE.md)
- **Modelo `Task`:** Debe contener siempre la columna `completedAt DateTime?` para evitar pérdida de datos en el historial.

## 2. Configuración de Red (CORS)
- **CORS en Backend:** El backend (`server.js`) implementa un `corsOptions` dinámico con validación mediante regex y una lista blanca de orígenes.
- **Importante:** **NUNCA** elimines ni alteres la configuración de orígenes permitidos (especialmente las regex que permiten los despliegues generados en Vercel/Railway) porque rompería el frontend de producción (`corsError`).

## Herramientas de agentes y documentación
- Las skills compartidas del repositorio viven únicamente en `.agents/skills`; conservar `skills-lock.json` y revisar cambios antes de actualizar. No versionar adaptadores/enlaces generados para otros asistentes. Las preferencias personales se instalan a nivel de usuario. Política y catálogo: `docs/AGENT_SKILLS.md`.
- Tono de Brainstudio: **Estratégico, Analítico y Propositivo** (preservado del antiguo `.agent/skills/agency-tone.md`).
- **Español de Latinoamérica en toda la plataforma (Rodny, 24 de septiembre de 2026):** todo texto que lea una persona —botones, avisos, mensajes de error, ayudas, correos— se escribe en español latinoamericano. **Nada de «vosotros»** ni de sus formas verbales (`veis`, `tenéis`, `podéis`, `os`): se usa «ustedes» o se reformula en impersonal. El equipo es colombiano y una frase peninsular se lee como escrita por alguien de fuera. Aplica también a los textos que escriba un agente al añadir una pantalla.

- Las skills de desarrollo no son la memoria de Bria ni se cargan automáticamente en producción. Su comportamiento operativo se implementa y evalúa en los servicios de la aplicación.

## 6. Reglas de Desarrollo y Testing (TDD Estratégico)

1. **Backend y Lógica Crítica (TDD Obligatorio):** Para cualquier nueva ruta de API, integraciones con terceros (Claude, Fireflies), parseo de datos (JSON) o lógica de autenticación/base de datos, **DEBES utilizar un enfoque TDD**. Escribe primero las pruebas (usando Jest o la herramienta configurada), asegúrate de que fallen, y luego escribe el código para que pasen.

2. **Manejo de Respuestas de IA:** Todas las funciones que procesen respuestas de LLMs (Claude, el proveedor de IA de la plataforma, por `src/services/claudeClient.js`) deben incluir una prueba específica que simule la recepción del string envuelto en bloques de código markdown (ej. \`\`\`json ... \`\`\`) para garantizar que el sistema lo limpie y parsee correctamente sin lanzar `SyntaxError`.

3. **Test-Driven Development (TDD) Obligatorio en Frontend:** El enfoque TDD ya no es exclusivo del backend. Todo componente nuevo, lógica de estado o refactorización visual profunda debe tener sus pruebas escritas (ej. React Testing Library / Jest) ANTES de la implementación. Las pruebas deben pasar antes de considerar el código listo.

4. **Verificación Visual Obligatoria (Screenshots):** NUNCA des por terminada una tarea de Frontend sin antes renderizarla. Por cada cambio visual, de layout o de componentes en el frontend, DEBES proporcionar obligatoriamente una captura de pantalla (screenshot) de la interfaz final para que el usuario valide que el diseño no se rompió en resoluciones estándar.

5.  **Regla de Oro de Consistencia Visual:** Prohibido introducir estilos visuales nuevos (bordes de colores, sombras excesivas o jerarquías de títulos diferentes) sin aprobación. Toda la app debe seguir el diseño limpio y neutro de la Fase 1.

---

Reglas Estrictas de Desarrollo y Prevención de Errores (Core Guidelines)
1. La Regla de la Verdad (Server-First Notifications):

NUNCA dispares una notificación de éxito en el Frontend (toast.success, alertas, etc.) basada únicamente en el clic de un botón.

Las notificaciones de éxito y los cambios visuales en el UI (cerrar modales, mover tarjetas) SOLO deben ejecutarse dentro del bloque then (o después del await) una vez que el Backend (API/Base de datos) haya respondido con un status 200 OK o 201 Created.

Excepción visual autorizada por Rodny el 5 de noviembre de 2026: el arrastre de Gestión anticipa solo la posición de la tarjeta al soltarla. Ajuste del 6 de noviembre: «Guardando…» aparece solo si la confirmación tarda 500 ms; se cancela el temporizador al terminar o cambiar de movimiento. La protección contra otro gesto y `aria-busy` son inmediatos. No anticipa el estado operativo, fechas, relojes, confeti ni éxito. Un rechazo retira la proyección sin sobrescribir datos recibidos mientras se guardaba; las reaperturas y reintegraciones conservan sus formularios y validaciones. Contrato visual: `tests/browser/taskMoveSynchronization.mjs`.

Si la base de datos falla, el usuario debe ver un error claro, no un falso éxito.

2. Blindaje de Enums y Payloads:

Al enviar datos que usan Enums de Prisma (ej. estados, roles), el Frontend debe enviar el valor EXACTAMENTE como está en el esquema (usualmente en MAYÚSCULAS).

Antes de enviar un PATCH o POST, siempre verifica que el objeto payload contenga los campos requeridos para la acción que se está ejecutando. No recicles payloads de otras funciones sin revisarlos.

3. La Cláusula "Anti Copy-Paste":

Al duplicar un componente de UI (ej. copiar el Modal de "Devolver" para crear el de "Reintegrar"), es OBLIGATORIO revisar y renombrar:

La función que se dispara en el onClick.

El Endpoint de la API al que apunta.

El mensaje de la notificación.

Prohibido dejar "cables cruzados" entre componentes distintos.

4. Migraciones de Base de Datos Seguras (Prisma):

Antes de aplicar una migración o modificar un esquema existente (especialmente si cambias nombres de Enums o eliminas columnas), debes evaluar si hay datos existentes que se puedan romper o perder.

Si un cambio puede afectar datos antiguos, debes proponer un script de migración o una estrategia para actualizar los registros huérfanos antes de hacer el despliegue a producción.

5. Logs de Error Obligatorios:

Todo bloque catch en llamadas a la API debe hacer un console.error del mensaje real que devuelve el servidor (error.response?.data), no solo un texto genérico. Esto nos permite debugear fallos de Railway o Prisma en segundos.
