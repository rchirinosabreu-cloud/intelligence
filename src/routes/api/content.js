import express from 'express';
import multer from 'multer';
import { receivesFiles } from '../../lib/uploadMarker.js';
import {
  getContentPlans,
  getContentPlanById,
  getContentPlanBySlugAndPeriod,
  createContentPlan,
  updateContentPlan,
  deleteContentPlan,
  getContentItemsByPlan,
  createContentItem,
  updateContentItem,
  getContentItemLocation,
  previewPeriodMove,
  realignContentPlan,
  deleteContentItem,
  sendItemToKanban,
  generateShareToken,
  requestContentItemRevision,
  requestContentPlanRevision,
  uploadContentItemFinalAssets,
  getContentItemFinalAssetById,
  deleteContentItemFinalAssetById,
  addContentItemDriveAsset,
  createFinalAssetUploadTickets,
  confirmContentItemFinalAssets,
  setContentItemCover,
  getContentItemCover,
  removeContentItemCover
} from '../../services/contentService.js';
import { getPlatformStorage } from '../../services/platformStorageService.js';
import { reorderContentItemFinalAssets } from '../../services/finalAssetOrderService.js';
import { getContentDelivery, replaceContentDelivery, prepareContentDelivery, confirmContentDelivery, restoreContentDeliveryFile } from '../../services/contentDeliveryService.js';
import { isDriveAsset } from '../../lib/finalAssetShape.js';
import { sendStoredObject } from '../../lib/mediaRange.js';
import { getJwtSecret } from '../../config/security.js';
import { signMediaTicket, MEDIA_TICKET_SECONDS } from '../../lib/mediaTicket.js';
import {
  getContentPlanReview,
  updateContentPlanReviewFinding
} from '../../services/briaContentPlanReviewService.js';
import { runContentPlanReviewJob } from '../../services/briaContentPlanReviewScheduler.js';
import { listTextVersions } from '../../services/contentItemTextVersions.js';
import { proposeFindingFix } from '../../services/briaFindingFixService.js';
import { createClientCriteriaRouter } from './clientCriteria.js';
import { createExternalPlansRouter } from './externalPlans.js';
import { uploadMemoryStorage } from '../../lib/uploadStorage.js';
import { boundedUploadMemoryStorage } from '../../lib/boundedUploadStorage.js';
import {
  FINAL_ASSET_MAX_BYTES,
  FINAL_ASSET_MAX_FILES,
  FINAL_ASSET_MAX_TOTAL_BYTES,
  FINAL_ASSETS_PER_ITEM,
  fileTooLargeMessage,
  tooManyFilesMessage,
  tooMuchAtOnceMessage
} from '../../lib/uploadLimits.js';

const router = express.Router();
router.use('/plans/:planId/criteria', createClientCriteriaRouter());
router.use('/external-plans', createExternalPlansRouter());
const upload = multer({
  storage: uploadMemoryStorage(),
  limits: { fileSize: FINAL_ASSET_MAX_BYTES, files: 1 }
});
const carouselUpload = multer({
  storage: uploadMemoryStorage(),
  limits: { fileSize: FINAL_ASSET_MAX_BYTES, files: FINAL_ASSET_MAX_FILES }
});
const deliveryUpload = multer({
  storage: boundedUploadMemoryStorage({ maxTotalBytes: FINAL_ASSET_MAX_TOTAL_BYTES, tooLargeMessage: 'El conjunto supera 200 MB. Usa la subida directa.' }),
  limits: { fileSize: FINAL_ASSET_MAX_BYTES, files: FINAL_ASSETS_PER_ITEM }
});

/**
 * Un archivo demasiado grande no puede contestar con un código: el aviso dice el peso y el límite
 * (Rodny, 24 de septiembre de 2026). Además comprueba el peso total, que multer no sabe sumar.
 */
const receiveFinalAssets = (middleware) => (req, res, next) => middleware(req, res, (error) => {
  if (error?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: fileTooLargeMessage(null) });
  }
  if (error?.code === 'LIMIT_FILE_COUNT' || error?.code === 'LIMIT_UNEXPECTED_FILE') {
    return res.status(413).json({ error: tooManyFilesMessage() });
  }
  if (error) return next(error);

  const files = req.files || (req.file ? [req.file] : []);
  const total = files.reduce((sum, file) => sum + Number(file?.size || file?.buffer?.length || 0), 0);
  if (total > FINAL_ASSET_MAX_TOTAL_BYTES) {
    return res.status(413).json({ error: tooMuchAtOnceMessage(total) });
  }
  return next();
});

