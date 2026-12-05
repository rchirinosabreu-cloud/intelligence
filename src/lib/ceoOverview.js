// El panorama de quien dirige la agencia (5 de diciembre de 2026; el jefe de Rodny pidió una «vista de CEO»: qué es
// urgente, qué delegar y a quién, qué está trabado y por qué, con Bria proponiendo). Regla pura: recibe lo que ya leen
// la foto de las cuentas, la sesión de project manager, el tablero de decisiones, Proyectos Especiales y el recorrido
// comercial, y lo ordena en una sola pantalla. No calcula semáforos ni juzga personas: repite hechos que ya existen.

export const CEO_MAX_URGENT = 5;
export const CEO_MAX_DELEGATE = 5;
export const CEO_MAX_STUCK = 6;
export const CEO_MAX_DECISIONS = 3;
// Desde cuántos días algo cuenta como detenido en cada paso del recorrido de un cliente nuevo.
export const FLOW_STALE_DAYS = Object.freeze({ prospectos: 3, propuesta: 7, formalizar: 5, arranque: 3 });
export const FLOW_STAGES = Object.freeze([
  { key: 'prospectos', label: 'Prospectos', hint: 'Oportunidades abiertas en el CRM', href: '/crm' },
  { key: 'propuesta', label: 'Propuesta enviada', hint: 'Cotizaciones que esperan respuesta', href: '/cotizaciones' },
  { key: 'formalizar', label: 'Contrato y anticipo', hint: 'Aprobadas que faltan por formalizar', href: '/financiero?tab=formalizacion' },
  { key: 'arranque', label: 'Arranque', hint: 'Habilitadas sin revisar el alcance o sin project manager', href: '/clientes' },
  { key: 'marcha', label: 'En marcha', hint: 'Proyectos en ejecución', href: '/clientes' }
]);

const DAY_MS = 86_400_000;
const LEVEL_RANK = { red: 0, yellow: 1, gray: 2, green: 3 };
const OPEN_LEAD_STAGES = ['POR_GESTIONAR', 'CONTACTADO', 'CITA_SOLICITADA', 'CITA_REALIZADA'];
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const clip = (value, max) => { const text = String(value || '').replace(/\s+/g, ' ').trim(); return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text; };
const fold = (value) => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Días enteros desde una fecha hasta ahora; null si no hay fecha. Nunca negativo. */
export const daysSince = (value, now) => {
  if (!value) return null;
  const at = new Date(value).getTime();
  if (!Number.isFinite(at)) return null;
  return Math.max(0, Math.floor((new Date(now).getTime() - at) / DAY_MS));
};

const daysText = (days) => (days == null ? '' : days === 0 ? 'hoy' : days === 1 ? 'hace 1 día' : `hace ${days} días`);

/** Lo que se ve de una cuenta en un renglón: el hecho que más pesa, sin adjetivos. */
export const accountFact = (metrics = {}) => {
  if (metrics.reasons?.[0]) return clip(metrics.reasons[0], 140);
  if (metrics.overdueTasks) return `${plural(metrics.overdueTasks, 'tarea vencida', 'tareas vencidas')}`;
  if (metrics.cycle?.overdueItems) return `${plural(metrics.cycle.overdueItems, 'pieza atrasada', 'piezas atrasadas')}`;
  if (metrics.awaitingApproval) return `${plural(metrics.awaitingApproval, 'pieza espera', 'piezas esperan')} aprobación del cliente`;
  if (metrics.returnedPieces) return `${plural(metrics.returnedPieces, 'pieza devuelta', 'piezas devueltas')}`;
  if (metrics.cycle) return `Parrilla de ${metrics.cycle.label}: ${metrics.cycle.published} de ${metrics.cycle.quota} publicadas`;
  return 'Sin novedades';
};

const accountsOf = (clients) => {
  const rows = clients.filter((client) => client?.name && client.metrics).map((client) => ({
    id: client.id, name: client.name, slug: client.slug || null,
    level: client.metrics.level in LEVEL_RANK ? client.metrics.level : 'gray',
    fact: accountFact(client.metrics), pm: client.pm || null,
    href: client.slug ? `/clientes/operacion/${client.slug}` : '/clientes'
  })).sort((a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level] || a.name.localeCompare(b.name, 'es'));
  const levels = { red: 0, yellow: 0, green: 0, gray: 0 };
  for (const row of rows) levels[row.level] += 1;
  return { total: rows.length, levels, rows };
};

