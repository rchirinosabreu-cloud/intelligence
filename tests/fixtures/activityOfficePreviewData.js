// Datos de ejemplo para la muestra local de la oficina virtual de Actividad. Nombres de pila del equipo (para que
// salgan sus avatares) con apellidos, tareas y eventos inventados. Nunca deciden nada en producción.
import { activityPlace, officeState } from '../../src/lib/activityOffice.js';
import { resolveLeagueAvatarKeys } from '../../src/lib/leagueAvatarIdentity.js';

export const OFFICE_SCENES = {
  dia: '2026-12-04T15:20:00Z',      // viernes, 10:20 a. m.
  noche: '2026-12-05T01:40:00Z',    // viernes, 8:40 p. m.
  finde: '2026-12-05T19:45:00Z',    // sábado, 2:45 p. m.
  cerrada: '2026-12-07T04:10:00Z',  // domingo, 11:10 p. m., sin nadie
};

const team = [
  ['rodny', 'Rodny Chirinos', 'Director'], ['francisco', 'Francisco Villa', 'CEO'], ['melissa', 'Melissa Castaño', 'Diseñadora'],
  ['elisa', 'Elisa Marín', 'Finanzas'], ['helen', 'Helen Hernández', 'Community Manager'], ['francys', 'Francys Peña', 'Project Manager'],
  ['david', 'David Rojas', 'Audiovisual'], ['mariceth', 'Mariceth Luna', 'Community Manager'], ['jesu', 'Jesu Ortega', 'Audiovisual'],
  ['keila', 'Keila Duarte', 'Diseñadora'], ['sara', 'Sara Gómez', 'Copy'], ['kamila', 'Kamila Torres', 'Community Manager'],
  ['brayan', 'Brayan Suárez', 'Pauta'], ['nuevo', 'Valentina Ospina', 'Practicante'],
].map(([key, name, role]) => ({ id: `member-${key}`, name, role, avatarUrl: null }));

const task = (title, clientName) => ({ id: `task-${title}`, title, clientName, description: null });
const event = (title, type, now, minutes = 60) => ({
  id: `event-${title}`, title, type, startAt: new Date(now.getTime() - 20 * 60000).toISOString(), endAt: new Date(now.getTime() + minutes * 60000).toISOString(),
  isAllDay: false, recurrence: 'NONE', meetingLink: type === 'MEETING' ? 'https://meet.google.com/muestra' : null, description: null,
});

const DAY = (now) => ({
  rodny: { status: 'REUNION', currentEvent: event('Comité de Proyectos Especiales', 'MEETING', now) },
  francisco: { status: 'REUNION', currentEvent: event('Comité de Proyectos Especiales', 'MEETING', now) },
  francys: { status: 'REUNION', currentEvent: event('Comité de Proyectos Especiales', 'MEETING', now) },
  melissa: { status: 'ENFOCADO', currentTask: task('Brand Kit · manual de marca', 'Vivo') },
  keila: { status: 'ENFOCADO', currentTask: task('Key visual de campaña', 'HDI Seguros') },
  elisa: { status: 'OCUPADO', currentTask: task('Conciliación de noviembre', null) },
  helen: { status: 'OCUPADO', currentTask: task('Parrilla de diciembre', 'Calzado Andino') },
  mariceth: { status: 'OCUPADO', currentTask: task('Respuestas a comentarios', 'Mari Colon') },
  sara: { status: 'OCUPADO', currentTask: task('Guion del reel de Navidad', 'Bonsai') },
  kamila: { status: 'LIBRE' },
  nuevo: { status: 'LIBRE' },
  david: { status: 'PRODUCCION', currentEvent: event('Grabación de recetas', 'PRODUCTION', now, 120) },
  jesu: { status: 'PRODUCCION', currentEvent: event('Grabación de recetas', 'PRODUCTION', now, 120) },
  brayan: { status: 'AUSENTE', currentEvent: { ...event('Permiso médico', 'ABSENCE', now, 300), isAllDay: true } },
});

const AFTER = (scene) => (now) => ({
  ...(scene === 'cerrada' ? {} : {
    rodny: { status: 'OCUPADO', working: true, currentTask: task('Propuesta comercial', 'FoodBeSpain') },
    melissa: { status: 'ENFOCADO', working: true, currentTask: task('Brand Kit · manual de marca', 'Vivo') },
    ...(scene === 'noche' ? { david: { status: 'OCUPADO', working: true, currentTask: task('Edición del video de recetas', 'Mima\'s Kitchen') } } : {}),
  }),
  // Tarea «en curso» sin cronómetro: no cuenta como trabajar fuera de horario.
  helen: { status: 'OCUPADO', currentTask: task('Parrilla de diciembre', 'Calzado Andino') },
  brayan: scene === 'noche' ? { status: 'AUSENTE', currentEvent: { ...event('Permiso médico', 'ABSENCE', now, 300), isAllDay: true } } : {},
});

export function officePreview(scene = 'dia') {
  const now = new Date(OFFICE_SCENES[scene] || OFFICE_SCENES.dia);
  const office = officeState({ now });
  const states = (scene === 'dia' || !OFFICE_SCENES[scene] ? DAY : AFTER(scene))(now);
  const keys = resolveLeagueAvatarKeys(team);
  const status = team.map((member) => {
    const state = { status: 'LIBRE', onBreak: false, working: false, currentTask: null, currentEvent: null, ...states[member.id.replace('member-', '')] };
    return { ...member, ...state, place: activityPlace(state, office), pixelAvatarKey: keys[member.id] || null };
  });
  return { office, status };
}
