import prisma from '../lib/prisma.js';
import { reviewContentPlanWithBria, createContentPlanReviewRepository } from './briaContentPlanReviewService.js';
import {
  claimContentPlanReview, failContentPlanReview, archiveStaleContentPlanReviews,
  BRIA_REVIEW_LEASE_MS, BRIA_CONTENT_PLAN_REVIEW_DEBOUNCE_MS
} from './briaContentPlanReviewState.js';

export const BRIA_CONTENT_PLAN_REVIEW_INTERVAL_MS = 60 * 1000;
export const BRIA_CONTENT_PLAN_REVIEW_START_DELAY_MS = 15 * 1000;
export { BRIA_CONTENT_PLAN_REVIEW_DEBOUNCE_MS };
export const BRIA_REVIEW_JOB_TIMEOUT_MS = 4 * 60 * 1000;
// Revisión automática (Rodny, 5 de diciembre de 2026: «me gustaría que las revisiones fueran automáticas»; una community
// publicó una pieza con un hallazgo crítico que nadie le había pedido a Bria revisar de nuevo). Bria revisa sola cuando
// la parrilla lleva un rato quieta, no en cada tecla: una parrilla en edición se cambia decenas de veces por hora y cada
// revisión cuesta. Lo que quedó pendiente hace más de una semana no se rescata solo: se revisa al tocarla o a mano.
export const BRIA_REVIEW_AUTO_QUIET_MS = 10 * 60 * 1000;
export const BRIA_REVIEW_AUTO_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const automaticReviewSettings = (env = process.env) => {
  const minutes = Number(env.BRIA_REVIEW_AUTO_QUIET_MIN);
  return {
    enabled: String(env.BRIA_REVIEW_AUTO || '').trim().toLowerCase() !== 'off',
    quietMs: Number.isFinite(minutes) && minutes >= 1 ? minutes * 60 * 1000 : BRIA_REVIEW_AUTO_QUIET_MS
  };
};

export const runContentPlanReviewJob = async ({
  planId, trigger = 'MANUAL', db = prisma, now = () => new Date(),
  review = reviewContentPlanWithBria, reviewOptions = {},
  timeoutMs = BRIA_REVIEW_JOB_TIMEOUT_MS, logger = console
}) => {
  const execution = await claimContentPlanReview(planId, { db, now: now(), trigger });
  if (!execution) return { planId, status: 'SKIPPED' };
  const controller = new AbortController();
  let timer;
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = Object.assign(new Error('La revisión superó su tiempo máximo.'), { code: 'BRIA_REVIEW_TIMEOUT', status: 504 });
        controller.abort(error);
        reject(error);
      }, Math.min(timeoutMs, BRIA_REVIEW_JOB_TIMEOUT_MS));
    });
    const result = await Promise.race([review({
      ...reviewOptions, planId, trigger, execution, now,
      repository: createContentPlanReviewRepository(db), signal: controller.signal
    }), deadline]);
    return { planId, status: 'COMPLETED', result, cached: Boolean(result.meta?.cached) };
  } catch (error) {
    if (error.code !== 'BRIA_REVIEW_SUPERSEDED') {
      logger.error('[BriaContentReview] Review failed:', error.response?.data || error.message || error);
    }
    await failContentPlanReview(execution, error, { db, now: now(), retryAutomatically: trigger === 'AUTOMATIC' });
    return { planId, status: error.code === 'BRIA_REVIEW_SUPERSEDED' ? 'SUPERSEDED' : 'FAILED', error };
  } finally {
    clearTimeout(timer);
  }
};

export const reconcilePendingContentPlanReviews = async ({
  db = prisma,
  review = reviewContentPlanWithBria,
  now = () => new Date(),
  limit = 2,
  reviewOptions = {},
  logger = console,
  archiveStale = archiveStaleContentPlanReviews,
  quietMs = BRIA_CONTENT_PLAN_REVIEW_DEBOUNCE_MS,
  maxAgeMs = null
} = {}) => {
  // Cheap and idempotent: keeps finalized plans honest before serving queued work.
  try {
    await archiveStale({ db, now: now() });
  } catch (error) {
    logger.error('[BriaContentReview] No se pudieron archivar los hallazgos de parrillas finalizadas:', error.response?.data || error.message || error);
  }
  const cutoff = new Date(now().getTime() - quietMs);
  const oldest = maxAgeMs ? new Date(now().getTime() - maxAgeMs) : null;
  const plans = await db.contentPlan.findMany({
    where: {
      deletedAt: null,
      // Un cliente archivado no gasta revisiones de Bria (10 de noviembre de 2026).
      client: { is: { isArchived: false } },
      AND: [{ OR: [
        { status: { in: ['PLANIFICACION', 'EN_APROBACION', 'ACTIVO'] } },
        { briaReviewFindings: { some: { status: 'VERIFYING' } } }
      ] }],
      OR: [
        { briaReviewState: 'PENDING', briaReviewRequestedAt: { lte: cutoff, ...(oldest ? { gte: oldest } : {}) },
          OR: [{ briaReviewNextAttemptAt: null }, { briaReviewNextAttemptAt: { lte: now() } }] },
        { briaReviewState: 'RUNNING', OR: [
          { briaReviewStartedAt: null },
          { briaReviewStartedAt: { lte: new Date(now().getTime() - BRIA_REVIEW_LEASE_MS) } }
        ] }
      ]
    },
    select: { id: true, briaReviewRequestedAt: true },
    orderBy: { briaReviewRequestedAt: 'asc' },
    take: limit
  });
  const outcomes = [];
  for (const plan of plans) {
    outcomes.push(await runContentPlanReviewJob({ planId: plan.id, trigger: 'AUTOMATIC', db, review, reviewOptions, now, logger }));
  }
  return outcomes;
};

export function initBriaContentPlanReviewScheduler({
  db = prisma,
  settings = automaticReviewSettings(),
  reconcile = settings.enabled
    ? () => reconcilePendingContentPlanReviews({ db, limit: 1, quietMs: settings.quietMs, maxAgeMs: BRIA_REVIEW_AUTO_MAX_AGE_MS })
    : () => archiveStaleContentPlanReviews({ db }),
  setTimeoutFn = setTimeout,
  setIntervalFn = setInterval,
  logger = console
} = {}) {
  let running = false;
  const run = async () => {
    if (running) return { skipped: true };
    running = true;
    try {
      return await reconcile();
    } catch (error) {
      logger.error('[BriaContentReview] Falló el ciclo de revisiones:', error.response?.data || error.message || error);
      return { error: error.message };
    } finally {
      running = false;
    }
  };
  const startupTimer = setTimeoutFn(run, BRIA_CONTENT_PLAN_REVIEW_START_DELAY_MS);
  startupTimer.unref?.();
  const intervalTimer = setIntervalFn(run, BRIA_CONTENT_PLAN_REVIEW_INTERVAL_MS);
  intervalTimer.unref?.();
  logger.info(settings.enabled
    ? `[BriaContentReview] Revisión automática activa: Bria revisa una parrilla cuando lleva ${Math.round(settings.quietMs / 60000)} minutos sin cambios.`
    : '[BriaContentReview] Revisión automática apagada (BRIA_REVIEW_AUTO=off). Las revisiones se solicitan manualmente.');
  return { startupTimer, intervalTimer, run };
}
