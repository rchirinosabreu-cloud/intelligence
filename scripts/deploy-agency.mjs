// Entrypoint for the isolated Compose template. Shared/Railway installations use db:release directly.
import pg from 'pg';
import { release } from './db-release.mjs';

const { DATABASE_URL: url, AGENCY_RUNTIME_PASSWORD: password } = process.env;
if (!/^[a-f0-9]{64}$/.test(password || '')) throw new Error('Falta la clave propia del rol de aplicación.');
const target = new URL(url);
if (target.hostname !== 'db' || target.pathname !== '/agency' || target.username !== 'agency') {
  throw new Error('El despliegue de la plantilla requiere su propio servicio db y la base agency.');
}
await release({ url });

const client = new pg.Client({ connectionString: url });
try {
  await client.connect();
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(20261130, 61502)');
  const { rows } = await client.query("SELECT 1 FROM pg_roles WHERE rolname='agency_runtime'");
  if (!rows.length) await client.query(`CREATE ROLE agency_runtime LOGIN PASSWORD '${password}'`);
  await client.query('GRANT USAGE ON SCHEMA public, bria_memory, vault TO agency_runtime');
  await client.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public, bria_memory, vault TO agency_runtime');
  await client.query('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public, bria_memory, vault TO agency_runtime');
  await client.query('REVOKE ALL ON public."_IntelligenceRelease" FROM agency_runtime');
  await client.query('GRANT SELECT ON public."_IntelligenceRelease" TO agency_runtime');
  await client.query('COMMIT');
} finally {
  await client.end();
}
