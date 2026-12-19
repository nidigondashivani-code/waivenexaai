import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateBody, validateQuery } from '#app/middleware/validate.middleware.js';
import type { PermissionsController } from '#app/controllers/permissions/permissions.controller.js';
import { CreatePermissionDto, RemoveOverrideQueryDto, SetOverrideDto, UpdateMatrixDto, UpdatePermissionDto } from '#app/dto/permissions/permission.dto.js';

/** Mounted at `/organizations/:organizationId/permissions`. */
export function permissionsRoutes(controller: PermissionsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/', rateLimit('permissions.catalog'), authenticate, requirePermissions('role:read'), uuidParams('organizationId'), controller.catalog);
  router.get(
    '/matrix',
    rateLimit('permissions.matrix'),
    authenticate,
    requirePermissions('role:read'),
    uuidParams('organizationId'),
    controller.matrix,
  );
  router.put(
    '/matrix',
    rateLimit('permissions.updateMatrix'),
    authenticate,
    requirePermissions('role:update'),
    uuidParams('organizationId'),
    validateBody(UpdateMatrixDto),
    controller.updateMatrix,
  );
  router.get(
    '/custom',
    rateLimit('permissions.listCustom'),
    authenticate,
    requirePermissions('role:read'),
    uuidParams('organizationId'),
    controller.listCustom,
  );
  router.post(
    '/custom',
    rateLimit('permissions.create'),
    authenticate,
    requirePermissions('role:create'),
    uuidParams('organizationId'),
    validateBody(CreatePermissionDto),
    controller.create,
  );
  router.patch(
    '/custom/:permissionId',
    rateLimit('permissions.update'),
    authenticate,
    requirePermissions('role:update'),
    uuidParams('organizationId', 'permissionId'),
    validateBody(UpdatePermissionDto),
    controller.update,
  );
  router.delete(
    '/custom/:permissionId',
    rateLimit('permissions.remove'),
    authenticate,
    requirePermissions('role:delete'),
    uuidParams('organizationId', 'permissionId'),
    controller.remove,
  );
  router.get(
    '/users/:userId',
    rateLimit('permissions.effective'),
    authenticate,
    requirePermissions('role:read', 'member:read'),
    uuidParams('organizationId', 'userId'),
    controller.effective,
  );
  router.put(
    '/users/:userId/overrides',
    rateLimit('permissions.setOverride'),
    authenticate,
    requirePermissions('member:update-role'),
    uuidParams('organizationId', 'userId'),
    validateBody(SetOverrideDto),
    controller.setOverride,
  );
  router.delete(
    '/users/:userId/overrides',
    rateLimit('permissions.removeOverride'),
    authenticate,
    requirePermissions('member:update-role'),
    uuidParams('organizationId', 'userId'),
    validateQuery(RemoveOverrideQueryDto),
    controller.removeOverride,
  );
  return router;
}
