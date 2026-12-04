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
  assert.match(read('../src/components/modules/ClientDetail.jsx'), /<ClientKnowledgeWidget client=\{client\} \/>\s*<\/div>\s*<div className="lg:col-span-1 lg:self-start[^"]*">\s*<SocialAccountsWidget[^>]*\/>\s*<DigitalIdentityWidget client=\{client\} \/>/, 'primera fila: conocimiento junto a Redes e Identidad');
  assert.match(read('../src/components/modules/ClientDetail.jsx'), /<ClientTasksWidget clientId=\{client\.id\} \/>\s*<\/div>\}\s*<div[^>]*>\s*<KeyLinksWidget/, 'segunda fila: Pendientes y Enlaces clave');
  assert.doesNotMatch(read('../src/components/modules/ClientKnowledge/ClientKnowledgeWidget.jsx'), /Armar borrador|Completar con Bria|Aprobar tal como está/, 'sin borradores en el widget');
  assert.match(read('../src/lib/briaQuick.js'), /'conocimiento_de_cliente'/);
});

import { buildDraftDigest, parseDraft, validateDraft, KNOWLEDGE_DRAFT_SCHEMA } from '../src/lib/clientKnowledgeDraft.js';
import { clientKnowledgeDraftService } from '../src/services/clientKnowledgeDraftService.js';

test('el borrador de Bria solo guarda lo que cita fuentes reales y nunca reescribe lo aprobado', () => {
  const digest = buildDraftDigest({
    client: { name: 'Cliente X' },
    sources: [{ kind: 'reunion', label: 'Arranque', date: '2026-11-02', text: 'Venden cafés especiales' }, { kind: 'parrilla', label: 'Parrilla de noviembre de 2026', text: '- Reel: origen del café' }, { kind: 'documento', label: 'Vacío', text: '   ' }],
    approved: { publico: { text: 'Oficinistas de Bogotá', status: 'APROBADO' } }
  });
  assert.match(digest.text, /\[F1\] reunion · Arranque · 2026-11-02/);
  assert.equal(digest.refs.size, 2, 'una fuente vacía no se numera');
  assert.match(digest.text, /Ya aprobado por el equipo[\s\S]*Oficinistas/);
  const { sections, rejected } = validateDraft({
    negocio: { texto: 'Cafés especiales', fuentes: ['[F1]'] },
    comunica: { texto: 'Origen del café', fuentes: ['F2'] },
    publico: { texto: 'Otra cosa', fuentes: ['F1'] },
    competencia: { texto: 'Juan Valdez', fuentes: ['F9'] },
    estrategia: { texto: '', fuentes: [] }
  }, digest);
  assert.deepEqual(Object.keys(sections), ['negocio', 'comunica']);
  assert.equal(rejected, 2, 'lo aprobado y lo que cita una fuente inexistente se descartan');
  assert.match(sections.negocio.source, /^Bria, desde reuniones: Arranque/);
  assert.deepEqual(KNOWLEDGE_DRAFT_SCHEMA.required, ['negocio', 'publico', 'comunica', 'estrategia', 'competencia', 'preguntas']);
});

