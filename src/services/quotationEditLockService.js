/**
 * Quién está editando una cotización (Rodny, 2 de diciembre de 2026: «No puedes editar esta cotización porque (nombre)
 * está trabajando en ella … como el post locking de WordPress»). En la reunión de ese día Francisco y Francys abrían
 * la misma propuesta y a una de las dos pantallas «no la dejaba» editar ni emitir sin decir por qué.
 *
 * Quien abre el formulario toma el turno y lo renueva cada 30 segundos; al salir lo suelta. Un turno sin renovar en
 * dos minutos y medio se da por abandonado (se cerró el equipo, se cayó la conexión). La misma persona en dos
 * pestañas no se bloquea a sí misma. «Tomar el control» pasa el turno a quien lo pide: nadie queda esperando a otro.
 */
export const EDIT_LOCK_STALE_MS = 150_000;

const actorIdOf = (actor) => String(actor?.userId || actor?.id || '');
const fresh = (lock, now) => Boolean(lock) && now.getTime() - new Date(lock.heartbeatAt).getTime() < EDIT_LOCK_STALE_MS;

/** El turno vigente de otra persona, o null. Una tabla que aún no existe no impide trabajar. */
export const quotationLockHeldByOther = async (db, quotationId, actor, { now = new Date() } = {}) => {
    try {
        const lock = await db.quotationEditLock.findUnique({ where: { quotationId: String(quotationId || '') } });
        return fresh(lock, now) && lock.userId !== actorIdOf(actor) ? lock : null;
    } catch (error) {
        console.error('[Cotizaciones] No se pudo leer quién edita:', error?.message || error);
        return null;
    }
};

// Quién está mirando (2 de diciembre de 2026: «que yo pueda ver … si otra persona está ahí»): cada pantalla que
// encuentra la cotización ocupada deja su nombre con la hora; quien edita ve a los que pasaron en los últimos segundos.
export const WATCHER_FRESH_MS = 15_000;
const freshWatchers = (watchers, now) => Object.fromEntries(Object.entries(watchers && typeof watchers === 'object' ? watchers : {})
    .filter(([, entry]) => now.getTime() - new Date(entry?.at || 0).getTime() < WATCHER_FRESH_MS));

export const holdQuotationEditLock = async (db, quotationId, actor, { takeover = false, now = new Date() } = {}) => {
    const id = String(quotationId || ''), userId = actorIdOf(actor);
    if (!id || !userId) return { locked: false, watchers: [] };
    const name = String(actor?.name || 'Alguien del equipo').slice(0, 200);
    const current = await db.quotationEditLock.findUnique({ where: { quotationId: id } }).catch(() => null);
    const other = !takeover && fresh(current, now) && current.userId !== userId ? current : null;
    if (other) {
        const watchers = { ...freshWatchers(other.watchers, now), [userId]: { name, at: now.toISOString() } };
        await db.quotationEditLock.update({ where: { quotationId: id }, data: { watchers } }).catch(() => {});
        return { locked: true, by: { name: other.userName }, since: other.heartbeatAt };
    }
    const mine = fresh(current, now) && current.userId === userId;
    const watchers = mine ? freshWatchers(current.watchers, now) : {};
    delete watchers[userId];
    const data = { userId, userName: name, heartbeatAt: now, watchers };
    await db.quotationEditLock.upsert({ where: { quotationId: id }, create: { quotationId: id, ...data }, update: data });
    return { locked: false, watchers: Object.values(watchers).map((entry) => entry.name) };
};

/** Suelta el turno solo si es de quien lo pide: salir de la pantalla no le quita el turno a quien lo tomó después. */
export const releaseQuotationEditLock = async (db, quotationId, actor) => {
    await db.quotationEditLock.deleteMany({ where: { quotationId: String(quotationId || ''), userId: actorIdOf(actor) } });
    return { released: true };
};
