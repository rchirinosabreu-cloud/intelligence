import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTarget, verifySeeded, verifyEmpty, verifyNew } from '../scripts/check-demo-candidate.mjs';

const env = { DEMO_MODE: 'true', DATABASE_URL: 'postgresql://localhost/faro_catalogo_demo' };
test('una candidata exige los candados de demo y un nombre efectivo diferente del de la instalación anterior', () => {
  assert.doesNotThrow(() => validateTarget(env, 'demo_actual', 'faro_catalogo_demo'));
  for (const args of [
    [{ ...env, DEMO_MODE: 'false' }, 'otra', 'faro_catalogo_demo'],
    [env, 'faro_catalogo_demo', 'faro_catalogo_demo'], [env, 'demo_actual', 'inesperada'],
    [env, '', 'faro_catalogo_demo'], [env, 'demo_actual', ''],
  ]) assert.throws(() => validateTarget(...args));
});

test('la verificación de preparación rechaza cualquier bloque incompleto', async () => {
  await assert.rejects(verifySeeded({ query: async () => ({ rows: [{ operacion: true, documentos: false }] }) }), /documentos/);
  await verifySeeded({ query: async () => ({ rows: [{ operacion: true, documentos: true }] }) });
});

test('la revisión de vacío se niega si encuentra datos históricos', async () => {
  const queries = [];
  const db = { query: async sql => {
    queries.push(sql);
    if (queries.length === 1) return { rows: [{ relation: 'public."Client"' }] };
    return { rowCount: 1 };
  } };
  await assert.rejects(verifyEmpty(db), /ya contiene datos/);
  assert.ok(queries.every(sql => !/\b(?:UPDATE|DELETE|INSERT|TRUNCATE|DROP)\b/i.test(sql)));
});

test('el visto bueno previo a migrar exige una base nueva sin objetos de aplicación', async () => {
  await verifyNew({ query: async () => ({ rowCount: 0 }) });
  await assert.rejects(verifyNew({ query: async () => ({ rowCount: 1 }) }), /ya contiene objetos/);
});
