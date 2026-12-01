# La versión «Demo» de Intelligence

26 de octubre de 2026. Rodny: «¿Cómo puedo crear toda mi aplicación de Intelligence pero versión Demo para presentarla a un cliente y que no sean los datos de mi empresa?».

La respuesta no es otro código: es **el mismo código desplegado otra vez, con otra base de datos y una agencia inventada**. Un cliente navega la plataforma entera, crea tareas, rompe lo que quiera, y antes de la siguiente presentación la base vuelve al estado limpio con un comando.

## Qué es y qué no es

- **Es** un segundo despliegue de `main` (entorno `demo` en Railway) con su propio Postgres, su propio `JWT_SECRET` y `ENCRYPTION_KEY`, y los datos de `scripts/demo/agenciaFicticia.js`: la **Agencia Faro**, ocho personas, una cartera de clientes ficticios, parrillas de tres meses, tareas con tiempo medido, un CRM con propuestas que esperan, tres meses de movimientos, cartera, terceros, cuentas por pagar y once hechos en la memoria de Bria.
- **No es** una copia anonimizada de producción. Todo se escribió desde cero: anonimizar deja rastros (montos, fechas, formatos que identifican a un cliente). `tests/demoSeed.test.js` falla si entra un nombre real de Brain Studio, de su equipo o de sus clientes.
- **No publica, no transcribe, no escribe a nadie.** En el entorno demo no existen las llaves de Meta, WhatsApp, Fireflies, Google ni los buzones IMAP; el semáforo de servicios los muestra en gris «sin configurar», que es lo correcto. Solo `OPENAI_API_KEY` tiene sentido ponerla, para que Bria conteste.
- Las muestras locales (`scripts/preview-*.js`) siguen siendo otra cosa: una pantalla con una API ficticia en memoria, de solo lectura. La demo es la plataforma real.

## Los dos candados

La semilla y el reinicio escriben y borran una base entera. El `.env` local apunta a producción, así que un `npm run demo:reset` distraído tiene que negarse solo; eso no se le confía a la atención de nadie. La regla vive en `src/lib/demoMode.js` (`demoDatabaseProblem`) y exige las dos cosas a la vez:

1. `DEMO_MODE=true`.
2. Una `DATABASE_URL` de PostgreSQL cuyo **nombre de base** lleve la palabra «demo» (`intelligence_demo`, `railway_demo`…).

El mismo candado protege el servidor: con `DEMO_MODE=true` sobre una base que no se llame «demo», `server.js` no arranca (`assertDemoDatabase`). Así producción nunca puede quedar en modo demo por una variable mal puesta. Sin `DEMO_MODE`, el servidor no comprueba nada y producción arranca como siempre.

`scripts/seed-demo.js` **no carga el `.env`** (hay una prueba que lo vigila). La base llega por la variable puesta a mano o, con `--railway`, leída del entorno de Railway.

## Comandos

| Comando | Qué hace |
|---|---|
| `node scripts/seed-demo.js` | Simula: dice a qué base iría y cuánto escribiría. No toca nada. |
| `npm run demo:seed` | Siembra sobre una base vacía. Si ya tiene datos, se niega (para no duplicar). |
| `npm run demo:reset` | **Borra los esquemas `public`, `bria_memory` y `vault`**, vuelve a crear el esquema con `npm run db:release`, y siembra desde cero. Es lo que se corre antes de cada presentación. |

Los tres leen `DEMO_MODE` y `DATABASE_URL` del entorno. En PowerShell:

```powershell
$env:DEMO_MODE='true'; $env:DATABASE_URL='postgresql://demo:demo@127.0.0.1:55450/intelligence_demo'; npm run demo:reset
```

Con `--railway` (o `--railway=<entorno>`, por defecto `demo`) el script le pide a la CLI de Railway las variables del Postgres (`--postgres=<servicio>`) y del servicio de la aplicación (`--service=<servicio>`) de ese entorno: del Postgres toma el **host público** (su `DATABASE_PUBLIC_URL` o, si no la tiene, su proxy TCP), y de Intelligence el **nombre de la base** y el `DEMO_MODE` (y `DEMO_PASSWORD`, si está). Si la base no existe en ese servidor —el Postgres de Railway nace solo con `railway`— la crea desde la base de mantenimiento `postgres`, y después pasa por los mismos candados:

```powershell
node scripts/seed-demo.js --railway --service=Intelligence-demo --postgres=Postgres-LNoV --reiniciar --confirmar SEMBRAR
```

El tiempo de regeneración depende del proxy y del volumen de datos sembrados.

