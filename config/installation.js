// Datos del responsable que citan las páginas legales (Rodny, 27 de septiembre de 2026).
// Un solo sitio: si cambian la dirección o el teléfono, cambian en todas las páginas a la vez.
export const LEGAL_ENTITY = {
  name: 'BRAIN STUDIO AGENCIA CREATIVA S.A.S.',
  shortName: 'Brainstudio',
  nit: '901533409-4',
  address: 'Calle 64 # 17A-16, barrio Daniel Lemaitre, Cartagena de Indias, Bolívar, Colombia',
  phone: '+57 323 6917177',
  phoneHref: 'tel:+573236917177',
  email: 'labs@brainstudioagencia.com',
  platform: 'Brainstudio Intelligence',
  platformUrl: 'https://labs.brainstudioagencia.com'
};

// Datos del emisor en la propuesta: los usan el servidor (enlace, PDF, correo) y la vista previa del borrador.
export const QUOTATION_EMISORES = {
    BRAIN_STUDIO: {
        razonSocial: 'BRAIN STUDIO AGENCIA CREATIVA S.A.S',
        nit: '901533409',
        email: 'social.brainstudio@gmail.com',
        whatsapp: '+57 300 4329276'
    },
    FRANCISCO_VILLA: {
        nombre: 'Francisco Villa Zúñiga',
        identificacion: 'CC 1.235.038.569',
        email: 'fvilladigital@gmail.com',
        whatsapp: '+57 300 4329276'
    }
};

export const ORIGINAL_ISSUER = {
  city: 'Cartagena de Indias D.T y C.',
  name: 'FRANCISCO VILLA ZÚÑIGA',
  documentLabel: "CC. 1'235.038.569",
  role: 'Representante Brain Studio',
  signatureLine: 'C.C. 1235038569 - Celular: 3015201362',
  email: 'fvilladigita@gmail.com',
  bankLine: "Por favor, consignar a la Cuenta de Ahorros Bancolombia 08579170345 a nombre de Francisco Villa Zúñiga, CC 1'235,038,569 de Cartagena.",
};

export const COORDINATOR_EMAIL = 'coordinadorbrainstudio@gmail.com';
export const SHARED_MAILBOXES = [QUOTATION_EMISORES.BRAIN_STUDIO.email, 'contacto@brainstudioagencia.com'];
export const RESEARCH_WORKSPACE = 'research:' + SHARED_MAILBOXES[0];

export const DEFAULT_TIME_ZONE = 'America/Bogota';

export const ORIGINAL_CLIENT_OPERATORS = {
  options: [{ value: 'BRAIN', label: 'Brain Studio' }, { value: 'MIO', label: 'MIO Agencia' }],
  allLabel: 'Brain y MIO', sheetOwner: 'MIO'
};
