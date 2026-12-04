import express from 'express';
import { getCrmMetaChannelService } from '../../services/crmMetaChannelService.js';

// Avisos de Meta para el CRM (4 de diciembre de 2026): mensajes directos de Instagram, Messenger y formularios de
// anuncios de la página conectada. Público a propósito, como el de WhatsApp: Meta no inicia sesión, así que la
// cerradura es la firma HMAC-SHA256 con el secreto de la app sobre los bytes originales (server.js conserva
// `req.rawBody` solo para esta ruta). El GET es la verificación al registrar el webhook. Se responde 200 y se trabaja
// después.
export const createMetaWebhookRouter = ({ service } = {}) => {
  const router = express.Router();
  const resolve = () => service || getCrmMetaChannelService();
  router.get('/webhook', (req, res) => {
    const challenge = resolve().verificationChallenge(req.query);
    if (!challenge) return res.status(403).json({ error: 'META_VERIFY_TOKEN_INVALID' });
    return res.status(200).type('text/plain').send(challenge);
  });
  router.post('/webhook', async (req, res) => {
    try {
      const outcome = await resolve().handleWebhook({ rawBody: req.rawBody, signature: req.headers['x-hub-signature-256'], body: req.body });
      return res.status(outcome.status).json(outcome.body);
    } catch (failure) {
      console.error('[CRM Meta] Error procesando el aviso:', failure.code || failure.message || failure);
      return res.status(500).json({ error: 'META_WEBHOOK_FAILED' });
    }
  });
  return router;
};
