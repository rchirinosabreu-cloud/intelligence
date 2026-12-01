// Runs against the local PostgreSQL service used by the release integration tests.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import test from 'node:test';
import pg from 'pg';

const exec = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));

function localControlUrl() {
  const url = new URL(process.env.TEST_DATABASE_URL);
  const pg15 = url.port === '55448' && url.username === 'recognition_test'
    && /^\/(recognition_test|intelligence_model_test_[a-f0-9]+)$/.test(url.pathname);
  const pg17 = url.port === '55449' && url.username === 'governance_test' && url.pathname === '/intelligence_model_test_17';
  assert.ok(['postgres:', 'postgresql:'].includes(url.protocol) && url.hostname === '127.0.0.1'
    && !url.search && !url.hash && (pg15 || pg17), 'Se requiere el PostgreSQL local de pruebas de la plataforma');
  return url;
}

async function withDb(url, callback) {
  const db = new pg.Client({ connectionString: url.href });
  try {
    await db.connect();
    return await callback(db);
  } finally {
    await db.end();
  }
}

// A fresh release may ship only these system records. Cross-agency data must never be seeded,
// including data in a new table that a narrow list of provider or financial tables would miss.
async function verifyEmptyInstallation(db) {
  const tables = await db.query(`
    SELECT schemaname || '.' || tablename AS name, format('%I.%I', schemaname, tablename) AS relation
    FROM pg_tables WHERE schemaname !~ '^pg_' AND schemaname <> 'information_schema'
  `);
  const populated = [];
  for (const { name, relation } of tables.rows) {
    if ((await db.query(`SELECT 1 FROM ${relation} LIMIT 1`)).rowCount) populated.push(name);
  }
  assert.deepEqual(populated.sort(), ['bria_memory.league_runs', 'public.TeamChatChannel', 'public._IntelligenceRelease']);
  const systemSeeds = await db.query(`
    SELECT (SELECT count(*) = 1 AND bool_and(id = 'general' AND name = 'General' AND "createdById" IS NULL)
              FROM "TeamChatChannel") AS channel,
           (SELECT count(*) = 1 AND bool_and(id = 'fresh-start-2026-11') FROM bria_memory.league_runs) AS league
  `);
  assert.deepEqual(systemSeeds.rows[0], { channel: true, league: true });
}

async function withAgency(control, admin, profile, run) {
  const name = 'agency_pilot_' + randomBytes(8).toString('hex');
  const dbPassword = randomBytes(24).toString('hex');
  const dbUrl = new URL('/' + name, control);
  dbUrl.username = name;
  dbUrl.password = dbPassword;
  const env = {
    PATH: process.env.PATH, NODE_ENV: 'test', DOTENV_CONFIG_PATH: '/dev/null',
    AWS_EC2_METADATA_DISABLED: 'true', DATABASE_URL: dbUrl.href,
    JWT_SECRET: randomBytes(32).toString('hex'), ENCRYPTION_KEY: randomBytes(32).toString('hex'),
    AGENCY_NAME: profile.name, AGENCY_TIMEZONE: profile.timeZone, AGENCY_MODULES: profile.modules.join(',')
  };
  // Random identifiers/passwords here consist only of a literal prefix and lowercase hex digits.
  await admin.query(`CREATE ROLE "${name}" LOGIN PASSWORD '${dbPassword}'`);
  try {
    await admin.query(`CREATE DATABASE "${name}" OWNER "${name}" TEMPLATE template0`);
    try {
      await admin.query(`REVOKE CONNECT ON DATABASE "${name}" FROM PUBLIC`);
      // Hosted Postgres also makes extensions available before running the application's release as owner.
      await withDb(new URL('/' + name, control), db => db.query('CREATE EXTENSION vector WITH SCHEMA public'));
      await exec('npm', ['run', '--silent', 'db:release'], { cwd: root, env, maxBuffer: 4 * 1024 * 1024 });
      await exec('npm', ['run', '--silent', 'db:release', '--', '--check'], { cwd: root, env });
      await withDb(dbUrl, verifyEmptyInstallation);
      const email = name + '@example.test';
      const initialPassword = randomBytes(24).toString('hex');
      const bootstrap = exec(process.execPath, ['scripts/bootstrap-agency-admin.mjs', '--name', profile.name, '--email', email], { cwd: root, env });
      bootstrap.child.stdin.end(initialPassword + '\n');
      await bootstrap;
      await withDb(dbUrl, async db => {
        const state = await db.query(`SELECT
          (SELECT count(*)::int FROM "User") AS users,
          (SELECT count(*)::int FROM "Client") AS clients,
          (SELECT count(*)::int FROM "AgencyIntegration") AS integrations,
          (SELECT count(*)::int FROM "ClientSocialAccount") AS social,
          (SELECT count(*)::int FROM "ClientAdAccount") AS ads,
          (SELECT count(*)::int FROM "Integration") AS client_integrations,
          (SELECT count(*)::int FROM "GoogleCalendarConnection") AS calendars,
          (SELECT count(*)::int FROM vault.credentials) AS vault`);
        assert.deepEqual(state.rows[0], {
          users: 1, clients: 0, integrations: 0, social: 0, ads: 0, client_integrations: 0, calendars: 0, vault: 0
        });
      });
      return await run({ dbUrl, env, email, initialPassword, profile });
    } finally {
      await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
    }
  } finally {
    await admin.query(`DROP ROLE "${name}"`);
  }
}