/**
 * ContentPlan Endpoints
 */
router.get('/plans', async (req, res) => {
  try {
    const { clientId } = req.query;
    console.log(`[API] Fetching content plans for clientId: ${clientId || 'ALL'}`);
    const plans = await getContentPlans(clientId);
    return res.json(plans);
  } catch (error) {
    const isPrismaError = error.code && (error.code.startsWith('P') || error.message?.includes('Prisma'));
    console.error('[API] Error fetching content plans:', {
      message: error.message,
      code: error.code,
      meta: error.meta,
      stack: error.stack
    });
    return res.status(500).json({
      error: isPrismaError ? 'Database Error' : 'Failed to fetch content plans',
      details: error.message,
      code: error.code
    });
  }
});

router.get('/plans/:id', async (req, res) => {
  try {
    const plan = await getContentPlanById(req.params.id);
    if (!plan) return res.status(404).json({ error: 'Content plan not found' });
    return res.json(plan);
  } catch (error) {
    console.error('[API] Error fetching content plan:', error);
    return res.status(500).json({ error: 'Failed to fetch content plan', details: error.message });
  }
});

router.get('/plans/:id/bria-review', async (req, res) => {
  try {
    const result = await getContentPlanReview(req.params.id);
    if (!result) return res.status(404).json({ error: 'La parrilla no existe o ya no está disponible.' });
    return res.json(result);
  } catch (error) {
    console.error('[API] Failed to read Bria content-plan review:', error.response?.data || error.message || error);
    return res.status(500).json({ error: 'No fue posible cargar la revisión compartida de Bria.' });
  }
});

// The review ran but could not be completed. That is an outcome the team can
// read, not an internal error: 5xx bodies are reduced to a code in production.
const REVIEW_OUTCOME_CODES = new Set(['BRIA_REVIEW_INCOMPLETE_BATCH', 'BRIA_REVIEW_CONTEXT_TOO_LARGE', 'BRIA_REVIEW_TIMEOUT']);
const reviewOutcomeMessage = error => error.code === 'BRIA_REVIEW_CONTEXT_TOO_LARGE'
  ? error.message
  : 'Bria no pudo completar la revisión en este intento. El motivo quedó registrado. Puedes solicitar otra revisión.';

router.post('/plans/:id/bria-review', async (req, res) => {
  try {
    const outcome = await runContentPlanReviewJob({
      planId: req.params.id,
      trigger: 'MANUAL',
      reviewOptions: { requestedById: req.user.userId, force: true }
    });
    if (outcome.status === 'FAILED') throw outcome.error;
    if (outcome.status !== 'COMPLETED') {
      return res.status(202).json(await getContentPlanReview(req.params.id));
    }
    return res.json(outcome.result);
  } catch (error) {
    console.error('[API] Bria content-plan review failed:', error.response?.data || error.message || error);
    if (error.code === 'CONTENT_PLAN_NOT_FOUND') {
      return res.status(404).json({ error: error.message, code: error.code });
    }
    if (REVIEW_OUTCOME_CODES.has(error.code)) {
      return res.status(422).json({ error: reviewOutcomeMessage(error), code: error.code });
    }
    const upstreamUnavailable = error.code === 'OPENAI_NOT_CONFIGURED' || Number(error.status) >= 400;
    return res.status(upstreamUnavailable ? 502 : 500).json({
      error: upstreamUnavailable ? 'BRIA_UPSTREAM_UNAVAILABLE' : 'BRIA_CONTENT_PLAN_REVIEW_FAILED',
      code: error.code || 'BRIA_CONTENT_PLAN_REVIEW_FAILED'
    });
  }
});

