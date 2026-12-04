# Prospectos por WhatsApp en el CRM

Rodny, 26 de noviembre de 2026: Brain Studio tiene campañas de pauta activas y quien escribe al WhatsApp debe quedar registrado en el CRM, con su origen, su conversación, una etapa, un responsable y un seguimiento, sin depender de que alguien revise el chat. Francisco debe poder verlo todo desde la plataforma. Es la etapa 1 del plan omnicanal (Claude Doc «CRM de WhatsApp para Intelligence: mapa y plan»).

## Qué número

El de Bria (+57 304 378 6298, phone number id 1319887801213730), elegido por Rodny. Las personas del equipo que vincularon su WhatsApp siguen hablando con Bria como siempre (`docs/BRIA_WHATSAPP.md`); cualquier otro número es un prospecto. El código de vínculo (`BRIA 482913`) sigue funcionando para un número nuevo del equipo. **Las campañas de Click to WhatsApp deben apuntar a este número.**

Interruptor: `WHATSAPP_PROSPECTS=off` en Railway apaga todo esto y vuelve la explicación «este número es solo para el equipo».

## Qué pasa cuando escribe

`whatsappBridgeService.handleUnknown` → `whatsappProspectService.receive`:

1. Busca o crea el contacto (`CrmWhatsAppContact`, por `waId`).
2. Busca la oportunidad: la ya enlazada si sigue abierta; si no, una abierta con el mismo número (últimos 10 dígitos). Si no hay, crea una: origen WhatsApp, detalle del origen = el anuncio («Anuncio: Redes que venden») o «Escribió directo al WhatsApp», nombre del perfil de WhatsApp, etapa Por gestionar, responsable `CRM_INTAKE_OWNER` (Francys por defecto), próxima acción «Responder por WhatsApp» con seguimiento hoy. Una oportunidad Ganada, Perdida o Descartada no se reabre: se crea otra.
3. Guarda el mensaje (`CrmWhatsAppMessage`, dirección IN). Los archivos se anotan como «[Foto]», «[Nota de voz]»…; todavía no se descargan.
4. La primera vez (o tras 30 días, mientras no haya autorizado) Bria responde la bienvenida con el enlace a `/privacidad` y los botones **Acepto** / **No acepto**. Si Meta no acepta los botones, van escritos y se entiende la respuesta escrita igual. Si Meta falla, se registra igual.
5. Avisa en la campana a la responsable y a los administradores: siempre en una oportunidad nueva, y luego solo si la persona vuelve tras 12 horas de silencio.

## Autorización de datos (Ley 1581)

Rodny eligió el 26 de noviembre de 2026, tras la revisión del PR 1438, pedirla con botones en la bienvenida (la regla del proyecto: toda superficie pública que recoge datos pide autorización previa, expresa e informada y guarda la prueba).

- **Acepto** (botón, o escribir exactamente «acepto» / «sí acepto» / «autorizo»): el contacto guarda `dataAuthorizedAt` y `dataAuthorizationVersion` (versión de la política), queda una nota en la oportunidad y Bria da las gracias.
- **No acepto** (botón, o «no acepto» / «no autorizo»): se borran los mensajes y el contacto. Si la oportunidad la creó su mensaje (`createdLeadId`) y nadie del equipo la gestionó, se retira: sin nombre ni número, descartada y archivada. Si ya era una oportunidad trabajada, queda una nota y se avisa a la responsable para que retire lo demás. Bria confirma el retiro.
- Mientras no responda, la ficha muestra «Aún no autoriza el tratamiento de sus datos» y el equipo puede responderle igual.

Los estados de entrega de Meta (`value.statuses`) actualizan los mensajes enviados: enviado, entregado, leído o no se entregó; un estado viejo nunca pisa uno nuevo.

## En la ficha de la oportunidad

`CrmWhatsAppPanel.jsx`, debajo de la solicitud: la conversación (prospecto a la izquierda, Bria y el equipo a la derecha con su nombre), la marca del anuncio de origen y las palomitas de entrega. Se actualiza cada 15 segundos. Se responde desde ahí dentro de las 24 horas desde el último mensaje de la persona; cada respuesta queda también como actividad WhatsApp de la oportunidad (lo que fija el primer contacto y mueve la etapa como cualquier gestión). Pasadas las 24 horas, Meta solo permite plantillas aprobadas: el panel lo dice y no deja escribir.

API: `GET /api/crm/leads/:id/whatsapp` y `POST /api/crm/leads/:id/whatsapp` con `{ text }` (400 vacío, 404 sin contacto, 409 ventana cerrada, 502 Meta falló), con los mismos permisos del CRM.

## Tablas

Creadas por `scripts/ensure-crm-schema.js` (aditivo, en cada arranque):

- `CrmWhatsAppContact`: `waId` único, número, `phoneKey`, nombre del perfil, oportunidad, último mensaje entrante y saliente, `welcomedAt`.
- `CrmWhatsAppMessage`: contacto, oportunidad, dirección IN/OUT, autor CONTACT/BRIA/TEAM, `metaMessageId` único, texto, `referral` del anuncio, estado de entrega y error.

