import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { assertAvailablePlanPeriod, findPlanForCreation, writePlanPeriod } from '../src/services/contentPlanPeriodGuard.js';

const period = { clientId: 'client-1', month: 11, year: 2026 };
const select = { id: true, deletedAt: true };
const conflict = { status: 409, code: 'CONTENT_PLAN_PERIOD_CONFLICT' };

test('un activo prima sobre retirados posteriores y el alta explícita avisa del conflicto', async () => {
  const active = { id: 'noviembre', deletedAt: null };
  const db = { contentPlan: { findMany: async args => {
    assert.deepEqual(args.where, { ...period, deletedAt: null });
    return [active];
  } } };
  assert.equal(await findPlanForCreation(db, period, select, true), active);
  await assert.rejects(findPlanForCreation(db, period, select, false), conflict);
  db.contentPlan.findMany = async () => [active, { id: 'duplicado' }];
  await assert.rejects(findPlanForCreation(db, period, select, true), conflict);
});

test('solo recupera una retirada cuando no hay ninguna activa y conserva el orden determinista', async () => {
  const retired = { id: 'papelera', deletedAt: new Date() };
  const db = { contentPlan: { findMany: async () => [], findFirst: async args => {
    assert.deepEqual(args.where, { ...period, deletedAt: { not: null } });
    assert.deepEqual(args.orderBy, [{ createdAt: 'desc' }, { id: 'desc' }]);
    return retired;
  } } };
  assert.equal(await findPlanForCreation(db, period, select, false), retired);
  await assert.rejects(findPlanForCreation(db, { ...period, month: undefined }, select, true), { status: 400 });
});

test('una infracción única de otro campo conserva el error original', async () => {
  const unrelated = Object.assign(new Error('unique'), { code: 'P2002', meta: { target: ['shareToken'] } });
  await assert.rejects(writePlanPeriod(async () => { throw unrelated; }, true), e => e === unrelated);
});

const url = process.env.TEST_DATABASE_URL;
test('PostgreSQL hace cumplir el período en carreras, reactivaciones y ediciones', { skip: !url }, async t => {
  const target = new URL(url);
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) && /test/i.test(target.pathname),
    'La prueba requiere TEST_DATABASE_URL local y aislada.');
  const { PrismaClient } = await import('@prisma/client');
  const admin = new PrismaClient({ datasourceUrl: url });
  const schema = 'plan_period_' + randomUUID().replaceAll('-', '');
  target.searchParams.set('schema', schema);
  const db = new PrismaClient({ datasourceUrl: target.href });
  t.after(async () => {
    await db.$disconnect();
    try { await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); }
    finally { await admin.$disconnect(); }
  });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  const baseline = await readFile(new URL('../prisma/releases/0001-public-baseline.sql', import.meta.url), 'utf8');
  await db.$executeRawUnsafe(baseline.match(/CREATE TYPE "ContentPlanStatus" AS ENUM [^;]+;/)[0]);
  await db.$executeRawUnsafe(baseline.match(/CREATE TABLE "ContentPlan" \([\s\S]+?\n\);/)[0]);
  const index = await readFile(new URL('../prisma/migrations/20260624000000_content_plan_active_unique_period/migration.sql', import.meta.url), 'utf8');
  await db.$executeRawUnsafe(index);
  const insert = (id, values = period) => db.contentPlan.create({ data: { id, ...values }, select });
  let waiting = 0;
  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  const contend = id => writePlanPeriod(() => db.$transaction(async tx => {
    const current = await findPlanForCreation(tx, period, select, true);
    if (current) return current;
    if (++waiting === 2) release();
    await barrier;
    return tx.contentPlan.create({ data: { id, ...period }, select });
  }), true);
  const [left, right] = await Promise.all([contend('uno'), contend('dos')]);
  assert.equal(left.id, right.id);
  await db.contentPlan.update({ where: { id: left.id }, data: { status: 'FINALIZADO' }, select });
  await assert.rejects(findPlanForCreation(db, period, select, false), conflict);
  await insert('retirada', { ...period, deletedAt: new Date() });
  await insert('otra-retirada', { ...period, deletedAt: new Date() });
  await insert('otro-cliente', { ...period, clientId: 'client-2' });
  await insert('otro-mes', { ...period, month: 12 });
  await insert('otro-año', { ...period, year: 2025 });
  assert.equal((await findPlanForCreation(db, period, select, true)).id, left.id);
  for (const [id, change] of [['retirada', { deletedAt: null }], ['otro-mes', { month: 11 }], ['otro-cliente', { clientId: period.clientId }]]) {
    await assert.rejects(assertAvailablePlanPeriod(db, id, change), conflict);
    await assert.rejects(writePlanPeriod(() => db.contentPlan.update({ where: { id }, data: change, select })), conflict);
  }
  assert.equal(await db.contentPlan.count({ where: { ...period, deletedAt: null } }), 1);
  assert.equal(await db.contentPlan.count({ where: { ...period, deletedAt: { not: null } } }), 2);
});