async function freePort() {
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise((resolve, reject) => socket.close(error => error ? reject(error) : resolve()));
  return port;
}

async function withApi(agency, run) {
  const port = await freePort();
  const origin = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, ['server.js'], {
    cwd: root, env: { ...agency.env, PORT: String(port) }, stdio: ['ignore', 'ignore', 'pipe']
  });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-3000); });
  const exited = once(child, 'exit');
  try {
    const until = Date.now() + 45000;
    while (Date.now() < until) {
      const health = await fetch(origin + '/api/health', { signal: AbortSignal.timeout(800) }).catch(() => null);
      if (health?.ok && (await health.json()).status === 'ok') return await run(origin);
      if (child.exitCode !== null || child.signalCode !== null) break;
      await delay(150);
    }
    // Startup diagnostics may include a connection URL. Never print the per-installation secrets.
    for (const value of [agency.env.JWT_SECRET, agency.env.ENCRYPTION_KEY, agency.dbUrl.password, agency.initialPassword]) {
      stderr = stderr.replaceAll(value, '[redacted]');
    }
    throw new Error(`El servidor no respondió a /api/health (código ${child.exitCode}). ${stderr}`);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    const kill = setTimeout(() => child.kill('SIGKILL'), 4000);
    try { await exited; } finally { clearTimeout(kill); }
  }
}

async function request(origin, path, expected, { token, body, method = body ? 'POST' : 'GET', privateResponse = false } = {}) {
  const response = await fetch(origin + '/api/' + path, {
    method, signal: AbortSignal.timeout(10000),
    headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: 'Bearer ' + token }) },
    ...(body && { body: JSON.stringify(body) })
  });
  assert.equal(response.status, expected, `${method} /api/${path}`);
  if (privateResponse) assert.match(response.headers.get('cache-control') || '', /\bno-store\b/);
  return response.json();
}

async function activate(agency, origin) {
  const password = randomBytes(32).toString('hex');
  const first = await request(origin, 'login', 200, { body: { email: agency.email, password: agency.initialPassword } });
  assert.equal(first.user.mustChangePassword, true);
  await request(origin, 'user/password', 200, {
    method: 'PUT', token: first.token, body: { currentPassword: agency.initialPassword, newPassword: password }
  });
  const signed = await request(origin, 'login', 200, { body: { email: agency.email, password } });
  assert.equal(signed.user.role, 'ADMIN');
  assert.equal(signed.user.mustChangePassword, false);
  return { password, token: signed.token };
}

