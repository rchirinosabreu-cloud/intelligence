import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transformWithEsbuild } from 'vite';
import { LEGAL_ENTITY } from '../src/components/public/legalEntity.js';
import { PRIVACY_POLICY_VERSION } from '../src/lib/privacyPolicy.js';

// Páginas legales (Rodny, 27 de septiembre de 2026). La política de datos es obligatoria por
// la Ley 1581 de 2012 y la leen los evaluadores de licitaciones: tiene que nombrar al
// responsable, los derechos, los plazos legales y a los proveedores reales.

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');

test('el responsable es la sociedad, con NIT, domicilio y teléfono reales', () => {
    assert.equal(LEGAL_ENTITY.name, 'BRAIN STUDIO AGENCIA CREATIVA S.A.S.');
    assert.equal(LEGAL_ENTITY.nit, '901533409-4');
    assert.match(LEGAL_ENTITY.address, /Calle 64 # 17A-16.*Daniel Lemaitre.*Cartagena/);
    assert.equal(LEGAL_ENTITY.phone, '+57 323 6917177');
    assert.equal(LEGAL_ENTITY.phoneHref, 'tel:+573236917177');
});

test('la política de datos cumple el contenido mínimo del Decreto 1074 de 2015', async () => {
    const page = await read('src/components/public/PrivacyPolicy.jsx');
    for (const expected of [
        'Ley Estatutaria 1581 de 2012', 'Decreto 1074 de 2015', 'Circular Externa 002 de 2024',
        'Responsable del tratamiento', 'Encargado del tratamiento', 'Finalidades',
        'conocer, actualizar y rectificar', 'revocar la autorización', 'Superintendencia de Industria y Comercio',
        '10 días hábiles', '5 días hábiles', '15 días hábiles', '8 días hábiles', 'reclamo en trámite',
        'área de protección de datos', 'Vigencia', 'PRIVACY_POLICY_VERSION'
    ]) {
        assert.ok(page.includes(expected), `Falta en la política: ${expected}`);
    }
    assert.match(PRIVACY_POLICY_VERSION, /^2\.33 · 2026-12-05$/);
    // 5 de diciembre de 2026: la inteligencia artificial de la plataforma es la de Anthropic; OpenAI queda en el dictado y la memoria de reuniones.
    assert.match(page, /modelos de inteligencia artificial de Anthropic \(Claude\)/); assert.match(page, /No genera las respuestas ni los análisis de la plataforma/);
    // 4 de diciembre de 2026: las notas de voz de prospectos que autorizaron se transcriben con OpenAI.
    assert.match(page, /notas de voz de prospectos que autorizaron/); assert.match(page, /el audio se envía a OpenAI, el mismo servicio del dictado, solo para transcribirlo/);
    // 21 de noviembre de 2026: la respuesta rápida de Bria en voz nombra a Anthropic como encargado.
    assert.match(page, /Anthropic, PBC/); assert.match(page, /primera respuesta rápida puede venir de un modelo de Anthropic/);
    // 20 de noviembre de 2026: el borrador listo de un correo importante y el aviso de los que siguen sin respuesta.
    assert.match(page, /un resumen corto y un borrador de respuesta para que lo revisen y lo envíen desde su correo/);
    assert.match(page, /revisa solo los encabezados de la carpeta de enviados, nunca su contenido/);
    assert.match(page, /ese resumen y ese borrador, durante 30 días/);
    assert.match(page, /nunca por persona, así que del resultado no se deduce el salario de nadie/);
    assert.match(page, /se guardan donde ella confirma, por la misma pantalla de siempre/);
    // 22 de octubre de 2026: por WhatsApp entran fotos, videos, documentos y notas de voz; un video es la pieza final solo si se confirma.
    assert.match(page, /fotos, videos, documentos y notas de voz/);
    assert.match(page, /pieza final de una pieza de la parrilla solo si la persona lo confirma/);
    // 22 de octubre de 2026: por WhatsApp también llegan avisos, que cada persona apaga desde su perfil.
    assert.match(page, /avisos de la plataforma/);
    assert.match(page, /apagar desde su perfil/);
    assert.match(page, /bóveda cifrada/);
    // 20 de octubre de 2026: Bria conversa por WhatsApp con el equipo que vincula su número; Meta es encargado del canal.
    assert.match(page, /WhatsApp de la agencia/);
    assert.match(page, /vincula su número desde su perfil/);
    assert.match(page, /ninguna contraseña se envía por WhatsApp/);
    // 11 de octubre de 2026: Bria lee los buzones compartidos que un administrador conecta; no envía correos por su cuenta (desde el 20 de noviembre de 2026, solo con la aprobación de una persona).
    assert.match(page, /buzones compartidos/);
    assert.match(page, /no envía correos/);
    assert.match(page, /no guarda el cuerpo de los mensajes/);
    // 10 de octubre de 2026: Bria consulta y prepara operaciones con la sesión de la persona; lo de personas queda fuera.
    assert.match(page, /usando su propia sesión/);
    assert.match(page, /Quedan fuera los datos de evaluación y retroalimentación de personas, la nómina/);
    assert.match(page, /despacho de sus piezas a producción/);
    assert.match(page, /memoria de la agencia/);
    assert.match(page, /dictado/);
    assert.match(page, /archivos adjuntos/);
});

test('la política explica el historial y la memoria conversacional de Bria', async () => {
    const page = await read('src/components/public/PrivacyPolicy.jsx');
    for (const detail of ['conversaciones con Bria', 'correcciones', 'historial', 'retirar', 'no entrena']) assert.ok(page.includes(detail), detail);
    for (const detail of ['sin papelera', 'pendientes de eliminación', 'se conservan por separado', 'almacenamiento privado dedicado']) assert.ok(page.includes(detail), detail);
    for (const detail of ['crear pendientes', 'comentario inicial', 'confirmar el resumen', 'borrar el chat no elimina']) assert.ok(page.includes(detail), detail);
});

// Contrastado con el texto oficial (Función Pública, 28 de septiembre de 2026): el art. 25 de la
// Ley 1581 es el Registro Nacional de Bases de Datos, no las transferencias; las transmisiones
// a encargados las regulan los arts. 24 y 25 del Decreto 1377 de 2013. Y el art. 10 no exime de
// autorización a «lo necesario para cumplir un contrato»: sus casos son otros cinco.
test('la política cita los artículos que de verdad dicen lo que afirma', async () => {
    const page = await read('src/components/public/PrivacyPolicy.jsx');
    assert.doesNotMatch(page, /artículos 25 y 26 de la Ley 1581/);
    assert.match(page, /artículo 26 de la Ley 1581 de 2012/);
    assert.match(page, /artículos 24 y 25 del Decreto 1377 de 2013/);
    assert.doesNotMatch(page, /necesarios para cumplir un contrato o una obligación legal/);
    for (const exception of ['orden judicial', 'naturaleza pública', 'urgencia médica o sanitaria', 'históricos, estadísticos o científicos', 'Registro Civil']) {
        assert.ok(page.includes(exception), `Falta la excepción del art. 10: ${exception}`);
    }
});

test('la política nombra a los proveedores que de verdad reciben datos y el uso de IA', async () => {
    const page = await read('src/components/public/PrivacyPolicy.jsx');
    for (const provider of ['Railway', 'Anthropic', 'OpenAI', 'Google', 'Fireflies']) assert.ok(page.includes(provider), `Falta el proveedor ${provider}`);
    assert.match(page, /no usa la información enviada para entrenar/);
    assert.match(page, /Supervisión humana/);
    assert.match(page, /no vende ni alquila datos personales/);
});

test('la política ya no describe una plataforma que no existe', async () => {
    const page = await read('src/components/public/PrivacyPolicy.jsx');
    assert.doesNotMatch(page, /BrainStudio Metrics/, 'nombre de producto antiguo');
    assert.doesNotMatch(page, /Última actualización: Febrero de 2025/);
    assert.doesNotMatch(page, /utiliza la API de Meta/, 'la frase antigua describía un uso que no existía');
    // Desde el 29 de septiembre de 2026 la plataforma sí publica en Instagram y Facebook: Meta es encargado.
    assert.match(page, /Meta Platforms, Inc\./);
    assert.match(page, /guardadas cifradas/);
    // Desde el 2 de octubre de 2026 también lee de Meta las cifras de los reportes: decir que «no se
    // conecta a las cuentas de los clientes» sería falso. Solo agregados, nunca personas.
    assert.doesNotMatch(page, /no se conecta a las cuentas de Facebook o Instagram/);
    assert.match(page, /estadísticas agregadas/);
    assert.match(page, /No descarga la lista de seguidores, mensajes, comentarios ni datos de personas individuales/);
});

test('los términos fijan ley colombiana, rol de Encargado, cláusula de IA y no prometen patentes', async () => {
    const page = await read('src/components/public/TermsOfService.jsx');
    for (const expected of ['República de Colombia', 'Cartagena de Indias', 'Encargado del tratamiento', 'Uso de inteligencia artificial', 'Confidencialidad', 'Versión 2.0']) {
        assert.ok(page.includes(expected), `Falta en los términos: ${expected}`);
    }
    assert.doesNotMatch(page, /patentad/);
});

test('las páginas legales compilan y se enlazan entre sí', async () => {
    for (const file of ['PrivacyPolicy.jsx', 'TermsOfService.jsx', 'AiGovernancePolicy.jsx', 'LegalLayout.jsx']) {
        const path = `src/components/public/${file}`;
        await transformWithEsbuild(await read(path), path, { loader: 'jsx', jsx: 'automatic' });
    }
    const layout = await read('src/components/public/LegalLayout.jsx');
    for (const route of ['/privacidad', '/terminos', '/seguridad']) assert.ok(layout.includes(`to="${route}"`), `El pie no enlaza ${route}`);
    assert.match(layout, /LEGAL_ENTITY\.nit/);
    const security = await read('src/components/public/AiGovernancePolicy.jsx');
    assert.match(security, /15 días hábiles/);
    assert.match(security, /verificación en dos pasos/);
});

test('la dirección principal presenta el producto debajo del inicio de sesión y la política nombra a LinkedIn', async () => {
    // Rodny, 25 de noviembre de 2026: quien revisa la plataforma desde fuera (las redes que aprueban la publicación,
    // una agencia interesada) solo veía el inicio de sesión. La presentación va debajo; el inicio no se mueve.
    const [login, overview, privacy, terms] = await Promise.all([
        read('src/components/Login.jsx'), read('src/components/public/ProductOverview.jsx'),
        read('src/components/public/PrivacyPolicy.jsx'), read('src/components/public/TermsOfService.jsx')
    ]);
    assert.match(login, /<ProductOverview \/>/);
    assert.match(login, /href="#producto"/);
    assert.ok(login.indexOf('<ProductOverview />') > login.indexOf('</main>'), 'La presentación va después del inicio de sesión');
    assert.match(overview, /id="producto"/);
    for (const expected of ['to="/privacidad"', 'to="/terminos"', 'E.email', 'E.nit', 'InstagramLogo', 'FacebookLogo', 'LinkedinLogo', 'nunca pide ni guarda la contraseña de la red']) {
        assert.ok(overview.includes(expected), `Falta en la presentación: ${expected}`);
    }
    // Solo se anuncia una red cuando la plataforma ya sabe publicar en ella: TikTok entró el 25 de noviembre de 2026.
    assert.match(overview, /TiktokLogo, name: 'TikTok'/);
    assert.match(privacy, /TikTok Pte\. Ltd\./);
    assert.match(privacy, /id="tiktok">13\. Datos de TikTok/);
    assert.match(privacy, /LinkedIn Corporation/);
    assert.match(privacy, /id="linkedin">12\. Datos de LinkedIn/);
    assert.match(privacy, /No se leen mensajes, contactos, comentarios ni datos de personas individuales/);
    assert.match(terms, /Meta, LinkedIn, TikTok, Google/);
    await transformWithEsbuild(overview, 'ProductOverview.jsx', { loader: 'jsx', jsx: 'automatic' });
});
