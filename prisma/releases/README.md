# Esquema público de Intelligence

La versión `0001-public-baseline.sql` instala el esquema público de Prisma en una base vacía. Su fuente es `prisma/schema.prisma` en el commit `61b1d484451b1f45e1352efb75f7bf0b4482e29b`. El SQL se generó con el motor oficial de Prisma en la revisión `c2990dca591cba766e3b7ef5d9e8a84796e47ab7`, fijada por `@prisma/engines-version` en el lockfile de Prisma 6.19.3. Una vez aplicada, la versión es inmutable.

Para contrastar la parte generada, usa ese esquema histórico y la CLI del proyecto en un entorno de desarrollo con las dependencias instaladas.

```sh
./node_modules/.bin/prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script
```

El archivo versionado instala la extensión `vector` en `public` antes de las tablas y recoge al final la unicidad parcial de `prisma/migrations/20260624000000_content_plan_active_unique_period/migration.sql`. El motor genera el resto de tipos, tablas, índices y relaciones. Los scripts históricos se ocupan de las estructuras laterales de Bria y de la bóveda, los disparadores y las actualizaciones de datos.

## Adoptar una instalación anterior

1. Restaura una copia de esa instalación en un destino aislado y ejecuta `npm run db:release` usando su conexión. Identifica la última versión aplicada y comprueba el resultado antes de programar el despliegue real. La cuenta de release necesita permisos sobre los objetos de la aplicación y permiso para crear objetos temporales.
2. En una base con datos, la versión inicial busca las columnas de identidad de usuarios, clientes, tareas y parrillas. Compara los tipos de las columnas existentes con la definición de la versión. Las tablas o columnas que añadían los scripts históricos se comprueban de nuevo tras ejecutarlos.
3. El paso final instala una copia transitoria de la definición esperada en `pg_temp`, lee sus catálogos y revierte esa copia al punto de guardado. Contrasta las columnas, tipos, generación, nulabilidad, valores predeterminados declarados, etiquetas de enum, claves e índices válidos de la instalación. Admite nombres de índice y restricción distintos con definiciones equivalentes. Admite tablas adicionales y columnas adicionales que permiten seguir insertando filas con el modelo actual.
4. Una instalación que carezca del índice de parrillas activas recibe el índice como parte de la adopción. Si hay duplicados, el responsable revisa qué registros conservan vigencia. Los conflictos de tipos o restricciones requieren una migración específica para los datos afectados. Los pasos anteriores que ya tienen recibo permanecen registrados. Corregida la incompatibilidad, la siguiente ejecución reanuda el proceso.

La comparación cubre el contrato de Prisma en `public` y el índice parcial histórico. Para aceptar una actualización con datos también se necesitan pruebas de la aplicación sobre la copia restaurada, incluidas las operaciones que usan estructuras laterales.