test('dos instalaciones aíslan administradores, clientes, conexiones, módulos y configuración pública', async () => {
  const control = localControlUrl();
  const atlantic = { name: 'Agencia Atlántica', timeZone: 'America/Bogota', modules: ['clientes', 'crm', 'equipo', 'actividad'] };
  const pacific = { name: 'Pacífico Digital', timeZone: 'America/Los_Angeles', modules: ['clientes', 'gestion'] };
  await withDb(control, admin => withAgency(control, admin, atlantic, async a => {
    // A has private data before B even exists. No live provider is contacted with this inactive fixture.
    await withDb(a.dbUrl, db => db.query(`
      INSERT INTO "AgencyIntegration"(id,type,alias,"isActive",credentials,"updatedAt")
      VALUES ('pilot-fixture','PILOT_TEST','Sintética',false,'{"fixture":true}',now())`));
    await withAgency(control, admin, pacific, async b => {
      for (const [own, other] of [[a, b], [b, a]]) {
        const crossDatabase = new URL(other.dbUrl.pathname, own.dbUrl);
        await assert.rejects(withDb(crossDatabase, db => db.query('SELECT 1')), error => error.code === '42501');
      }
      await withApi(a, originA => withApi(b, async originB => {
        const [sessionA, sessionB] = await Promise.all([activate(a, originA), activate(b, originB)]);
        for (const [own, origin, session, other, foreignSession] of [
          [a, originA, sessionA, b, sessionB], [b, originB, sessionB, a, sessionA]
        ]) {
          assert.deepEqual(await request(origin, 'agency-config', 200), own.profile);
          assert.equal((await request(origin, 'auth/me', 200, { token: session.token })).email, own.email);
          await request(origin, 'auth/me', 401, { token: foreignSession.token });
          await request(origin, 'login', 401, { body: { email: other.email, password: foreignSession.password } });
          const client = await request(origin, 'clients', 201, { token: session.token, body: { name: own.profile.name } });
          assert.equal(client.name, own.profile.name);
        }
        for (const [origin, session, profile] of [[originA, sessionA, atlantic], [originB, sessionB, pacific]]) {
          const clients = await request(origin, 'clients', 200, { token: session.token });
          assert.deepEqual(clients.map(client => client.name), [profile.name]);
        }
        const homeA = await request(originA, 'dashboard/personal', 200, { token: sessionA.token, privateResponse: true });
        assert.deepEqual(homeA.moduleCounts, { clientes: 1, equipo: 1 });
        assert.equal(homeA.stats, undefined);
        assert.deepEqual(homeA.meetings, []);
        await withDb(a.dbUrl, db => db.query(`INSERT INTO "OperationalEvent"
          (id,title,type,"startAt","endAt","memberIds","updatedAt") VALUES
          ('citada','Reunión de prueba','MEETING',now(),now()+interval '2 hours',ARRAY[$1]::text[],now()),
          ('sin-cita','Reunión de otra persona','MEETING',now(),now()+interval '2 hours',ARRAY[]::text[],now())`, [homeA.member.id]));
        const agenda = await request(originA, 'dashboard/personal', 200, { token: sessionA.token });
        assert.deepEqual(agenda.meetings.map(meeting => meeting.id), ['citada']);
        const homeB = await request(originB, 'dashboard/personal', 200, { token: sessionB.token, privateResponse: true });
        assert.deepEqual(homeB.moduleCounts, { clientes: 1 });
        assert.deepEqual(homeB.upcomingTasks, []);
        assert.equal(homeB.stats.active, 0);
        // Un histórico puede contener piezas de un paquete anterior. Ni su título ni sus cifras
        // pueden aparecer en el trabajo de una agencia que hoy sólo tiene Clientes y Gestión.
        await withDb(b.dbUrl, async db => {
          const clientId = (await db.query('SELECT id FROM "Client"')).rows[0].id;
          await db.query('INSERT INTO "ContentPlan"(id,"clientId",month,year,"updatedAt") VALUES ($1,$2,1,2030,now())',
            ['plan-fixture', clientId]);
          await db.query(`INSERT INTO "ContentItem"(id,"planId",objective,format,"copyText","captionText","publishDate","updatedAt")
            VALUES ('pieza-fixture','plan-fixture','Ejemplo','VIDEO','','',now(),now())`);
          await db.query(`INSERT INTO "Task"(id,title,"clientId","assigneeId","contentItemId","dueDate","updatedAt") VALUES
            ('tarea-visible', 'Tarea asignada', $1, $2, null, now() + interval '2 days', now()),
            ('tarea-de-parrillas', 'Pieza de catálogo anterior', $1, $2, 'pieza-fixture', now() + interval '2 days', now())`,
          [clientId, homeB.member.id]);
        });
        const personalB = await request(originB, 'dashboard/personal/' + homeB.member.userId, 200, { token: sessionB.token });
        assert.equal(personalB.stats.active, 1);
        assert.deepEqual(personalB.upcomingTasks.map(task => task.id), ['tarea-visible']);
        await request(originB, 'dashboard/personal/' + homeA.member.userId, 403, { token: sessionB.token });
        await request(originA, 'dashboard/personal', 401, { token: sessionB.token });
        const member = { name: 'Persona piloto', role: 'Diseño', systemRole: 'VIEWER', email: 'persona@example.test' };
        const added = await request(originA, 'team', 201, { token: sessionA.token, body: member, privateResponse: true });
        const temporary = added.initialAccess?.temporaryPassword;
        assert.ok(typeof temporary === 'string' && temporary.length >= 12);
        const invited = await request(originA, 'login', 200, { body: { email: member.email, password: temporary } });
        assert.equal(invited.user.mustChangePassword, true);
        assert.equal(invited.user.role, 'VIEWER');
        const roster = await request(originA, 'team', 200, { token: sessionA.token });
        assert.ok(roster.some(row => row.email === member.email));
        assert.ok(!JSON.stringify(roster).includes(temporary));
        const blockedInvite = await request(originB, 'team', 403, { token: sessionB.token, body: member });
        assert.equal(blockedInvite.code, 'AGENCY_MODULE_DISABLED');
        const selector = await request(originB, 'team', 200, { token: sessionB.token });
        assert.equal(selector.length, 1);
        assert.deepEqual(Object.keys(selector[0]).sort(), ['avatarUrl', 'id', 'name', 'userId']);
        await request(originB, 'login', 401, { body: { email: member.email, password: temporary } });
        await request(originA, 'crm/leads', 200, { token: sessionA.token });
        const denied = await request(originB, 'crm/leads', 403, { token: sessionB.token });
        assert.equal(denied.code, 'AGENCY_MODULE_DISABLED');
      }));
    });
  }));
});
