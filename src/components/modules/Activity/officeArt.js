// Dibujos de la oficina virtual de Actividad: cada sala en dos capas (fondo y frente) y dos luces (día y noche;
// `oscuro` es la noche con la luz apagada, para una sala vacía).
// Los genera `scripts/draw-activity-office.py`; `puestos.json` trae la medida de cada sala y dónde se para cada persona.
import centralDiaBase from '@/assets/activity-office/central-dia.png';
import centralDiaFront from '@/assets/activity-office/central-dia-frente.png';
import centralNocheBase from '@/assets/activity-office/central-noche.png';
import centralNocheFront from '@/assets/activity-office/central-noche-frente.png';
import juntasDiaBase from '@/assets/activity-office/juntas-dia.png';
import juntasDiaFront from '@/assets/activity-office/juntas-dia-frente.png';
import juntasNocheBase from '@/assets/activity-office/juntas-noche.png';
import juntasNocheFront from '@/assets/activity-office/juntas-noche-frente.png';
import focoDiaBase from '@/assets/activity-office/foco-dia.png';
import focoDiaFront from '@/assets/activity-office/foco-dia-frente.png';
import focoNocheBase from '@/assets/activity-office/foco-noche.png';
import focoNocheFront from '@/assets/activity-office/foco-noche-frente.png';
import produccionDiaBase from '@/assets/activity-office/produccion-dia.png';
import produccionDiaFront from '@/assets/activity-office/produccion-dia-frente.png';
import produccionNocheBase from '@/assets/activity-office/produccion-noche.png';
import produccionNocheFront from '@/assets/activity-office/produccion-noche-frente.png';
import permisoDiaBase from '@/assets/activity-office/permiso-dia.png';
import permisoDiaFront from '@/assets/activity-office/permiso-dia-frente.png';
import permisoNocheBase from '@/assets/activity-office/permiso-noche.png';
import permisoNocheFront from '@/assets/activity-office/permiso-noche-frente.png';
import fueraDiaBase from '@/assets/activity-office/fuera-dia.png';
import fueraDiaFront from '@/assets/activity-office/fuera-dia-frente.png';
import fueraNocheBase from '@/assets/activity-office/fuera-noche.png';
import fueraNocheFront from '@/assets/activity-office/fuera-noche-frente.png';
import juntasOscuroBase from '@/assets/activity-office/juntas-oscuro.png';
import juntasOscuroFront from '@/assets/activity-office/juntas-oscuro-frente.png';
import focoOscuroBase from '@/assets/activity-office/foco-oscuro.png';
import focoOscuroFront from '@/assets/activity-office/foco-oscuro-frente.png';
import produccionOscuroBase from '@/assets/activity-office/produccion-oscuro.png';
import produccionOscuroFront from '@/assets/activity-office/produccion-oscuro-frente.png';
import planoDia from '@/assets/activity-office/plano-dia.png';
import planoNoche from '@/assets/activity-office/plano-noche.png';
import layout from '@/assets/activity-office/puestos.json';

export const officeLayout = layout;

export const officeArt = {
  central: { dia: { base: centralDiaBase, front: centralDiaFront }, noche: { base: centralNocheBase, front: centralNocheFront } },
  juntas: { dia: { base: juntasDiaBase, front: juntasDiaFront }, noche: { base: juntasNocheBase, front: juntasNocheFront }, oscuro: { base: juntasOscuroBase, front: juntasOscuroFront } },
  foco: { dia: { base: focoDiaBase, front: focoDiaFront }, noche: { base: focoNocheBase, front: focoNocheFront }, oscuro: { base: focoOscuroBase, front: focoOscuroFront } },
  produccion: { dia: { base: produccionDiaBase, front: produccionDiaFront }, noche: { base: produccionNocheBase, front: produccionNocheFront }, oscuro: { base: produccionOscuroBase, front: produccionOscuroFront } },
  permiso: { dia: { base: permisoDiaBase, front: permisoDiaFront }, noche: { base: permisoNocheBase, front: permisoNocheFront } },
  fuera: { dia: { base: fueraDiaBase, front: fueraDiaFront }, noche: { base: fueraNocheBase, front: fueraNocheFront } },
};

// El plano completo (en píxeles del dibujo): un piso continuo de 960 × 540 con las salas abiertas a los pasillos,
// la sala de estar y, a la derecha, el jardín. `plano-*.png` es el piso; cada sala se dibuja encima en su sitio.
export const OFFICE_PLAN = { width: 960, height: 540, art: { dia: planoDia, noche: planoNoche }, rooms: {
  central: { x: 36, y: 40 }, juntas: { x: 456, y: 40 }, foco: { x: 456, y: 218 },
  produccion: { x: 36, y: 340 }, fuera: { x: 720, y: 0 }, permiso: { x: 720, y: 300 },
} };

/** Alto de una persona de pie, en píxeles del dibujo. */
export const OFFICE_AVATAR_HEIGHT = 45;
