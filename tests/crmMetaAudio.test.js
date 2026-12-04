import test from 'node:test';
import assert from 'node:assert/strict';
import { createCrmMetaChannelService } from '../src/services/crmMetaChannelService.js';

// Notas de voz de Instagram y Messenger (4 de diciembre de 2026): el audio se lee con tope aunque Meta no diga su tamaño.
const stream = (sizes) => new ReadableStream({ start(controller) { for (const size of sizes) controller.enqueue(new Uint8Array(size)); controller.close(); } });
const serviceWith = (response) => createCrmMetaChannelService({ db: {}, env: {}, fetchImpl: async () => response, logger: { warn() {}, error() {}, info() {} } });

test('una nota de voz de Meta se descarga entera si cabe y se corta si pasa de 20 MB', async () => {
  const file = await serviceWith(new Response(stream([3, 4]), { headers: { 'content-type': 'audio/mp4' } })).downloadProspectAudio({ kind: 'audio', url: 'https://lookaside.fbsbx.com/a' });
  assert.deepEqual([file.size, file.mimetype, file.originalname], [7, 'audio/mp4', 'nota-de-voz.mp4']);
  const big = serviceWith(new Response(stream([10 * 1024 * 1024, 10 * 1024 * 1024, 1024]), { headers: { 'content-type': 'audio/mp4' } }));
  await assert.rejects(big.downloadProspectAudio({ kind: 'audio', url: 'https://lookaside.fbsbx.com/a' }), (error) => error.code === 'PROSPECT_AUDIO_SIZE');
  await assert.rejects(serviceWith(new Response('x')).downloadProspectAudio({ kind: 'audio' }), (error) => error.code === 'PROSPECT_AUDIO_URL');
});
