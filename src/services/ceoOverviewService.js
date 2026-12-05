// El panorama de quien dirige (5 de diciembre de 2026). Lee lo que ya existe —la foto de las cuentas, la sesión diaria
// de project manager, el tablero de decisiones, Proyectos Especiales y el recorrido comercial— y lo pasa a la regla de
// `src/lib/ceoOverview.js`. No guarda nada ni llama a ningún modelo. Habla de la carga de todo el equipo y de lo
// comercial, así que es SOLO de administración, igual que la sesión de project manager.

import prisma from '../lib/prisma.js';
import { buildCeoOverview } from '../lib/ceoOverview.js';
import { quotationCode } from '../lib/projectFormalization.js';
import { getDailyReadingService } from './dailyReadingService.js';
import { getPmSessionService } from './briaPmSessionService.js';
import { getManagerDecisionService } from './managerDecisionService.js';
import { listFormalizations } from './projectFormalizationService.js';
import { specialProjectService } from './specialProjectService.js';

export const CEO_PHOTO_TTL_MS = 120_000;
const META_PLATFORMS = ['FACEBOOK', 'INSTAGRAM'];
const isAdmin = (user) => String(user?.role || '').toUpperCase() === 'ADMIN';
const fail = (message, status) => Object.assign(new Error(message), { status });
const call = (source) => (typeof source === 'function' ? source() : source);

export const createCeoOverviewService = ({
  db = prisma, reading = getDailyReadingService, pm = getPmSessionService, decisions = getManagerDecisionService,
  projects = () => specialProjectService(db), formalizations = () => listFormalizations(db), now = () => new Date(), logger = console
} = {}) => {
  let photo = null;
  // La foto de las cuentas es la lectura más cara: una para toda la agencia cada dos minutos, como el estado vivo de Bria.
  const readPhoto = async (at) => {
    if (photo && at.getTime() - photo.at < CEO_PHOTO_TTL_MS) return photo.value;
    const value = await call(reading).readToday(at);
    photo = { at: at.getTime(), value };
    return value;
  };

  const readFlow = async () => {
    const [leads, quotations, formal, operations] = await Promise.all([
      db.crmLead.findMany({ where: { archivedAt: null, closedAt: null }, select: { id: true, contactName: true, company: true, stage: true, lastActivityAt: true, enteredAt: true }, take: 500 }),
      db.quotation.findMany({ where: { status: 'ACTIVA', deleted_at: null }, select: { id: true, consecutive: true, client_name: true, client_company: true, status: true, issued_at: true, created_at: true, expires_at: true }, take: 300 }),
      formalizations(),
      db.projectOperation.findMany({ where: { deliveredAt: null }, select: { id: true, title: true, reviewStatus: true, createdAt: true, deliveredAt: true, client: { select: { name: true, slug: true } }, projectManager: { select: { name: true } } }, take: 300 })
    ]);
    return {
      leads: leads.map((row) => ({ id: row.id, name: row.company || row.contactName, stage: row.stage, lastActivityAt: row.lastActivityAt, enteredAt: row.enteredAt })),
      quotations: quotations.map((row) => ({ id: row.id, code: quotationCode(row), client: row.client_company || row.client_name, status: row.status, issuedAt: row.issued_at, createdAt: row.created_at, expiresAt: row.expires_at })),
      formalizations: (formal.items || []).map((row) => ({ id: row.id, status: row.status, requestedAt: row.requestedAt, client: row.client?.name || row.quotation?.company || row.quotation?.clientName, code: row.quotation?.code || null,
        requiresContract: row.state?.missing?.includes('CONTRATO') ?? false, hasContract: false, requiresAdvance: row.state?.missing?.includes('ANTICIPO') ?? false, advancePaid: false })),
      operations: operations.map((row) => ({ id: row.id, title: row.title, reviewStatus: row.reviewStatus, createdAt: row.createdAt, deliveredAt: row.deliveredAt, client: row.client?.name, slug: row.client?.slug, projectManager: row.projectManager?.name || null }))
    };
  };

  return {
    /** El panorama completo. Una fuente que falla se anota en `failures` y no tumba a las demás. */
    async overview(user) {
      if (!isAdmin(user)) throw fail('El panorama es solo para la dirección de la agencia.', 403);
      const at = now();
      const failures = [];
      const safe = async (name, read, fallback) => {
        try { return await read(); }
        catch (error) { logger.error?.(`[CeoOverview] No se pudo leer ${name}:`, error?.message || error); failures.push(name); return fallback; }
      };
      const [snapshot, session, board, special, flow, social, members] = await Promise.all([
        safe('cuentas', () => readPhoto(at), { today: null, clients: [], people: [] }),
        safe('sesion', () => call(pm).today(user, at), null),
        safe('decisiones', () => call(decisions).board(user), { pending: [] }),
        safe('proyectos', () => call(projects).list(user), { projects: [] }),
        safe('recorrido', readFlow, {}),
        safe('redes', () => db.clientSocialAccount.findMany({ where: { isActive: true, platform: { in: META_PLATFORMS } }, select: { clientId: true } }), []),
        safe('equipo', () => db.teamMember.findMany({ where: { isActive: true }, select: { id: true, name: true } }), [])
      ]);
      const nameOf = new Map(members.map((row) => [row.id, row.name]));
      const clients = (snapshot.clients || []).map((client) => ({ ...client, pm: nameOf.get(client.pmId) || null }));
      const today = snapshot.today || new Date(at.getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
      return {
        ...buildCeoOverview({ today, now: at, clients, people: snapshot.people || [], session, decisions: board.pending || [], projects: special.projects || [], flow,
          connectedClientIds: social.map((row) => row.clientId) }),
        // Si la lista de redes no se pudo leer, no se afirma que nadie tiene Meta conectado.
        ...(failures.includes('redes') ? { coverageUnknown: true } : {}),
        failures, generatedAt: at.toISOString()
      };
    }
  };
};

let instance;
export const getCeoOverviewService = () => instance ||= createCeoOverviewService();