Las cuentas comparten una contraseña: la de `DEMO_AGENCY.defaultPassword` en `scripts/demo/agenciaFicticia.js`, o la variable `DEMO_PASSWORD` si existe. **En Railway hay que ponerla**: el enlace de la demo es público y Bria gasta créditos de OpenAI.

## Verla en local

Hace falta un Postgres con pgvector (el esquema usa el tipo `vector`):

```powershell
docker run -d --name intelligence-demo-db -e POSTGRES_USER=demo -e POSTGRES_PASSWORD=demo -e POSTGRES_DB=intelligence_demo -p 55450:5432 pgvector/pgvector:pg17
```

Después de sembrar, `scripts/demo-local-server.mjs --base=<url>` arranca el servidor en modo demo con las integraciones vacías (`JWT_SECRET` y `ENCRYPTION_KEY` aleatorios por corrida, `MFA_REQUIRED_ROLES` vacío) y `npm run dev` sirve el frontend en el 3000, que reenvía `/api` al 8080. Las dos configuraciones están en `.claude/launch.json` (`demo-backend`, `demo-frontend`). Si el cliente de Prisma de `node_modules` es anterior al esquema (una pantalla responde 500 con «reading 'findMany'»), `npx prisma generate`.

## El entorno en Railway (creado el 26 de octubre de 2026)

En el proyecto «Brainstudio Lab», el entorno **`demo`** con dos servicios: **`Intelligence-demo`** (la aplicación) y **`Postgres-LNoV`** (su base). Dominio: `https://intelligence-demo-demo.up.railway.app`. Tres cosas que no se ven a simple vista:

- **Se creó vacío, no duplicado.** «Duplicar» el entorno de producción copia **todas** las variables, incluidos el `DATABASE_URL` de producción, los tokens de Meta y WhatsApp y las llaves de los buckets.
- **El servicio no se llama `Intelligence`** porque los servicios son del proyecto y ese nombre ya es el de producción (sin instancia en demo). `railway add --service Intelligence` choca; por eso `Intelligence-demo`.
- **El Postgres nace con la base `railway`** aunque se le pase `POSTGRES_DB`; la base `intelligence_demo` (el candado exige «demo» en el nombre) la crea el script de semilla. Su proxy TCP (`tokaido.proxy.rlwy.net:51311`) se creó con `railway api` (`tcpProxyCreate`), porque la plantilla no lo trae.

Variables de `Intelligence-demo`:

| Variable | Valor |
|---|---|
| `DEMO_MODE` | `true` |
| `DATABASE_URL` | `postgresql://${{Postgres-LNoV.PGUSER}}:${{Postgres-LNoV.POSTGRES_PASSWORD}}@${{Postgres-LNoV.RAILWAY_PRIVATE_DOMAIN}}:5432/intelligence_demo` |
| `JWT_SECRET`, `ENCRYPTION_KEY` | Nuevos, nunca los de producción: con la misma llave una sesión de un lado valdría en el otro |
| `NODE_ENV` | `production` |
| `CORS_ORIGINS` | `https://intelligence-demo-demo.up.railway.app`: la lista fija del servidor solo trae `*.brainstudioagencia.com` y localhost, y sin esto el propio `index.js` del frontend responde 500 («Origin not allowed by CORS», porque Vite lo pide con `crossorigin`) |
| `DEMO_PASSWORD` | **Pendiente de Rodny**: la contraseña de las ocho cuentas; sin ella vale la del archivo |
| `OPENAI_API_KEY` | **Pendiente de Rodny**, solo si quiere a Bria viva (gasta de la cuenta de Brain Studio) |

`MFA_REQUIRED_ROLES` no existe en demo (vacío = nadie obligado). Y **nada** de Fireflies, Meta, WhatsApp, Google, IMAP, push ni SMTP. Si el dominio de la demo cambia (uno propio, por ejemplo `demo.brainstudioagencia.com`, que la regex del servidor ya admite), `CORS_ORIGINS` cambia con él; `labs.brainstudioagencia.com` sigue siendo solo producción.

En **Variables** del servicio de demo comprueba también los nombres alternativos que acepta la aplicación. Para mantener el correo simulado deja sin configurar tanto `SMTP_USER`/`SMTP_PASS` como `GMAIL_SMTP_USER`/`GMAIL_SMTP_PASS`. El correo transaccional, la recuperación de acceso y la comprobación de salud SMTP pueden usar cualquiera de esas parejas. Comprueba las credenciales propias de LinkedIn, TikTok, Google OAuth, la aplicación de publicación de Meta (`META_PUBLISH_APP_*`) y los buckets dedicados de archivos, chat y finanzas. Para una demo sin gasto de IA, deja sin configurar `OPENAI_API_KEY` y `ANTHROPIC_API_KEY`. Al conservar una base ya utilizada, verifica las cuentas externas activas y las publicaciones pendientes antes de arrancar los workers. La semilla nueva crea cuentas de redes inactivas y publicaciones históricas.

