// El servicio del panorama: solo administración, una fuente caída no tumba a las demás y no se afirma lo que no se leyó.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCeoOverviewService } from '../src/services/ceoOverviewService.js';
import { createOverviewHandler } from '../src/controllers/ceoOverviewController.js';
import { ceoPreviewPhoto, ceoPreviewSession, ceoPreviewDecisions, ceoPreviewProjects, ceoPreviewTeam, CEO_PREVIEW_NOW } from './fixtures/ceoOverviewPreviewData.js';

const admin = { id: 'u1', role: 'ADMIN' };
const quiet = { error() {} };
const ago = (days) => new Date(Date.parse(CEO_PREVIEW_NOW) - days * 86_400_000);
const fakeDb = (over = {}) => ({
  crmLead: { async findMany() { return [{ id: 'l1', contactName: 'Marta', company: 'Constructora Mirador', stage: 'POR_GESTIONAR', lastActivityAt: null, enteredAt: ago(6) }]; } },
  quotation: { async findMany() { return [{ id: 'q1', consecutive: 212, client_name: 'Luis', client_company: 'Ferretería Tuerca', status: 'ACTIVA', issued_at: ago(9), created_at: ago(10), expires_at: ago(-6) }]; } },
  projectOperation: { async findMany() { return [{ id: 'o1', title: 'Campaña', reviewStatus: 'PENDIENTE', createdAt: ago(5), deliveredAt: null, client: { name: 'Joyería Ámbar', slug: 'joyeria-ambar' }, projectManager: null }]; } },
  clientSocialAccount: { async findMany() { return [{ clientId: 'c1' }, { clientId: 'c2' }]; } },
  teamMember: { async findMany() { return ceoPreviewTeam(); } },
  ...over
});
const service = (over = {}) => {
  let reads = 0;
  const made = createCeoOverviewService({
    db: fakeDb(over.db), now: () => new Date(CEO_PREVIEW_NOW), logger: quiet,
    reading: { async readToday() { reads += 1; return ceoPreviewPhoto(); } },
    pm: { async today() { return ceoPreviewSession(); } },
    decisions: { async board() { return { pending: ceoPreviewDecisions() }; } },
    projects: { async list() { return { projects: ceoPreviewProjects() }; } },
    formalizations: async () => ({ items: [{ id: 'f1', status: 'PENDIENTE', requestedAt: ago(11), client: { name: 'Restaurante Brasa' }, quotation: { code: 'COT-0204' }, state: { missing: ['CONTRATO', 'ANTICIPO'] } }] }),
    ...over.deps
  });
  return { made, reads: () => reads };
};

test('solo administración ve el panorama', async () => {
  await assert.rejects(() => service().made.overview({ id: 'u2', role: 'PROJECT_MANAGER' }), (error) => error.status === 403);
});

test('junta las fuentes: nombre del project manager, recorrido y redes', async () => {
  const { made, reads } = service();
  const result = await made.overview(admin);
  assert.deepEqual(result.failures, []);
  assert.equal(result.day, '2026-12-07');
  assert.equal(result.accounts.rows.find((row) => row.name === 'Cliente Faro').pm, 'Laura Prueba');
  const by = Object.fromEntries(result.flow.map((stage) => [stage.key, stage]));
  assert.equal(by.prospectos.items[0].name, 'Constructora Mirador', 'la empresa antes que el contacto');
  assert.equal(by.propuesta.items[0].code, 'COT-0212');
  assert.equal(by.formalizar.items[0].note, 'Falta contrato firmado y pago del anticipo');
  assert.equal(by.arranque.items[0].name, 'Joyería Ámbar');
  assert.equal(result.coverage.withoutMeta.length, 6);
  await made.overview(admin);
  assert.equal(reads(), 1, 'la foto de las cuentas se guarda dos minutos');
});

test('una fuente caída se anota y no tumba a las demás', async () => {
  const { made } = service({ deps: { pm: { async today() { throw new Error('sin base lateral'); } } }, db: { clientSocialAccount: { async findMany() { throw new Error('caída'); } } } });
  const result = await made.overview(admin);
  assert.deepEqual(result.failures.sort(), ['redes', 'sesion']);
  assert.equal(result.summary.hasSession, false);
  assert.equal(result.coverageUnknown, true, 'sin leer las redes no se dice que nadie tiene Meta');
  assert.equal(result.accounts.total, 8);
});

test('la ruta responde 403 con mensaje y 500 sin filtrar el error', async () => {
  const reply = () => { const res = { code: 200, body: null, status(code) { res.code = code; return res; }, json(body) { res.body = body; return res; } }; return res; };
  const original = console.error; console.error = () => {};
  try {
    const denied = await createOverviewHandler(() => service().made)({ user: { role: 'EDITOR' } }, reply());
    assert.deepEqual([denied.code, denied.body.error], [403, 'CEO_OVERVIEW_REJECTED']);
    const broken = await createOverviewHandler(() => ({ async overview() { throw new Error('secreto interno'); } }))({ user: admin }, reply());
    assert.deepEqual([broken.code, broken.body.message], [500, 'No pude armar el panorama de hoy.']);
  } finally { console.error = original; }
});
