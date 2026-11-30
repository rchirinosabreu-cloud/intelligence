import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

test('el formulario de desempeño conserva el borrador completo y bloquea el envío mientras guarda', async () => {
  const bundle = await build({
    entryPoints: ['src/components/profile/ProfileFeedbackForm.jsx'],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    external: ['react', 'react-dom'],
    mainFields: ['module', 'main'],
    alias: { '@': path.resolve('src') }
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(
    createRequire(import.meta.url), module, module.exports
  );
  const Form = module.exports.default;
  const feedback = {
    type: 'UNO_A_UNO', date: '2026-11-20', strengths: 'Escucha activa',
    improvementAreas: 'Priorización', actionItems: 'Revisar agenda', privateNote: 'Seguimiento interno'
  };
  const render = saving => renderToStaticMarkup(React.createElement(Form, {
    feedback, saving, onChange() {}, onCancel() {}, onSubmit() {}
  }));
  const ready = render(false);
  for (const value of [feedback.strengths, feedback.improvementAreas, feedback.actionItems, feedback.privateNote]) {
    assert.ok(ready.includes(value));
  }
  assert.match(ready, /value="UNO_A_UNO" selected=""/);
  assert.match(ready, /<button type="button"[^>]*>Cancelar<\/button>/);
  assert.doesNotMatch(ready, /<button type="submit"[^>]*disabled/);
  assert.match(render(true), /<button type="submit"[^>]*disabled/);
});
