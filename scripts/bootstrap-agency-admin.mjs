// Alta del primer administrador tras db:release. La contraseña llega por stdin.
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { presetPermissions } from '../src/lib/platformModules.js';

class BootstrapError extends Error {
  name = 'BootstrapError';
}

export async function bootstrapAgencyAdmin(db, { name, email, password }) {
  name = String(name ?? '').trim();
  email = String(email ?? '').trim().toLowerCase();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new BootstrapError('Indica el nombre y un correo válido de la persona administradora.');
  }
  if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 72 || /[\r\n\0]/.test(password)) {
    throw new BootstrapError('La clave temporal debe tener al menos 12 caracteres, ocupar hasta 72 bytes y estar en una sola línea.');
  }
  const hash = await bcrypt.hash(password, 12);
  return db.$transaction(async tx => {
    // Serializa también con las altas normales de Equipo y Clientes. READ COMMITTED
    // vuelve a leer el estado confirmado después de esperar al primer instalador.
    await tx.$executeRaw`LOCK TABLE "Client", "TeamMember", "User" IN SHARE ROW EXCLUSIVE MODE`;
    if (await tx.user.count() || await tx.teamMember.count() || await tx.client.count()) {
      throw new BootstrapError('Esta instalación ya contiene usuarios, miembros o clientes. Gestiona sus accesos desde Equipo.');
    }
    return tx.user.create({
      data: {
        name, email, password: hash, role: 'ADMIN', isActive: true,
        modulePermissions: presetPermissions('ADMIN'), hasFinancialAccess: true, financialRole: 'ADMIN',
        mustChangePassword: true, onboardingEligible: true,
        teamMember: { create: { name, email, role: 'Administración', isActive: true } }
      },
      select: { id: true }
    });
  }, { isolationLevel: 'ReadCommitted' });
}

const usage = 'Uso: node scripts/bootstrap-agency-admin.mjs --name "Nombre" --email "correo@dominio" < archivo-privado-de-clave';

async function run() {
  let values;
  try {
    ({ values } = parseArgs({ options: { name: { type: 'string' }, email: { type: 'string' } } }));
  } catch {
    throw new BootstrapError(usage); // Un argumento desconocido podría contener una credencial.
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new BootstrapError('Configura DATABASE_URL para la instalación que acabas de preparar con db:release.');
  if (process.stdin.isTTY || !values.name || !values.email) throw new BootstrapError(usage);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    if (bytes > 74) throw new BootstrapError('La clave temporal supera el tamaño admitido.');
    chunks.push(chunk);
  }
  const password = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
  const { PrismaClient } = await import('@prisma/client');
  const db = new PrismaClient({ datasourceUrl: url });
  try {
    await bootstrapAgencyAdmin(db, { ...values, password });
    console.log('Administrador inicial creado. Al entrar deberá elegir su contraseña personal.');
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch(error => {
    console.error(error instanceof BootstrapError ? error.message : 'Falló el alta inicial. Verifica la base, los permisos y el estado de db:release.');
    process.exitCode = 1;
  });
}
