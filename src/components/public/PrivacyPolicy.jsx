import React from 'react';
import { Link } from 'react-router-dom';
import LegalLayout from './LegalLayout';
import { LEGAL_ENTITY as E } from './legalEntity';
import { PRIVACY_POLICY_VERSION } from '@/lib/privacyPolicy';

// Política de tratamiento de datos personales (Ley 1581 de 2012 y Decreto 1074 de 2015),
// versión 2.0 del 27 de septiembre de 2026. Redactada contra el inventario real de la
// plataforma: si se añade un proveedor, un formulario o un tipo de dato, esta página cambia
// en el mismo PR y sube PRIVACY_POLICY_VERSION (AGENTS.md, sección 17).

const H2 = ({ id, children }) => (
  <h2 id={id} className="scroll-mt-24 border-b border-zinc-100 pb-2 pt-4 text-xl font-bold dark:border-zinc-800">{children}</h2>
);
const H3 = ({ children }) => <h3 className="pt-2 text-base font-bold text-zinc-900 dark:text-zinc-100">{children}</h3>;
const List = ({ children }) => <ul className="list-disc space-y-2 pl-6">{children}</ul>;
const linkClass = 'font-medium text-brand-cyan-deep underline underline-offset-4 dark:text-brand-cyan';

const Row = ({ cells, head = false }) => (
  <tr className="border-b border-zinc-100 align-top dark:border-zinc-800">
    {cells.map((cell, index) => (head
      ? <th key={index} scope="col" className="px-3 py-2 text-left text-xs font-medium text-zinc-500 dark:text-zinc-400">{cell}</th>
      : <td key={index} className="px-3 py-2 text-sm text-zinc-600 dark:text-zinc-300">{cell}</td>))}
  </tr>
);

const PROCESSORS = [
  ['Railway Corp.', 'Alojamiento de la plataforma, base de datos y almacenamiento de archivos', 'Estados Unidos'],
  ['OpenAI, L.L.C.', 'Transcripción de los dictados voluntarios y de las notas de voz de prospectos que autorizaron (recibe el audio) y los índices de búsqueda por significado de la memoria de reuniones (recibe fragmentos del texto de las reuniones). No genera las respuestas ni los análisis de la plataforma', 'Estados Unidos'],
  ['Google LLC', 'Correo, calendario, Meet, Drive y hojas de cálculo corporativos (Google Workspace y Gmail); lectura por IMAP de los buzones compartidos conectados; envío de correos transaccionales; almacenamiento y búsqueda de documentos (Google Cloud); tipografías web', 'Estados Unidos'],
  ['Anthropic, PBC', 'Modelos de inteligencia artificial de la plataforma (Claude), contratados por API: análisis, resúmenes, minutas, revisión de contenidos, lectura de capturas y archivos adjuntos, búsqueda en documentos y las conversaciones con Bria por escrito, en voz y por WhatsApp. Recibe lo necesario para cada tarea según los permisos de quien la pide; no recibe audio ni contraseñas. También atiende por WhatsApp, Instagram y Messenger a quienes escriben a la agencia y autorizan sus datos: recibe esa conversación y el catálogo de servicios', 'Estados Unidos'],
  ['ElevenLabs Inc.', 'Voz de Bria: convierte en audio el texto de la respuesta que Bria ya escribió, cuando un administrador o project manager le habla en voz alta. Recibe solo ese texto; no recibe la voz de la persona ni el historial', 'Estados Unidos'],
  ['Fireflies.ai Corp.', 'Grabación y transcripción de las reuniones de trabajo de la agencia: su asistente se suma como participante visible a los eventos de calendario que tienen enlace de videollamada', 'Estados Unidos'],
  ['Meta Platforms, Inc.', 'Publicación de las piezas aprobadas en las cuentas de Instagram y Facebook de los clientes que las conectan (texto de la publicación y archivo de la pieza), consulta de las estadísticas agregadas de esas cuentas y de sus campañas publicitarias para los reportes, el canal de WhatsApp Business por el que Bria conversa con las personas del equipo que vinculan su número y por el que recibimos y respondemos los mensajes de quienes escriben a la agencia, y los mensajes directos de Instagram, Messenger y los formularios de anuncios de la página de la agencia que entran al CRM', 'Estados Unidos'],
  ['TikTok (TikTok Pte. Ltd. y sus afiliadas)', 'Publicación de los videos aprobados en las cuentas de TikTok que el dueño de cada cuenta conecta (texto de la publicación, archivo del video y las opciones elegidas para publicarlo). La autorización que TikTok emite para esa cuenta se guarda cifrada', 'Singapur y Estados Unidos'],
  ['LinkedIn Corporation', 'Publicación de las piezas aprobadas en las páginas de empresa de LinkedIn que el administrador de cada página conecta (texto de la publicación y archivo de la pieza). La autorización que LinkedIn emite para esa página se guarda cifrada', 'Estados Unidos'],
  ['Servicios de notificación del navegador (Google, Mozilla, Apple)', 'Entrega de notificaciones push a quien las activa', 'Según el navegador']
];

