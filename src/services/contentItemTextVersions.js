import prisma from '../lib/prisma.js';

// Historial de textos de la pieza (Rodny, 5 de diciembre de 2026: «necesitamos manejar un historial de versiones para
// saber cómo estaba antes»). Cada cambio del objetivo, el guion o el texto de publicación guarda el texto anterior.
export const VERSIONED_FIELDS = Object.freeze(['objective', 'copyText', 'captionText']);
export const VERSION_SOURCES = Object.freeze(['MANUAL', 'BRIA', 'RESTAURADA']);
// Quien escribe guarda varias veces seguidas: sus retoques dentro de este rato cuentan como un solo cambio.
export const SAME_EDIT_MS = 10 * 60 * 1000;
const MAX_PER_ITEM = 60;

/** Qué versiones deja un cambio: una por campo cuyo texto de verdad cambió. */
export const versionsOfChange = (previous, data, { actorId = null, source = 'MANUAL' } = {}) => VERSIONED_FIELDS
  .filter((field) => Object.prototype.hasOwnProperty.call(data || {}, field)
    && typeof data[field] === 'string' && String(previous?.[field] ?? '') !== data[field])
  .map((field) => ({ itemId: previous.id, field, text: String(previous[field] ?? ''), changedById: actorId,
    source: VERSION_SOURCES.includes(source) ? source : 'MANUAL' }));

/** Guarda el texto anterior dentro de la misma transacción que cambia la pieza. */
export const recordTextVersions = async (tx, previous, data, { actorId = null, source = 'MANUAL', now = new Date() } = {}) => {
  for (const version of versionsOfChange(previous, data, { actorId, source })) {
    // Un retoque de la misma persona al mismo campo, hecho a mano hace un momento, no abre otra versión: la que ya
    // está guardada es el «antes» que importa.
    const last = await tx.contentItemTextVersion.findFirst({ where: { itemId: version.itemId, field: version.field }, orderBy: { createdAt: 'desc' } });
    const sameEdit = last && version.source === 'MANUAL' && last.source === 'MANUAL' && last.changedById === actorId
      && now.getTime() - new Date(last.createdAt).getTime() < SAME_EDIT_MS;
    if (!sameEdit) await tx.contentItemTextVersion.create({ data: { ...version, createdAt: now } });
  }
};

/** El historial de una pieza, de lo más reciente a lo más antiguo, con el nombre de quien cambió cada texto. */
export const listTextVersions = async (itemId, { db = prisma } = {}) => {
  const item = await db.contentItem.findFirst({ where: { id: itemId, deletedAt: null }, select: { id: true } });
  if (!item) throw Object.assign(new Error('La pieza no existe o fue retirada.'), { status: 404 });
  const versions = await db.contentItemTextVersion.findMany({ where: { itemId }, orderBy: { createdAt: 'desc' }, take: MAX_PER_ITEM });
  const ids = [...new Set(versions.map((version) => version.changedById).filter(Boolean))];
  const users = ids.length ? await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nameOf = new Map(users.map((user) => [user.id, user.name]));
  return versions.map(({ changedById, ...version }) => ({ ...version, changedByName: nameOf.get(changedById) || null }));
};
