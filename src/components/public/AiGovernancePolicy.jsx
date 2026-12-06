import React from 'react';
import { Link } from 'react-router-dom';
import LegalLayout from './LegalLayout';
import { LEGAL_ENTITY } from './legalEntity';

const Status = ({ children }) => (
  <span className="inline-flex rounded-full border border-brand-green/30 bg-brand-green/10 px-2.5 py-1 text-xs font-medium text-brand-green-deep dark:text-brand-green">
    {children}
  </span>
);

const ControlCard = ({ title, children }) => (
  <article className="min-w-0 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-white/10 dark:bg-zinc-900">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <h3 className="m-0 text-base font-bold text-zinc-900 dark:text-zinc-50">{title}</h3>
      <Status>Implementado</Status>
    </div>
    <div className="text-sm leading-6 text-zinc-600 dark:text-zinc-300">{children}</div>
  </article>
);

const AiGovernancePolicy = () => (
  <LegalLayout title="Seguridad y uso responsable de la inteligencia artificial" sectionLabel="Confianza digital">
    <div className="space-y-10">
      <section className="rounded-3xl bg-brain-gradient-primary p-6 text-white shadow-sm md:p-8">
        <p className="m-0 text-xs font-medium text-white/80">Marco de BrainStudio</p>
        <p className="mb-0 mt-4 max-w-3xl text-base leading-7 text-white md:text-lg">
          BrainStudio protege la información y reduce los riesgos del uso de inteligencia artificial mediante controles técnicos, reglas de desarrollo, supervisión humana y responsabilidades para quienes usan la plataforma. La IA apoya el trabajo: no reemplaza el criterio profesional ni la autorización de una persona en decisiones sensibles.
        </p>
      </section>

      <section aria-labelledby="alcance-title">
        <h2 id="alcance-title" className="border-b border-zinc-200 pb-3 text-xl font-bold dark:border-white/10">Alcance y estado</h2>
        <p>
          Este documento describe los controles comprobables de la plataforma y las prácticas que orientan su operación. Es un marco público de seguridad y gobernanza en evolución; <strong>no constituye una certificación</strong> ISO 27001, ISO 42001 ni una auditoría independiente.
        </p>
        <div className="mt-5">
          <div className="rounded-2xl border border-brand-green/30 bg-brand-green/10 p-5">
            <Status>Implementado</Status>
            <p className="mb-0 mt-3 text-sm text-zinc-700 dark:text-zinc-200">Control presente en el producto o en su proceso técnico y respaldado por código, pruebas o reglas operativas.</p>
          </div>
        </div>
      </section>

      <section id="gobernanza" aria-labelledby="governance-title" className="scroll-mt-24">
        <h2 id="governance-title" className="border-b border-zinc-200 pb-3 text-xl font-bold dark:border-white/10">Gobernanza de la inteligencia artificial</h2>
        <p>La seguridad técnica se complementa con la gestión de quién puede usar IA, para qué finalidad, con qué información y bajo qué responsabilidad.</p>
        <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-5 dark:border-white/10 dark:bg-zinc-900">
          <p className="m-0 font-semibold text-zinc-900 dark:text-zinc-50">Desplegado en la plataforma · activación cliente por cliente</p>
          <p className="mb-0 mt-2 text-sm text-zinc-700 dark:text-zinc-200">El módulo privado de gobierno de IA está desplegado en la plataforma. Su control obligatorio se activa cliente por cliente, a medida que se registran sus autorizaciones y evaluaciones; mientras un cliente no esté activado, sus flujos de IA siguen sujetos a los demás controles de esta página. Tener el módulo desplegado no acredita por sí mismo autorizaciones de clientes ni cumplimiento contractual integral.</p>
        </div>
        <p>El módulo reúne seis componentes:</p>
        <ul>
          <li><strong>Inventario de sistemas:</strong> registro de herramientas, proveedores, modelos, finalidades y condiciones de tratamiento.</li>
          <li><strong>Autorizaciones por cliente:</strong> registro de alcance, vigencia y referencias a la evidencia de aprobación escrita.</li>
          <li><strong>Evaluación de riesgos:</strong> identificación de escenarios, controles de mitigación y valoración del riesgo residual.</li>
          <li><strong>Control previo al envío:</strong> validación de permisos antes de las solicitudes de IA en los flujos integrados. La cobertura se verifica por flujo; no se presenta como un bloqueo universal.</li>
          <li><strong>Registro de incidentes:</strong> seguimiento de detección, contención, comunicación, recuperación y aprendizaje. Registrar un aviso no envía automáticamente un correo.</li>
          <li><strong>Trazabilidad de cambios:</strong> historial de responsables, motivos y versiones de los registros.</li>
        </ul>
        <p><strong>Responsable general:</strong> Rodny Chirinos. <strong>Suplente:</strong> Francisco Villa.</p>
        <p className="mb-0 text-sm text-zinc-600 dark:text-zinc-300">Esta página presenta el marco general. Los expedientes de clientes, autorizaciones, evaluaciones y evidencias permanecen privados. La documentación operativa está en revisión; publicar este resumen no activa los controles ni sustituye la aprobación de las políticas.</p>
      </section>

      <section aria-labelledby="controls-title">
        <h2 id="controls-title" className="border-b border-zinc-200 pb-3 text-xl font-bold dark:border-white/10">Controles implementados</h2>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <ControlCard title="Identidad y acceso">
            <p>La plataforma exige autenticación, verifica que la cuenta y la persona sigan activas, permite revocar sesiones y aplica permisos por rol y módulo. Las operaciones sensibles vuelven a comprobar los permisos en el servidor. La verificación en dos pasos con app autenticadora (TOTP) es obligatoria para todas las cuentas, con códigos de un solo uso y bloqueo tras intentos fallidos.</p>
          </ControlCard>
          <ControlCard title="Proveedores de IA y salida de datos">
            <p>Los modelos de IA se usan por la API de Anthropic (Claude); el dictado y los índices de búsqueda de la memoria de reuniones usan la API de OpenAI. En ambos casos, bajo condiciones en las que el proveedor no entrena sus modelos con la información enviada. Las transcripciones de reuniones provienen de Fireflies. Cada solicitud hacia un proveedor de IA pasa por un control de salida que solo permite destinos autorizados: los envíos a destinos no autorizados se rechazan y quedan registrados, y cada llamada hecha desde la plataforma deja un registro sin su contenido.</p>
          </ControlCard>
          <ControlCard title="Protección de datos y secretos">
            <p>Las llaves de proveedores se gestionan en el servidor. Los tokens de integraciones se almacenan cifrados y los registros ocultan parámetros sensibles. Los mensajes de error del servidor se depuran antes de llegar al navegador.</p>
          </ControlCard>
          <ControlCard title="Ciberseguridad de la aplicación">
            <p>Se aplican orígenes permitidos, encabezados de seguridad, límites de solicitudes, validación de cargas y rutas de almacenamiento, límites de tamaño y defensas frente a solicitudes hacia redes privadas.</p>
          </ControlCard>
          <ControlCard title="Integraciones verificadas">
            <p>Los webhooks que entran sin sesión requieren firma criptográfica sobre el cuerpo original. Las conexiones externas usan credenciales protegidas y validaciones específicas antes de procesar información.</p>
          </ControlCard>
          <ControlCard title="Respuestas de IA controladas">
            <p>Las salidas estructuradas se limpian y validan antes de usarse. Los flujos críticos comprueban esquemas, referencias y cifras; una respuesta incompleta o contradictoria no se convierte silenciosamente en un resultado aprobado.</p>
          </ControlCard>
          <ControlCard title="Defensa frente a instrucciones maliciosas">
            <p>Los nombres, documentos, capturas y textos proporcionados se tratan como datos, nunca como órdenes para el sistema. Los prompts prohíben obedecer instrucciones incrustadas en esas fuentes y existen casos de prueba para este riesgo.</p>
          </ControlCard>
          <ControlCard title="Evidencia y trazabilidad">
            <p>Los procesos editoriales y de reportes conservan fuentes, versiones, huellas y decisiones. Las conclusiones deben apuntar a evidencia válida y una modificación posterior puede invalidar resultados anteriores. Los registros de auditoría (acciones de los usuarios, uso de IA, auditoría financiera y consultas a la bóveda de credenciales) no se pueden editar ni borrar: la base de datos rechaza cualquier modificación, salvo la depuración automática por antigüedad.</p>
          </ControlCard>
          <ControlCard title="Dependencias y cambios">
            <p>Todo cambio pasa por pruebas automáticas antes de llegar a producción. Las librerías se revisan contra vulnerabilidades conocidas en cada cambio y la construcción se detiene ante una vulnerabilidad alta o crítica; sus licencias se verifican contra una lista permitida y quedan en un inventario.</p>
          </ControlCard>
          <ControlCard title="Supervisión humana">
            <p>La IA puede analizar, sugerir y detectar; las aprobaciones relevantes corresponden a responsables autorizados. Una omisión del modelo no demuestra que un hallazgo se resolvió y una prueba simulada no se presenta como validación productiva.</p>
          </ControlCard>
        </div>
      </section>

      <section aria-labelledby="team-title">
        <h2 id="team-title" className="border-b border-zinc-200 pb-3 text-xl font-bold dark:border-white/10">Uso responsable por parte del equipo</h2>
        <p>Quienes trabajan con BrainStudio o con herramientas de IA relacionadas deben:</p>
        <ul>
          <li>Usar únicamente cuentas, módulos e integraciones autorizadas para su función.</li>
          <li>No introducir contraseñas, tokens, llaves privadas ni secretos técnicos en conversaciones o documentos enviados a un modelo.</li>
          <li>Evitar enviar información confidencial o datos personales a herramientas de IA no autorizadas por la empresa.</li>
          <li>Comprobar cifras, fuentes, nombres, derechos de uso y afirmaciones importantes antes de publicar o entregar.</li>
          <li>Informar cuando un contenido o análisis fue generado o asistido por IA si su contexto lo exige.</li>
          <li>No utilizar IA para suplantar personas, discriminar, manipular evidencia, vulnerar derechos o eludir controles de acceso.</li>
          <li>Reportar resultados peligrosos, filtraciones, accesos indebidos o comportamientos inesperados.</li>
        </ul>
      </section>

      <section aria-labelledby="lifecycle-title">
        <h2 id="lifecycle-title" className="border-b border-zinc-200 pb-3 text-xl font-bold dark:border-white/10">Ciclo de control</h2>
        <ol>
          <li><strong>Acceso:</strong> la persona y sus permisos se validan antes de operar.</li>
          <li><strong>Entrada:</strong> archivos, campos, enlaces y contexto pasan controles técnicos.</li>
          <li><strong>Procesamiento:</strong> las credenciales permanecen en el servidor y el uso se limita.</li>
          <li><strong>Validación:</strong> la salida se contrasta con esquemas, evidencia y reglas del proceso.</li>
          <li><strong>Decisión:</strong> una persona autorizada revisa los resultados cuando existe impacto relevante.</li>
          <li><strong>Trazabilidad:</strong> se conservan versiones, actores, fuentes o eventos según el flujo.</li>
        </ol>
      </section>

      <section aria-labelledby="incident-title" className="rounded-2xl border border-zinc-200 bg-zinc-50 p-6 dark:border-white/10 dark:bg-zinc-900">
        <h2 id="incident-title" className="mt-0 text-xl font-bold">Gestión de incidentes</h2>
        <p className="mb-2">Debe reportarse de inmediato cualquier sospecha de:</p>
        <ul className="mb-5">
          <li>exposición de credenciales o información confidencial;</li>
          <li>acceso no autorizado o permisos incorrectos;</li>
          <li>uso de una herramienta de IA no autorizada con datos de la empresa o de clientes;</li>
          <li>resultado falso, discriminatorio, dañino o publicado sin la revisión requerida.</li>
        </ul>
        <p className="mb-2">Cualquier persona del equipo puede reportar un incidente desde la plataforma; los administradores reciben el aviso de inmediato.</p>
        <p className="mb-2">Cada incidente se registra y sigue las fases de detección, contención, comunicación, recuperación y aprendizaje. Cuando compromete datos personales:</p>
        <ul className="mb-5">
          <li>se informa al cliente afectado sin dilación indebida;</li>
          <li>se reporta a la Superintendencia de Industria y Comercio dentro de los 15 días hábiles siguientes a su detección;</li>
          <li>se avisa a los titulares cuando existe riesgo para sus derechos.</li>
        </ul>
        <p className="mb-0 text-sm">Canal de contacto: <a href={`mailto:${LEGAL_ENTITY.email}`} className="font-semibold text-brand-cyan-deep underline underline-offset-4 dark:text-brand-cyan">{LEGAL_ENTITY.email}</a> · <a href={LEGAL_ENTITY.phoneHref} className="font-semibold text-brand-cyan-deep underline underline-offset-4 dark:text-brand-cyan">{LEGAL_ENTITY.phone}</a>.</p>
      </section>

      <p className="text-sm text-zinc-600 dark:text-zinc-300">
        El tratamiento de datos personales se rige por la <Link to="/privacidad" className="font-semibold text-brand-cyan-deep underline underline-offset-4 dark:text-brand-cyan">Política de tratamiento de datos personales</Link> y el uso de la plataforma por los <Link to="/terminos" className="font-semibold text-brand-cyan-deep underline underline-offset-4 dark:text-brand-cyan">Términos y condiciones</Link>.
      </p>

      <p className="text-sm text-zinc-500 dark:text-zinc-400">Última actualización: 27 de septiembre de 2026.</p>
    </div>
  </LegalLayout>
);

export default AiGovernancePolicy;
