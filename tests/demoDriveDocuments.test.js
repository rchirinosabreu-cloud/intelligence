import test from 'node:test';
import assert from 'node:assert/strict';
import { seedDemoDocuments } from '../scripts/demo/documentosFaro.js';
import { listDriveFiles, readDriveFile, readManagedDriveFile } from '../src/services/driveService.js';

const demo = { DEMO_MODE: 'true', DATABASE_URL: 'postgresql://localhost/faro_demo' };

test('las minutas ficticias se leen y se descargan en Drive sin un proveedor conectado', async () => {
  const rows = { minutes: [], folders: [], files: [] };
  const create = array => async ({ data }) => {
    const row = { id: 'row-' + (array.length + 1), ...data };
    array.push(row);
    return row;
  };
  const db = {
    meetingMinute: { create: create(rows.minutes), findMany: async () => rows.minutes, findUnique: async () => rows.minutes[0], findUniqueOrThrow: async () => rows.minutes[0] },
    driveFolder: { create: create(rows.folders) },
    driveFile: { create: create(rows.files), findFirst: async () => rows.files[0] }
  };
  const now = new Date('2026-12-01T14:00:00Z');
  await seedDemoDocuments({ prisma: db, dataset: { now }, admin: { id: 'demo', email: 'demo@example.test' } });
  const files = await listDriveFiles({ db, env: demo });
  assert.ok(files.some(file => file.kind === 'MINUTE'));
  assert.ok(files.some(file => file.kind === 'TRANSCRIPT'));
  assert.equal(files.some(file => file.kind.endsWith('_PDF')), false);
  const minute = await readDriveFile({ db, meetingId: rows.minutes[0].id, kind: 'minute', env: demo });
  assert.equal(minute.content.resumen, rows.minutes[0].executiveSummary);
  const transcript = await readDriveFile({ db, meetingId: rows.minutes[0].id, kind: 'transcript', env: demo });
  assert.equal(transcript.content.transcripcion, rows.minutes[0].transcriptText);
  const doc = await readManagedDriveFile({ db, id: rows.files[0].id, env: demo });
  assert.equal(doc.body.length, rows.files[0].sizeBytes);
  assert.match(doc.body.toString(), /Agencia Faro/);
  for (const env of [{}, { ...demo, DATABASE_URL: 'postgresql://localhost/plataforma' }]) {
    assert.equal((await listDriveFiles({ db, env })).length, 0);
    await assert.rejects(readDriveFile({ db, meetingId: 'row-1', kind: 'minute', env }), { code: 'DRIVE_FILE_UNAVAILABLE' });
    await assert.rejects(readManagedDriveFile({ db, id: 'row-1', env }), { code: 'PLATFORM_STORAGE_AREA_INVALID' });
  }
});
