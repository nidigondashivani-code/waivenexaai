import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateBody, validateQuery } from '#app/middleware/validate.middleware.js';
import type { WorkspacesController } from '#app/controllers/workspaces/workspaces.controller.js';
import {
  AddWorkspaceMembersDto,
  CreateWorkspaceDto,
  ListWorkspacesQueryDto,
  UpdateWorkspaceDto,
  UpdateWorkspaceMemberDto,
  UpdateWorkspaceSettingsDto
} from '#app/dto/workspaces/workspace.dto.js';

/** Mounted at `/organizations/:organizationId/workspaces`. */
export function workspacesRoutes(controller: WorkspacesController, { rateLimit, authenticate, requireRoles, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.post(
    '/',
    rateLimit('workspaces.create'),
    authenticate,
    requireRoles('ADMIN'),
    requirePermissions('workspace:create'),
    uuidParams('organizationId'),
    validateBody(CreateWorkspaceDto),
    controller.create,
  );
  router.get(
    '/',
    rateLimit('workspaces.list'),
    authenticate,
    requirePermissions('workspace:read'),
    uuidParams('organizationId'),
    validateQuery(ListWorkspacesQueryDto),
    controller.list,
  );
  router.get(
    '/:workspaceId',
    rateLimit('workspaces.get'),
    authenticate,
    requirePermissions('workspace:read'),
    uuidParams('organizationId', 'workspaceId'),
    controller.get,
  );
  router.patch(
    '/:workspaceId',
    rateLimit('workspaces.update'),
    authenticate,
    requirePermissions('workspace:update'),
    uuidParams('organizationId', 'workspaceId'),
    validateBody(UpdateWorkspaceDto),
    controller.update,
  );
  router.post(
    '/:workspaceId/archive',
    rateLimit('workspaces.archive'),
    authenticate,
    requirePermissions('workspace:update'),
    uuidParams('organizationId', 'workspaceId'),
    controller.archive,
  );
  router.post(
    '/:workspaceId/restore',
    rateLimit('workspaces.restore'),
    authenticate,
    requirePermissions('workspace:update'),
    uuidParams('organizationId', 'workspaceId'),
    controller.restore,
  );
  router.delete(
    '/:workspaceId',
    rateLimit('workspaces.remove'),
    authenticate,
    requirePermissions('workspace:delete'),
    uuidParams('organizationId', 'workspaceId'),
    controller.remove,
  );
  router.get(
    '/:workspaceId/members',
    rateLimit('workspaces.members'),
    authenticate,
    requirePermissions('workspace:read'),
    uuidParams('organizationId', 'workspaceId'),
    controller.members,
  );
  router.post(
    '/:workspaceId/members',
    rateLimit('workspaces.addMembers'),
    authenticate,
    requirePermissions('workspace:update'),
    uuidParams('organizationId', 'workspaceId'),
    validateBody(AddWorkspaceMembersDto),
    controller.addMembers,
  );
  router.patch(
    '/:workspaceId/members/:userId',
    rateLimit('workspaces.updateMember'),
    authenticate,
    requirePermissions('workspace:update'),
    uuidParams('organizationId', 'workspaceId', 'userId'),
    validateBody(UpdateWorkspaceMemberDto),
    controller.updateMember,
  );
  router.delete(
    '/:workspaceId/members/:userId',
    rateLimit('workspaces.removeMember'),
    authenticate,
    requirePermissions('workspace:update'),
    uuidParams('organizationId', 'workspaceId', 'userId'),
    controller.removeMember,
  );
  router.get(
    '/:workspaceId/settings',
    rateLimit('workspaces.getSettings'),
    authenticate,
    requirePermissions('workspace:read'),
    uuidParams('organizationId', 'workspaceId'),
    controller.getSettings,
  );
  router.patch(
    '/:workspaceId/settings',
    rateLimit('workspaces.updateSettings'),
    authenticate,
    requirePermissions('workspace:update'),
    uuidParams('organizationId', 'workspaceId'),
    validateBody(UpdateWorkspaceSettingsDto),
    controller.updateSettings,
  );
  return router;
}
