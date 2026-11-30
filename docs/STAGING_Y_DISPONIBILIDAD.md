# Ensayar una caída y recibir el aviso de recuperación

## Ensayo local con la plantilla de agencia

Necesitas Node 22 o superior, Docker local con Compose 2.30 o posterior, la imagen de agencia que quieres ensayar y la imagen pgvector fijada en la plantilla. El ensayo usa exclusivamente imágenes presentes en ese host. Para prepararlas, sigue la guía de instalación y descarga la imagen de base de datos antes del ejercicio. [Instalar una agencia](INSTALAR_AGENCIA.md)

```sh
docker pull pgvector/pgvector@sha256:e0b617fffc06dd37323ee99873c7a8683f19f1dce34633670262b0113ce32638
STAGING_TEST_IMAGE=intelligence-agency:piloto-1 node --test tests/stagingAvailability.integration.mjs
```

Se crea una agencia ficticia con su propia red, volumen, credenciales, proyecto Compose y puerto en loopback. Tras aplicar las migraciones, el ensayo comprueba el nombre y los módulos públicos y crea un cliente ficticio en la base vacía. Detiene únicamente la aplicación del ensayo. Dos sondeos consecutivos agotan sus tres intentos y abren una sola incidencia en un registro en memoria. Al reiniciar el mismo contenedor, el siguiente sondeo cierra esa incidencia. El ensayo verifica que el cliente sigue allí y retira su proyecto y su volumen. La comprobación HTTP corre desde el host, fuera del contenedor de aplicación.

El 30 de noviembre de 2026 se ensayó la instalación desde la plantilla de `f71c84ee` con la imagen de agencia disponible `intelligence-agency:piloto-faro-1` (ID local `2e311e18b02b`). Para ensayar una entrega nueva, construye su imagen y usa su etiqueta en `STAGING_TEST_IMAGE`. Los reintentos del ensayo están abreviados. El vigilante de GitHub espera 30 segundos entre intentos.

## Vigilancia de un entorno permanente

La ruta pública de salud acredita que el proceso HTTP responde. La disponibilidad de la base de datos y de los proveedores se consulta por separado en **Salud operativa**.

1. Publica la instancia en un host con un dominio HTTPS propio, con base, volumen y secretos exclusivos. Abre `https://DOMINIO/api/health` desde una red externa. Debe devolver HTTP 200 y un objeto JSON cuyo campo superior `status` sea `"ok"`. El dominio de staging debe resolver a staging. Usa datos ficticios y conexiones de prueba.
2. En el repositorio que vigilará ese entorno, habilita Issues y GitHub Actions. En **Settings → Secrets and variables → Actions → Variables**, guarda el enlace de salud en `UPTIME_URL` y el usuario de guardia en `UPTIME_NOTIFY`. También se admite `organizacion/equipo` si el equipo puede recibir menciones en ese repositorio. La organización debe permitir escritura de issues al workflow. El responsable necesita acceso al repositorio y notificaciones de menciones en GitHub o por correo.
3. El workflow **Vigilante externo** se ejecuta desde GitHub cada diez minutos en la rama predeterminada. GitHub puede retrasar las corridas. Tras tres fallos abre un único issue **La plataforma no responde** y menciona al responsable. Cuando recupera la salud, comenta la recuperación, vuelve a mencionarlo y cierra el issue. Los errores al consultar o actualizar GitHub también dejan la corrida fallida.
4. Para vigilar continuamente dos objetivos independientes, dedica un repositorio privado de monitorización a cada uno. Copia a la rama predeterminada `.github/workflows/uptime.yml` y `scripts/watch-uptime.mjs` y configura sus variables. De esta forma pueden vigilarse una producción y un staging al mismo tiempo sin compartir incidencias ni conceder acceso al repositorio del producto al personal de guardia.
5. Para comprobar la entrega con el responsable, acuerda una ventana en el staging público. En **Actions → Vigilante externo → Run workflow**, introduce su URL en el campo de ensayo y ejecuta con el staging detenido. Comprueba que llega la mención de caída. Restablece staging, repite con la misma URL y comprueba que llega la mención de recuperación. Registra ambas horas, quién las recibió y el enlace al issue del ensayo. Con el campo vacío el workflow consulta el objetivo principal. La ejecución manual con URL propia usa una incidencia separada para ese objetivo.

Si quieres ver el estado del vigilante en **Salud operativa**, configura `UPTIME_WATCHER_REPO` con `organizacion/repositorio` donde se vigila esa instalación. Para un repositorio privado, suministra además `UPTIME_WATCHER_TOKEN` con lectura de Actions en ese único repositorio. El semáforo usa la última corrida programada completada. Una ejecución manual puede verificarse en Actions.

El ensayo local acredita el ciclo de la aplicación y la lógica del aviso. El staging persistente, su DNS y certificado, y la recepción efectiva de las dos notificaciones requieren infraestructura y confirmación del responsable.


En el ensayo manual del 15 de noviembre de 2026, GitHub abrió la incidencia #1350 tras tres respuestas 401 y la cerró automáticamente cuando el objetivo volvió a responder. La incidencia menciona al responsable del repositorio. Para probar la entrega al destinatario de una nueva agencia, registra por qué canal recibió el aviso y cuándo. [Incidencia y recuperación del ensayo](https://github.com/rchirinosabreu-cloud/intelligence/issues/1350)