router.patch('/plans/:id/bria-review/findings/:findingId', async (req, res) => {
  try {
    const { action, reason } = req.body || {};
    if (!['MARK_CORRECTED', 'DISMISS', 'UNDO_CORRECTION'].includes(action)) {
      return res.status(400).json({ error: 'Acción de hallazgo no válida.' });
    }
    const finding = await updateContentPlanReviewFinding({
      planId: req.params.id,
      findingId: req.params.findingId,
      action,
      reason,
      actorUserId: req.user.userId
    });
    if (!finding) return res.status(404).json({ error: 'El hallazgo ya no está disponible.' });
    return res.json({ finding });
  } catch (error) {
    console.error('[API] Failed to update Bria finding:', error.response?.data || error.message || error);
    return res.status(400).json({ error: error.message || 'No fue posible actualizar el hallazgo.' });
  }
});

// «Corregir con Bria»: propone el texto corregido del campo que falla. No cambia nada: aplicar es editar la pieza.
router.post('/plans/:id/bria-review/findings/:findingId/fix', async (req, res) => {
  try {
    return res.json(await proposeFindingFix({ planId: req.params.id, findingId: req.params.findingId }));
  } catch (error) {
    console.error('[API] Bria finding fix failed:', error.response?.data || error.message || error);
    const status = [404, 409, 422].includes(error.status) ? error.status : Number(error.status) >= 400 && Number(error.status) < 500 ? 409 : 502;
    return res.status(status).json({
      error: status === 502 ? 'Bria no pudo proponer la corrección en este momento. Inténtalo de nuevo.' : error.message,
      code: error.code || 'BRIA_FIX_FAILED'
    });
  }
});

router.get('/plans/:clientSlug/:month-:year', async (req, res) => {
  try {
    const { clientSlug, month, year } = req.params;
    const plan = await getContentPlanBySlugAndPeriod(clientSlug, month, year);
    if (!plan) return res.status(404).json({ error: 'Content plan not found' });
    return res.json(plan);
  } catch (error) {
    console.error('[API] Error fetching content plan by slug:', error);
    return res.status(500).json({ error: 'Failed to fetch content plan', details: error.message });
  }
});

router.post('/plans', async (req, res) => {
  try {
    const plan = await createContentPlan(req.body, { reuseExisting: false });
    return res.status(201).json(plan);
  } catch (error) {
    if (error?.status === 409 || error?.status === 400) return res.status(error.status).json({ error: error.message, code: error.code });
    console.error('[API] Error creating content plan:', error);
    return res.status(500).json({ error: 'Failed to create content plan', details: error.message });
  }
});

router.patch('/plans/:id', async (req, res) => {
  try {
    const plan = await updateContentPlan(req.params.id, req.body);
    return res.json(plan);
  } catch (error) {
    if (error?.status === 409) return res.status(409).json({ error: error.message, code: error.code });
    console.error('[API] Error updating content plan:', error);
    return res.status(500).json({ error: 'Failed to update content plan', details: error.message });
  }
});

router.post('/plans/:id/share-token', async (req, res) => {
  try {
    // Sin `rotate` esto devuelve el enlace que ya existe: pedirlo no puede romper el del cliente.
    const plan = await generateShareToken(req.params.id, { rotate: req.body?.rotate === true });
    return res.json({ shareToken: plan.shareToken });
  } catch (error) {
    console.error('[API] Error generating share token:', error);
    return res.status(500).json({ error: 'Failed to generate share token' });
  }
});

// «Pedir nueva revisión»: la pieza sigue aprobada en nuestro lado, pero el cliente vuelve a tener la
// palabra porque lo que aprobó ya no es lo que hay (Rodny, 5 de octubre de 2026).
// Lleva a su parrilla las piezas cuya fecha es de otra, según el día de corte del contrato (20 de noviembre de 2026).
router.post('/plans/:id/realign', async (req, res) => {
  try { return res.json(await realignContentPlan(req.params.id, { actorId: req.user?.userId || req.user?.id,
    onlyIds: Array.isArray(req.body?.itemIds) ? req.body.itemIds.map(String).slice(0, 500) : null })); }
  catch (error) { return res.status(error.status || 500).json({ error: error.status ? error.message : 'No se pudieron mover las piezas.' }); }
});

router.post('/plans/:id/request-revision', async (req, res) => {
  try {
    const result = await requestContentPlanRevision(req.params.id);
    return res.json(result);
  } catch (error) {
    console.error('[API] Error requesting plan revision:', error);
    return res.status(error.status || 500).json({ error: error.message || 'No se pudo pedir la revisión' });
  }
});