const teamOf = (people) => people.filter((person) => person?.name && person.metrics)
  .map((person) => ({ id: person.id, name: person.name, open: person.metrics.open || 0, inProgress: person.metrics.inProgress || 0, overdue: person.metrics.overdue || 0, returned: person.metrics.returned || 0 }))
  .sort((a, b) => b.overdue - a.overdue || b.open - a.open || a.name.localeCompare(b.name, 'es'));

const flowOf = (flow, now) => {
  const stale = (days, key) => days != null && days >= FLOW_STALE_DAYS[key];
  const lists = {
    prospectos: (flow.leads || []).filter((lead) => OPEN_LEAD_STAGES.includes(lead.stage)).map((lead) => {
      const days = daysSince(lead.lastActivityAt || lead.enteredAt, now);
      return { id: lead.id, name: lead.name || 'Sin nombre', days, stale: stale(days, 'prospectos'), note: days == null ? 'Sin actividad registrada' : `Última actividad ${daysText(days)}`, href: `/crm/oportunidades/${lead.id}` };
    }),
    propuesta: (flow.quotations || []).filter((row) => row.status === 'ACTIVA').map((row) => {
      const days = daysSince(row.issuedAt || row.createdAt, now);
      const expired = row.expiresAt && new Date(row.expiresAt) < new Date(now);
      return { id: row.id, name: row.client || 'Sin cliente', code: row.code || null, days, stale: stale(days, 'propuesta') || Boolean(expired), note: expired ? 'La propuesta ya venció' : `Enviada ${daysText(days)}`, href: '/cotizaciones' };
    }),
    formalizar: (flow.formalizations || []).filter((row) => row.status === 'PENDIENTE').map((row) => {
      const days = daysSince(row.requestedAt, now);
      const missing = [row.requiresContract && !row.hasContract ? 'contrato firmado' : null, row.requiresAdvance && !row.advancePaid ? 'pago del anticipo' : null].filter(Boolean);
      return { id: row.id, name: row.client || 'Sin cliente', code: row.code || null, days, stale: stale(days, 'formalizar'), missing, note: missing.length ? `Falta ${missing.join(' y ')}` : 'Lista para habilitar', href: '/financiero?tab=formalizacion' };
    }),
    arranque: (flow.operations || []).filter((row) => !row.deliveredAt && (row.reviewStatus === 'PENDIENTE' || !row.projectManager)).map((row) => {
      const days = daysSince(row.createdAt, now);
      const missing = [!row.projectManager ? 'project manager' : null, row.reviewStatus === 'PENDIENTE' ? 'revisar el alcance' : null].filter(Boolean);
      return { id: row.id, name: row.client || 'Sin cliente', title: row.title || null, days, stale: stale(days, 'arranque'), missing, note: `Falta ${missing.join(' y ')}`, href: row.slug ? `/clientes/operacion/${row.slug}` : '/clientes' };
    }),
    marcha: (flow.operations || []).filter((row) => !row.deliveredAt && row.reviewStatus !== 'PENDIENTE' && row.projectManager).map((row) => ({
      id: row.id, name: row.client || 'Sin cliente', title: row.title || null, days: daysSince(row.createdAt, now), stale: false, note: `Lo lleva ${row.projectManager}`, href: row.slug ? `/clientes/operacion/${row.slug}` : '/clientes'
    }))
  };
  return FLOW_STAGES.map((stage) => {
    const items = lists[stage.key].sort((a, b) => Number(b.stale) - Number(a.stale) || (b.days ?? -1) - (a.days ?? -1));
    return { ...stage, count: items.length, stale: items.filter((item) => item.stale).length, items: items.slice(0, 4) };
  });
};

