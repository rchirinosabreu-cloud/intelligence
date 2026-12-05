// Un doble en memoria de lo que Proyectos Especiales le pide a la base. Lo usan las pruebas del servicio y la muestra
// local, así que la muestra corre el servicio y las rutas de verdad. No certifica PostgreSQL: las tablas reales las
// define `prisma/releases/0015-special-projects.sql`.
const byId = (rows, id) => rows.find((row) => row.id === id) || null;
const clone = (row) => (row ? { ...row } : null);

export const createSpecialProjectsDb = ({ clients = [], team = [], tasks = [], projects = [], milestones = [], blockers = [], links = [] } = {}) => {
  const store = {
    clients, team, tasks,
    projects: projects.map((row) => ({ status: 'ACTIVO', clientId: null, clientLabel: null, ownerId: null, description: null, finishedAt: null, createdAt: new Date('2026-11-01T12:00:00Z'), updatedAt: new Date('2026-11-01T12:00:00Z'), ...row })),
    milestones: milestones.map((row, index) => ({ stage: null, deliverable: false, doneAt: null, doneById: null, sortOrder: index, ...row })),
    blockers: blockers.map((row) => ({ waitingOn: null, resolvedAt: null, resolvedById: null, createdByName: null, createdAt: new Date('2026-11-20T12:00:00Z'), ...row })),
    links: [...links],
  };
  const taskRow = (task) => task && {
    ...task, isPrivate: task.isPrivate === true, completedAt: task.completedAt || null, dueDate: task.dueDate || null,
    assignee: task.assigneeId ? clone(byId(store.team, task.assigneeId)) : null, client: clone(byId(store.clients, task.clientId)),
  };
  const joined = (row) => ({
    ...row,
    client: clone(byId(store.clients, row.clientId)),
    owner: clone(byId(store.team, row.ownerId)),
    milestones: store.milestones.filter((item) => item.projectId === row.id).map(clone),
    blockers: store.blockers.filter((item) => item.projectId === row.id).map(clone),
    tasks: store.links.filter((link) => link.projectId === row.id).map((link) => ({ ...link, task: taskRow(byId(store.tasks, link.taskId)) })),
  });
  const table = (name) => ({
    create: async ({ data }) => { const row = { createdAt: new Date(), ...data }; store[name].push(row); return clone(row); },
    update: async ({ where, data }) => clone(Object.assign(byId(store[name], where.id), data)),
    delete: async ({ where }) => { store[name] = store[name].filter((row) => row.id !== where.id); },
  });
  return {
    store,
    specialProject: {
      findMany: async ({ where = {} } = {}) => store.projects.filter((row) => !where.status?.not || row.status !== where.status.not).map(joined),
      findUnique: async ({ where }) => { const row = byId(store.projects, where.id); return row ? joined(row) : null; },
      create: async ({ data }) => { const row = { createdAt: new Date(), updatedAt: new Date(), ...data }; store.projects.push(row); return clone(row); },
      update: async ({ where, data }) => clone(Object.assign(byId(store.projects, where.id), data, { updatedAt: new Date() })),
      // El borrado en cascada de la base: hitos, bloqueos y vínculos. Las tareas se quedan.
      delete: async ({ where }) => {
        for (const name of ['milestones', 'blockers', 'links']) store[name] = store[name].filter((row) => row.projectId !== where.id);
        store.projects = store.projects.filter((row) => row.id !== where.id);
      },
    },
    specialProjectMilestone: table('milestones'),
    specialProjectBlocker: table('blockers'),
    specialProjectTask: {
      findUnique: async ({ where }) => clone(store.links.find((link) => link.taskId === where.taskId) || null),
      create: async ({ data }) => { store.links.push({ createdAt: new Date(), ...data }); return clone(data); },
      delete: async ({ where }) => { store.links = store.links.filter((link) => link.taskId !== where.taskId); },
    },
    client: {
      findUnique: async ({ where }) => clone(byId(store.clients, where.id)),
      findMany: async () => store.clients.filter((row) => !row.isArchived).map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
    },
    teamMember: {
      findUnique: async ({ where }) => clone(byId(store.team, where.id)),
      findMany: async () => store.team.filter((row) => row.isActive !== false).map(clone).sort((a, b) => a.name.localeCompare(b.name)),
    },
    task: {
      findUnique: async ({ where }) => taskRow(byId(store.tasks, where.id)),
      findMany: async ({ where = {}, take = 50 } = {}) => {
        const words = String(where.title?.contains || '').toLowerCase();
        return store.tasks.filter((task) => String(task.title).toLowerCase().includes(words)
          && (where.isPrivate !== false || task.isPrivate !== true)
          && (!where.status?.not || task.status !== where.status.not)
          && (where.specialProject !== null || !store.links.some((link) => link.taskId === task.id))).slice(0, take).map(taskRow);
      },
    },
  };
};
