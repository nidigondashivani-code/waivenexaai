import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams } from '#app/middleware/validate.middleware.js';
import type { VoiceMetricsController } from '#app/controllers/voice/voice-metrics.controller.js';

/** Mounted at `/organizations/:organizationId/voice/analytics`. */
export function voiceMetricsRoutes(controller: VoiceMetricsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/', rateLimit('voiceMetrics.report'), authenticate, requirePermissions('voice:read'), uuidParams('organizationId'), controller.report);
  router.get('/export', rateLimit('voiceMetrics.csv'), authenticate, requirePermissions('voice:read'), uuidParams('organizationId'), controller.csv);
  return router;
}