router.post('/items/:id/request-revision', async (req, res) => {
  try {
    const item = await requestContentItemRevision(req.params.id);
    return res.json(item);
  } catch (error) {
    console.error('[API] Error requesting item revision:', error);
    return res.status(error.status || 500).json({ error: error.message || 'No se pudo pedir la revisión' });
  }
});

router.delete('/plans/:id', async (req, res) => {
  try {
    // RBAC: Only ADMIN can delete content plans
    if (req.user?.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: Only administrators can delete content plans' });
    }

    await deleteContentPlan(req.params.id, { actorId: req.user?.userId || req.user?.id });
    return res.json({ success: true });
  } catch (error) {
    console.error('[API] Error deleting content plan:', error);
    return res.status(error.status || error.statusCode || 500).json({ error: error.status || error.statusCode ? error.message : 'Failed to delete content plan', details: error.message });
  }
});

/**
 * ContentItem Endpoints
 */
router.get('/items', async (req, res) => {
  try {
    const { planId } = req.query;
    if (!planId) return res.status(400).json({ error: 'planId is required' });
    const items = await getContentItemsByPlan(planId);
    return res.json(items);
  } catch (error) {
    console.error('[API] Error fetching content items:', error);
    return res.status(500).json({ error: 'Failed to fetch content items', details: error.message });
  }
});

router.post('/items', async (req, res) => {
  try {
    const item = await createContentItem(req.body, { actorId: req.user?.userId || req.user?.id });
    return res.status(201).json(item);
  } catch (error) {
    console.error('[API] Error creating content item:', error);
    return res.status(error.status || error.statusCode || 500).json({ error: error.status ? error.message : 'Failed to create content item', details: error.message });
  }
});

// Antes de guardar una fecha: ¿la pieza cambiaría de parrilla o se saldría del contrato? No cambia nada.
router.get('/items/period-preview', async (req, res) => {
  try { return res.json(await previewPeriodMove({ planId: String(req.query.planId || ''), date: String(req.query.date || '') })); }
  catch (error) { return res.status(error.status || 500).json({ error: error.status ? error.message : 'No se pudo revisar la fecha.' }); }
});

router.get('/items/:id/location', async (req, res) => {
  try { return res.json(await getContentItemLocation(req.params.id)); }
  catch (error) { return res.status(error.status || 500).json({ error: error.message }); }
});

router.patch('/items/:id', async (req, res) => {
  try {
    const item = await updateContentItem(req.params.id, req.body, { actorId: req.user?.userId || req.user?.id });
    return res.json(item);
  } catch (error) {
    console.error('[API] Error updating content item:', error);
    if (Number(error.status) >= 400 && Number(error.status) < 500) return res.status(error.status).json({ error: error.message });
    return res.status(500).json({ error: 'Failed to update content item', details: error.message });
  }
});

// Historial de textos de la pieza: cómo estaba el objetivo, el guion o el texto de publicación antes de cada cambio.
router.get('/items/:id/text-versions', async (req, res) => {
  try {
    return res.json(await listTextVersions(req.params.id));
  } catch (error) {
    if (error.status === 404) return res.status(404).json({ error: error.message });
    console.error('[API] Error listing text versions:', error);
    return res.status(500).json({ error: 'No fue posible leer el historial de la pieza.' });
  }
});

// La portada de un video (Rodny, 15 de octubre de 2026). Una por pieza, aparte de la rejilla de
// archivos finales, y solo tiene sentido en un reel: lo único a lo que Meta le admite portada.
router.post('/items/:id/cover', receivesFiles(receiveFinalAssets(upload.single('file')), { field: 'file' }), async (req, res) => {
  try {
    return res.json(await setContentItemCover(req.params.id, req.file));
  } catch (error) {
    console.error('[API] Error uploading the cover:', error.response?.data || error);
    const status = Number(error.status);
    if (status >= 400 && status < 500) return res.status(status).json({ error: error.message });
    return res.status(500).json({ error: 'No se pudo guardar la portada.', details: error.message });
  }
});

router.get('/items/:id/cover', async (req, res) => {
  try {
    const cover = await getContentItemCover(req.params.id);
    if (!cover) return res.status(404).json({ error: 'Esta pieza no tiene portada.' });
    res.setHeader('Content-Type', cover.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(cover.name || 'portada')}"`);
    res.setHeader('Cache-Control', 'private, max-age=300');
    return res.send(cover.buffer);
  } catch (error) {
    console.error('[API] Error streaming the cover:', error.response?.data || error);
    return res.status(500).json({ error: 'No se pudo cargar la portada.', details: error.message });
  }
});

