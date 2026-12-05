import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('ContentPlan model supports monthly strategic objectives as a public-safe field', async () => {
  const schema = await read('prisma/schema.prisma');

  assert.match(schema, /model ContentPlan[\s\S]*strategicObjectives\s+String\?/);
});

test('content plan API exposes strategic objectives to the client portal', async () => {
  const publicController = await read('src/controllers/publicController.js');
  const service = await read('src/services/contentService.js');

  assert.match(publicController, /strategicObjectives:\s*plan\.strategicObjectives/);
  assert.match(service, /strategicObjectives/);
});

test('content plan editor separates strategic objectives from multiple internal notes', async () => {
  const editor = await read('src/components/modules/ContentPlanDetail.jsx');

  // Rediseño por widgets (5 de diciembre de 2026): el objetivo es un widget al lado del avance.
  assert.match(editor, /Objetivo del período/);
  assert.match(editor, /<PlanProgress items=\{orderedPlanItems\} \/>/);
  assert.match(editor, /strategicObjectives/);
  // Rodny, 5 de diciembre de 2026: «Eliminemos esto de notas internas, no lo veo ya necesario». La nota de cada pieza sigue.
  assert.doesNotMatch(editor, /Notas internas|parsePlanInternalNotes|handleAddPlanInternalNote/);
});

test('client feedback is read-only in the internal content editor', async () => {
  const editor = await read('src/components/modules/ContentPlanDetail.jsx');

  assert.doesNotMatch(editor, /onUpdate\(\{ id: item\.id, comments: val \}\)/);
  // Lo que se vigila es que `FeedbackHistory` no reciba `isEditing`. El patrón antiguo abarcaba todo
  // el archivo y desde el rediseño del 25 de septiembre de 2026 cazaba el `isEditing` de otro
  // componente que ahora queda por encima; se acota al propio elemento.
  assert.doesNotMatch(editor, /<FeedbackHistory[^>]*isEditing/);
  assert.match(editor, /Feedback del Cliente|Feedback del cliente/);
});

test('shared content plan shows strategic objectives and uses a softer correction action', async () => {
  const shared = await read('src/components/public/SharedContentPlan.jsx');

  assert.match(shared, /Objetivos estrat\S*gicos/);
  assert.match(shared, /plan\.strategicObjectives/);
  assert.doesNotMatch(shared, /bg-zinc-900 dark:bg-white text-white dark:text-zinc-900/);
});

