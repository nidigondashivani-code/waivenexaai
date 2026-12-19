import { Router } from 'express';
import type { OrganizationsApiController } from '#app/controllers/api/organizations-api.controller.js';
import { UpdateOrganizationDto } from '#app/dto/organization-management/org-management.dto.js';
import { CreateOrganizationDto } from '#app/dto/organizations/organization.dto.js';
import type { RouteGuards } from '#app/middleware/index.js';
import { requireUser, uuidParams, validateBody } from '#app/middleware/validate.middleware.js';

/** Mounted at `/api/organizations`. */
export function organizationsApiRoutes(controller: OrganizationsApiController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router();
  router.post('/', rateLimit('organizations.create'), authenticate, requireUser, validateBody(CreateOrganizationDto), controller.create);
  router.get('/:organizationId', rateLimit('organizations.get'), authenticate, requirePermissions('org:read'), uuidParams('organizationId'), controller.get);
  router.put(
    '/:organizationId',
    rateLimit('organizationManagement.update'),
    authenticate,
    requirePermissions('org:update'),
    uuidParams('organizationId'),
    validateBody(UpdateOrganizationDto),
    controller.update,
  );
  return router;
}
