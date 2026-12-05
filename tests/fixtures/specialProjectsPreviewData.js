// Datos de ejemplo para la muestra local de Proyectos Especiales. Los nombres de los proyectos son los que pidió
// dirección el 4 de diciembre de 2026; responsables, fechas, hitos y bloqueos son inventados para ver la pantalla.
// La muestra vive el 4 de diciembre de 2026 (`PREVIEW_TODAY`).
export const PREVIEW_TODAY = '2026-12-04';

export const team = [
  { id: 'm-rodny', userId: 'dashboard-demo-user', name: 'Rodny Chirinos', role: 'Director', isActive: true, avatarUrl: null },
  { id: 'm-camila', userId: 'u-camila', name: 'Camila Restrepo', role: 'Project Manager', isActive: true, avatarUrl: null },
  { id: 'm-melissa', userId: 'u-melissa', name: 'Melissa Castaño', role: 'Diseñadora', isActive: true, avatarUrl: null },
  { id: 'm-andres', userId: 'u-andres', name: 'Andrés Gómez', role: 'Desarrollador', isActive: true, avatarUrl: null },
  { id: 'm-helen', userId: 'u-helen', name: 'Helen Hernández', role: 'Community Manager', isActive: true, avatarUrl: null },
];

export const clients = [
  { id: 'c-vivo', name: 'Vivo', slug: 'vivo', isArchived: false },
  { id: 'c-hdi', name: 'HDI Seguros', slug: 'hdi-seguros', isArchived: false },
  { id: 'c-food', name: 'FoodBeSpain', slug: 'foodbespain', isArchived: false },
  { id: 'c-brain', name: 'Brain Studio', slug: 'brain-studio', isArchived: false },
];

export const projects = [
  { id: 'p-vivo', name: 'Brand Kit Vivo', clientId: 'c-vivo', ownerId: 'm-melissa', startDate: '2026-11-09', dueDate: '2026-12-18', description: 'Sistema de marca completo: logo, paleta, tipografías, plantillas y manual de uso.' },
  { id: 'p-hdi', name: 'HDI Seguros', clientId: 'c-hdi', ownerId: 'm-camila', startDate: '2026-10-19', dueDate: '2026-12-11', description: 'Campaña de fin de año y piezas para la red de asesores.' },
  { id: 'p-90', name: 'Plan de 90 días', ownerId: 'm-rodny', startDate: '2026-10-01', dueDate: '2026-12-30', description: 'Metas comerciales y operativas del trimestre.' },
  { id: 'p-plataforma', name: 'Plataforma Brain Studio', ownerId: 'm-andres', startDate: '2026-08-03', dueDate: '2027-02-26', description: 'Intelligence como producto para otras agencias.' },
  { id: 'p-politico', name: 'Proyecto político', clientLabel: 'Juan Diego Ardila', ownerId: 'm-camila', startDate: '2026-11-23', dueDate: '2027-01-29', description: 'Identidad, estrategia de contenidos y lanzamiento.' },
  { id: 'p-food', name: 'Plataforma comercial interactiva', clientId: 'c-food', ownerId: 'm-andres', startDate: '2026-11-02', dueDate: '2027-01-15', description: 'Catálogo interactivo para el equipo comercial de FoodBeSpain.' },
];

const done = (day) => new Date(`${day}T20:00:00Z`);
const milestone = (id, projectId, stage, title, dueDate, extra = {}) => ({ id, projectId, stage, title, dueDate, ...extra });

