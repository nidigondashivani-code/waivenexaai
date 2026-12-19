import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, validateBody } from '#app/middleware/validate.middleware.js';
import type { TeamsController } from '#app/controllers/teams/teams.controller.js';
import { AddTeamMembersDto, CreateTeamDto, ListTeamsQueryDto, SetTeamMembersDto, UpdateTeamDto } from '#app/dto/teams/team.dto.js';

/** Mounted at `/organizations/:organizationId/teams`. */
export function teamsRoutes(controller: TeamsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/',
    rateLimit('teams.list'),
    authenticate,
    requirePermissions('team:read'),
    uuidParams('organizationId'),
    validateQuery(ListTeamsQueryDto),
    controller.list,
  );
  router.post(
    '/',
    rateLimit('teams.create'),
    authenticate,
    requirePermissions('team:create'),
    uuidParams('organizationId'),
    validateBody(CreateTeamDto),
    controller.create,
  );
  router.get(
    '/:teamId',
    rateLimit('teams.get'),
    authenticate,
    requirePermissions('team:read'),
    uuidParams('organizationId', 'teamId'),
    controller.get,
  );
  router.patch(
    '/:teamId',
    rateLimit('teams.update'),
    authenticate,
    requirePermissions('team:update'),
    uuidParams('organizationId', 'teamId'),
    validateBody(UpdateTeamDto),
    controller.update,
  );
  router.put(
    '/:teamId/members',
    rateLimit('teams.setMembers'),
    authenticate,
    requirePermissions('team:update'),
    uuidParams('organizationId', 'teamId'),
    validateBody(SetTeamMembersDto),
    controller.setMembers,
  );
  router.post(
    '/:teamId/members',
    rateLimit('teams.addMembers'),
    authenticate,
    requirePermissions('team:update'),
    uuidParams('organizationId', 'teamId'),
    validateBody(AddTeamMembersDto),
    controller.addMembers,
  );
  router.delete(
    '/:teamId/members/:userId',
    rateLimit('teams.removeMember'),
    authenticate,
    requirePermissions('team:update'),
    uuidParams('organizationId', 'teamId', 'userId'),
    controller.removeMember,
  );
  router.delete(
    '/:teamId',
    rateLimit('teams.remove'),
    authenticate,
    requirePermissions('team:delete'),
    uuidParams('organizationId', 'teamId'),
    controller.remove,
  );
  return router;
}
