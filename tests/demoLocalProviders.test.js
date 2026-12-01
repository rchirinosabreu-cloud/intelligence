import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import nodemailer from 'nodemailer';
import { disableLocalDemoProviders } from '../scripts/demo/aislarProveedores.js';
import { sendPlainEmail } from '../src/services/transactionalEmailService.js';
import { sendPasswordResetCode } from '../src/services/passwordResetEmailService.js';

test('el arranque de la demo local desactiva los alias que permiten a Nodemailer conectarse', async t => {
  const entry = await readFile(new URL('../scripts/demo-local-server.mjs', import.meta.url), 'utf8');
  assert.match(entry, /disableLocalDemoProviders\(process\.env\);\s*await import\('\.\.\/server\.js'\)/);
  const sent = [];
  t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async message => { sent.push(message.to); } }));
  const to = 'cuenta@example.test';
  // Sólo los nombres alternativos están presentes. Ambos servicios de correo los reconocen.
  Object.assign(process.env, { GMAIL_SMTP_USER: 'cuenta@example.test', GMAIL_SMTP_PASS: 'clave-de-prueba', SMTP_USER: '', SMTP_PASS: '' });
  disableLocalDemoProviders(process.env);
  assert.deepEqual(await sendPlainEmail({ to, subject: 'Prueba', text: 'Prueba' }), { sent: false, reason: 'smtp-not-configured' });
  await assert.rejects(sendPasswordResetCode({ to, code: '000000', expiresInMinutes: 5 }), /SMTP_USER y SMTP_PASS/);
  assert.deepEqual(sent, []);
});

test('la demo local aísla las credenciales de proveedores con configuración propia y conserva su base', () => {
  const db = 'postgresql://localhost/agencia_demo';
  const keys = ['GOOGLE_OAUTH_CLIENT_SECRET', 'META_PUBLISH_APP_SECRET', 'LINKEDIN_CLIENT_SECRET', 'TIKTOK_CLIENT_SECRET',
    'ANTHROPIC_API_KEY', 'PLATFORM_STORAGE_ACCESS_KEY_ID', 'BRIA_CHAT_STORAGE_SECRET_ACCESS_KEY',
    'FINANCIAL_EVIDENCE_ACCESS_KEY_ID', 'BRIA_STORAGE_SECRET_ACCESS_KEY', 'UPTIME_WATCHER_REPO'];
  const env = { ...Object.fromEntries(keys.map(key => [key, 'ficticia'])), DATABASE_URL: db };
  disableLocalDemoProviders(env);
  assert.ok(keys.every(key => env[key] === ''));
  assert.equal(env.DATABASE_URL, db);
});