const stuckOf = ({ clients, projects, stages, now }) => {
  const rows = [];
  for (const project of projects) {
    for (const blocker of project.openBlockers || []) {
      rows.push({ key: `P:${project.id}:${blocker.id}`, kind: 'PROYECTO', subject: project.name, text: clip(blocker.text, 180), waitingOn: blocker.waitingOn || null, days: daysSince(blocker.createdAt, now), href: `/proyectos/${project.id}` });
    }
  }
  for (const client of clients) {
    const m = client.metrics || {};
    if (m.awaitingApproval) rows.push({ key: `A:${client.id}`, kind: 'APROBACION', subject: client.name, text: `${plural(m.awaitingApproval, 'pieza espera', 'piezas esperan')} aprobación para poder publicarse.`, waitingOn: 'El cliente', days: null, href: client.slug ? `/clientes/operacion/${client.slug}` : '/clientes' });
    if (m.returnedTasks) rows.push({ key: `D:${client.id}`, kind: 'DEVUELTAS', subject: client.name, text: `${plural(m.returnedTasks, 'tarea devuelta espera', 'tareas devueltas esperan')} que quien la pidió la revise.`, waitingOn: client.pm || 'Quien creó la tarea', days: null, href: '/gestion' });
  }
  const by = Object.fromEntries(stages.map((stage) => [stage.key, stage]));
  for (const item of by.formalizar.items.filter((row) => row.missing.length)) rows.push({ key: `F:${item.id}`, kind: 'FORMALIZACION', subject: item.name, text: `Aprobó la propuesta${item.code ? ` ${item.code}` : ''} y no puede arrancar: falta ${item.missing.join(' y ')}.`, waitingOn: item.missing.includes('contrato firmado') ? 'Contrato firmado' : 'Pago del anticipo', days: item.days, href: item.href });
  for (const item of by.propuesta.items.filter((row) => row.stale)) rows.push({ key: `Q:${item.id}`, kind: 'PROPUESTA', subject: item.name, text: `La propuesta${item.code ? ` ${item.code}` : ''} sigue sin respuesta.`, waitingOn: 'Respuesta del cliente', days: item.days, href: item.href });
  for (const item of by.arranque.items) rows.push({ key: `K:${item.id}`, kind: 'ARRANQUE', subject: item.name, text: `${item.title ? `«${clip(item.title, 70)}» ` : 'El proyecto '}ya está habilitado y no ha arrancado: ${item.note.toLowerCase()}.`, waitingOn: item.missing.includes('project manager') ? 'Asignar project manager' : 'Revisión del alcance', days: item.days, href: item.href });
  // Lo que más tiempo lleva detenido va primero; lo que no tiene fecha, al final y por nombre.
  return rows.sort((a, b) => (b.days ?? -1) - (a.days ?? -1) || a.subject.localeCompare(b.subject, 'es'));
};

/**
 * Arma el panorama. Todo lo que entra ya pasó por los permisos de quien pregunta: aquí no se filtra por persona.
 * `session` es la sesión diaria de project manager (o null), `decisions` son las tarjetas pendientes del tablero.
 */