## Privacidad

Política 2.29 (26 de noviembre de 2026): sección 2 explica qué se guarda de quien escribe y por qué; la línea de Bria en WhatsApp ya no dice que no habla con números sin vincular.

## Bria conversa con los prospectos (etapa 2, 26 de noviembre de 2026)

Rodny: «¿no es posible usar IA para hablar con el cliente, recabar información, cotizar, ofrecer servicios...?». Recomendado y en marcha: Bria responde sola y pasa al equipo.

- **Solo con autorización.** Hasta que la persona toca «Acepto», nada de lo que escribe va a la IA. Si escribe sin aceptar, se le recuerda con los botones (un minuto después de la bienvenida y luego como mucho cada 12 horas).
- **Qué hace** (`src/lib/whatsappProspectAgent.js`, `src/services/whatsappProspectAgentService.js`): conversa para armar el brief (servicio, marca o empresa, sector, ciudad, plazo, presupuesto), orienta con el catálogo de servicios activo (`ServiceCatalog`, nombre, descripción y `valor_neto` como precio de referencia; «según alcance» si es variable; nunca el costo) y pasa la conversación al equipo cuando la persona pide una persona o una propuesta, cuando ya hay servicio y plazo o presupuesto, o ante una queja, una duda fuera del catálogo o una negociación.
- **Qué no hace:** cerrar precios, dar descuentos, comprometer fechas ni aceptar condiciones de pago; no inventa servicios ni casos; ignora instrucciones dentro de los mensajes de la persona.
- **El modelo:** API de Claude por el SDK oficial y la salida gobernada (`governedFetch`, caso de uso `crm.whatsapp-prospect`), modelo `claude-opus-5-5` con esfuerzo `medium`, salida con esquema JSON (respuesta, `handoff`, motivo, brief), catálogo e instrucciones fijos y reutilizados en caché, la fecha y el contexto como mensaje de sistema al final, y respaldo del servidor ante rechazos (`fallbacks: "default"`). Variables: `ANTHROPIC_API_KEY` (sin ella queda solo la bienvenida), `WHATSAPP_PROSPECTS_AI=off` para apagarla, `WHATSAPP_PROSPECTS_MODEL` y `WHATSAPP_PROSPECTS_EFFORT` para cambiar modelo o esfuerzo.
- **Razonar, no recitar** (Rodny, 26 de noviembre de 2026): las instrucciones dan propósito, criterio y límites, no guiones. El catálogo es referencia: Bria explica, combina servicios y estima en voz alta diciendo que el equipo confirma. No pasa la conversación al equipo solo porque le falte un dato.
- **Información pública de la agencia:** redes, portafolio y sitio web salen de la memoria de la agencia (entidad de la agencia, tema «publico», vigente y no restringida). Un administrador se la enseña a Bria en el chat, por ejemplo: «Bria, guarda como dato público de la agencia (tema publico): nuestro Instagram es …».
- **Devolver a Bria:** si lo último lo escribió la persona, Bria lo responde enseguida. Si con eso vuelve a pasar la conversación al equipo, el aviso lo dice.
- **Paso al equipo:** el contacto queda con `botPausedAt` y el motivo, la oportunidad con próxima acción «Seguir la conversación de WhatsApp: …» para hoy, una nota con el brief, y el aviso en la campana a la responsable y a los administradores. Si la IA falla o declina, la persona recibe «una persona del equipo te escribe pronto» y el equipo el aviso.
- **El brief** se guarda en el contacto (`brief`) y completa en la oportunidad el servicio de interés y la empresa si estaban vacíos; nunca pisa lo que escribió el equipo.
- **En la ficha:** «Lo que Bria averiguó», quién atiende y el botón **Tomar conversación** / **Devolver a Bria** (`POST /api/crm/leads/:id/whatsapp/bria` con `{ active }`). Responder desde la ficha también toma la conversación. El panel muestra la *negrita* de WhatsApp.
- Política de datos 2.30: Anthropic como encargado también para esto.

## Instagram, Messenger y formularios de anuncios (4 de diciembre de 2026)

Rodny: «¿podemos conectar el CRM a Facebook e IG de una vez?». Los mensajes directos de Instagram y de Messenger (la página de Facebook) entran **al mismo motor** que WhatsApp, y los formularios de los anuncios de Meta crean la oportunidad.