export const milestones = [
  // Brand Kit Vivo: al día.
  milestone('h-vivo-1', 'p-vivo', 'Descubrimiento', 'Taller de marca con el cliente', '2026-11-12', { doneAt: done('2026-11-12') }),
  milestone('h-vivo-2', 'p-vivo', 'Descubrimiento', 'Auditoría visual y referencias', '2026-11-18', { doneAt: done('2026-11-17') }),
  milestone('h-vivo-3', 'p-vivo', 'Diseño', 'Propuesta de logo y paleta', '2026-11-27', { doneAt: done('2026-11-27'), deliverable: true }),
  milestone('h-vivo-4', 'p-vivo', 'Diseño', 'Plantillas para redes', '2026-12-09', { deliverable: true }),
  milestone('h-vivo-5', 'p-vivo', 'Entrega', 'Manual de marca', '2026-12-15', { deliverable: true }),
  milestone('h-vivo-6', 'p-vivo', 'Entrega', 'Entrega final y capacitación', '2026-12-18', { deliverable: true }),
  // HDI Seguros: atrasado, con un hito vencido y un bloqueo.
  milestone('h-hdi-1', 'p-hdi', 'Estrategia', 'Concepto de campaña aprobado', '2026-10-30', { doneAt: done('2026-11-02'), deliverable: true }),
  milestone('h-hdi-2', 'p-hdi', 'Producción', 'Guiones y piezas gráficas', '2026-11-13', { doneAt: done('2026-11-14') }),
  milestone('h-hdi-3', 'p-hdi', 'Producción', 'Video principal de campaña', '2026-11-27', { deliverable: true }),
  milestone('h-hdi-4', 'p-hdi', 'Producción', 'Kit para asesores', '2026-12-04', { deliverable: true }),
  milestone('h-hdi-5', 'p-hdi', 'Lanzamiento', 'Salida al aire', '2026-12-11', { deliverable: true }),
  // Plan de 90 días: en riesgo por un bloqueo.
  milestone('h-90-1', 'p-90', 'Mes 1', 'Metas por área definidas', '2026-10-09', { doneAt: done('2026-10-09') }),
  milestone('h-90-2', 'p-90', 'Mes 1', 'Tablero de indicadores', '2026-10-30', { doneAt: done('2026-10-29') }),
  milestone('h-90-3', 'p-90', 'Mes 2', 'Revisión de mitad de camino', '2026-11-13', { doneAt: done('2026-11-13') }),
  milestone('h-90-4', 'p-90', 'Mes 2', 'Nueva oferta comercial', '2026-11-27', { doneAt: done('2026-11-30') }),
  milestone('h-90-5', 'p-90', 'Mes 3', 'Tres clientes nuevos firmados', '2026-12-18'),
  milestone('h-90-6', 'p-90', 'Mes 3', 'Cierre y plan del siguiente trimestre', '2026-12-30'),
  // Plataforma Brain Studio: el avance va por debajo del tiempo.
  milestone('h-plat-1', 'p-plataforma', 'Producto', 'Bria en producción', '2026-10-15', { doneAt: done('2026-10-14') }),
  milestone('h-plat-2', 'p-plataforma', 'Producto', 'Modo demostración', '2026-11-20', { doneAt: done('2026-11-19') }),
  milestone('h-plat-3', 'p-plataforma', 'Producto', 'Instalación para una segunda agencia', '2026-12-18'),
  milestone('h-plat-4', 'p-plataforma', 'Comercial', 'Landing y material de venta', '2026-12-22', { deliverable: true }),
  milestone('h-plat-5', 'p-plataforma', 'Comercial', 'Primera agencia piloto', '2027-01-29', { deliverable: true }),
  milestone('h-plat-6', 'p-plataforma', 'Comercial', 'Lanzamiento', '2027-02-26', { deliverable: true }),
  // Proyecto político: recién creado, todavía sin cronograma.
  // Plataforma comercial FoodBeSpain: al día.
  milestone('h-food-1', 'p-food', 'Diseño', 'Arquitectura y flujo de navegación', '2026-11-13', { doneAt: done('2026-11-12') }),
  milestone('h-food-2', 'p-food', 'Diseño', 'Diseño de pantallas aprobado', '2026-11-30', { doneAt: done('2026-11-30'), deliverable: true }),
  milestone('h-food-3', 'p-food', 'Desarrollo', 'Catálogo navegable', '2026-12-16', { deliverable: true }),
  milestone('h-food-4', 'p-food', 'Desarrollo', 'Cotizador y exportación', '2026-12-30'),
  milestone('h-food-5', 'p-food', 'Entrega', 'Pruebas con el equipo comercial', '2027-01-08'),
  milestone('h-food-6', 'p-food', 'Entrega', 'Puesta en marcha', '2027-01-15', { deliverable: true }),
];