**Desplegar:** GitHub está desconectado en Railway, así que el código sube con `railway up -s Intelligence-demo -e demo --detach` (sube el árbol de trabajo tal como está, **no** lo confirmado en git). Configura `npm run db:release` como paso previo de despliegue de la demo. Crea o actualiza el esquema público y las tablas laterales; el arranque comprueba la versión. Para cargar los datos ficticios se corre la semilla con `--railway` desde una máquina con la CLI enlazada al proyecto. El servicio se puede apagar entre demos y volver a encender. **La demo no se actualiza sola**: cada vez que se quiera enseñar lo último de `main` hay que volver a subir el código y, si cambió el esquema o pasaron semanas (los datos son relativos al día de la siembra), volver a sembrar.

**Subir desde una carpeta limpia (12 de noviembre de 2026):** cuando el checkout de trabajo tiene cambios de otra rama, se clona `main` aparte y se sube desde ahí. Dos trampas del CLI que costaron una hora ese día: **(1)** `railway up` busca el enlace al proyecto subiendo por las carpetas padre, y `C:\Users\<usuario>` quedó enlazado alguna vez, así que desde una carpeta sin enlace propio el CLI intentaba empaquetar **la carpeta de usuario entera** (1 GB de memoria, minutos de CPU y ningún despliegue); la salida es enlazar la carpeta del clon de forma explícita antes de subir: `railway link -p <id del proyecto> -e demo -s Intelligence-demo`, con `CI=true` para que no pregunte. Pasarle la ruta como argumento (`railway up <carpeta>`) no sirve: responde `prefix not found`. **(2)** En un `git worktree` (donde `.git` es un archivo) el CLI no respeta `.gitignore` e indexa `node_modules`; un clon normal sí lo respeta. Un despliegue en construcción se cancela con `railway api 'mutation { deploymentCancel(id: "<id>") }'` sin tocar el que está en el aire.

**Al pasar variables por la CLI:** `railway add --variables` **imprime en pantalla** cada variable que recibe. Un secreto va con la salida suprimida o con `railway variable set CLAVE --stdin`.

## Catálogo completo de Agencia Faro

Para el escaparate en `https://demo.brainstudioagencia.com`, consulta primero `/api/health` y `/api/agency-config`. Comprueba el nombre **Agencia Faro** y los módulos que declara. En Railway confirma qué servicio tiene asignado ese dominio en **Settings → Networking**. La configuración histórica de este documento señala **Brainstudio Lab → demo → Intelligence-demo**. El cambio se aplica en **Variables** del servicio de aplicación que atiende el dominio.

- **Demo con los dos candados.** Si el servicio ya utiliza `DEMO_MODE=true` y una base PostgreSQL cuyo nombre contiene `demo`, configura `AGENCY_NAME=Agencia Faro` y `AGENCY_DEMO_PROFILE=faro` con esta versión del código. Al aplicar los cambios, el servidor lee todos los módulos del catálogo vigente incluso cuando queda un `AGENCY_MODULES` anterior de tres módulos. Para volver al plan anterior, retira el selector y aplica el cambio.
- **Piloto comercial con una base propia.** Ejecuta `node scripts/demo-module-list.mjs` en un checkout de la versión que vas a desplegar. Copia la línea completa en `AGENCY_MODULES` del servicio de Faro y aplica el cambio. En Compose esa variable vive en `agency.env` y se aplica con `docker compose up -d --no-deps --wait app`. Guarda primero el valor anterior para poder restablecerlo. Repite la generación cuando incorpores nuevos módulos al producto.

Ambas vías cambian el catálogo de la instalación y conservan sus usuarios, clientes y demás datos. Verifica que `/api/agency-config` devuelva las mismas claves que el script. Entra con la administradora de muestra para recorrer el Dashboard y los módulos. Bria y la Liga mantienen sus autorizaciones personales en Equipo.

El servidor local `scripts/demo-local-server.mjs` aplica el perfil Faro después de comprobar los candados. Para ensayar desde cero, prepara **otra** base local con pgvector cuyo nombre contenga `demo`, aplica `npm run db:release`, siembra con `npm run demo:seed` y arranca ese script. Usa la dirección de esa base en `DATABASE_URL` y `DEMO_MODE=true` para los tres comandos.

## Presentar el catálogo nuevo conservando la demo en uso

La semilla anterior ya enlazó usuarios, clientes, planes y movimientos. La ampliación incluye permisos de Liga, propuestas asociadas a oportunidades y documentos. Repetir sus bloques sobre la base en uso puede modificar fichas previas o duplicar datos al reintentar. Para enseñar exclusivamente más módulos con los clientes actuales, aplica el cambio de catálogo de la sección anterior.