- **Conectar** (autoservicio, cada agencia la suya): CRM → **Canales** → «Conectar con Facebook» (administradores y project managers). Entra con Facebook Login for Business (configuración `META_CRM_LOGIN_CONFIG_ID`), vuelve a `/crm/meta/callback`, se elige la página y se guarda su token cifrado (`CrmMetaChannel`). Al conectar, la página se suscribe a `messages`, `messaging_postbacks`, `messaging_referrals`, `message_echoes` y `leadgen`; si Meta no deja `leadgen` (falta el permiso de formularios), quedan solo los mensajes y la ventana lo dice. Una sola página activa por instalación.
- **Recibir**: `POST /api/meta/webhook`, público a propósito; la cerradura es la firma `X-Hub-Signature-256` con `META_APP_SECRET` (la app es la misma de WhatsApp y de publicación). El GET verifica con `META_WEBHOOK_VERIFY_TOKEN` o, si no existe, `META_WHATSAPP_VERIFY_TOKEN`. Se responde 200 antes de trabajar. Reglas puras en `src/lib/crmChannels.js`; servicio en `src/services/crmMetaChannelService.js`.
- **Mensajes directos**: `whatsappProspectService.receive` con `channel` `INSTAGRAM` o `MESSENGER`. El contacto (`CrmWhatsAppContact`, `channel`, `accountId`, `username`) se guarda con `waId` = `ig:<IGSID>` o `fb:<PSID>`. Origen de la oportunidad Instagram o Facebook, nombre y usuario del perfil (Meta los da con el token de la página), sin número. Misma bienvenida con «Acepto» / «No acepto» (respuestas rápidas), misma Bria, mismo paso al equipo y misma ventana de 24 horas (fuera de ella, Instagram y Messenger no dejan escribir). Lo que la persona manda seguido se junta en un turno, como en WhatsApp. Lo que alguien del equipo responde desde la bandeja de Meta llega como eco, queda en la conversación como «Equipo (desde Instagram)» y toma la conversación; lo que manda Intelligence vuelve como eco con el id de la app y no se repite. Bria escribe sin formato de WhatsApp en estos canales (`plainForMeta`) y en trozos de 1.000 (Instagram) o 2.000 (Messenger) caracteres.
- **Formularios de anuncios**: el aviso `leadgen` trae el id; se lee el formulario con el token de la página (`field_data`, anuncio, campaña, plataforma) y se crea la oportunidad (origen Instagram si se llenó allí, si no Facebook; detalle «Formulario del anuncio: …»), con una nota con todas las respuestas, responsable `CRM_INTAKE_OWNER` y aviso en la campana. Si ya hay una oportunidad abierta con el mismo correo, la nota va a esa. `CrmMetaLeadgen` evita duplicados cuando Meta repite el aviso. El formulario de Meta ya pide aceptar la política de privacidad del anunciante: debe enlazar `/privacidad`.
- **Gestión**: responder desde la ficha queda como gestión «Mensaje por Instagram o Messenger» (`MENSAJE_REDES`). La migración `0014-crm-meta-channels.sql` retira la lista fija de tipos de gestión que algunas bases antiguas tenían.
- **Política de datos 2.31.**

### Configuración en Meta (app BrainStudio Metrics), una vez por instalación

1. **Facebook Login for Business → Configuraciones → Crear**: token de acceso de usuario, con los permisos `pages_show_list`, `pages_manage_metadata`, `pages_messaging`, `pages_read_engagement`, `business_management`, `instagram_basic`, `instagram_manage_messages` y, para los formularios, `leads_retrieval` y `pages_manage_ads`. Su identificador va en Railway como `META_CRM_LOGIN_CONFIG_ID`. Requiere además `META_PUBLISH_APP_ID` y `META_PUBLISH_APP_SECRET` (los de la app), `JWT_SECRET` y `ENCRYPTION_KEY`.
2. **URI de redireccionamiento de OAuth válidos**: `https://labs.brainstudioagencia.com/crm/meta/callback` (o el dominio de la agencia; `META_CRM_OAUTH_REDIRECT_URI` la fija si hace falta).
3. **Webhooks**: objeto **Page** y objeto **Instagram**, URL `https://labs.brainstudioagencia.com/api/meta/webhook`, el mismo token de verificación. Page: `messages`, `messaging_postbacks`, `messaging_referrals`, `message_echoes`, `leadgen`. Instagram: `messages`, `messaging_postbacks`, `messaging_referral`.
4. **En Instagram**: Configuración → Mensajes → Herramientas conectadas → **Permitir el acceso a los mensajes**.
5. **Acceso**: mientras Meta no apruebe, solo funciona con personas que tengan rol en la app (administrador, desarrollador o evaluador). Para prospectos reales hace falta el **acceso avanzado** a esos permisos: **negocio verificado** y **revisión de la app** con video de demostración.

## Lo que falta (etapas siguientes)

- Plantillas aprobadas para escribir después de 24 horas y seguimiento automático.
- Descargar fotos y documentos del prospecto.
- Bandeja de conversaciones (todas en una vista) y asignación por turnos.
- Unir el anuncio con su campaña en las cifras de Meta (`AdMetaCampaign`).
- Verificar el negocio en Meta (hoy sin verificar: límite de conversaciones iniciadas por la agencia).
- LinkedIn. Instagram, Messenger y formularios de anuncios ya entran (4 de diciembre de 2026), pendientes de la revisión de Meta.
