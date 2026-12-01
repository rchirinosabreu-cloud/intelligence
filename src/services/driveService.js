import prisma from '../lib/prisma.js';
import { randomUUID } from 'node:crypto';
import { documentStorage } from './documentStorageService.js';
import { demoDatabaseProblem } from '../lib/demoMode.js';
import { validateUploadFile } from '../config/security.js';
import { isDeliveryFolder, isDeliveryVirtualId, listDriveDeliverables } from './driveDeliverableService.js';
import { getPlatformStorage, assertPlatformStorageConfigured } from './platformStorageService.js';

const FILE_KINDS = {
  'summary-pdf': {
    kind: 'SUMMARY_PDF',
    keyField: 'summaryPdfStorageKey',
    prefix: 'Resumen',
    extension: 'pdf',
    mimeType: 'application/pdf',
    binary: true
  },
  'analysis-pdf': {
    kind: 'ANALYSIS_PDF',
    keyField: 'analysisPdfStorageKey',
    prefix: 'Análisis',
    extension: 'pdf',
    mimeType: 'application/pdf',
    binary: true
  },
  minute: {
    kind: 'MINUTE',
    keyField: 'minuteStorageKey',
    prefix: 'Minuta',
    extension: 'json',
    mimeType: 'application/json'
  },
  transcript: {
    kind: 'TRANSCRIPT',
    keyField: 'transcriptStorageKey',
    prefix: 'Transcripción',
    extension: 'json',
    mimeType: 'application/json'
  }
};

const createDriveError = (code, message) => Object.assign(new Error(message), { code });
const requireMutableTarget = (...ids) => {
  if (ids.some(isDeliveryVirtualId)) throw createDriveError('DRIVE_SYSTEM_FOLDER_READ_ONLY', 'Los entregables se actualizan desde su tarea o pieza de origen.');
};

const cleanName = (value, label = 'Nombre') => {
  const name = String(value || '').trim().replace(/[\u0000-\u001f]/g, '').slice(0, 180);
  if (!name) throw createDriveError('DRIVE_NAME_REQUIRED', `${label} requerido.`);
  return name;
};

const sanitizeStorageName = (value) => cleanName(value, 'Nombre de archivo')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-zA-Z0-9._-]/g, '_')
  .slice(0, 120);

const publicManagedFile = (file) => ({
  id: file.id,
  kind: 'UPLOAD',
  name: file.name,
  subtitle: file.subtitle,
  mimeType: file.mimeType,
  sizeBytes: file.sizeBytes,
  source: file.source,
  category: file.category,
  folderId: file.folderId,
  createdAt: file.createdAt,
  updatedAt: file.updatedAt
});

export const BRIA_MINUTES_FOLDER = {
  id: 'bria-minutes',
  name: 'Minutas de Bria',
  subtitle: 'Resúmenes, análisis y transcripciones generados automáticamente',
  system: true,
  itemCount: null
};

const projectFile = (meeting, kindName) => {
  const definition = FILE_KINDS[kindName];
  return {
    id: `${meeting.id}:${kindName}`,
    meetingId: meeting.id,
    kind: definition.kind,
    name: `${definition.prefix} · ${meeting.title}.${definition.extension}`,
    title: meeting.title,
    mimeType: definition.mimeType,
    meetingAt: meeting.meetingAt,
    processedAt: meeting.processedAt,
    organizerEmail: meeting.organizerEmail,
    deletedAt: meeting.deletedAt
  };
};

const demoMinuteArtifact = (meeting, definition, env) => meeting.storageProvider === 'DEMO' && !definition.binary && !demoDatabaseProblem(env);

export const listDriveFiles = async ({ db = prisma, query = '', kind, limit = 100, includeTrash = false, env = process.env } = {}) => {
  const normalizedQuery = String(query || '').trim().slice(0, 120);
  const normalizedKind = String(kind || '').toLowerCase();
  const take = Math.min(Math.max(Number(limit) || 100, 1), 100);
  const meetings = await db.meetingMinute.findMany({
    where: {
      status: 'READY',
      deletedAt: includeTrash ? { not: null } : null,
      ...(normalizedQuery ? { title: { contains: normalizedQuery, mode: 'insensitive' } } : {})
    },
    orderBy: { meetingAt: 'desc' },
    take,
    select: {
      id: true,
      title: true,
      meetingAt: true,
      processedAt: true,
      organizerEmail: true,
      deletedAt: true,
      storageProvider: true,
      minuteStorageKey: true,
      transcriptStorageKey: true,
      summaryPdfStorageKey: true,
      analysisPdfStorageKey: true
    }
  });

  return meetings.flatMap(meeting => {
    return Object.entries(FILE_KINDS).flatMap(([kindName, definition]) => {
      const matchesKind = !normalizedKind || normalizedKind === kindName || normalizedKind === definition.kind.toLowerCase();
      return matchesKind && (meeting[definition.keyField] || demoMinuteArtifact(meeting, definition, env)) ? [projectFile(meeting, kindName)] : [];
    });
  });
};