test('el borrador usa los documentos de quien lo pide y lo que sale de ellos queda privado hasta que lo apruebe', async () => {
  const db = memoryDb();
  db.client.findUnique = async () => ({ id: 'c1', name: 'Sun Partners', slug: 'sun', aiInstructions: 'No prometer descuentos', brand: { tagline: null, voice: 'Cercano', usageNotes: null } });
  db.clientEditorialCriterion = { findMany: async () => [] };
  db.contentPlan = { findMany: async () => [{ month: 11, year: 2026, strategicObjectives: 'Leads B2B', contentItems: [{ format: 'Reel', objective: 'Caso de éxito', copyText: 'Ahorra en tu factura' }] }] };
  let asked = null;
  const brain = { plan: async (request) => { asked = request; return { text: JSON.stringify({ negocio: { texto: 'Energía solar para empresas', fuentes: ['F3'] }, publico: { texto: '', fuentes: [] }, comunica: { texto: 'Ahorro', fuentes: ['F4'] }, estrategia: { texto: '', fuentes: [] }, competencia: { texto: 'Compiten con SolarCo', fuentes: ['F5'] }, preguntas: { texto: '', fuentes: [] } }) }; } };
  let agencyUser = null;
  const service = clientKnowledgeDraftService({
    db, brain, logger: { info() {}, warn() {} },
    searchMemory: async () => [{ id: 'm1', title: 'Arranque Sun', subtitle: '2026-11-02', content: 'Instalan paneles solares para empresas' }],
    searchAgency: async (who) => { agencyUser = who; return [{ id: 'd1', title: 'Correo de propuesta', date: '2026-10-01', excerpt: 'Su competencia es SolarCo' }]; }
  });
  const user = { userId: 'u1', role: 'ADMIN' };
  const out = await service.draft('c1', user);
  assert.deepEqual(out.written, ['negocio', 'comunica', 'competencia']);
  assert.equal(agencyUser, user, 'los documentos se leen con los permisos de quien pide');
  assert.match(asked.user, /\[F5\] documento · Correo de propuesta/);
  assert.equal(asked.clientId, 'c1', 'la política de IA del cliente aplica');
  assert.match(asked.user, /\[F1\] marca[\s\S]*\[F2\] instrucciones[\s\S]*\[F3\] reunion · Arranque Sun[\s\S]*\[F4\] parrilla · Parrilla de noviembre de 2026/);
  const saved = await clientKnowledgeService({ db }).get('c1');
  assert.equal(saved.knowledge.sections.negocio.status, 'BORRADOR');
  assert.equal(saved.knowledge.sections.negocio.updatedByName, 'Bria');
  assert.equal(saved.knowledge.sections.competencia.restrictedTo, 'u1', 'lo que sale de correos queda privado para quien lo pidió');
  assert.equal(saved.knowledge.sections.negocio.restrictedTo, undefined);
  const { visibleTo } = await import('../src/routes/api/clientKnowledge.js');
  assert.ok(visibleTo({ userId: 'u1', role: 'ADMIN' }, saved).knowledge.sections.competencia.private);
  assert.equal(visibleTo({ userId: 'u2', role: 'ADMIN' }, saved).knowledge.sections.competencia, undefined, 'otra persona de dirección no ve el borrador privado');
  await assert.rejects(clientKnowledgeService({ db }).approveSection('c1', 'competencia', { userId: 'u2', role: 'ADMIN' }), (error) => error.statusCode === 403);
  const otherDraft = await service.draft('c1', { userId: 'u2', role: 'ADMIN' });
  assert.ok(!otherDraft.written.includes('competencia'), 'el borrador de otra persona no pisa el privado que no ve');
  assert.equal((await clientKnowledgeService({ db }).get('c1')).knowledge.sections.competencia.restrictedTo, 'u1');
  const approved = await clientKnowledgeService({ db }).approveSection('c1', 'competencia', { userId: 'u1', role: 'ADMIN' });
  assert.equal(approved.knowledge.sections.competencia.restrictedTo, undefined, 'aprobado por su dueño, lo ve todo el equipo');
  await assert.rejects(clientKnowledgeDraftService({ db, brain: () => null }).draft('c1', user), (error) => error.statusCode === 503);
});

test('el borrador acepta el JSON envuelto en un bloque de código', () => {
  const fenced = '```json\n{"negocio":{"texto":"Cafés","fuentes":["F1"]}}\n```';
  assert.equal(parseDraft(fenced).negocio.texto, 'Cafés');
  assert.equal(parseDraft('no es json'), null);
});

test('solo quien dirige ve los borradores sin aprobar', async () => {
  const { visibleTo } = await import('../src/routes/api/clientKnowledge.js');
  const payload = { knowledge: { sections: { negocio: { text: 'A', status: 'APROBADO' }, comunica: { text: 'B', status: 'BORRADOR' } } }, products: [] };
  assert.deepEqual(Object.keys(visibleTo({ role: 'EDITOR' }, payload).knowledge.sections), ['negocio']);
  assert.equal(visibleTo({ role: 'EDITOR' }, payload).completeness.filled, 1);
  assert.deepEqual(Object.keys(visibleTo({ role: 'ADMIN' }, payload).knowledge.sections), ['negocio', 'comunica']);
});

