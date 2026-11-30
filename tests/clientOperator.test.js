import test from 'node:test';
import assert from 'node:assert/strict';
import { clientOperatorLabel, clientSheetOwner } from '../src/lib/clientOperations.js';
import { createClientWith } from '../src/services/clientService.js';
import { createUpdateClientHandler } from '../src/controllers/clientUpdateHandler.js';
import { installedClientOperator, publicOperatorClient } from '../src/config/clientOperator.js';

test('el alta y la edición de identidad de un cliente muestran el operador de la agencia sin guardarlo en la ficha', async t => {
  const previous = process.env.AGENCY_NAME;
  t.after(() => { if (previous === undefined) delete process.env.AGENCY_NAME; else process.env.AGENCY_NAME = previous; });
  process.env.AGENCY_NAME = 'Estudio Faro';
  const stored = { id: 'ficticio', agency: 'MIO' };
  const db = { client: {
    findUnique: async () => null,
    create: async ({ data }) => { assert.equal(Object.hasOwn(data, 'agency'), false); return { ...data, agency: null }; },
    update: async ({ data }) => { assert.deepEqual(data, { name: 'Nuevo nombre' }); return { ...stored, ...data }; }
  } };
  const created = await createClientWith(db, { name: 'Cliente', agency: 'BRAIN' });
  assert.equal(created.agency, 'Estudio Faro');
  const edit = createUpdateClientHandler({ db });
  let response;
  await edit({ body: { name: 'Nuevo nombre', agency: 'BRAIN' }, params: { id: stored.id } }, { json(value) { response = value; } });
  assert.equal(response.agency, 'Estudio Faro');
  assert.equal(stored.agency, 'MIO');
  process.env.AGENCY_NAME = 'Nuevo nombre de la agencia';
  assert.equal(publicOperatorClient(stored).agency, 'Nuevo nombre de la agencia');
  delete process.env.AGENCY_NAME;
  assert.equal(installedClientOperator(), null);
  assert.equal(publicOperatorClient(stored), stored);
});

test('el catálogo histórico solo aparece en la presentación de la instalación original', () => {
  const original = { name: 'Brainstudio', originalBrand: true };
  const external = { name: 'Estudio Faro', originalBrand: false };
  assert.equal(clientOperatorLabel(original, 'BRAIN'), 'Brain Studio');
  assert.equal(clientOperatorLabel(original, 'MIO'), 'MIO Agencia');
  assert.equal(clientSheetOwner(original), 'MIO');
  for (const old of ['BRAIN', 'MIO', null]) assert.equal(clientOperatorLabel(external, old), external.name);
  assert.equal(clientSheetOwner(external), null);
});