export const readDriveFile = async ({ meetingId, kind, db = prisma, storage = documentStorage, env = process.env }) => {
  const normalizedKind = String(kind || '').toLowerCase();
  const definition = FILE_KINDS[normalizedKind];
  if (!definition) throw createDriveError('DRIVE_FILE_KIND_INVALID', 'Tipo de archivo no válido.');

  const meeting = await db.meetingMinute.findUnique({
    where: { id: meetingId },
    select: {
      id: true,
      title: true,
      meetingAt: true,
      processedAt: true,
      organizerEmail: true,
      status: true,
      deletedAt: true,
      storageProvider: true,
      minuteStorageKey: true,
      transcriptStorageKey: true,
      summaryPdfStorageKey: true,
      analysisPdfStorageKey: true
    }
  });
  if (!meeting) throw createDriveError('DRIVE_FILE_NOT_FOUND', 'El archivo solicitado no existe.');
  if (meeting.status === 'READY' && !meeting.deletedAt && demoMinuteArtifact(meeting, definition, env)) {
    const transcript = normalizedKind === 'transcript';
    const data = await db.meetingMinute.findUniqueOrThrow({
      where: { id: meeting.id },
      select: transcript ? { transcriptText: true } : { executiveSummary: true, actionItems: true }
    });
    const content = transcript ? { transcripcion: data.transcriptText } : { resumen: data.executiveSummary, acuerdos: data.actionItems };
    return { ...projectFile(meeting, normalizedKind), content };
  }
  if (meeting.status !== 'READY' || meeting.deletedAt || !meeting[definition.keyField]) {
    throw createDriveError('DRIVE_FILE_UNAVAILABLE', 'El archivo todavía no está disponible.');
  }

  if (definition.binary) {
    const artifact = await storage.downloadBuffer({ key: meeting[definition.keyField] });
    return { ...projectFile(meeting, normalizedKind), ...artifact };
  }
  const content = await storage.downloadJson({ key: meeting[definition.keyField] });
  return {
    ...projectFile(meeting, normalizedKind),
    content
  };
};

export const listDriveContents = async ({ db = prisma, actor, folderId = null, query = '', includeTrash = false } = {}) => {
  if (isDeliveryFolder(folderId)) {
    if (includeTrash) return { currentFolder: null, breadcrumbs: [], folders: [], files: [] };
    return listDriveDeliverables({ db, actor, folderId, query });
  }
  if (folderId === BRIA_MINUTES_FOLDER.id) {
    const files = await listDriveFiles({ db, query });
    return { currentFolder: BRIA_MINUTES_FOLDER, breadcrumbs: [BRIA_MINUTES_FOLDER], folders: [], files };
  }

  const normalizedQuery = String(query || '').trim().slice(0, 120);
  const deletedAt = includeTrash ? { not: null } : null;
  const nameFilter = normalizedQuery ? { contains: normalizedQuery, mode: 'insensitive' } : undefined;
  const [folders, files, briaTrashFiles] = await Promise.all([
    db.driveFolder.findMany({
      where: { parentId: folderId || null, deletedAt, ...(nameFilter ? { name: nameFilter } : {}) },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, subtitle: true, parentId: true, createdAt: true, updatedAt: true, deletedAt: true }
    }),
    db.driveFile.findMany({
      where: { folderId: folderId || null, deletedAt, ...(nameFilter ? { name: nameFilter } : {}) },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true, name: true, subtitle: true, mimeType: true, sizeBytes: true, source: true,
        category: true, folderId: true, createdAt: true, updatedAt: true, deletedAt: true
      }
    }),
    includeTrash ? listDriveFiles({ db, query, includeTrash: true }) : Promise.resolve([])
  ]);

  const deliveries = !folderId && !includeTrash && actor ? await listDriveDeliverables({ db, actor, query }) : null;
  return {
    currentFolder: folderId ? folders.find(folder => folder.id === folderId) || { id: folderId } : null,
    breadcrumbs: [],
    folders: folderId || includeTrash ? folders : [BRIA_MINUTES_FOLDER, ...(deliveries ? [deliveries.breadcrumbs[0]] : []), ...folders],
    files: [...briaTrashFiles, ...files.map(publicManagedFile), ...(query ? deliveries?.files || [] : [])]
  };
};

// La descripción es opcional y se guarda vacía cuando no se escribió: nunca un texto de
// relleno inventado, que el de la tarjeta ya lo pone la pantalla.
const cleanSubtitle = (value) => {
  const text = String(value ?? '').trim();
  return text ? text.slice(0, 240) : null;
};

export const createDriveFolder = async ({ name, subtitle = null, parentId = null, actorId, db = prisma }) => {
  requireMutableTarget(parentId);
  if (parentId === BRIA_MINUTES_FOLDER.id) {
    throw createDriveError('DRIVE_SYSTEM_FOLDER_READ_ONLY', 'La carpeta automática de Bria es de solo lectura.');
  }
  return db.driveFolder.create({
    data: {
      name: cleanName(name, 'Nombre de carpeta'),
      subtitle: cleanSubtitle(subtitle),
      parentId: parentId || null,
      createdById: actorId || null
    },
    select: { id: true, name: true, subtitle: true, parentId: true, createdAt: true, updatedAt: true }
  });
};

