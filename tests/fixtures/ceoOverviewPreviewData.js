// Agencia inventada para la muestra local y las pruebas del panorama de la dirección (5 de diciembre de 2026).
// Ningún nombre es de un cliente ni de una persona real.
export const CEO_PREVIEW_NOW = '2026-12-07T15:00:00.000Z';
const ago = (days) => new Date(Date.parse(CEO_PREVIEW_NOW) - days * 86_400_000).toISOString();
const cycle = (published, quota, extra = {}) => ({ label: 'diciembre', quota, created: quota, published, approved: published + 2, expected: Math.round(quota / 4), overdueItems: 0, ...extra });

export const ceoPreviewTeam = () => [
  { id: 'm-rod', name: 'Rodny Chirinos' }, { id: 'm-ana', name: 'Ana Ejemplo' }, { id: 'm-lau', name: 'Laura Prueba' },
  { id: 'm-car', name: 'Carlos Muestra' }, { id: 'm-sof', name: 'Sofía Ensayo' }, { id: 'm-dan', name: 'Daniel Boceto' }
];

export const ceoPreviewPhoto = () => ({
  today: '2026-12-07',
  clients: [
    { id: 'c1', name: 'Cliente Faro', slug: 'cliente-faro', pmId: 'm-lau', metrics: { level: 'red', reasons: ['Lleva 8 días en rojo: 4 piezas con fecha pasada sin publicar.'], cycle: cycle(2, 16, { expected: 6, overdueItems: 4 }), awaitingApproval: 0, returnedPieces: 1, overdueTasks: 5, openTasks: 11, returnedTasks: 0 } },
    { id: 'c2', name: 'Hotel Mar Azul', slug: 'hotel-mar-azul', pmId: 'm-lau', metrics: { level: 'red', reasons: ['El cliente no aprueba desde hace 6 días y el mes cierra con 9 piezas sin salir.'], cycle: cycle(3, 20, { expected: 5 }), awaitingApproval: 9, returnedPieces: 0, overdueTasks: 1, openTasks: 7, returnedTasks: 0 } },
    { id: 'c3', name: 'Café Bruma', slug: 'cafe-bruma', pmId: 'm-car', metrics: { level: 'yellow', reasons: ['Van 2 de 12 piezas publicadas y deberían ir 4.'], cycle: cycle(2, 12, { expected: 4 }), awaitingApproval: 3, returnedPieces: 0, overdueTasks: 0, openTasks: 6, returnedTasks: 2 } },
    { id: 'c4', name: 'Clínica Vértice', slug: 'clinica-vertice', pmId: 'm-car', metrics: { level: 'yellow', reasons: ['Diciembre todavía no tiene parrilla creada.'], cycle: cycle(0, 10, { created: 0, approved: 0 }), awaitingApproval: 0, returnedPieces: 0, overdueTasks: 2, openTasks: 4, returnedTasks: 0 } },
    { id: 'c5', name: 'Tienda Nómada', slug: 'tienda-nomada', pmId: 'm-lau', metrics: { level: 'green', reasons: [], cycle: cycle(5, 16), awaitingApproval: 0, returnedPieces: 0, overdueTasks: 0, openTasks: 5, returnedTasks: 0 } },
    { id: 'c6', name: 'Estudio Ladera', slug: 'estudio-ladera', pmId: 'm-car', metrics: { level: 'green', reasons: [], cycle: cycle(3, 8), awaitingApproval: 0, returnedPieces: 0, overdueTasks: 0, openTasks: 3, returnedTasks: 0 } },
    { id: 'c7', name: 'Panadería Trigal', slug: 'panaderia-trigal', pmId: null, metrics: { level: 'green', reasons: [], cycle: cycle(4, 12), awaitingApproval: 0, returnedPieces: 0, overdueTasks: 0, openTasks: 2, returnedTasks: 0 } },
    { id: 'c8', name: 'Grupo Andén', slug: 'grupo-anden', pmId: 'm-lau', metrics: { level: 'gray', reasons: [], cycle: null, awaitingApproval: 0, returnedPieces: 0, overdueTasks: 0, openTasks: 1, returnedTasks: 0 } }
  ],
  people: [
    { id: 'm-ana', name: 'Ana Ejemplo', metrics: { open: 14, inProgress: 2, overdue: 5, returned: 0 } },
    { id: 'm-lau', name: 'Laura Prueba', metrics: { open: 9, inProgress: 1, overdue: 1, returned: 2 } },
    { id: 'm-car', name: 'Carlos Muestra', metrics: { open: 7, inProgress: 1, overdue: 2, returned: 0 } },
    { id: 'm-sof', name: 'Sofía Ensayo', metrics: { open: 4, inProgress: 1, overdue: 0, returned: 0 } },
    { id: 'm-dan', name: 'Daniel Boceto', metrics: { open: 3, inProgress: 1, overdue: 0, returned: 0 } }
  ]
});

