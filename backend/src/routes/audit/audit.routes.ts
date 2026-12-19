import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery } from '#app/middleware/validate.middleware.js';
import type { AuditController } from '#app/controllers/audit/audit.controller.js';
import { AuditFilterDto } from '#app/dto/audit/audit.dto.js';

/** Mounted at `/organizations/:organizationId/audit`. */
export function auditRoutes(controller: AuditController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/',
    rateLimit('audit.list'),
    authenticate,
    requirePermissions('audit:read'),
    uuidParams('organizationId'),
    validateQuery(AuditFilterDto),
    controller.list,
  );
  router.get('/facets', rateLimit('audit.facets'), authenticate, requirePermissions('audit:read'), uuidParams('organizationId'), controller.facets);
  router.get(
    '/export',
    rateLimit('audit.export'),
    authenticate,
    requirePermissions('audit:export'),
    uuidParams('organizationId'),
    validateQuery(AuditFilterDto),
    controller.export,
  );
  router.get(
    '/:auditId',
    rateLimit('audit.get'),
    authenticate,
    requirePermissions('audit:read'),
    uuidParams('organizationId', 'auditId'),
    controller.get,
  );
  return router;
}