test('quien no ve los borradores no los borra al guardar', async () => {
  const { createClientKnowledgeRouter } = await import('../src/routes/api/clientKnowledge.js');
  const saved = [];
  const service = {
    get: async () => ({ knowledge: { sections: { comunica: { text: 'B', status: 'BORRADOR' }, negocio: { text: 'A', status: 'APROBADO' } } }, products: [] }),
    save: async (_id, input) => { saved.push(input); return { knowledge: { sections: input.sections }, products: [] }; }
  };
  const router = createClientKnowledgeRouter({ service });
  const layer = router.stack.find((entry) => entry.route?.path === '/:clientId' && entry.route.methods.put);
  const handler = layer.route.stack.at(-1).handle;
  const res = { status() { return this; }, json(body) { this.body = body; return this; } };
  await handler({ params: { clientId: 'c1' }, body: { sections: { negocio: { text: 'A2' }, comunica: { text: 'lo piso' } } }, user: { role: 'EDITOR', modulePermissions: { clientes: true } } }, res);
  assert.deepEqual(Object.keys(saved[0].sections).sort(), ['comunica', 'negocio']);
  assert.equal(saved[0].sections.negocio.text, 'A2');
  assert.equal(saved[0].sections.comunica.text, 'B', 'aunque mande texto, no pisa la sección que no ve');
});

import { approveDrafts, fillClientKnowledge } from '../src/services/clientKnowledgeFill.js';

test('el llenado inicial deja aprobada la ficha de cada cliente sin ficha, usa los análisis y no repite', async () => {
  const db = memoryDb();
  const roster = [{ id: 'c1', name: 'Sun Partners', knowledge: null }];
  db.client.findUnique = async () => ({ id: 'c1', name: 'Sun Partners', slug: 'sun', aiInstructions: null, brand: null });
  db.client.findMany = async ({ where }) => { assert.equal(where.isArchived, false); return roster; };
  db.user = { findUnique: async ({ where }) => (where.id === 'owner' ? { id: 'owner', role: 'ADMIN', sessionVersion: 3, isActive: true } : null) };
  db.clientEditorialCriterion = { findMany: async () => [] };
  db.contentPlan = { findMany: async () => [] };
  db.clientObservation = { findMany: async () => [{ text: 'Prefieren videos cortos', sourceLabel: null, createdAt: new Date('2026-11-20T15:00:00Z') }] };
  db.clientContract = { findMany: async () => [{ serviceType: 'PARRILLA', status: 'ACTIVO', startDate: '2026-01-01', endDate: null, deliverables: [{ name: '12 posts al mes' }], scopeDetails: null, notes: null }] };
  db.metricReport = { findMany: async () => [{ startDate: new Date('2026-10-01'), endDate: new Date('2026-10-31'), narrative: { summary: 'Los reels de casos de éxito duplicaron el alcance' } }] };
  let asked = null; let reader = null;
  const brain = { plan: async (request) => { asked = request; return { text: JSON.stringify({ negocio: { texto: '', fuentes: [] }, publico: { texto: '', fuentes: [] }, comunica: { texto: 'Casos de éxito en reels', fuentes: ['F1', 'F3'] }, estrategia: { texto: '', fuentes: [] }, competencia: { texto: 'SolarCo', fuentes: ['F4'] }, preguntas: { texto: '', fuentes: [] } }) }; } };
  const service = clientKnowledgeDraftService({ db, brain, logger: { info() {}, warn() {} }, searchMemory: async () => [], searchAgency: async (who) => { reader = who; return [{ id: 'd1', title: 'Correo', date: '2026-10-02', excerpt: 'Compiten con SolarCo' }]; } });
  const log = { log() {}, warn() {} };
  const totals = await fillClientKnowledge({ db, service, env: { BRIA_RESEARCH_OWNER_IDS: ' owner ' }, log, pauseMs: 0 });
  assert.deepEqual(totals, { filled: 1, empty: 0, approved: 0, failed: 0 });
  assert.equal(reader.userId, 'owner'); assert.equal(reader.sessionVersion, 3);
  assert.match(asked.user, /\[F1\] observacion[\s\S]*\[F2\] servicio · Servicio PARRILLA[\s\S]*12 posts al mes[\s\S]*\[F3\] analisis[\s\S]*duplicaron el alcance[\s\S]*\[F4\] documento/);
  assert.match(asked.system, /No copies datos personales/);
  const saved = await clientKnowledgeService({ db }).get('c1');
  assert.equal(saved.knowledge.sections.comunica.status, 'APROBADO');
  assert.equal(saved.knowledge.sections.competencia.status, 'APROBADO');
  assert.equal(saved.knowledge.sections.competencia.restrictedTo, undefined, 'aprobado, lo ve todo el equipo');
  roster[0].knowledge = { id: 'k1', sections: saved.knowledge.sections, revision: saved.knowledge.revision };
  asked = null;
  assert.deepEqual(await fillClientKnowledge({ db, service, env: {}, log, pauseMs: 0 }), { filled: 0, empty: 0, approved: 0, failed: 0 });
  assert.equal(asked, null, 'un cliente con ficha no se vuelve a llenar');
  assert.deepEqual(await fillClientKnowledge({ db, service, env: { CLIENT_KNOWLEDGE_AUTOFILL: 'off' }, log }), { skipped: 'off' });
});

