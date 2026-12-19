import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { requireUser, validateBody, uuidParams } from '#app/middleware/validate.middleware.js';
import type { OrganizationsController } from '#app/controllers/organizations/organizations.controller.js';
import { CreateOrganizationDto } from '#app/dto/organizations/organization.dto.js';

/** Mounted at `/organizations`. */
export function organizationsRoutes(controller: OrganizationsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.post('/', rateLimit('organizations.create'), authenticate, requireUser, validateBody(CreateOrganizationDto), controller.create);
  router.get('/', rateLimit('organizations.list'), authenticate, requireUser, controller.list);
  router.get(
    '/:organizationId',
    rateLimit('organizations.get'),
    authenticate,
    requirePermissions('org:read'),
    uuidParams('organizationId'),
    controller.get,
  );
  return router;
}
