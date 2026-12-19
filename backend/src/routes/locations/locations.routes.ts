import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, validateBody } from '#app/middleware/validate.middleware.js';
import type { LocationsController } from '#app/controllers/locations/locations.controller.js';
import { CreateLocationDto, ListLocationsQueryDto, UpdateLocationDto } from '#app/dto/locations/location.dto.js';

/** Mounted at `/organizations/:organizationId/locations`. */
export function locationsRoutes(controller: LocationsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/',
    rateLimit('locations.list'),
    authenticate,
    requirePermissions('org:read'),
    uuidParams('organizationId'),
    validateQuery(ListLocationsQueryDto),
    controller.list,
  );
  router.post(
    '/',
    rateLimit('locations.create'),
    authenticate,
    requirePermissions('org:update'),
    uuidParams('organizationId'),
    validateBody(CreateLocationDto),
    controller.create,
  );
  router.get(
    '/:locationId',
    rateLimit('locations.get'),
    authenticate,
    requirePermissions('org:read'),
    uuidParams('organizationId', 'locationId'),
    controller.get,
  );
  router.patch(
    '/:locationId',
    rateLimit('locations.update'),
    authenticate,
    requirePermissions('org:update'),
    uuidParams('organizationId', 'locationId'),
    validateBody(UpdateLocationDto),
    controller.update,
  );
  router.delete(
    '/:locationId',
    rateLimit('locations.remove'),
    authenticate,
    requirePermissions('org:update'),
    uuidParams('organizationId', 'locationId'),
    controller.remove,
  );
  return router;
}