test('el llenado inicial aprueba los borradores que había y deja constancia del cliente sin fuentes', async () => {
  const { sections, changed } = approveDrafts({ negocio: { text: 'A', status: 'BORRADOR', restrictedTo: 'u1' }, publico: { text: 'B', status: 'APROBADO' } });
  assert.equal(changed, 1);
  assert.deepEqual(sections.negocio, { text: 'A', status: 'APROBADO' });
  const db = memoryDb();
  db.client.findUnique = async () => ({ id: 'c1', name: 'Sun Partners', slug: 'sun', aiInstructions: null, brand: null });
  db.client.findMany = async () => [{ id: 'c1', name: 'Sun Partners', knowledge: null }];
  db.user = { findUnique: async () => null };
  for (const table of ['clientEditorialCriterion', 'contentPlan', 'clientObservation', 'clientContract', 'metricReport']) db[table] = { findMany: async () => [] };
  let calls = 0;
  const service = clientKnowledgeDraftService({ db, brain: { plan: async () => { calls += 1; return { text: '{}' }; } }, logger: { info() {}, warn() {} }, searchMemory: async () => [], searchAgency: async () => [] });
  const totals = await fillClientKnowledge({ db, service, env: {}, log: { log() {}, warn() {} }, pauseMs: 0 });
  assert.deepEqual(totals, { filled: 0, empty: 1, approved: 0, failed: 0 });
  assert.equal(calls, 0, 'sin fuentes no se llama al modelo');
  assert.ok((await clientKnowledgeService({ db }).get('c1')).knowledge, 'queda la ficha vacía para no volver a intentarlo');
  const flaky = memoryDb();
  flaky.client.findUnique = db.client.findUnique;
  flaky.client.findMany = db.client.findMany;
  flaky.user = db.user;
  const flakyService = clientKnowledgeDraftService({ db: flaky, brain: { plan: async () => ({ text: '{}' }) }, logger: { info() {}, warn() {} }, searchMemory: async () => { throw new Error('caída'); }, searchAgency: async () => [] });
  await fillClientKnowledge({ db: flaky, service: flakyService, env: {}, log: { log() {}, warn() {} }, pauseMs: 0 });
  assert.equal((await clientKnowledgeService({ db: flaky }).get('c1')).knowledge, null, 'si una fuente no se pudo leer, el cliente queda para el próximo intento');
  const stopped = await fillClientKnowledge({ db: { ...db, client: { ...db.client, findMany: async () => [{ id: 'c1', name: 'X', knowledge: null }, { id: 'c2', name: 'Y', knowledge: null }] } }, service: { draft: async () => { throw Object.assign(new Error('sin modelo'), { statusCode: 503 }); } }, env: {}, log: { log() {}, warn() {} }, pauseMs: 0 });
  assert.deepEqual(stopped, { filled: 0, empty: 0, approved: 0, failed: 0 }, 'sin modelo se detiene sin contar fallas');
});