test('client correction action scrolls to and focuses the feedback form', async () => {
  const shared = await read('src/components/public/SharedContentPlan.jsx');

  // Desde el rediseño del 24 de septiembre de 2026 el portal muestra una pieza a la vez, así que la
  // referencia es una, no un mapa por pieza. Lo que se vigila sigue siendo lo mismo: al pedir un
  // cambio, el formulario se trae a la vista y recibe el foco.
  assert.match(shared, /commentFormRef\b/);
  assert.match(shared, /commentTextareaRef\b/);
  assert.match(shared, /scrollIntoView\(\{\s*behavior:\s*'smooth',\s*block:\s*'center'/);
  assert.match(shared, /focus\(\{\s*preventScroll:\s*true\s*\}\)/);
});

test('content pieces support persistent multi-file carousel assets internally', async () => {
  const schema = await read('prisma/schema.prisma');
  const contentRoutes = await read('src/routes/api/content.js');
  const publicRoutes = await read('src/routes/index.js');
  const publicController = await read('src/controllers/publicController.js');
  const editor = await read('src/components/modules/ContentPlanDetail.jsx');
  const shared = await read('src/components/public/SharedContentPlan.jsx');
  const s3Service = await read('src/services/s3Service.js');
  const service = await read('src/services/contentService.js');

  // El archivo único de antes de los carruseles se retiró el 28 de octubre de 2026, con cero piezas en
  // producción: lo vigila `tests/legacyFinalAssetRetired.test.js`. Aquí queda el camino vivo.
  assert.match(schema, /finalAssets\s+ContentItemFinalAsset\[\]/);
  assert.match(schema, /model ContentItemFinalAsset/);
  assert.match(contentRoutes, /deleteContentItemFinalAssetById/);
  // Desde el 24 de septiembre de 2026 el número vive en `src/lib/uploadLimits.js`, no suelto en la ruta.
  assert.match(contentRoutes, /carouselUpload\.array\('files', FINAL_ASSET_MAX_FILES\)/);
  assert.match(contentRoutes, /items\/:id\/final-assets\/:assetId/);
  assert.match(publicRoutes, /public\/parrilla\/:token\/items\/:id\/final-assets\/:assetId/);
  assert.match(publicController, /finalAssets:\s*\(item\.finalAssets \|\| \[\]\)\.map/);
  assert.match(publicController, /getPublicFinalAssetById/);
  assert.match(editor, /handleFinalAssetUpload/);
  assert.match(editor, /handleFinalAssetDelete/);
  const media = await read('src/components/modules/ContentPlan/PieceMedia.jsx');
  assert.match(media, /encodeURIComponent\(asset\.storageKey/);
  assert.match(editor, /uploadFinalPiece\(itemId, files/);
  const delivery = await readFile(new URL('../src/lib/contentFinalDelivery.js', import.meta.url), 'utf8');
  assert.match(delivery, /files\.forEach\(file => body\.append\('files', file\)\)/);
  assert.match(await read('src/components/modules/ContentPlan/PieceFinalWidget.jsx'), /Pieza final/);
  assert.match(shared, /URLSearchParams/);
  assert.match(shared, /FinalAssetPreview/);
  // El rótulo «Carrusel / Pieza final» encima de la vista previa se quitó: el formato ya se dice en la
  // cabecera de la pieza y la cuenta de láminas va sobre la propia imagen, que es donde se mira.
  assert.match(shared, /\{activeIndex \+ 1\} \/ \{assets\.length\}/, 'el carrusel sigue diciendo en qué lámina va');
  assert.match(shared, /Ver lámina siguiente/);
  assert.match(shared, /<video/);
  assert.match(shared, /<img/);
  assert.match(s3Service, /DeleteObjectCommand/);
  assert.match(service, /deleteContentItemFinalAssetById/);
  assert.match(service, /uploadContentItemFinalAssets/);
  // La creación comparte la transacción que guarda revisión e historial de la entrega.
  assert.match(service, /mutateContentDelivery\([\s\S]*?async \(tx, _item, current\) =>[\s\S]*?tx\.contentItemFinalAsset\.create/);
});

test('DatePicker instances use the global Brainstudio calendar chrome', async () => {
  const files = [
    'src/components/modules/TaskSidePanel.jsx',
    'src/components/modules/Activity/OperationalCalendar.jsx',
    'src/components/modules/ContentPlanDetail.jsx'
  ];

  const helper = await read('src/lib/brainDatePicker.js');
  assert.match(helper, /calendarClassName:\s*'brain-datepicker'/);
  assert.match(helper, /popperClassName:\s*'brain-datepicker-popper'/);

  for (const file of files) {
    const source = await read(file);
    // Either the shared props on a direct picker, or the shared BrainDatePicker component that applies them.
    assert.match(source, /brainDatePickerProps|from '@\/components\/ui\/BrainDatePicker'/, `${file} should opt into the shared calendar props`);
  }
});

test('new content editor stays spacious and pinned first until its date changes', async () => {
  const editor = await read('src/components/modules/ContentPlanDetail.jsx');

  assert.match(editor, /newlyCreatedItemId/);
  assert.match(editor, /orderedPlanItems/);
  assert.match(editor, /setNewlyCreatedItemId\(newItem\.id\)/);
  assert.match(editor, /publishDate[\s\S]*setNewlyCreatedItemId\(null\)/);
  // Desde el rediseño por widgets (5 de diciembre de 2026) la pieza no es una sola tarjeta con alto mínimo:
  // cada tema es un widget y ninguno recorta su contenido.
  assert.match(editor, /data-piece-widgets/);
  // El rediseño del 25 de septiembre de 2026 dio el ancho de la columna de metadatos a la escritura:
  // el guion y el texto de publicación pasaron de 120 px de alto mínimo a 260.
  assert.match(editor, /min-h-\[260px\]/);
});