export const buildCeoOverview = ({ today, now = new Date(), clients = [], people = [], session = null, decisions = [], projects = [], flow = {}, connectedClientIds = [] } = {}) => {
  const accounts = accountsOf(clients);
  const team = teamOf(people);
  const stages = flowOf(flow, now);
  const live = session && !session.empty ? session : null;
  const clientByName = new Map(clients.map((client) => [fold(client.name), client]));

  const urgent = [];
  const seenClients = new Set();
  (live?.risks || []).forEach((risk, index) => {
    if (risk.client) seenClients.add(fold(risk.client));
    urgent.push({ key: `R:${index}`, kind: 'RIESGO', score: 90 - index, title: risk.title, why: risk.why, subject: risk.client || risk.person || null, owner: clientByName.get(fold(risk.client))?.pm || null,
      href: '/gestion', ask: `Sobre el riesgo «${risk.title}»: dime qué propones hacer hoy y a quién le toca cada cosa.` });
  });
  for (const row of accounts.rows.filter((item) => item.level === 'red' && !seenClients.has(fold(item.name)))) {
    urgent.push({ key: `C:${row.id}`, kind: 'CUENTA', score: 80, title: `${row.name} está en rojo`, why: row.fact, subject: row.name, owner: row.pm, href: row.href,
      ask: `¿Qué pasa con ${row.name}, por qué está en rojo y qué propones para sacarla de ahí esta semana?` });
  }
  for (const project of projects.filter((item) => item.evaluation?.health === 'ATRASADO')) {
    urgent.push({ key: `P:${project.id}`, kind: 'PROYECTO', score: 75, title: `${project.name} va atrasado`, why: clip((project.evaluation.reasons || []).join(' ') || 'Tiene hitos vencidos sin cerrar.', 200), subject: project.clientName || null, owner: project.owner?.name || null, href: `/proyectos/${project.id}`,
      ask: `El proyecto ${project.name} va atrasado. Dime qué hitos están vencidos, qué lo frena y qué propones.` });
  }
  for (const card of decisions.filter((item) => item.level === 'alta')) {
    urgent.push({ key: `D:${card.key}`, kind: 'DECISION', score: 70, title: card.title, why: card.why || '', subject: card.subjectName || null, owner: null, href: '/manager?tab=decisiones', ask: card.ask || null });
  }
  const urgentList = urgent.sort((a, b) => b.score - a.score).slice(0, CEO_MAX_URGENT).map(({ score: _score, ...item }) => item);

  const delegate = [];
  for (const [index, move] of (live?.moves || []).entries()) {
    delegate.push({ key: `M:${index}`, kind: 'MOVER', title: `Pasar «${clip(move.task.title, 90)}» a ${move.to}`, to: move.to, from: move.from, why: move.why, subject: move.task.client || null, href: '/gestion',
      ask: `Prepara el cambio de la tarea «${clip(move.task.title, 90)}» de ${move.from} a ${move.to} y muéstramelo antes de hacerlo.` });
  }
  for (const item of urgentList.filter((row) => row.owner && ['CUENTA', 'PROYECTO'].includes(row.kind))) {
    delegate.push({ key: `E:${item.key}`, kind: 'ENCARGAR', title: item.kind === 'CUENTA' ? `Pedirle a ${item.owner} un plan para ${item.subject}` : `Pedirle a ${item.owner} la nueva fecha de ${item.title.replace(/ va atrasado$/, '')}`, to: item.owner, from: null, why: item.why, subject: item.subject, href: item.href,
      ask: `Redacta un mensaje para ${item.owner} pidiéndole ${item.kind === 'CUENTA' ? `un plan con fechas para ${item.subject}` : `la nueva fecha y lo que necesita para ${item.title.replace(/ va atrasado$/, '')}`}. Muéstramelo antes de enviarlo.` });
  }
  for (const item of stages.find((stage) => stage.key === 'arranque').items.filter((row) => row.missing.includes('project manager'))) {
    delegate.push({ key: `K:${item.id}`, kind: 'ASIGNAR', title: `Asignar project manager a ${item.name}`, to: null, from: null, why: `${item.title ? `«${clip(item.title, 70)}» ` : 'El proyecto '}está habilitado ${daysText(item.days) || 'y sin dueño'} y nadie lo lleva.`, subject: item.name, href: item.href,
      ask: `¿A quién le conviene llevar el proyecto de ${item.name} según la carga del equipo de esta semana?` });
  }

  const stuck = stuckOf({ clients, projects, stages, now });
  const connected = new Set(connectedClientIds);
  const withoutMeta = accounts.rows.filter((row) => !connected.has(row.id)).map((row) => ({ id: row.id, name: row.name, pm: row.pm, href: `/cliente/${row.id}` }));
  const withoutPlan = clients.filter((client) => client?.metrics?.cycle && client.metrics.cycle.quota > 0 && !client.metrics.cycle.created)
    .map((client) => ({ id: client.id, name: client.name, label: client.metrics.cycle.label, quota: client.metrics.cycle.quota, href: '/parrillas' }));

  const parts = [];
  if (accounts.levels.red) parts.push(plural(accounts.levels.red, 'cuenta en rojo', 'cuentas en rojo'));
  if (stuck.length) parts.push(plural(stuck.length, 'asunto detenido', 'asuntos detenidos'));
  if (decisions.length) parts.push(plural(decisions.length, 'decisión te espera', 'decisiones te esperan'));
  const line = parts.length ? `Hoy: ${parts.join(', ').replace(/, ([^,]*)$/, ' y $1')}.` : 'Hoy no hay nada en rojo ni detenido.';

  return {
    day: today,
    summary: { line, briaSummary: live?.summary || '', question: live?.question || '', hasSession: Boolean(live),
      counts: { accounts: accounts.total, red: accounts.levels.red, yellow: accounts.levels.yellow, urgent: urgentList.length, stuck: stuck.length, decisions: decisions.length } },
    urgent: urgentList,
    delegate: delegate.slice(0, CEO_MAX_DELEGATE),
    stuck: stuck.slice(0, CEO_MAX_STUCK), stuckTotal: stuck.length,
    decisions: { total: decisions.length, cards: decisions.slice(0, CEO_MAX_DECISIONS).map((card) => ({ key: card.key, title: card.title, why: card.why || '', level: card.level || 'media', subject: card.subjectName || null })) },
    accounts, team, flow: stages,
    coverage: { clients: accounts.total, withoutMeta, withoutPlan }
  };
};