const task = (id, title, client, assignee, due) => ({ id, title, client, assignee, due, status: 'PENDIENTE' });
export const ceoPreviewSession = () => ({
  day: '2026-12-07', empty: false, rejected: 0,
  summary: 'Ana tiene cinco tareas vencidas, cuatro de Cliente Faro, y Sofía y Daniel tienen espacio esta semana. Hotel Mar Azul no depende de nosotros: espera la aprobación del cliente.',
  risks: [
    { title: 'Las piezas de Cliente Faro no salen esta semana si nadie más entra', why: 'Cuatro piezas vencidas dependen de una sola persona, que además tiene otras diez tareas abiertas.', client: 'Cliente Faro', person: 'Ana Ejemplo', tasks: [task('t1', 'Reel de lanzamiento', 'Cliente Faro', 'Ana Ejemplo', '2026-12-03'), task('t2', 'Carrusel de beneficios', 'Cliente Faro', 'Ana Ejemplo', '2026-12-04')] },
    { title: 'El informe de noviembre de Café Bruma vence mañana y no ha empezado', why: 'Está pendiente, sin tiempo registrado, y el cliente lo pidió para su comité del miércoles.', client: 'Café Bruma', person: 'Carlos Muestra', tasks: [task('t5', 'Informe de resultados de noviembre', 'Café Bruma', 'Carlos Muestra', '2026-12-08')] }
  ],
  moves: [
    { task: task('t2', 'Carrusel de beneficios', 'Cliente Faro', 'Ana Ejemplo', '2026-12-04'), from: 'Ana Ejemplo', to: 'Sofía Ensayo', why: 'Sofía tiene cuatro tareas abiertas y ninguna vencida; el carrusel no necesita el contexto que tiene Ana.' },
    { task: task('t3', 'Historias de la promoción de fin de año', 'Cliente Faro', 'Ana Ejemplo', '2026-12-05'), from: 'Ana Ejemplo', to: 'Daniel Boceto', why: 'Daniel hizo las historias del mes pasado para esta cuenta.' }
  ],
  clients: [{ client: 'Cliente Faro', owed: 'Cuatro piezas de la primera semana de diciembre.', tasks: [] }],
  question: '¿Muevo el carrusel y las historias de Cliente Faro hoy?'
});

export const ceoPreviewDecisions = () => [
  { key: 'O:s1', level: 'alta', title: 'Apareció un cobro de pauta que nadie reconoce', why: 'Se mencionó en el comité y no quedó a cargo de nadie.', subjectName: null, ask: 'Revisa el cobro de pauta que se mencionó en el comité y dime de qué cuenta es.' },
  { key: 'L:2026-12-07:2', level: 'media', title: 'Conversar con Hotel Mar Azul sobre las aprobaciones', why: 'Nueve piezas esperan su visto bueno desde hace seis días.', subjectName: 'Hotel Mar Azul', ask: 'Redacta un mensaje para Hotel Mar Azul sobre las piezas que esperan aprobación.' },
  { key: 'L:2026-12-07:3', level: 'media', title: 'Definir quién lleva Panadería Trigal', why: 'La cuenta no tiene project manager asignado.', subjectName: 'Panadería Trigal', ask: null },
  { key: 'L:2026-12-07:4', level: 'baja', title: 'Revisar la renovación de Estudio Ladera', why: 'El contrato termina en enero.', subjectName: 'Estudio Ladera', ask: null }
];