Para disponer también de los nuevos ejemplos, prepara una **segunda aplicación de demo con una base nueva**. La candidata tendrá los clientes y las cuentas ficticias de la semilla de esa versión. Los clientes y los cambios introducidos en la demo anterior seguirán en su instalación original.

1. Identifica el servicio que atiende `demo.brainstudioagencia.com`, su destino de dominio y el nombre de su base. Conserva un respaldo privado y el acceso al servicio anterior para la vuelta. En el entorno de demo crea una aplicación y un PostgreSQL/pgvector separados, con un nombre de base distinto que incluya `demo`, claves propias y una URL temporal propia. Configura el origen de la candidata para esa URL, `DEMO_MODE=true`, `AGENCY_NAME=Agencia Faro`, el perfil `faro` y una clave de acceso de muestra propia. Mantén las integraciones externas sin credenciales.
2. Desde un checkout de la versión a presentar, en una sesión que apunta **únicamente a la nueva base**, verifica el destino antes de aplicar la migración. En estos comandos `BASE_ANTERIOR` y `BASE_CANDIDATA` son nombres de base consignados por el operador. El verificador consulta solo la candidata y coteja su nombre con el que responde PostgreSQL.

   ```sh
   node scripts/check-demo-candidate.mjs nueva --anterior BASE_ANTERIOR --candidata BASE_CANDIDATA &&
   npm run db:release &&
   npm run db:release -- --check &&
   node scripts/check-demo-candidate.mjs vacia --anterior BASE_ANTERIOR --candidata BASE_CANDIDATA
   ```

3. Cuando la comprobación confirme que está vacía, ejecuta `npm run demo:seed` **en esa sesión**. Al terminar, ejecuta `node scripts/check-demo-candidate.mjs sembrada --anterior BASE_ANTERIOR --candidata BASE_CANDIDATA`. Esta comprobación es de solo lectura y se puede repetir. Si la siembra queda a medias, conserva esa candidata para diagnosticar el fallo y ensaya la corrección en otra base nueva.
4. Abre la URL temporal. Comprueba `/api/health`, el nombre y catálogo en `/api/agency-config`, y entra con la administradora de la candidata. Abre un evento, una parrilla, un reporte, una propuesta, una minuta y un documento. Si se necesita seguir trabajando con los clientes de la demo anterior, conserva el dominio actual para ella y comparte la URL temporal para el catálogo de muestra.
5. Si se decide presentar la candidata con el dominio habitual, pausa las ediciones en la demo durante el cambio. Añade el origen público a la configuración de la candidata y cambia el destino **de ese dominio de demo** en Railway o en su proxy/DNS. Conserva el servicio y el volumen anteriores. Repite las comprobaciones del paso anterior desde el dominio habitual. Para volver, restablece su destino anterior y verifica el acceso y los clientes conocidos. Los cambios hechos en una instalación durante ese intervalo están en su propia base.

## Qué se ve en la pantalla

- Un distintivo **Demo** en el header (`src/components/layout/DemoBadge.jsx`), amarillo de la marca, con la explicación al pasar el ratón. Lo decide el servidor (`/api/health` → `demo`), nunca una variable de compilación: el mismo build sirve para las dos instancias. En producción no se dibuja.
- Bria viva: el pulso, el cierre del día, la lectura de la mañana y las alertas comerciales corren solos en horario hábil sobre la agencia inventada.
- Operación con tres cuentas en rojo (piezas atrasadas en Hotel Mar Azul y Gimnasio Vital), una en stand by y el resto al día; una propuesta con 12 días sin respuesta en el CRM; cartera con dos cuentas por cobrar abiertas.
- Pautas con tres presupuestos inventados (12 de noviembre de 2026): Café Altura y Clínica Sonría mensuales en pesos, con el mes anterior cerrado y una lectura de gasto de este mes, y una pauta específica en dólares del restaurante del Hotel Mar Azul; cada una con sus campañas. Un ciclo solo se siembra si tiene lectura, como en la pantalla.

## Cómo mostrar los servicios externos

En Minutas, abre la reunión ficticia de Café Altura para leer la transcripción, revisar los compromisos y descargar el documento de muestra. En las parrillas hay publicaciones históricas de ejemplo y las cuatro cuentas sociales aparecen desconectadas. Los envíos a WhatsApp y redes y las transcripciones de reuniones nuevas requieren una integración real. La presentación de Faro utiliza los ejemplos sembrados en la propia demo.

Contratos: `tests/demoMode.test.js`, `tests/demoSeed.test.js`, `tests/demoBadgeUi.test.js`.
