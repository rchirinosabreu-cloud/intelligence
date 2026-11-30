import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('authenticated header and sidebar icon controls have accessible names and touch targets', async () => {
  const source = await read('src/components/layout/AppLayout.jsx');
  const sidebar = await read('src/components/layout/Sidebar.jsx');

  assert.match(source, /aria-label=\{\x60Buscar en \$\{agency\.name\}\x60\}/);
  assert.match(sidebar, /aria-label="Cambiar tema"/);
  assert.match(sidebar, /h-11 w-11/);
  assert.match(source, /aria-label="Abrir notificaciones"/);
  assert.doesNotMatch(source, /aria-label="Abrir menú de cuenta"/, 'the account menu moved to the sidebar profile block');
  assert.match(source, /group-focus-within\/item:opacity-100/);
  assert.match(source, /min-w-11 min-h-11/);
});

test('the sidebar profile block owns the account menu with an accessible name', async () => {
  const source = await read('src/components/layout/SidebarProfile.jsx');

  assert.match(source, /aria-label="Abrir menú de cuenta"/);
  assert.match(source, /min-h-11/);
  assert.match(source, /Cerrar sesión/i);
});

test('task panel icon-only actions expose their purpose to assistive technology', async () => {
  const source = await read('src/components/modules/TaskSidePanel.jsx');

  const viewer = await read('src/components/tasks/TaskMediaPreviewModal.jsx');
  const card = await read('src/components/tasks/TaskCommentAttachment.jsx');
  assert.match(viewer, /aria-label="Cerrar vista previa"/);
  assert.match(card, /aria-label="Descargar archivo"/);

  for (const label of [
    'Abrir acciones del comentario',
    'Quitar archivo seleccionado',
    'Quitar adjunto del borrador',
    'Enviar comentario'
  ]) {
    assert.match(source, new RegExp(`aria-label=["']${label}["']`));
  }
});

test('platform confirmation dialog has an accessible title and description', async () => {
  const source = await read('src/components/ui/ConfirmDialog.jsx');
  assert.match(source, /AlertDialog\.Title/);
  assert.match(source, /AlertDialog\.Description/);
});