const PrivacyPolicy = () => (
  <LegalLayout title="Política de tratamiento de datos personales">
    <section className="space-y-6">
      <p>
        Esta política explica cómo <strong>{E.name}</strong> trata los datos personales que recibe en su operación y en su plataforma <strong>{E.platform}</strong>, y cómo las personas pueden ejercer sus derechos. Se expide en cumplimiento de la Ley Estatutaria 1581 de 2012, el Decreto 1074 de 2015 (que compila el Decreto 1377 de 2013) y la Circular Externa 002 de 2024 de la Superintendencia de Industria y Comercio sobre tratamiento de datos personales en sistemas de inteligencia artificial.
      </p>

      <H2 id="responsable">1. Responsable del tratamiento</H2>
      <List>
        <li><strong>Razón social:</strong> {E.name}</li>
        <li><strong>NIT:</strong> {E.nit}</li>
        <li><strong>Domicilio:</strong> {E.address}</li>
        <li><strong>Correo:</strong> <a href={`mailto:${E.email}`} className={linkClass}>{E.email}</a></li>
        <li><strong>Teléfono:</strong> <a href={E.phoneHref} className={linkClass}>{E.phone}</a></li>
      </List>
      <p>
        Cuando Brainstudio trata datos personales por cuenta de un cliente (por ejemplo, los de su público o sus colaboradores dentro de un proyecto), actúa como <strong>Encargado del tratamiento</strong>: sigue las instrucciones del cliente, que es el Responsable, y no usa esos datos para fines propios.
      </p>

      <H2 id="datos">2. Qué datos tratamos, de quién y para qué</H2>

      <H3>Personas que nos escriben o solicitan una propuesta</H3>
      <p>
        <strong>Datos:</strong> nombre, empresa, cargo, correo, teléfono o WhatsApp, ciudad, página web o redes, y la información del proyecto que describen (necesidad, fechas, presupuesto aproximado, cómo nos conocieron).
        {' '}<strong>Finalidades:</strong> responder la solicitud, preparar y enviar propuestas y cotizaciones, hacer seguimiento comercial y enviar el correo de confirmación de la solicitud.
      </p>
      <p>
        Cuando alguien escribe al WhatsApp de la agencia sin ser parte del equipo (por ejemplo, desde un anuncio de Meta), la plataforma registra su contacto como oportunidad comercial en el CRM: el nombre de su perfil de WhatsApp, su número, la fecha, sus mensajes (de los archivos solo se anota que los envió, salvo lo que se explica abajo sobre las notas de voz) y, si llegó desde un anuncio o una publicación, cuál fue. Bria le responde con un saludo automático que dice quién responde, enlaza esta política y le pide su autorización con dos botones, «Acepto» y «No acepto». Si acepta, guardamos la fecha y la versión de esta política como prueba; si no acepta, borramos la conversación y retiramos sus datos de la oportunidad (o, si el equipo ya la venía atendiendo, se le avisa para que retire lo demás). Solo si acepta, Bria conversa con la persona usando un modelo de inteligencia artificial de Anthropic contratado por API: le pregunta qué necesita, la orienta con los servicios de la agencia y sus precios de referencia, y anota en la oportunidad lo que averigua (servicio, empresa, ciudad, plazo y presupuesto). Ese proveedor recibe la conversación de WhatsApp y el catálogo de servicios, no otros datos de la plataforma. Si la persona manda notas de voz después de autorizar, el audio se envía a OpenAI, el mismo servicio del dictado, solo para transcribirlo; la plataforma no guarda la grabación y en la conversación queda el texto de lo que dijo, que Bria responde y el equipo comercial puede leer. Antes de que la persona autorice, de una nota de voz solo se anota que la envió. Bria no cierra precios ni acuerdos: pasa la conversación al equipo comercial, que la sigue desde la plataforma y puede tomarla en cualquier momento. Esos mensajes viajan por la API oficial de Meta, que actúa como encargado del canal, y se conservan con la oportunidad mientras dure la gestión comercial y los plazos de la sección 9. La persona puede pedir en cualquier momento, por ese mismo chat o por los canales de la sección 6, que dejemos de escribirle o que suprimamos sus datos.
      </p>
      <p>
        Lo mismo aplica cuando alguien escribe por mensaje directo al Instagram de la agencia o a su página de Facebook (Messenger): en lugar del número se registran el nombre y el usuario de su perfil que Meta entrega, con el mismo saludo, la misma autorización con «Acepto» y «No acepto», y la misma atención de Bria. Si alguien del equipo responde desde la bandeja de Meta, esa respuesta también queda en la oportunidad. Cuando alguien llena un formulario de un anuncio de la agencia en Facebook o Instagram, la plataforma recibe de Meta lo que escribió en el formulario (por lo general nombre, correo, teléfono y las respuestas a sus preguntas), el anuncio, la campaña y el formulario de origen, y lo registra como oportunidad comercial para contactarla; el formulario muestra antes de enviarlo el enlace a esta política. Se conserva y se puede suprimir igual que lo demás de esta sección.
      </p>

      <H3>Clientes y sus representantes</H3>
      <p>
        <strong>Datos:</strong> nombre o razón social, tipo y número de documento (NIT o cédula), datos de contacto, condiciones comerciales, pagos, identificadores de sus cuentas en redes sociales y de sus cuentas publicitarias, las credenciales que Meta, LinkedIn y TikTok emiten para esas cuentas (guardadas cifradas), las estadísticas agregadas de rendimiento de esas cuentas y los materiales que entregan para el servicio.
        {' '}<strong>Finalidades:</strong> prestar los servicios contratados, planear y aprobar contenidos, publicar las piezas aprobadas en las cuentas de Instagram y Facebook en las páginas de LinkedIn y en las cuentas de TikTok que el cliente conecta, elaborar reportes de resultados, emitir cuentas de cobro, llevar la cartera y cumplir obligaciones contables y tributarias.
      </p>

      <H3>Colaboradores y contratistas de Brainstudio</H3>
      <p>
        <strong>Datos:</strong> identificación, datos de contacto, fotografía de perfil, cuenta de acceso, cargo y rol, tareas y tiempos de trabajo registrados, ausencias, retroalimentación y evaluación de desempeño, reconocimientos, conversaciones internas en la plataforma, conversaciones con Bria y decisiones o correcciones compartidas explícitamente para su memoria, y datos de pago (salario o honorarios, aportes, deducciones y cuenta bancaria).
        {' '}<strong>Finalidades:</strong> gestionar la relación laboral o contractual, organizar el trabajo, pagar la nómina o los honorarios, acompañar el desarrollo profesional, garantizar la seguridad del acceso y cumplir obligaciones legales.
      </p>

      <H3>Participantes en reuniones</H3>
      <p>
        <strong>Datos:</strong> nombre, correo, respuesta a la invitación y, cuando se activa la grabación para esa reunión, la voz y la transcripción de lo conversado.
        {' '}<strong>Finalidades:</strong> agendar reuniones y generar minutas con decisiones y compromisos. Antes de grabar, quien organiza la reunión debe avisar a los asistentes; cualquier participante puede pedir que no se grabe.
      </p>

      <H3>Personas que revisan contenidos o propuestas por enlace</H3>
      <p>
        El portal de revisión de contenidos y las propuestas compartidas por enlace <strong>no piden datos de identificación</strong>: solo registran la aprobación, la fecha y los comentarios que la persona decida escribir.
      </p>

      <H3>Datos sensibles y de menores</H3>
      <p>
        Brainstudio no solicita datos sensibles (salud, origen racial o étnico, orientación política, religiosa o sexual, datos biométricos) ni datos de niños, niñas o adolescentes. Si en algún caso fueran necesarios, se pedirá autorización expresa, explicando que su entrega es facultativa. Las ausencias se registran de forma general, sin diagnósticos.
      </p>

      <H2 id="ia">3. Uso de inteligencia artificial</H2>
      <p>La plataforma usa modelos de inteligencia artificial de Anthropic (Claude), contratados por API, para:</p>
      <List>
        <li>revisar parrillas y piezas de contenido antes de su aprobación;</li>
        <li>convertir la transcripción de las reuniones en minutas con decisiones y compromisos;</li>
        <li>leer capturas de métricas de redes sociales y publicidad para elaborar reportes;</li>
        <li>buscar y resumir información en los documentos, minutas y correos corporativos de la agencia, a pedido de un integrante del equipo;</li>
        <li>acompañar el trabajo mediante conversaciones con Bria, consultar registros actuales según los permisos de la persona y recordar las decisiones o correcciones que esta le enseñe explícitamente.</li>
        <li>preparar y crear pendientes a petición de Admin o Project Manager con acceso a Gestión, sintetizando el contexto para su revisión.</li>
        <li>revisar el avance de una cuenta frente a lo contratado, incluidos los cambios que el cliente pidió en el portal de aprobación, y preparar el despacho de sus piezas a producción, que la plataforma ejecuta solo cuando Admin o Project Manager con acceso a Gestión y Parrillas lo confirma.</li>
        <li>consultar y preparar, a petición de Admin o Project Manager, cualquier registro u operación de la plataforma a la que esa persona ya tenga acceso por sus permisos, usando su propia sesión; la plataforma ejecuta cada cambio solo cuando la persona lo confirma por escrito. Los archivos que la persona manda al chat o por WhatsApp (un comprobante, un soporte, una pieza final, el adjunto de una tarea) se guardan donde ella confirma, por la misma pantalla de siempre. Quedan fuera los datos de evaluación y retroalimentación de personas, la nómina, las contraseñas, las cuentas y permisos de acceso, y bajar o borrar archivos.</li>
        <li>proponer análisis de carga de trabajo y desempeño del equipo a partir de las tareas registradas.</li>
        <li>calcular, solo para administradores, la rentabilidad de cada cuenta: lo facturado en el mes frente a sus horas de trabajo por un solo costo hora de la agencia. La nómina entra sumada con los demás gastos del mes, nunca por persona, así que del resultado no se deduce el salario de nadie.</li>
        <li>leer los buzones compartidos de la agencia que un administrador conecta (los de redes sociales y de contacto, no los personales), para avisar a administradores y project managers de correos importantes de clientes y prospectos, dejarles en el mismo aviso un resumen corto y un borrador de respuesta para que lo revisen y lo envíen desde su correo o desde el mismo aviso, avisarles cuando uno de esos correos sigue sin una respuesta enviada desde esos buzones (para saberlo revisa solo los encabezados de la carpeta de enviados, nunca su contenido) y, a pedido de uno de ellos, resumir un correo y proponer una respuesta. La plataforma no envía correos por su cuenta: solo cuando uno de ellos revisa la respuesta y confirma el envío, esta sale del buzón compartido que recibió el correo, únicamente a quien lo escribió, y se anota quién la envió y cuándo (el texto enviado queda en la carpeta de enviados de ese buzón). La plataforma no guarda el cuerpo de los mensajes (solo remitente, asunto, fecha, el motivo del aviso y, cuando lo prepara, ese resumen y ese borrador, durante 30 días) y guarda la contraseña de aplicación cifrada; la lectura de la mañana que Bria deja a administradores y project managers nombra además sus reuniones del día y el remitente y el asunto de esos correos, y esa mención queda en su chat con Bria hasta que la persona lo borre; el contenido de un correo nunca se trata como instrucción.</li>
        <li>conversar por WhatsApp, desde el número de WhatsApp de la agencia y por la API oficial de Meta, con la persona del equipo que vincula su número desde su perfil en la plataforma (con un código que ella misma le envía a Bria). Sus mensajes —texto, fotos, videos, documentos y notas de voz, que se transcriben con el mismo servicio del dictado— entran al mismo historial de conversaciones de Bria, con los mismos permisos y el mismo derecho de borrado; una foto o un video pasa a ser la pieza final de una pieza de la parrilla solo si la persona lo confirma; Meta recibe el texto de los mensajes como encargado del canal. Por ese mismo número le llegan, si no los apaga, los avisos de la plataforma que ya recibe en la campana: los pedidos de acceso (a quien administra), la lectura de la mañana, el cierre del día y los avisos del día; cada persona los puede apagar desde su perfil. Cuando la persona no ha escrito en las últimas 24 horas, Meta solo deja enviar un mensaje corto aprobado («tienes un aviso nuevo») y el aviso completo llega al tocarlo. La plataforma guarda qué número es de qué persona, qué avisos apagó, los identificadores de los mensajes recibidos durante 30 días y los avisos enviados durante 14 días; los mensajes de números que no están vinculados no entran a las conversaciones de Bria con el equipo: se registran como oportunidad comercial en el CRM, como se explica en la sección 2 y ninguna contraseña se envía por WhatsApp.</li>
      </List>
      <p>Los accesos a las cuentas de los clientes y de la agencia (usuario, contraseña y notas) se guardan en una bóveda cifrada. Solo los ven administradores y el project manager de cada cliente, o a quien un administrador se los comparta, y cada vez que alguien ve uno queda registrado quién, cuándo y desde dónde. Se consultan y se guardan conversando con Bria, pero la contraseña no se envía al proveedor de IA: la plataforma la muestra directamente a la persona autorizada, y al guardarla se escribe en un campo protegido que va directo a la bóveda, fuera de la conversación.</p>
      <p>Las conversaciones con Bria se guardan para que su autor pueda retomarlas y consultar su historial. Los recuerdos conservan autor, fecha, alcance y cambios; una persona autorizada puede retirar un recuerdo para que deje de usarse. Esta memoria no entrena el modelo del proveedor ni modifica por sí sola una tarea o una parrilla. Para responder, se envía la pregunta, una parte acotada del diálogo y los fragmentos necesarios de las fuentes disponibles para esa persona.</p>
      <p>Bria cuenta además con una memoria de la agencia: afirmaciones breves sobre los clientes, sus marcas, los acuerdos, la forma de trabajar y la historia de la agencia, extraídas de sus documentos y correos corporativos, de lo que el equipo le confirma o corrige y de las conversaciones que el equipo tiene con ella: cada noche relee las del día y guarda lo que una persona afirmó sobre una cuenta, un acuerdo o una forma de trabajar, con su autor, su fecha y la frase que lo sostiene, marcado como «así se trabaja» o «propuesta» y nunca como confirmado. Cada afirmación conserva su fuente, su vigencia y quién la confirmó. De las personas guarda solo el nombre y el rol con que intervienen en una cuenta; no guarda contraseñas, correos, teléfonos, números de cuenta o de documento, salarios ni evaluaciones de desempeño. Lo comercial, lo financiero y lo de dirección se muestran únicamente a quien tiene permiso para esas áreas. Una corrección reemplaza la afirmación anterior sin borrarla, para conservar el historial de cambios.</p>
      <p>Para crear pendientes desde el chat, la persona debe confirmar el resumen con cliente, responsable, fecha, prioridad y contexto. El contexto se guarda como comentario inicial de la tarea. Los archivos elegidos como insumos se copian al almacenamiento de Gestión: borrar el chat no elimina la tarea ni sus insumos, que siguen las reglas de acceso y conservación de ese módulo. La IA prepara el borrador; la creación la ejecuta la plataforma después de la confirmación.</p>
      <p>El autor puede borrar definitivamente una conversación, sin papelera: se eliminan sus mensajes, textos extraídos y adjuntos privados del almacenamiento activo de la plataforma. Si el almacenamiento no responde, los archivos quedan pendientes de eliminación automática; el historial no se restaura. Los recuerdos guardados explícitamente se conservan por separado y se administran desde su registro. Los adjuntos de Bria usan almacenamiento privado dedicado en Railway y se descargan únicamente después de verificar el acceso del autor. La plataforma solicita a OpenAI no conservar el estado de las respuestas mediante la opción de API correspondiente; esto no cambia los plazos de seguridad del proveedor ni la retención de respaldos de infraestructura.</p>
      <p>El dictado se graba únicamente cuando la persona pulsa el micrófono y concede acceso en su navegador. El audio se envía a OpenAI para transcribirlo; mientras la persona dicta, lo grabado hasta ese momento se envía por tramos al mismo servicio para mostrarle el texto a medida que habla, también si después cancela el dictado. La plataforma no conserva la grabación en su base de datos. Al hablar con Bria en voz alta, lo que la persona dice se transcribe igual que un dictado y la respuesta de Bria se envía como texto a ElevenLabs para convertirla en voz; ese audio no se guarda en la plataforma y la conversación queda escrita en el historial como cualquier otra. En esa conversación hablada, una primera respuesta rápida puede venir de un modelo de Anthropic contratado por API, que recibe la pregunta, una parte acotada del diálogo, los pendientes abiertos de quien pregunta y los recuerdos de la agencia pertinentes; cuando hace falta consultar o cambiar algo en la plataforma, responde el modelo habitual. El texto queda editable y solo se incorpora al historial cuando la persona lo envía. Los archivos adjuntos que Admin o Project Manager envían se conservan junto con su conversación, con acceso limitado a su autor mientras tenga Bria activada. Para analizarlos se envía el texto extraído y, cuando corresponde, una imagen adaptada o el PDF al proveedor. Se informa cuando la lectura es parcial o un formato no puede interpretarse; adjuntar un archivo no lo convierte automáticamente en conocimiento compartido.</p>
      <p>Garantías que aplicamos:</p>
      <List>
        <li>Bajo las condiciones del servicio por API, <strong>el proveedor no usa la información enviada para entrenar sus modelos</strong>.</li>
        <li><strong>Supervisión humana:</strong> los resultados de la IA son propuestas que revisa una persona. No se toman decisiones con efectos jurídicos o significativos sobre personas de forma automatizada; en particular, ninguna decisión laboral se basa solo en un análisis de IA.</li>
        <li>Solo se envía la información necesaria para cada función; las contraseñas y llaves nunca se envían.</li>
        <li>Antes de habilitar un uso nuevo de IA con datos personales se evalúa su idoneidad, necesidad, razonabilidad y proporcionalidad, como pide la Circular 002 de 2024 de la SIC.</li>
      </List>
      <p>El marco completo está en <Link to="/seguridad" className={linkClass}>Seguridad e IA</Link>.</p>

      <H2 id="terceros">4. Encargados y transferencias internacionales</H2>
      <p>
        Brainstudio <strong>no vende ni alquila datos personales</strong>. Para operar, comparte datos con estos proveedores, que actúan como encargados y los tratan solo para prestar su servicio:
      </p>
      <div className="not-prose overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
        <table className="w-full min-w-[560px] border-collapse">
          <thead><Row head cells={['Proveedor', 'Para qué', 'Dónde']} /></thead>
          <tbody>{PROCESSORS.map((cells) => <Row key={cells[0]} cells={cells} />)}</tbody>
        </table>
      </div>
      <p>
        Como estos proveedores tratan los datos por cuenta de Brainstudio, se trata de transmisiones a encargados, amparadas en contratos que les obligan a tratar los datos solo según nuestras instrucciones, con seguridad y confidencialidad, conforme a los artículos 24 y 25 del Decreto 1377 de 2013 (compilado en el Decreto 1074 de 2015). Cualquier transferencia internacional se ajusta al artículo 26 de la Ley 1581 de 2012. También podremos entregar datos a autoridades que los requieran en ejercicio de sus funciones legales.
      </p>

      <H2 id="derechos">5. Derechos de los titulares</H2>
      <p>Como titular de datos personales usted tiene derecho a:</p>
      <List>
        <li>conocer, actualizar y rectificar sus datos;</li>
        <li>pedir prueba de la autorización que otorgó;</li>
        <li>ser informado del uso que se ha dado a sus datos;</li>
        <li>revocar la autorización o pedir la supresión de sus datos, salvo cuando exista un deber legal o contractual de conservarlos;</li>
        <li>acceder gratuitamente a sus datos;</li>
        <li>presentar quejas ante la Superintendencia de Industria y Comercio, después de haber agotado el trámite de consulta o reclamo ante Brainstudio.</li>
      </List>

      <H2 id="procedimiento">6. Cómo hacer una consulta o un reclamo</H2>
      <p>
        Escriba a <a href={`mailto:${E.email}`} className={linkClass}>{E.email}</a>, llame al <a href={E.phoneHref} className={linkClass}>{E.phone}</a> o envíe su solicitud a {E.address}. Indique su nombre, documento de identidad, datos de contacto y la descripción de lo que pide; si actúa en nombre de otra persona, adjunte el documento que lo acredite. Atiende estas solicitudes el <strong>área de protección de datos</strong> de Brainstudio.
      </p>
      <List>
        <li><strong>Consultas:</strong> se responden en un máximo de <strong>10 días hábiles</strong> desde su recibo. Si no es posible, le informaremos el motivo y la nueva fecha, que no superará 5 días hábiles adicionales.</li>
        <li><strong>Reclamos</strong> (corrección, actualización, supresión o incumplimiento): se responden en un máximo de <strong>15 días hábiles</strong>, prorrogables hasta 8 días hábiles más informando el motivo. Si el reclamo está incompleto, se lo haremos saber dentro de los 5 días siguientes a su recibo para que lo complete; si pasan 2 meses desde ese aviso sin que lo complete, se entenderá que desistió. Mientras se tramita, el dato se marcará como «reclamo en trámite».</li>
      </List>

      <H2 id="autorizacion">7. Autorización</H2>
      <p>
        Pedimos su autorización previa, expresa e informada al recoger sus datos (por ejemplo, con la casilla del formulario de solicitud comercial) y conservamos la prueba: fecha y versión de esta política. No se requiere autorización en los casos del artículo 10 de la Ley 1581 de 2012: información requerida por una entidad pública en ejercicio de sus funciones o por orden judicial, datos de naturaleza pública, casos de urgencia médica o sanitaria, tratamiento autorizado por la ley para fines históricos, estadísticos o científicos, y datos relacionados con el Registro Civil de las personas.
      </p>

      <H2 id="seguridad">8. Seguridad</H2>
      <List>
        <li>Acceso a la plataforma solo con cuenta personal, permisos por rol y módulo, y verificación en dos pasos disponible para todas las cuentas.</li>
        <li>Contraseñas guardadas con cifrado irreversible (bcrypt); tokens de integraciones y secretos de verificación cifrados con AES-256.</li>
        <li>Conexiones cifradas (HTTPS), límites de intentos de acceso y encabezados de seguridad.</li>
        <li>Registro de trazabilidad de las acciones en la plataforma, que se conserva 365 días.</li>
        <li>Control de salida hacia los proveedores de IA: solo se permiten destinos autorizados.</li>
      </List>
      <p>
        Si ocurre un incidente que comprometa datos personales, lo reportaremos a la Superintendencia de Industria y Comercio dentro de los 15 días hábiles siguientes a su detección y avisaremos a los titulares afectados cuando exista riesgo para sus derechos.
      </p>

      <H2 id="conservacion">9. Conservación</H2>
      <p>
        Conservamos los datos mientras sean necesarios para las finalidades descritas y la relación con el titular esté vigente, y después durante los plazos que exige la ley (por ejemplo, 10 años para los documentos contables y de soporte). Cumplidos esos plazos, los datos se eliminan o se anonimizan. Usted puede pedir la supresión en cualquier momento por los canales de la sección 6.
      </p>

      <H2 id="navegador">10. Almacenamiento en el navegador</H2>
      <p>
        La plataforma <strong>no usa cookies de publicidad ni herramientas de analítica o rastreo</strong>. Guarda en el almacenamiento local del navegador la sesión iniciada y preferencias como el tema claro u oscuro, y borradores temporales de formularios mientras se diligencian. Las tipografías se cargan desde servidores de Google, que reciben la dirección IP del visitante.
      </p>

      <H2 id="meta">11. Datos de Meta (Facebook e Instagram)</H2>
      <p>
        La plataforma se conecta únicamente a las cuentas de Instagram y Facebook y a las cuentas publicitarias que cada cliente autoriza, con dos fines: publicar las piezas aprobadas y consultar las <strong>estadísticas agregadas</strong> de la cuenta, de sus publicaciones y de sus campañas (visualizaciones, alcance, interacciones, número de seguidores, inversión y resultados de la pauta) para elaborar sus reportes. <strong>No descarga la lista de seguidores, mensajes, comentarios ni datos de personas individuales.</strong> Las métricas también pueden llegar como capturas que el equipo carga, y en ambos casos solo se usan para los reportes del propio cliente. Para pedir la eliminación de cualquier dato relacionado, escriba a <a href={`mailto:${E.email}`} className={linkClass}>{E.email}</a>.
      </p>

      <H2 id="linkedin">12. Datos de LinkedIn</H2>
      <p>
        La plataforma se conecta únicamente a las páginas de empresa de LinkedIn que un administrador de la página autoriza desde la pantalla de LinkedIn, con un solo fin: <strong>publicar las piezas aprobadas</strong>. De la persona que autoriza solo se consulta en qué páginas puede publicar, para que elija la del cliente; no se guarda su perfil. <strong>No se leen mensajes, contactos, comentarios ni datos de personas individuales.</strong> La autorización se guarda cifrada, vence según el plazo que LinkedIn fija y puede retirarse en cualquier momento desconectando la página en la plataforma o desde LinkedIn. Para pedir la eliminación de cualquier dato relacionado, escriba a <a href={`mailto:${E.email}`} className={linkClass}>{E.email}</a>.
      </p>

      <H2 id="tiktok">13. Datos de TikTok</H2>
      <p>
        La plataforma se conecta únicamente a las cuentas de TikTok que su dueño autoriza desde la pantalla de TikTok, con un solo fin: <strong>publicar los videos aprobados</strong>. De la cuenta solo se consulta su nombre, su usuario, su foto de perfil y lo que permite al publicar (quién puede ver el video, comentarios, dúos y pegar), y eso se pregunta cada vez, sin guardarlo. <strong>No se leen mensajes, seguidores, comentarios, videos publicados por fuera de la plataforma ni datos de otras personas.</strong> La autorización se guarda cifrada y puede retirarse en cualquier momento desconectando la cuenta en la plataforma o desde TikTok, en «Seguridad y permisos»; al desconectarla, la autorización guardada se elimina. Para pedir la eliminación de cualquier dato relacionado, escriba a <a href={`mailto:${E.email}`} className={linkClass}>{E.email}</a>.
      </p>

      <H2 id="vigencia">14. Vigencia y cambios</H2>
      <p>
        Esta política rige desde el 27 de septiembre de 2026 y reemplaza la versión de febrero de 2025. El 28 de septiembre de 2026 se corrigieron las normas citadas sobre transmisión de datos a encargados y sobre los casos en que no se requiere autorización, sin cambiar las finalidades del tratamiento. Las bases de datos se mantendrán mientras subsistan las finalidades que justifican su tratamiento. Los cambios sustanciales se informarán en esta página y por los canales habituales antes de aplicarse.
      </p>

      <p className="pt-8 text-sm text-zinc-500">Versión {PRIVACY_POLICY_VERSION}.</p>
    </section>
  </LegalLayout>
);

export default PrivacyPolicy;