export const blockers = [
  { id: 'b-hdi-1', projectId: 'p-hdi', text: 'El cliente no ha aprobado la locución del video principal.', waitingOn: 'Mercadeo de HDI', createdByName: 'Camila Restrepo', createdAt: new Date('2026-11-26T15:00:00Z') },
  { id: 'b-90-1', projectId: 'p-90', text: 'Falta definir el presupuesto de pauta para la campaña de captación.', waitingOn: 'Francisco', createdByName: 'Rodny Chirinos', createdAt: new Date('2026-12-01T15:00:00Z') },
  { id: 'b-vivo-1', projectId: 'p-vivo', text: 'Faltaban las fotos de producto en alta.', waitingOn: 'Vivo', createdByName: 'Melissa Castaño', createdAt: new Date('2026-11-20T15:00:00Z'), resolvedAt: new Date('2026-11-24T15:00:00Z') },
];

export const tasks = [
  { id: 't-1', title: 'Editar video principal HDI', status: 'EN_CURSO', clientId: 'c-hdi', assigneeId: 'm-helen', dueDate: new Date('2026-12-05T22:00:00Z') },
  { id: 't-2', title: 'Diseñar kit para asesores HDI', status: 'PENDIENTE', clientId: 'c-hdi', assigneeId: 'm-melissa', dueDate: new Date('2026-12-07T22:00:00Z') },
  { id: 't-3', title: 'Piezas gráficas de campaña HDI', status: 'REALIZADA', clientId: 'c-hdi', assigneeId: 'm-melissa', dueDate: new Date('2026-11-13T22:00:00Z'), completedAt: new Date('2026-11-14T20:00:00Z') },
  { id: 't-4', title: 'Plantillas de historias Vivo', status: 'EN_CURSO', clientId: 'c-vivo', assigneeId: 'm-melissa', dueDate: new Date('2026-12-08T22:00:00Z') },
  { id: 't-5', title: 'Maquetar manual de marca Vivo', status: 'PENDIENTE', clientId: 'c-vivo', assigneeId: 'm-melissa', dueDate: new Date('2026-12-14T22:00:00Z') },
  { id: 't-6', title: 'Catálogo navegable FoodBeSpain', status: 'EN_CURSO', clientId: 'c-food', assigneeId: 'm-andres', dueDate: new Date('2026-12-15T22:00:00Z') },
  { id: 't-7', title: 'Guion de locución HDI versión 2', status: 'PENDIENTE', clientId: 'c-hdi', assigneeId: 'm-helen', dueDate: new Date('2026-12-06T22:00:00Z') },
  { id: 't-8', title: 'Landing de venta de la plataforma', status: 'PENDIENTE', clientId: 'c-brain', assigneeId: 'm-andres', dueDate: new Date('2026-12-20T22:00:00Z') },
  { id: 't-9', title: 'Nota privada HDI', status: 'PENDIENTE', clientId: 'c-hdi', assigneeId: 'm-camila', isPrivate: true },
];

export const links = [
  { taskId: 't-1', projectId: 'p-hdi' }, { taskId: 't-2', projectId: 'p-hdi' }, { taskId: 't-3', projectId: 'p-hdi' },
  { taskId: 't-4', projectId: 'p-vivo' }, { taskId: 't-5', projectId: 'p-vivo' }, { taskId: 't-6', projectId: 'p-food' },
];

/** Una copia nueva para cada prueba o muestra: nada de lo que se cambie alcanza a la siguiente. */
export const previewSeed = () => structuredClone({ team, clients, projects, milestones, blockers, tasks, links });
