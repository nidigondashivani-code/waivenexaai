import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateBody, validateQuery } from '#app/middleware/validate.middleware.js';
import type { SecurityController } from '#app/controllers/security/security.controller.js';
import {
  CreateBlockedIpDto,
  ListMemberSessionsQueryDto,
  LoginHistoryQueryDto,
  RevokeUserSessionsDto,
  UpdateAuthenticationPolicyDto,
  UpdateDomainsDto,
  UpdateIpAllowlistDto,
  UpdateSsoDto,
} from '#app/dto/security/security.dto.js';

/** Mounted at `/organizations/:organizationId/security`. */
export function securityRoutes(controller: SecurityController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/score',
    rateLimit('security.score'),
    authenticate,
    requirePermissions('security:read'),
    uuidParams('organizationId'),
    controller.score,
  );
  router.get('/settings', rateLimit('security.get'), authenticate, requirePermissions('security:read'), uuidParams('organizationId'), controller.get);
  router.patch(
    '/authentication',
    rateLimit('security.updateAuthentication'),
    authenticate,
    requirePermissions('security:manage'),
    uuidParams('organizationId'),
    validateBody(UpdateAuthenticationPolicyDto),
    controller.updateAuthentication,
  );
  router.put(
    '/ip-allowlist',
    rateLimit('security.updateIpAllowlist'),
    authenticate,
    requirePermissions('security:manage'),
    uuidParams('organizationId'),
    validateBody(UpdateIpAllowlistDto),
    controller.updateIpAllowlist,
  );
  router.put(
    '/domains',
    rateLimit('security.updateDomains'),
    authenticate,
    requirePermissions('security:manage'),
    uuidParams('organizationId'),
    validateBody(UpdateDomainsDto),
    controller.updateDomains,
  );
  router.put(
    '/sso',
    rateLimit('security.updateSso'),
    authenticate,
    requirePermissions('security:manage'),
    uuidParams('organizationId'),
    validateBody(UpdateSsoDto),
    controller.updateSso,
  );
  router.post(
    '/sso/test',
    rateLimit('security.testSso'),
    authenticate,
    requirePermissions('security:manage'),
    uuidParams('organizationId'),
    controller.testSso,
  );
  router.delete(
    '/sso',
    rateLimit('security.removeSso'),
    authenticate,
    requirePermissions('security:manage'),
    uuidParams('organizationId'),
    controller.removeSso,
  );
  router.get(
    '/blocked-ips',
    rateLimit('security.listBlocked'),
    authenticate,
    requirePermissions('security:read'),
    uuidParams('organizationId'),
    controller.listBlocked,
  );
  router.post(
    '/blocked-ips',
    rateLimit('security.block'),
    authenticate,
    requirePermissions('security:manage'),
    uuidParams('organizationId'),
    validateBody(CreateBlockedIpDto),
    controller.block,
  );
  router.delete(
    '/blocked-ips/:blockedIpId',
    rateLimit('security.unblock'),
    authenticate,
    requirePermissions('security:manage'),
    uuidParams('organizationId', 'blockedIpId'),
    controller.unblock,
  );
  router.get(
    '/sessions',
    rateLimit('security.sessions'),
    authenticate,
    requirePermissions('security:read'),
    uuidParams('organizationId'),
    validateQuery(ListMemberSessionsQueryDto),
    controller.sessions,
  );
  router.delete(
    '/sessions/:sessionId',
    rateLimit('security.revokeSession'),
    authenticate,
    requirePermissions('security:manage'),
    uuidParams('organizationId', 'sessionId'),
    controller.revokeSession,
  );
  router.post(
    '/sessions/revoke-all',
    rateLimit('security.revokeAll'),
    authenticate,
    requirePermissions('security:manage'),
    uuidParams('organizationId'),
    validateBody(RevokeUserSessionsDto),
    controller.revokeAll,
  );
  router.get(
    '/login-history',
    rateLimit('security.loginHistory'),
    authenticate,
    requirePermissions('security:read'),
    uuidParams('organizationId'),
    validateQuery(LoginHistoryQueryDto),
    controller.loginHistory,
  );
  return router;
}
