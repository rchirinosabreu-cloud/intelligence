# Migraciones de despliegue de Intelligence

Cada instalación tiene su propio historial en PostgreSQL. El paso de despliegue es `npm run db:release`, ejecutado desde la raíz del proyecto, después de construir la imagen y antes de iniciar la nueva API. Usa la `DATABASE_URL` de esa instalación con PostgreSQL y pgvector disponibles. La conexión debe ser directa o utilizar un pool en modo sesión. El bloqueo del despliegue necesita una sesión estable.

## Primera activación en Railway

1. Restaurar una copia de la base de **esa agencia** en un entorno aislado y ejecutar allí la versión candidata. Usar la imagen y la versión de PostgreSQL previstas para la entrega. Conservar el respaldo y comprobar que los datos y archivos correspondientes se pueden recuperar.
2. Ejecutar `npm run db:release` y después `npm run db:release -- --check` sobre la copia. Verificar los registros de negocio e historial que se eligieron para la prueba. Si se informa una diferencia de tipos, índices o restricciones, revisar los objetos indicados antes de preparar la corrección.
3. En el servicio de la agencia, configurar **Pre-deploy Command** con `npm run --if-present db:release` antes de fusionar la versión que introduce el ejecutor. La imagen anterior puede desplegarse cuando aún carece del comando. En la nueva imagen cualquier fallo del release bloquea el despliegue. Tras el primer despliegue verificado, usar `npm run db:release`. El comando de inicio debe ser `npm start`. Coordinar ambos ajustes con esa entrega y comprobar primero en el entorno de pruebas. La configuración del servicio vive en Railway.
4. Verificar por los logs que el paso de despliegue termina, que la comprobación inicial acepta la versión y que el servicio responde. Repetir para cada instalación y entorno. Registrar agencia, commit, respaldo, resultado y fecha.

Para una agencia vacía se usa el mismo comando. El rol de despliegue necesita permisos para crear objetos, instalar la extensión si falta y actualizar los datos incluidos en las migraciones. El rol de la API necesita lectura del historial para el chequeo inicial, además de sus permisos de aplicación. En desarrollo, exportar explícitamente una `DATABASE_URL` local aislada antes de ejecutar comandos de escritura.

## Qué aplica la primera versión

La base inicial contiene el esquema público de Prisma y el índice parcial histórico de las parrillas activas. El ejecutor crea esa base cuando la instalación está vacía. Para adoptar una instalación poblada, comprueba su identidad y la compatibilidad de las columnas existentes, aplica los pasos históricos pendientes en su orden original y contrasta el catálogo resultante con el esperado. Conserva los objetos adicionales compatibles. Las tablas de auditoría, la memoria y la bóveda forman parte de los pasos históricos. Los duplicados que impiden un índice único requieren revisar los datos.

El primer ensayo sobre una copia de la agencia identificó 27 columnas con declaraciones históricas. La adopción conserva el vector de 768 dimensiones de `AgencyContext`, el tipo numérico sin precisión fija del precio sugerido, los instantes y la precisión de las fechas afectadas, y las identidades originales de CRM y chat. Solo se admiten las combinaciones de tabla, columna y definición verificadas. Se mantienen las comprobaciones finales de nulabilidad, valores predeterminados, claves e índices. Si el ensayo encuentra otra diferencia, el error enumera las propiedades del esquema afectadas para poder investigarlas.

Para repetir el ensayo, usa una restauración nueva del mismo respaldo y registra el commit. Al comparar los datos incluye la dimensión y huella de los vectores, los importes decimales exactos, los instantes en UTC con microsegundos y la posición de las secuencias. Ejecuta el release, comprueba su historial con `--check` y repite el release. La segunda ejecución debe indicar cero pasos aplicados. Conserva en la réplica las huellas y exporta únicamente resultados agregados.

La tabla `public."_IntelligenceRelease"` guarda la identidad, huella SHA-256 y fecha de cada paso terminado. Dos despliegues a la misma base se serializan. Los pasos SQL nuevos y su recibo se confirman en una transacción. Algunos pasos históricos usan su propia conexión: tras una interrupción pueden repetirse desde el último recibo gracias a su diseño idempotente. El chequeo de `prestart` consulta el historial y verifica sus huellas. Un historial incompleto o incompatible impide que arranque esa versión.

## Cambios posteriores

- Añadir a `prisma/releases/` un SQL con número mayor que el último publicado (por ejemplo, `0005-descripcion.sql` después de `0004-project-delivery.sql`) y actualizar `prisma/schema.prisma` cuando cambie el modelo. Mantener inmutables los archivos ya aplicados y los recursos históricos que entran en su huella.
- Escribir SQL transaccional. El ejecutor gestiona el inicio y la confirmación de la transacción. Para una operación que necesite salir de ella, definir y probar el procedimiento específico antes de desplegar.
- Probar una instalación desde cero y una actualización con datos. Para cambios que afectan a columnas o enums en uso, preparar primero la ampliación compatible, luego el traslado de datos y finalmente la retirada en una entrega posterior.
- Si falla un despliegue, leer el primer error y el último recibo. Corregir la causa y repetir `npm run db:release`. Ante una discrepancia de huellas, recuperar el artefacto publicado y añadir una migración nueva. Volver a una imagen con un historial anterior puede impedir su arranque. Preparar una corrección compatible o una restauración coordinada de base y aplicación que tenga en cuenta las escrituras posteriores al respaldo.

CI comprueba que los identificadores y huellas de los pasos publicados se conserven, incluidos los archivos auxiliares. El ensayo automatizado utiliza bases desechables y compara la instalación creada por las migraciones con el modelo de referencia construido por Prisma en el PostgreSQL local de CI. [Prueba de despliegue](../tests/databaseRelease.integration.mjs) · [Ejecutor](../scripts/db-release.mjs)
