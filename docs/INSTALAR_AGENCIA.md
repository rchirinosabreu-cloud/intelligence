# Instalar un piloto por agencia

Cada agencia usa la misma versión del producto, una instancia de aplicación, una red Docker y un volumen PostgreSQL 15 con pgvector propios. La plantilla asigna credenciales diferentes a cada instalación y crea cuentas de base distintas para migraciones y aplicación. Requiere Node 22 y Docker con Compose 2.30 o posterior. El host debe tener un puerto libre por agencia y espacio para la imagen, la base y los respaldos.

## Primera instalación

1. Desde un checkout limpio de la revisión que vas a entregar, construye una imagen y consérvala con una etiqueta de versión. El build necesita el registro npm, el CDN oficial de SheetJS y los binarios oficiales de Prisma.

   ```sh
   docker build -f deploy/agency/Dockerfile -t intelligence-agency:piloto-1 .
   ```

2. Crea una instalación fuera del repositorio. El directorio padre debe existir. Elige el nombre público, la zona IANA, los módulos del plan y un puerto. `equipo` habilita la administración de personas desde la aplicación. Para un piloto con altas de personal, clientes y publicación, el ejemplo incluye `equipo,clientes,parrillas`. Consulta las claves disponibles con `node scripts/create-agency-instance.mjs --help`.

   ```sh
   node scripts/create-agency-instance.mjs --dir /srv/agencias/faro \
     --name 'Agencia Faro' --timezone America/Bogota \
     --modules equipo,clientes,parrillas --port 3301 \
     --image intelligence-agency:piloto-1 --origin https://plataforma.faro.example
   cd /srv/agencias/faro
   docker compose config --quiet
   docker compose up -d --wait app
   ```

   La opción `--origin` debe corresponder al dominio HTTPS de la agencia. La aplicación se publica en loopback. En un piloto remoto, el operador proporciona el DNS, el certificado y el proxy inverso que conecta ese dominio con el puerto local. Para un piloto en la misma máquina se puede omitir `--origin`.

   Para personalizar la imagen visual, añade al comando de instalación `--accent-color '#316B5D'`, `--logo /ruta/propia/logo.png` o ambas opciones. El color admite seis cifras hexadecimales. El logotipo debe ser un PNG local de hasta 2048 × 2048 píxeles y 1 MiB tanto en origen como después de normalizarlo. El instalador valida la imagen, elimina los metadatos y guarda una copia en `branding/logo.png`. Puedes usar la misma imagen Docker para agencias con distintas marcas.

3. Comprueba el arranque desde el host y verifica que el nombre, la zona y los módulos correspondan a la agencia.

   ```sh
   curl -fsS http://127.0.0.1:3301/api/health
   curl -fsS http://127.0.0.1:3301/api/agency-config
   ```

4. Prepara la contraseña temporal en un archivo con acceso restringido o en el gestor de secretos de la agencia. Crea la primera cuenta mediante el comando de alta. La entrada estándar evita incluir la contraseña en el historial de la terminal. Entrega el acceso por el canal privado de esa persona.

   ```sh
   docker compose run --rm --no-deps -T app node scripts/bootstrap-agency-admin.mjs \
     --name 'Administración Faro' --email admin@faro.example < /ruta/privada/clave-temporal
   ```

5. Entra, cambia la contraseña, configura la verificación en dos pasos y comprueba el plan con la cuenta administradora. Configura los proveedores contratados con cuentas de la agencia y prueba su conexión. Para habilitar adjuntos o correo hacen falta el almacenamiento y el servicio SMTP de esa instalación. Consulta las variables `PLATFORM_STORAGE_*`, `AWS_*`, `BRIA_STORAGE_*` y `SMTP_*` del repositorio según el módulo utilizado. Programa una copia y un ensayo de restauración antes de recibir datos de clientes.

Entrega a la persona administradora la [guía del primer día](PRIMER_DIA_AGENCIA.md). Incluye los recorridos del piloto y una hoja para anotar tiempos y ayuda. El operador puede ensayar una interrupción y la recuperación siguiendo la [guía de disponibilidad](STAGING_Y_DISPONIBILIDAD.md).

## Cambios y conservación de datos

El instalador necesita un directorio nuevo y protege los archivos de secretos contra lectura de otros usuarios del host. Conserva `.env`, `agency.env`, `release.env`, `db.env` y el directorio `branding/` en un respaldo privado. El nombre de proyecto Compose en `.env` identifica el volumen de esa instalación. Restaurar tokens y MFA de un respaldo requiere conservar también `ENCRYPTION_KEY`. Los equipos que administren varias agencias deben usar un directorio, un puerto y claves de proveedor propios para cada una.