router.delete('/items/:id/cover', async (req, res) => {
  try {
    await removeContentItemCover(req.params.id);
    return res.json({ cover: null });
  } catch (error) {
    console.error('[API] Error deleting the cover:', error.response?.data || error);
    const status = Number(error.status);
    if (status >= 400 && status < 500) return res.status(status).json({ error: error.message });
    return res.status(500).json({ error: 'No se pudo quitar la portada.', details: error.message });
  }
});

const deliveryError = (res, error) => {
  const configurationError = String(error.code || '').startsWith('PLATFORM_STORAGE_');
  const status = Number(error.status) >= 400 && Number(error.status) < 500 ? Number(error.status) : configurationError && error.status === 503 ? 503 : 500;
  if (status === 500) {
    console.error('[Content delivery]', error.code || error.name || 'UNKNOWN');
    if (process.env.NODE_ENV === 'test') console.error(error.stack);
  }
  return res.status(status).json({ error: status === 500 ? 'No fue posible guardar la entrega. La anterior se conserva.' : error.message });
};

router.get('/items/:id/delivery', async (req, res) => {
  try { return res.json(await getContentDelivery(req.params.id)); }
  catch (error) { return deliveryError(res, error); }
});

router.post('/items/:id/delivery/replace', receivesFiles(receiveFinalAssets(deliveryUpload.array('files', FINAL_ASSETS_PER_ITEM)), { field: 'files', max: FINAL_ASSETS_PER_ITEM }), async (req, res) => {
  try {
    return res.status(201).json(await replaceContentDelivery(req.params.id, req.files, { actor: req.user, expectedRevision: req.body?.expectedRevision, requestId: req.body?.requestId }));
  } catch (error) { return deliveryError(res, error); }
});

router.post('/items/:id/delivery/direct-upload', async (req, res) => {
  try {
    return res.json(await prepareContentDelivery(req.params.id, req.body?.files, { actor: req.user, expectedRevision: req.body?.expectedRevision, requestId: req.body?.requestId }));
  } catch (error) { return deliveryError(res, error); }
});

router.post('/items/:id/delivery/confirm', async (req, res) => {
  try {
    return res.status(201).json(await confirmContentDelivery(req.params.id, { actor: req.user, uploadId: req.body?.uploadId, expectedRevision: req.body?.expectedRevision }));
  } catch (error) { return deliveryError(res, error); }
});

// Papelera: un archivo retirado vuelve a la pieza mientras no hayan pasado sus 30 días.
router.post('/items/:id/delivery/restore', async (req, res) => {
  try {
    return res.status(201).json(await restoreContentDeliveryFile(req.params.id, { actor: req.user, expectedRevision: req.body?.expectedRevision, assetId: req.body?.assetId }));
  } catch (error) { return deliveryError(res, error); }
});

router.post('/items/:id/final-assets', receivesFiles(receiveFinalAssets(carouselUpload.array('files', FINAL_ASSET_MAX_FILES)), { field: 'files', max: FINAL_ASSET_MAX_FILES }), async (req, res) => {
  try {
    const assets = await uploadContentItemFinalAssets(req.params.id, req.files, { actor: req.user, expectedRevision: req.body?.expectedRevision });
    return res.status(201).json(assets);
  } catch (error) {
    console.error('[API] Error uploading final carousel assets:', error.response?.data || error);
    // Un archivo rechazado por su contenido es un 400 con su motivo: en producción un 5xx pierde el mensaje.
    return deliveryError(res, error);
  }
});

/**
 * Un video pesado se entrega como enlace de Drive en vez de subirlo (Rodny, 24 de septiembre de 2026).
 */
router.post('/items/:id/final-assets/drive', async (req, res) => {
  try {
    const assets = await addContentItemDriveAsset(req.params.id, req.body || {}, { actor: req.user, expectedRevision: req.body?.expectedRevision });
    return res.status(201).json(assets);
  } catch (error) {
    console.error('[API] Error adding a Drive final asset:', error.response?.data || error.message);
    return res.status(error.status || 400).json({ error: error.message });
  }
});

