import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import { bootstrapAgencyAdmin } from '../scripts/bootstrap-agency-admin.mjs';
import { isActiveTeamUser } from '../src/services/teamRosterService.js';

const script = fileURLToPath(new URL('../scripts/bootstrap-agency-admin.mjs', import.meta.url));
const password = () => randomBytes(30).toString('base64url');
const identity = { name: 'Administración piloto', email: 'Persona@Agency.Example' };

test('rechaza datos de acceso incompletos antes de intentar escribir', async () => {
  for (const fields of [{ email: 'sin-correo' }, { name: ' ' }, { password: '' }, { password: 'á'.repeat(37) }]) {
    await assert.rejects(bootstrapAgencyAdmin({}, { ...identity, password: password(), ...fields }), { name: 'BootstrapError' });
  }
});

test('la CLI rechaza argumentos de contraseña sin mostrarlos y requiere una base explícita', () => {
  const secret = password();
  const invoke = args => spawnSync(process.execPath, [script, ...args], {
    input: secret + '\n', encoding: 'utf8', env: { PATH: process.env.PATH }
  });
  for (const args of [['--name', identity.name, '--email', identity.email, '--password', secret], ['--name', identity.name, '--email', identity.email]]) {
    const result = invoke(args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr.includes(secret), false);
  }
});

test('solo una invocación concurrente crea el primer administrador con acceso inicial', { skip: !process.env.TEST_DATABASE_URL }, async t => {
  const target = new URL(process.env.TEST_DATABASE_URL);
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) && /test/i.test(target.pathname),
    'Esta prueba usa un esquema nuevo dentro de una base de pruebas local.');
  const { PrismaClient } = await import('@prisma/client');
  const admin = new PrismaClient({ datasourceUrl: target.href });
  const schema = 'bootstrap_admin_' + randomUUID().replaceAll('-', '');
  target.searchParams.set('schema', schema);
  const db = new PrismaClient({ datasourceUrl: target.href });
  t.after(async () => {
    await db.$disconnect();
    try { await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); }
    finally { await admin.$disconnect(); }
  });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  const sql = await readFile(new URL('../prisma/releases/0001-public-baseline.sql', import.meta.url), 'utf8');
  for (const type of ['SystemRole', 'FinancialAccessRole']) {
    await db.$executeRawUnsafe(sql.match(new RegExp(`CREATE TYPE "${type}" AS ENUM [^;]+;`))[0]);
  }
  for (const table of ['User', 'TeamMember']) {
    await db.$executeRawUnsafe(sql.match(new RegExp(`CREATE TABLE "${table}" \\(.*?\\n\\);`, 's'))[0]);
  }
  await db.$executeRawUnsafe('CREATE TABLE "Client" (id text PRIMARY KEY)');
  await db.$executeRawUnsafe('ALTER TABLE "TeamMember" ADD CONSTRAINT member_user_fk FOREIGN KEY ("userId") REFERENCES "User"(id)');
  await db.$executeRawUnsafe('CREATE UNIQUE INDEX member_user_key ON "TeamMember"("userId")');
  const secret = password();
  const create = () => bootstrapAgencyAdmin(db, { ...identity, password: secret });
  await db.$executeRawUnsafe('INSERT INTO "Client" VALUES (\'existing\')');
  await assert.rejects(create(), /ya contiene/);
  await db.$executeRawUnsafe('DELETE FROM "Client"');
  const results = await Promise.allSettled([create(), create()]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.match(results.find(r => r.status === 'rejected').reason.message, /ya contiene/);
  const user = await db.user.findFirstOrThrow({ include: { teamMember: true } });
  assert.ok(isActiveTeamUser(user));
  assert.equal(user.email, identity.email.toLowerCase());
  assert.equal(user.teamMember.email, user.email);
  assert.equal(user.role, 'ADMIN');
  assert.equal(user.financialRole, 'ADMIN');
  assert.ok(user.mustChangePassword && user.onboardingEligible);
  assert.ok(await bcrypt.compare(secret, user.password));
  await assert.rejects(bootstrapAgencyAdmin(db, { ...identity, password: password() }), /ya contiene/);
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: user.id } })).password, user.password);
  assert.equal(await db.teamMember.count(), 1);
});
