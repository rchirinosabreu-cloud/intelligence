import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { inspectMountedRoutes, directServerRoutes } from '../scripts/permission-matrix-router.mjs';

test('el documento coincide con los permisos y las rutas del árbol actual', () => {
  const script = fileURLToPath(new URL('../scripts/permission-matrix.mjs', import.meta.url));
  execFileSync(process.execPath, [script, '--check'], { stdio: 'pipe' });
});

test('el inventario conserva el orden, prefijos con parámetros y límites de segmento', () => {
  const router = express.Router();
  const nested = express.Router();
  const guard = (_req, _res, next) => next();
  const handler = (_req, res) => res.end();
  router.get('/team/before', handler);
  router.use(['/team', '/staff'], guard);
  nested.get('/notes', handler);
  router.use('/team/:id', nested);
  router.get('/team-chat', handler);
  router.get('/staff', handler);
  const routes = inspectMountedRoutes(router);
  assert.deepEqual(routes.map(row => [row.path, row.handlers.includes(guard)]), [
    ['/team/before', false], ['/team/:id/notes', true], ['/team-chat', false], ['/staff', true]
  ]);
  assert.deepEqual(directServerRoutes("app.get('/api/health', fn);\napp.get('*', fallback);"),
    [{ method: 'GET', path: '/health' }]);
});
