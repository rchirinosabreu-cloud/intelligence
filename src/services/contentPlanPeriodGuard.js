const periodFields = ['clientId', 'month', 'year'];

function periodConflict(message = 'Ya existe una parrilla activa para este cliente, mes y año.') {
  return Object.assign(new Error(message), { status: 409, statusCode: 409, code: 'CONTENT_PLAN_PERIOD_CONFLICT' });
}

export async function findPlanForCreation(db, period, select, reuseExisting) {
  if (!period.clientId || !Number.isInteger(period.month) || period.month < 1 || period.month > 12 || !Number.isInteger(period.year)) {
    throw Object.assign(new Error('Selecciona un cliente, mes y año válidos.'), { status: 400, code: 'INVALID_CONTENT_PLAN_PERIOD' });
  }
  const active = await db.contentPlan.findMany({ where: { ...period, deletedAt: null }, select, take: 2 });
  if (active.length > 1) throw periodConflict('Hay más de una parrilla activa para este período. Revisa las existentes antes de continuar.');
  if (active.length) {
    if (!reuseExisting) throw periodConflict();
    return active[0];
  }
  return db.contentPlan.findFirst({
    where: { ...period, deletedAt: { not: null } }, select,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
  });
}

export async function assertAvailablePlanPeriod(db, id, changes) {
  if (!changes || !['clientId', 'client', 'month', 'year', 'deletedAt'].some(field => Object.hasOwn(changes, field))) return;
  const current = await db.contentPlan.findUnique({ where: { id }, select: { clientId: true, month: true, year: true, deletedAt: true } });
  if (!current) return; // La actualización conserva su error habitual de registro inexistente.
  const resulting = field => {
    const value = changes[field];
    if (value === undefined) return current[field];
    return value !== null && typeof value === 'object' && Object.hasOwn(value, 'set') ? value.set : value;
  };
  if (resulting('deletedAt') !== null) return;
  const where = { id: { not: id }, clientId: changes.client?.connect?.id ?? resulting('clientId'),
    month: resulting('month'), year: resulting('year'), deletedAt: null };
  // Operadores de Prisma como increment se resuelven al escribir. El índice definitivo
  // y el traductor de P2002 también protegen esa escritura.
  if (typeof where.clientId !== 'string' || !Number.isInteger(where.month) || !Number.isInteger(where.year)) return;
  if (await db.contentPlan.findFirst({ where, select: { id: true } })) throw periodConflict();
}

function isPeriodCollision(error) {
  if (error?.code !== 'P2002') return false;
  if (error.meta?.modelName && error.meta.modelName !== 'ContentPlan') return false;
  const target = error.meta?.target ?? error.meta?.driverAdapterError?.cause?.constraint?.fields;
  if (target === 'content_plan_active_unique_period') return true;
  if (!Array.isArray(target) || target.length !== periodFields.length) return false;
  const fields = target.map(field => String(field).replace(/^"|"$/g, ''));
  return periodFields.every(field => fields.includes(field));
}

// PostgreSQL aborta la transacción que recibe el conflicto. Para reutilizar a la ganadora,
// vuelve a ejecutar la operación completa con una instantánea nueva.
export async function writePlanPeriod(transaction, retryCollision = false) {
  try {
    return await transaction();
  } catch (error) {
    if (!isPeriodCollision(error)) throw error;
    if (retryCollision) return writePlanPeriod(transaction);
    throw periodConflict();
  }
}
