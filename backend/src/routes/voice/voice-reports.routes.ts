import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery } from '#app/middleware/validate.middleware.js';
import type { VoiceReportsController } from '#app/controllers/voice/voice-reports.controller.js';
import { CallQueryDto } from '#app/dto/voice/call-query.dto.js';

/** Mounted at `/organizations/:organizationId/voice`. */
export function voiceReportsRoutes(controller: VoiceReportsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/dashboard',
    rateLimit('voiceReports.overview'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    controller.overview,
  );
  router.get(
    '/calls',
    rateLimit('voiceReports.history'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    validateQuery(CallQueryDto),
    controller.history,
  );
  router.get(
    '/calls/live',
    rateLimit('voiceReports.live'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId'),
    controller.live,
  );
  router.post(
    '/calls/outbound',
    rateLimit('voiceReports.outbound'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId'),
    controller.outbound,
  );
  router.post(
    '/calls/bulk-outbound',
    rateLimit('voiceReports.outbound'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId'),
    controller.bulkOutbound,
  );
  router.post(
    '/calls/simulate-inbound',
    rateLimit('voiceReports.inbound'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId'),
    controller.inbound,
  );
  router.post(
    '/calls/:id/transfer',
    rateLimit('voiceReports.transfer'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    controller.transfer,
  );
  router.post(
    '/calls/:id/end',
    rateLimit('voiceReports.end'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    controller.end,
  );
  router.post(
    '/calls/:id/retry',
    rateLimit('voiceReports.retry'),
    authenticate,
    requirePermissions('voice:create'),
    uuidParams('organizationId', 'id'),
    controller.retry,
  );
  router.get(
    '/calls/:callId',
    rateLimit('voiceReports.detail'),
    authenticate,
    requirePermissions('voice:read'),
    uuidParams('organizationId', 'callId'),
    controller.detail,
  );
  return router;
}
