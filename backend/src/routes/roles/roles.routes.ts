import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateBody, validateQuery } from '#app/middleware/validate.middleware.js';
import type { RolesController } from '#app/controllers/roles/roles.controller.js';
import { AssignRoleDto, CreateRoleDto, DuplicateRoleDto, RoleMembersQueryDto, UpdateRoleDto } from '#app/dto/roles/role.dto.js';

/** Mounted at `/organizations/:organizationId/roles`. */
export function rolesRoutes(controller: RolesController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/', rateLimit('roles.list'), authenticate, requirePermissions('role:read'), uuidParams('organizationId'), controller.list);
  router.post(
    '/',
    rateLimit('roles.create'),
    authenticate,
    requirePermissions('role:create'),
    uuidParams('organizationId'),
    validateBody(CreateRoleDto),
    controller.create,
  );
  router.get(
    '/system/:roleKey',
    rateLimit('roles.getSystem'),
    authenticate,
    requirePermissions('role:read'),
    uuidParams('organizationId'),
    controller.getSystem,
  );
  router.get(
    '/system/:roleKey/members',
    rateLimit('roles.systemMembers'),
    authenticate,
    requirePermissions('role:read', 'member:read'),
    uuidParams('organizationId'),
    validateQuery(RoleMembersQueryDto),
    controller.systemMembers,
  );
  router.get(
    '/:roleId',
    rateLimit('roles.get'),
    authenticate,
    requirePermissions('role:read'),
    uuidParams('organizationId', 'roleId'),
    controller.get,
  );
  router.patch(
    '/:roleId',
    rateLimit('roles.update'),
    authenticate,
    requirePermissions('role:update'),
    uuidParams('organizationId', 'roleId'),
    validateBody(UpdateRoleDto),
    controller.update,
  );
  router.post(
    '/:roleId/duplicate',
    rateLimit('roles.duplicate'),
    authenticate,
    requirePermissions('role:create'),
    uuidParams('organizationId', 'roleId'),
    validateBody(DuplicateRoleDto),
    controller.duplicate,
  );
  router.delete(
    '/:roleId',
    rateLimit('roles.remove'),
    authenticate,
    requirePermissions('role:delete'),
    uuidParams('organizationId', 'roleId'),
    controller.remove,
  );
  router.get(
    '/:roleId/members',
    rateLimit('roles.members'),
    authenticate,
    requirePermissions('role:read', 'member:read'),
    uuidParams('organizationId', 'roleId'),
    validateQuery(RoleMembersQueryDto),
    controller.members,
  );
  router.post(
    '/:roleId/members',
    rateLimit('roles.assign'),
    authenticate,
    requirePermissions('member:update-role'),
    uuidParams('organizationId', 'roleId'),
    validateBody(AssignRoleDto),
    controller.assign,
  );
  router.delete(
    '/:roleId/members/:userId',
    rateLimit('roles.unassign'),
    authenticate,
    requirePermissions('member:update-role'),
    uuidParams('organizationId', 'roleId', 'userId'),
    controller.unassign,
  );
  return router;
}
