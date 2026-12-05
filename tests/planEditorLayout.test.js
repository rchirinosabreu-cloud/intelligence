import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

// Rodny, 24 de septiembre de 2026: la parrilla se editaba como una lista de tarjetas enormes, una
// debajo de otra. Un mes de doce piezas era un scroll interminable y no se veía el mes como mes.
// Ahora el mes vive en un carril fijo a la izquierda y a la derecha se edita **una** pieza.

test('el mes va en un carril y solo se edita la pieza elegida', async () => {
  const editor = await read('src/components/modules/ContentPlanDetail.jsx');

  assert.match(editor, /const PlanPieceRail/, 'el carril del mes es su propio componente');
  assert.match(editor, /const selectedItem = orderedPlanItems\.find/, 'hay una pieza abierta, no todas a la vez');
  assert.match(editor, /aria-current=\{isSelected \? 'true' : undefined\}/, 'el carril dice cuál está abierta');

  // Antes se pintaba un `ContentItemCard` por cada pieza del mes; ahora solo el de la elegida.
  assert.doesNotMatch(
    editor,
    /orderedPlanItems\.map\(\([\s\S]{0,60}\) => \(\s*<ContentItemCard/,
    'ya no se dibuja una tarjeta por pieza'
  );
  assert.match(editor, /selectedItem && \(/, 'la tarjeta se dibuja para la pieza elegida');
});

test('la pieza abierta la manda la URL, no un estado paralelo', async () => {
  const editor = await read('src/components/modules/ContentPlanDetail.jsx');

  // Rodny, 25 de septiembre de 2026: «al abrir parrilla desde gestión debería viajar directo hacia el
  // pendiente en cuestión, parece que se desincronizó». Convivían dos fuentes —un estado local y el
  // `?item=` del enlace— y ganaba el estado, así que la segunda vez que se abría una parrilla desde
  // Gestión seguía viéndose la pieza elegida a mano: React Router no remonta la pantalla si solo
  // cambia la consulta. Con una sola fuente eso no puede volver a pasar.
  assert.doesNotMatch(editor, /setSelectedItemId/, 'no queda un estado paralelo a la URL');
  assert.match(editor, /const linkedItemId = new URLSearchParams\(location\.search\)\.get\('item'\)/);
  assert.match(editor, /params\.delete\('itemId'\)/, 'el parámetro antiguo no se queda pegado');
  // Desde el 29 de septiembre de 2026 la navegación va marcada como venida del carril, para que el
  // desplazamiento a la pieza —que es solo para quien llega de fuera— no mueva la página al elegir.
  assert.match(editor, /search: params\.toString\(\) \}/, 'elegir una pieza escribe la URL');
  assert.match(editor, /\{ replace: true, state: \{ \.\.\.location\.state, desdeElCarril: true \} \}/, 'elegir una pieza conserva también el origen de navegación');
  assert.match(editor, /if \(location\.state\?\.desdeElCarril\) return undefined;/);
  assert.match(editor, /onSelect=\{selectPiece\}/, 'y el carril usa ese mismo camino');
});

test('cada campo dice si lo ve el cliente o solo el equipo', async () => {
  const editor = await read('src/components/modules/ContentPlanDetail.jsx');

  // El origen del problema: nadie sabía qué salía del portal. Ahora lo dice el propio campo.
  // Desde el 30 de octubre de 2026 el cliente ve el guion en el portal: los dos campos lo dicen.
  assert.doesNotMatch(editor, /Solo el equipo/, 'el guion ya no se marca como interno');
  assert.equal((editor.match(/Lo ve el cliente/g) || []).length, 3, 'guion, texto de la publicación y objetivo del período se marcan como visibles');
  // La etiqueta se acortó a «Lo ve el cliente» al rediseñar la tarjeta (25 de septiembre de 2026):
  // va pegada al rótulo del campo y una frase entera lo empujaba a dos líneas.
  assert.match(editor, /Lo ve el cliente/, 'el texto de la publicación se marca como visible');
  // Rodny, 5 de diciembre de 2026: en el editor interno son «Copy» y «Caption»; el enlace del cliente conserva sus nombres.
  assert.match(editor, />Caption<\/label>/);
  assert.match(editor, />Copy<\/label>/);

  // Rodny, 24 de septiembre de 2026: «no me interesa ver la sección de vista del cliente». La mirilla
  // que la mostraba dentro del editor se quitó; las etiquetas de cada campo ya dicen qué sale y qué no.
  assert.doesNotMatch(editor, /const ClientGlance/);
  assert.doesNotMatch(editor, /Vista del cliente/);
});

test('el rediseño no se llevó por delante nada de lo que ya funcionaba', async () => {
  const editor = await read('src/components/modules/ContentPlanDetail.jsx');

  for (const [needle, why] of [
    [/handleFinalAssetUpload/, 'subir la pieza final'],
    [/const \{ problem, mode \} = planFinalAssetUpload\(files\);/, 'el reparto de caminos de subida'],
    [/const DriveLinkDialog/, 'el enlace de Drive'],
    [/Revisa los permisos en Drive\./, 'el aviso de permisos de Drive'],
    [/Despachar a Kanban/, 'despachar a producción'],
    [/brainDatePickerProps/, 'el calendario compartido'],
    [/strategicObjectives/, 'los objetivos estratégicos'],
    [/handleDeleteItem/, 'eliminar una pieza'],
    [/BriaContentPlanReview/, 'la revisión de Bria'],
    [/newlyCreatedItemId/, 'la pieza recién creada se queda arriba hasta tener fecha']
  ]) {
    assert.match(editor, needle, `se conserva: ${why}`);
  }

  // El feedback del cliente se lee, nunca se edita desde aquí.
  assert.doesNotMatch(editor, /onUpdate\(\{ id: item\.id, comments: /, 'el feedback del cliente es de solo lectura');
});