export const ceoPreviewProjects = () => [
  { id: 'p1', name: 'Sitio web de Grupo Andén', clientName: 'Grupo Andén', owner: { id: 'm-car', name: 'Carlos Muestra' }, evaluation: { health: 'ATRASADO', reasons: ['«Entrega del diseño de la página de inicio» venció el 2 de diciembre.', '1 bloqueo abierto.'] },
    openBlockers: [{ id: 'b1', text: 'El cliente no ha enviado los textos ni las fotos del equipo.', waitingOn: 'Grupo Andén', createdAt: ago(9) }] },
  { id: 'p2', name: 'Plan de 90 días', clientName: 'Interno', owner: { id: 'm-lau', name: 'Laura Prueba' }, evaluation: { health: 'EN_RIESGO', reasons: ['Va el 60 % del tiempo y el 30 % de los hitos.'] },
    openBlockers: [{ id: 'b2', text: 'Falta definir el presupuesto del primer trimestre.', waitingOn: 'Dirección', createdAt: ago(4) }] },
  { id: 'p3', name: 'Manual de marca de Tienda Nómada', clientName: 'Tienda Nómada', owner: { id: 'm-sof', name: 'Sofía Ensayo' }, evaluation: { health: 'AL_DIA', reasons: [] }, openBlockers: [] }
];

export const ceoPreviewFlow = () => ({
  leads: [
    { id: 'l1', name: 'Constructora Mirador', stage: 'POR_GESTIONAR', enteredAt: ago(6), lastActivityAt: null },
    { id: 'l2', name: 'Óptica Lumen', stage: 'CONTACTADO', enteredAt: ago(5), lastActivityAt: ago(4) },
    { id: 'l3', name: 'Gimnasio Pulso', stage: 'CITA_SOLICITADA', enteredAt: ago(2), lastActivityAt: ago(1) },
    { id: 'l4', name: 'Veterinaria Huella', stage: 'CITA_REALIZADA', enteredAt: ago(3), lastActivityAt: ago(0) },
    { id: 'l5', name: 'Ferretería Tuerca', stage: 'PROPUESTA_ENVIADA', enteredAt: ago(12), lastActivityAt: ago(9) }
  ],
  quotations: [
    { id: 'q1', code: 'COT-0212', client: 'Ferretería Tuerca', status: 'ACTIVA', issuedAt: ago(9), expiresAt: ago(-6) },
    { id: 'q2', code: 'COT-0215', client: 'Colegio Senda', status: 'ACTIVA', issuedAt: ago(16), expiresAt: ago(1) },
    { id: 'q3', code: 'COT-0219', client: 'Veterinaria Huella', status: 'ACTIVA', issuedAt: ago(1), expiresAt: ago(-14) }
  ],
  formalizations: [
    { id: 'f1', status: 'PENDIENTE', client: 'Restaurante Brasa', code: 'COT-0204', requestedAt: ago(11), requiresContract: true, hasContract: false, requiresAdvance: true, advancePaid: false },
    { id: 'f2', status: 'PENDIENTE', client: 'Librería Margen', code: 'COT-0209', requestedAt: ago(2), requiresContract: false, hasContract: false, requiresAdvance: true, advancePaid: false }
  ],
  operations: [
    { id: 'o1', title: 'Campaña de lanzamiento', client: 'Joyería Ámbar', slug: 'joyeria-ambar', reviewStatus: 'PENDIENTE', projectManager: null, createdAt: ago(5), deliveredAt: null },
    { id: 'o2', title: 'Video institucional', client: 'Estudio Ladera', slug: 'estudio-ladera', reviewStatus: 'REVISADO', projectManager: 'Carlos Muestra', createdAt: ago(20), deliveredAt: null },
    { id: 'o3', title: 'Sesión de fotos de producto', client: 'Tienda Nómada', slug: 'tienda-nomada', reviewStatus: 'REVISADO', projectManager: 'Laura Prueba', createdAt: ago(8), deliveredAt: null }
  ]
});

export const ceoPreviewConnected = () => ['c1', 'c2', 'c5', 'c6'];

/** Todo junto, listo para `buildCeoOverview`. */
export const ceoPreviewInput = () => {
  const names = new Map(ceoPreviewTeam().map((row) => [row.id, row.name]));
  const photo = ceoPreviewPhoto();
  return { today: photo.today, now: new Date(CEO_PREVIEW_NOW), clients: photo.clients.map((client) => ({ ...client, pm: names.get(client.pmId) || null })), people: photo.people,
    session: ceoPreviewSession(), decisions: ceoPreviewDecisions(), projects: ceoPreviewProjects(), flow: ceoPreviewFlow(), connectedClientIds: ceoPreviewConnected() };
};