/**
 * Subida directa: el navegador pide permisos firmados, sube al almacenamiento y después confirma.
 * Son dos pasos a propósito — hasta que no se confirma, en la parrilla no aparece nada a medias.
 */
router.post('/items/:id/final-assets/direct-upload', async (req, res) => {
  try {
    const tickets = await createFinalAssetUploadTickets(req.params.id, req.body?.files);
    return res.json(tickets);
  } catch (error) {
    console.error('[API] Error signing a direct upload:', error.response?.data || error.message);
    return res.status(error.status || 400).json({ error: error.message });
  }
});

router.post('/items/:id/final-assets/confirm', async (req, res) => {
  try {
    const assets = await confirmContentItemFinalAssets(req.params.id, req.body?.uploads, { actor: req.user, expectedRevision: req.body?.expectedRevision });
    return res.status(201).json(assets);
  } catch (error) {
    console.error('[API] Error confirming a direct upload:', error.response?.data || error.message);
    return res.status(error.status || 400).json({ error: error.message });
  }
});

/**
 * El orden de los archivos es el orden del carrusel que sale en redes (Rodny, 1 de octubre de 2026).
 * El cuerpo trae la lista completa de identificadores en el orden nuevo.
 */
router.put('/items/:id/final-assets/order', async (req, res) => {
  try {
    return res.json(await reorderContentItemFinalAssets(req.params.id, req.body?.order, { actor: req.user, expectedRevision: req.body?.expectedRevision }));
  } catch (error) {
    console.error('[API] Error reordering final assets:', error.response?.data || error.message);
    const status = Number(error.status) >= 400 && Number(error.status) < 500 ? error.status : 500;
    return res.status(status).json({ error: status === 500 ? 'No se pudo guardar el orden. Inténtalo de nuevo.' : error.message });
  }
});

// Pase de reproducción: lo pide la pantalla con su sesión y lo pone en la dirección del `<video>`.
router.post('/media-ticket', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({ ticket: signMediaTicket(req.user, getJwtSecret()), expiresIn: MEDIA_TICKET_SECONDS });
});

router.get('/items/:id/final-assets/:assetId', async (req, res) => {
  try {
    const asset = await getContentItemFinalAssetById(req.params.id, req.params.assetId);
    if (!asset) return res.status(404).json({ error: 'Final asset not found' });
    // Un enlace de Drive no tiene bytes nuestros que servir: se abre en Drive, no por aquí.
    if (isDriveAsset(asset)) return res.status(409).json({ error: 'Esa pieza final es un enlace de Drive.' });
    return await sendStoredObject(req, res, { storage: getPlatformStorage(asset.storageArea), key: asset.storageKey, mimeType: asset.mimeType, name: asset.name || 'pieza-final' });
  } catch (error) {
    console.error('[API] Error streaming final carousel asset:', error.response?.data || error);
    if (res.headersSent) return res.destroy();
    return res.status(500).json({ error: 'Failed to load final asset', details: error.message });
  }
});

router.delete('/items/:id/final-assets/:assetId', async (req, res) => {
  try {
    return res.json(await deleteContentItemFinalAssetById(req.params.id, req.params.assetId, { actor: req.user, expectedRevision: req.body?.expectedRevision }));
  } catch (error) {
    console.error('[API] Error deleting final carousel asset:', error.response?.data || error);
    return deliveryError(res, error);
  }
});

router.delete('/items/:id', async (req, res) => {
  try {
    await deleteContentItem(req.params.id, { actorId: req.user?.userId || req.user?.id });
    return res.json({ success: true });
  } catch (error) {
    console.error('[API] Error deleting content item:', error);
    return res.status(error.status || error.statusCode || 500).json({ error: error.status || error.statusCode ? error.message : 'Failed to delete content item', details: error.message });
  }
});

/**
 * Kanban Integration
 */
router.post('/items/:id/send-to-kanban', async (req, res) => {
  try {
    const creatorId = req.user.userId;
    const executionData = req.body;
    const item = await sendItemToKanban(req.params.id, creatorId, executionData);
    return res.json(item);
  } catch (error) {
    console.error('[API] Error sending item to kanban:', error);
    return res.status(500).json({ error: error.message || 'Failed to send item to kanban', details: error.message });
  }
});

export default router;
