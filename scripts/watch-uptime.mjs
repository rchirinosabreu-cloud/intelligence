import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const primaryTitle = 'La plataforma no responde';

export function incidentTitle(override) {
  if (!override) return primaryTitle;
  const target = new URL(override).href;
  return 'Ensayo del vigilante ' + createHash('sha256').update(target).digest('hex').slice(0, 12);
}

export async function monitorAvailability(url, tracker, { retryMs = 30000, timeoutMs = 20000, log = console.log } = {}) {
  const target = new URL(url);
  if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password) {
    throw new Error('Usa la URL HTTP o HTTPS del endpoint público de salud, sin credenciales.');
  }
  let ok = false;
  let status = 0;
  for (let attempt = 1; attempt <= 3; attempt++) {
    status = 0;
    try {
      const response = await fetch(target, { signal: AbortSignal.timeout(timeoutMs), redirect: 'error', cache: 'no-store' });
      status = response.status;
      if (status === 200) ok = (await response.json())?.status === 'ok';
      else await response.body?.cancel();
    } catch {
      // Rechazos de conexión, timeout, redirección o JSON inválido cuentan como intento fallido.
    }
    if (ok) break;
    log(`Intento ${attempt}/3 sin salud confirmada (HTTP ${status || 'sin respuesta'}).`);
    if (attempt < 3) await delay(retryMs);
  }
  const issue = await tracker.findOpen();
  if (!ok && !issue) await tracker.open(status);
  if (ok && issue) await tracker.close(issue);
  return ok;
}

export function githubTracker(env, title, execute = exec) {
  const { GITHUB_REPOSITORY: repo } = env;
  if (!repo) throw new Error('Falta el repositorio para registrar incidencias.');
  const recipient = env.UPTIME_NOTIFY || env.GITHUB_REPOSITORY_OWNER;
  if (!/^[a-z0-9][a-z0-9-]*(\/[a-z0-9_-]+)?$/i.test(recipient || '')) throw new Error('Revisa el destinatario UPTIME_NOTIFY.');
  const gh = async (...args) => (await execute('gh', [...args, '--repo', repo])).stdout;
  return {
    async findOpen() {
      const rows = JSON.parse(await gh('issue', 'list', '--state', 'open', '--search', `in:title "${title}"`, '--limit', '100', '--json', 'number,title'));
      return rows.find(issue => issue.title === title)?.number;
    },
    open: status => gh('issue', 'create', '--title', title, '--body', `@${recipient} el vigilante externo registró tres intentos sin salud confirmada (HTTP ${status || 'sin respuesta'}). Esta incidencia se cerrará cuando la plataforma vuelva a responder.`),
    close: number => gh('issue', 'close', String(number), '--comment', `@${recipient} la plataforma volvió a responder.`)
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { UPTIME_URL: main, UPTIME_TRIAL_URL: trial } = process.env;
    if (!trial && !main) throw new Error('Configura UPTIME_URL en el repositorio del vigilante.');
    const ok = await monitorAvailability(trial || main, githubTracker(process.env, incidentTitle(trial)));
    console.log(ok ? 'Salud confirmada.' : 'Caída confirmada.');
    if (!ok) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
