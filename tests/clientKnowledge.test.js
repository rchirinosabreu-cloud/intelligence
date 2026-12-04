import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { knowledgeCompleteness, normalizeKnowledgeInput, normalizeProductInput, strategyState } from '../src/lib/clientKnowledge.js';
import { clientKnowledgeService } from '../src/services/clientKnowledgeService.js';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

function memoryDb() {
  const clients = [{ id: 'c1', name: 'Sun Partners', slug: 'sun' }];
  let knowledge = null;
  let products = [];
  return {
    client: { findUnique: async ({ where }) => clients.find((c) => c.id === where.id) || null },
    clientKnowledge: {
      findUnique: async () => knowledge,
      create: async ({ data }) => { knowledge = { id: 'k1', revision: 1, ...data }; return knowledge; },
      updateMany: async ({ where, data }) => {
        if (!knowledge || knowledge.revision !== where.revision) return { count: 0 };
        const { revision, ...rest } = data;
        knowledge = { ...knowledge, ...rest, revision: knowledge.revision + (revision?.increment || 0) };
        return { count: 1 };
      }
    },
    clientProduct: {
      findMany: async () => products,
      count: async () => products.length,
      create: async ({ data }) => { products.push({ id: `p${products.length + 1}`, ...data }); },
      updateMany: async ({ where, data }) => { const row = products.find((p) => p.id === where.id && p.clientId === where.clientId); if (!row) return { count: 0 }; Object.assign(row, data); return { count: 1 }; },
      deleteMany: async ({ where }) => { const before = products.length; products = products.filter((p) => !(p.id === where.id && p.clientId === where.clientId)); return { count: before - products.length }; }
    }
  };
}

test('el conocimiento se limpia: secciones vacías fuera, estado por defecto aprobado, fechas validadas', () => {
  const { knowledge, problems } = normalizeKnowledgeInput({ sections: { negocio: { text: '  Vende paneles  ' }, publico: { text: '   ' }, inventada: { text: 'x' }, comunica: { text: 'Ahorro', status: 'BORRADOR', source: 'Reunión' } }, strategyFrom: '2026-12-01', strategyUntil: '2026-12-31' });
  assert.deepEqual(problems, []);
  assert.deepEqual(Object.keys(knowledge.sections), ['negocio', 'comunica']);
  assert.equal(knowledge.sections.negocio.status, 'APROBADO');
  assert.equal(knowledge.sections.comunica.status, 'BORRADOR');
  assert.match(normalizeKnowledgeInput({ strategyFrom: '2026-12-10', strategyUntil: '2026-12-01' }).problems[0], /antes de empezar/);
  assert.match(normalizeKnowledgeInput({ sections: { negocio: { text: 'a'.repeat(6001) } } }).problems[0], /6000/);
});

test('un producto necesita nombre y un enlace web válido', () => {
  assert.match(normalizeProductInput({}).problems[0], /nombre/);
  assert.match(normalizeProductInput({ name: 'X', url: 'javascript:alert(1)' }).problems[0], /http/);
  assert.equal(normalizeProductInput({ name: 'Panel', price: 'COP 1' }).product.active, true);
});

test('completitud y vigencia de la estrategia', () => {
  const c = knowledgeCompleteness({ negocio: { text: 'a' }, comunica: { text: 'b', status: 'BORRADOR' } }, [{ active: true }, { active: false }]);
  assert.deepEqual([c.filled, c.approved, c.drafts, c.products, c.total], [2, 1, 1, 1, 6]);
  assert.equal(strategyState({ strategyFrom: '2026-12-01', strategyUntil: '2026-12-31' }, '2026-12-04'), 'VIGENTE');
  assert.equal(strategyState({ strategyUntil: '2026-11-30' }, '2026-12-04'), 'VENCIDA');
  assert.equal(strategyState({}, '2026-12-04'), null);
});

test('el servicio guarda, no pisa lo que otra persona guardó, aprueba borradores y maneja el catálogo', async () => {
  const service = clientKnowledgeService({ db: memoryDb() });
  const user = { userId: 'u1', name: 'Kamila' };
  let out = await service.save('c1', { sections: { negocio: { text: 'Paneles' }, comunica: { text: 'Ahorro', status: 'BORRADOR' } } }, user);
  assert.equal(out.knowledge.revision, 1);
  assert.equal(out.knowledge.sections.negocio.updatedByName, 'Kamila');
  await assert.rejects(service.save('c1', { sections: {}, revision: 7 }, user), (error) => error.statusCode === 409);
  await assert.rejects(service.save('c1', { sections: {}, revision: null }, user), (error) => error.statusCode === 409, 'quien vio la ficha vacía no pisa la que otra persona creó');
  out = await service.approveSection('c1', 'comunica', user);
  assert.equal(out.knowledge.sections.comunica.status, 'APROBADO');
  assert.equal(out.completeness.drafts, 0);
  await assert.rejects(service.approveSection('c1', 'publico', user), /vacía/);
  out = await service.saveProduct('c1', null, { name: 'Panel 550 W', price: 'COP 900.000' }, user);
  assert.equal(out.products.length, 1);
  out = await service.saveProduct('c1', out.products[0].id, { name: 'Panel 550 W', active: false }, user);
  assert.equal(out.products[0].active, false);
  out = await service.removeProduct('c1', out.products[0].id);
  assert.equal(out.products.length, 0);
  await assert.rejects(service.get('nadie'), (error) => error.statusCode === 404);
});

test('la ruta vive en Clientes, la migración es aditiva y el widget está en el espacio del cliente', () => {
  assert.match(read('../src/routes/index.js'), /router\.use\('\/client-knowledge', requireModulePermission\('clientes'\), createClientKnowledgeRouter\(\)\);/);
  const sql = read('../prisma/releases/0013-client-knowledge.sql');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\."ClientKnowledge"/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\."ClientProduct"/);
  assert.doesNotMatch(sql, /^\s*(DROP|DELETE|UPDATE|ALTER|INSERT)\b/im);
  assert.match(read('../src/components/modules/ClientDetail.jsx'), /<DigitalIdentityWidget client=\{client\} \/>\s*<ClientKnowledgeWidget client=\{client\} \/>/);
  assert.match(read('../src/lib/briaQuick.js'), /'conocimiento_de_cliente'/);
});