Desde el directorio de una agencia, edita `AGENCY_NAME`, `AGENCY_TIMEZONE` o `AGENCY_MODULES` en `agency.env` y ejecuta `docker compose up -d --wait app`. Las claves de los módulos se separan por comas. La lista define el plan de la agencia. Equipo administra después las autorizaciones de cada persona dentro de ese plan.

Para cambiar la marca de una instalación, edita `AGENCY_ACCENT_COLOR=#316B5D` en `agency.env`. Para activar el logotipo, coloca el PNG propio en `branding/logo.png`, con permisos de lectura para el proceso de la aplicación, y añade `AGENCY_LOGO_ENABLED=true`. La aplicación vuelve a validar el archivo al arrancar y sirve los bytes normalizados en `/api/agency-logo`. Si un logotipo habilitado falta o es inválido, el arranque muestra el error. Para recuperar la apariencia predeterminada, elimina del archivo de entorno las opciones correspondientes. Aplica los cambios con `docker compose up -d --no-deps --force-recreate --wait app` y verifica `/api/agency-config`.

Las instalaciones creadas con la plantilla anterior pueden incorporar el logotipo al actualizar la imagen. Crea `branding/` en el directorio de instalación con modo `0755`, guarda el PNG con modo `0644` y copia la entrada de volumen de solo lectura de `services.app.volumes` de la plantilla nueva al Compose de esa agencia.

Para actualizar, construye y prueba una imagen con una etiqueta nueva. Ensaya en una copia de la base, cambia `AGENCY_IMAGE` en `.env` y ejecuta `docker compose up -d --wait app`. La aplicación arranca después de que se actualicen el esquema y los permisos de base de datos. Para detener los servicios y conservar el volumen usa `docker compose down`.

## Alcance de la imagen

El Dockerfile de agencia usa su propia lista de archivos autorizados. Excluye las hojas financieras, el catálogo de marcas, los manuales de clientes, la firma manuscrita, los avatares del equipo, configuraciones locales y documentación interna. Compila con un perfil comercial que aporta un icono genérico y campos vacíos en los datos del emisor. La instalación original mantiene su perfil propio. Quedan textos de producto y flujos con convenciones locales que requieren revisión antes de distribuir la imagen a terceros. El piloto está pensado para alojamiento gestionado.

Las comprobaciones por instalación incluyen abrir el acceso en móvil y escritorio, crear una cuenta del equipo si se contrató ese módulo y probar con datos ficticios las rutas del plan. La puesta en operación de documentos legales, cobros, conexión de proveedores y recuperación ante pérdida de datos requiere la validación correspondiente a esa agencia.

Para habilitar Cotizaciones, configura el emisor jurídico colombiano, el dominio y el correo de la agencia. [Configuración del emisor y del envío](reglas/cotizaciones.md#envío-desde-una-instalación-de-agencia)

Si el plan incluye CRM, configura el responsable legal, la dirección HTTPS de la política de privacidad y la versión del aviso en `agency.env` antes de abrir el formulario público `/solicitud`. El CRM interno puede usarse mientras la agencia prepara su aviso. [Configuración del formulario comercial](reglas/crm.md)

La cuenta administradora o de gestión de proyectos puede abrir un cliente, entrar en **Redes conectadas** y elegir **Conectar página**. Facebook e Instagram comparten la autorización de Meta. LinkedIn y TikTok tienen sus propios botones. Los dominios de retorno y las aplicaciones del proveedor se configuran por instalación. [Guía de publicación y conexión de cuentas](SOCIAL_PUBLISHING.md)

## Ensayo con dos instalaciones

En un host Linux con Node 22, Docker y Compose, ejecuta `node tests/agencyCommercial.smoke.mjs` desde el checkout. El ensayo construye la imagen comercial una sola vez, instala dos agencias temporales y comprueba los dos logotipos por HTTP, los perfiles públicos y el aislamiento de las redes y los volúmenes. Al terminar retira sus proyectos y la etiqueta local de la imagen. El workflow **Imagen comercial de agencias** ejecuta el mismo comando para los cambios del empaquetado y de la marca en las solicitudes de integración y en `main`.

El 30 de noviembre de 2026 se arrancaron estas dos instalaciones locales con la misma imagen comercial y datos ficticios. Cada una usó su propia red y volumen de base de datos.

| Instalación | Zona horaria | Módulos |
| --- | --- | --- |
| Agencia Faro | Europe/Madrid | Clientes, Parrillas y Equipo |
| Estudio Norte | America/Mexico_City | Clientes y CRM |

Las dos API devolvieron el perfil esperado. En Faro se verificó el primer acceso en Chromium y se revisó la pantalla de acceso a 390 y 1440 píxeles. La prueba `node --test tests/agencyPilot.integration.mjs` arranca dos API con PostgreSQL y comprueba aislamiento de datos, sesiones y permisos. Las pruebas de redes sociales usan cuentas simuladas. La aceptación con una agencia externa y la autorización ante proveedores reales quedan pendientes.