export const uploadDriveFile = async ({ file, folderId = null, subtitle = null, actorId, db = prisma, storage, platformStorage, assertStorageConfigured = assertPlatformStorageConfigured }) => {
  requireMutableTarget(folderId);
  validateUploadFile(file, { maxBytes: 25 * 1024 * 1024 });
  if (folderId === BRIA_MINUTES_FOLDER.id) {
    throw createDriveError('DRIVE_SYSTEM_FOLDER_READ_ONLY', 'La carpeta automática de Bria es de solo lectura.');
  }
  const now = new Date();
  const key = `drive/uploads/${now.getUTCFullYear()}/${randomUUID()}-${sanitizeStorageName(file.originalname)}`;
  if (!storage) assertStorageConfigured();
  const artifact = storage ? await storage.uploadBuffer({ key, body: file.buffer, mimeType: file.mimetype })
    : await (platformStorage || getPlatformStorage('PLATFORM')).putS3Object({ key, body: file.buffer, contentType: file.mimetype });
  return db.driveFile.create({
    data: {
      name: cleanName(file.originalname, 'Nombre de archivo'),
      subtitle: subtitle ? String(subtitle).trim().slice(0, 240) : null,
      mimeType: file.mimetype || artifact.mimeType,
      sizeBytes: Number(file.size || artifact.size || file.buffer.length),
      storageProvider: 'RAILWAY',
      storageArea: 'PLATFORM',
      storageKey: artifact.key,
      source: 'UPLOAD',
      category: 'GENERAL',
      folderId: folderId || null,
      uploadedById: actorId || null
    },
    select: {
      id: true, name: true, subtitle: true, mimeType: true, sizeBytes: true, source: true,
      category: true, folderId: true, createdAt: true, updatedAt: true
    }
  });
};

export const updateDriveFile = async ({ id, name, folderId, subtitle, db = prisma }) => {
  requireMutableTarget(id, folderId);
  const data = {};
  if (name !== undefined) data.name = cleanName(name, 'Nombre de archivo');
  if (folderId !== undefined) data.folderId = folderId || null;
  if (subtitle !== undefined) data.subtitle = subtitle ? String(subtitle).trim().slice(0, 240) : null;
  return db.driveFile.update({ where: { id }, data });
};

export const updateDriveFolder = async ({ id, name, subtitle, parentId, db = prisma }) => {
  requireMutableTarget(id, parentId);
  const data = {};
  if (name !== undefined) data.name = cleanName(name, 'Nombre de carpeta');
  // Mandar la descripción vacía la borra; no mandarla la deja como estaba.
  if (subtitle !== undefined) data.subtitle = cleanSubtitle(subtitle);
  if (parentId !== undefined) {
    if (parentId === id) throw createDriveError('DRIVE_FOLDER_CYCLE', 'Una carpeta no puede contenerse a sí misma.');
    data.parentId = parentId || null;
  }
  return db.driveFolder.update({ where: { id }, data });
};

export const trashDriveFile = async ({ id, db = prisma }) => { requireMutableTarget(id); return db.driveFile.update({
  where: { id },
  data: { deletedAt: new Date() }
}); };

export const trashDriveFolder = async ({ id, db = prisma }) => { requireMutableTarget(id); return db.driveFolder.update({
  where: { id },
  data: { deletedAt: new Date() }
}); };

export const restoreDriveFile = async ({ id, db = prisma }) => { requireMutableTarget(id); return db.driveFile.update({
  where: { id },
  data: { deletedAt: null }
}); };

export const restoreDriveFolder = async ({ id, db = prisma }) => { requireMutableTarget(id); return db.driveFolder.update({
  where: { id },
  data: { deletedAt: null }
}); };

export const readManagedDriveFile = async ({ id, db = prisma, storage, legacyStorage = documentStorage, platformStorage, env = process.env }) => {
  const file = await db.driveFile.findFirst({ where: { id, deletedAt: null } });
  if (!file) throw createDriveError('DRIVE_FILE_NOT_FOUND', 'El archivo solicitado no existe.');
  const area = file.storageArea ?? 'LEGACY';
  if (area === 'DEMO' && !demoDatabaseProblem(env) && file.mimeType === 'text/plain' && typeof file.metadata?.text === 'string') {
    const body = Buffer.from(file.metadata.text);
    return { file: publicManagedFile(file), body, size: body.length, mimeType: 'text/plain; charset=utf-8' };
  }
  if (!['LEGACY', 'PLATFORM'].includes(area)) throw Object.assign(createDriveError('PLATFORM_STORAGE_AREA_INVALID', 'El almacenamiento de este archivo no está disponible.'), { status: 503 });
  let artifact;
  if (storage || area === 'LEGACY') artifact = await (storage || legacyStorage).downloadBuffer({ key: file.storageKey });
  else {
    const body = await (platformStorage || getPlatformStorage('PLATFORM')).getS3ObjectBuffer(file.storageKey);
    artifact = { body, size: body.length, mimeType: file.mimeType };
  }
  return { file: publicManagedFile(file), ...artifact };
};
