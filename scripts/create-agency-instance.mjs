import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { MODULE_KEYS } from '../src/lib/platformModules.js';

const usage = `node scripts/create-agency-instance.mjs --dir DIRECTORIO_NUEVO --name NOMBRE --timezone ZONA_IANA --modules LISTA --port PUERTO --image IMAGEN [--origin ORIGEN_HTTPS]
Módulos disponibles: ${MODULE_KEYS.join(', ')}.`;
const options = Object.fromEntries(['dir', 'name', 'timezone', 'modules', 'port', 'image', 'origin'].map(key => [key, { type: 'string' }]));
const root = await realpath(fileURLToPath(new URL('..', import.meta.url)));

async function createInstance(values) {
  for (const key of ['dir', 'name', 'timezone', 'modules', 'port', 'image']) {
    if (!values[key]?.trim()) throw new Error(`Falta --${key}.`);
  }
  const name = values.name.trim();
  if (name.length > 100 || /[\u0000-\u001f\u007f]/u.test(name)) throw new Error('El nombre debe ocupar una línea (máximo 100 caracteres).');
  new Intl.DateTimeFormat('es', { timeZone: values.timezone }).format();
  const modules = [...new Set(values.modules.split(',').map(key => key.trim()))];
  for (const key of modules) if (!MODULE_KEYS.includes(key)) throw new Error(`Módulo desconocido: ${key}`);
  const port = Number(values.port);
  if (!/^\d+$/.test(values.port) || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Puerto fuera de rango.');
  const origin = new URL(values.origin ?? `http://127.0.0.1:${port}`);
  if (origin.username || origin.password || origin.href !== origin.origin + '/' ||
      !(origin.protocol === 'https:' || (origin.protocol === 'http:' && ['127.0.0.1','localhost'].includes(origin.hostname)))) {
    throw new Error('Indica solo el origen HTTPS de la aplicación (HTTP sirve para localhost).');
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9./_:@-]*$/.test(values.image)) throw new Error('La referencia de la imagen OCI es inválida.');
  const dest = path.resolve(await realpath(path.dirname(path.resolve(values.dir))), path.basename(values.dir));
  if (dest === root || dest.startsWith(root + path.sep)) throw new Error('Elige un directorio privado fuera del repositorio.');
  // mkdir refuses an existing installation; rerunning must never replace its DB or signing keys.
  await mkdir(dest, { mode: 0o700 });
  const password = randomBytes(32).toString('hex');
  const appPassword = randomBytes(32).toString('hex');
  const privateFile = (name, lines) => writeFile(path.join(dest, name), lines.join('\n') + '\n', { mode: 0o600, flag: 'wx' });
  await privateFile('.env', [
    `COMPOSE_PROJECT_NAME=agency-${randomBytes(8).toString('hex')}`,
    `AGENCY_PORT=${port}`, `AGENCY_IMAGE=${values.image}`
  ]);
  await privateFile('db.env', ['POSTGRES_USER=agency', 'POSTGRES_DB=agency', `POSTGRES_PASSWORD=${password}`]);
  await privateFile('release.env', [
    `DATABASE_URL=postgresql://agency:${password}@db:5432/agency`, `AGENCY_RUNTIME_PASSWORD=${appPassword}`
  ]);
  await privateFile('agency.env', [
    'NODE_ENV=production', 'PORT=3000', `DATABASE_URL=postgresql://agency_runtime:${appPassword}@db:5432/agency`,
    `JWT_SECRET=${randomBytes(48).toString('hex')}`, `ENCRYPTION_KEY=${randomBytes(32).toString('hex')}`,
    'MFA_REQUIRED_ROLES=ADMIN', `AGENCY_NAME=${name}`, `AGENCY_TIMEZONE=${values.timezone}`,
    `AGENCY_MODULES=${modules.join(',')}`, `CORS_ORIGINS=${origin.origin}`, `APP_URL=${origin.origin}`
  ]);
  await copyFile(new URL('../deploy/agency/compose.yaml', import.meta.url), path.join(dest, 'compose.yaml'));
  console.log(`Instalación preparada en ${dest}. Desde ese directorio: docker compose up -d --wait app`);
}

try {
  const { values } = parseArgs({ options: { ...options, help: { type: 'boolean' } } });
  if (values.help) console.log(usage);
  else await createInstance(values);
} catch (error) {
  console.error(error.code === 'EEXIST' ? 'El directorio de destino ya existe. La instalación requiere una ruta nueva.' : error.message);
  process.exitCode = 1;
}
