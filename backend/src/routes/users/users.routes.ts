import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, validateBody } from '#app/middleware/validate.middleware.js';
import { uploadFile } from '#app/middleware/upload.middleware.js';
import type { UsersController } from '#app/controllers/users/users.controller.js';
import {
  BulkUserIdsDto,
  ChangeRoleDto,
  CreateUserDto,
  ExportUsersQueryDto,
  ImportUsersDto,
  InviteUserDto,
  ListUsersQueryDto,
  SetCustomRolesDto,
  SetTeamsDto,
  UpdateUserDto,
} from '#app/dto/users/users.dto.js';

/** Mounted at `/organizations/:organizationId/users`. */
export function usersRoutes(controller: UsersController, { rateLimit, authenticate, requirePermissions, requireRoles }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/',
    rateLimit('users.list'),
    authenticate,
    requirePermissions('member:read'),
    uuidParams('organizationId'),
    validateQuery(ListUsersQueryDto),
    controller.list,
  );
  router.get(
    '/export',
    rateLimit('users.export'),
    authenticate,
    requirePermissions('member:export'),
    uuidParams('organizationId'),
    validateQuery(ExportUsersQueryDto),
    controller.export,
  );
  router.post(
    '/',
    rateLimit('users.create'),
    authenticate,
    requireRoles('OWNER'),
    requirePermissions('member:invite'),
    uuidParams('organizationId'),
    validateBody(CreateUserDto),
    controller.create,
  );
  router.post(
    '/invite',
    rateLimit('users.invite'),
    authenticate,
    requireRoles('OWNER'),
    requirePermissions('member:invite'),
    uuidParams('organizationId'),
    validateBody(InviteUserDto),
    controller.invite,
  );
  router.post(
    '/import',
    rateLimit('users.import'),
    authenticate,
    requireRoles('OWNER'),
    requirePermissions('member:invite', 'member:import'),
    uuidParams('organizationId'),
    uploadFile('file', { limits: { fileSize: 1_000_000, files: 1 } }),
    validateBody(ImportUsersDto),
    controller.import,
  );
  router.post(
    '/bulk/deactivate',
    rateLimit('users.bulkDeactivate'),
    authenticate,
    requirePermissions('member:update'),
    uuidParams('organizationId'),
    validateBody(BulkUserIdsDto),
    controller.bulkDeactivate,
  );
  router.get(
    '/:userId',
    rateLimit('users.get'),
    authenticate,
    requirePermissions('member:read'),
    uuidParams('organizationId', 'userId'),
    controller.get,
  );
  router.patch(
    '/:userId',
    rateLimit('users.update'),
    authenticate,
    requirePermissions('member:update'),
    uuidParams('organizationId', 'userId'),
    validateBody(UpdateUserDto),
    controller.update,
  );
  router.patch(
    '/:userId/role',
    rateLimit('users.changeRole'),
    authenticate,
    requireRoles('OWNER'),
    requirePermissions('member:update-role'),
    uuidParams('organizationId', 'userId'),
    validateBody(ChangeRoleDto),
    controller.changeRole,
  );
  router.put(
    '/:userId/roles',
    rateLimit('users.setRoles'),
    authenticate,
    requirePermissions('member:update-role'),
    uuidParams('organizationId', 'userId'),
    validateBody(SetCustomRolesDto),
    controller.setRoles,
  );
  router.put(
    '/:userId/teams',
    rateLimit('users.setTeams'),
    authenticate,
    requirePermissions('member:update'),
    uuidParams('organizationId', 'userId'),
    validateBody(SetTeamsDto),
    controller.setTeams,
  );
  router.post(
    '/:userId/deactivate',
    rateLimit('users.deactivate'),
    authenticate,
    requirePermissions('member:update'),
    uuidParams('organizationId', 'userId'),
    controller.deactivate,
  );
  router.post(
    '/:userId/reactivate',
    rateLimit('users.reactivate'),
    authenticate,
    requirePermissions('member:update'),
    uuidParams('organizationId', 'userId'),
    controller.reactivate,
  );
  router.post(
    '/:userId/password-reset',
    rateLimit('users.passwordReset'),
    authenticate,
    requirePermissions('member:update'),
    uuidParams('organizationId', 'userId'),
    controller.passwordReset,
  );
  router.post(
    '/:userId/invitation/resend',
    rateLimit('users.resend'),
    authenticate,
    requireRoles('OWNER'),
    requirePermissions('member:invite'),
    uuidParams('organizationId', 'userId'),
    controller.resend,
  );
  router.delete(
    '/:userId/invitation',
    rateLimit('users.revoke'),
    authenticate,
    requireRoles('OWNER'),
    requirePermissions('member:invite'),
    uuidParams('organizationId', 'userId'),
    controller.revoke,
  );
  router.delete(
    '/:userId',
    rateLimit('users.remove'),
    authenticate,
    requirePermissions('member:remove'),
    uuidParams('organizationId', 'userId'),
    controller.remove,
  );
  return router;
}
