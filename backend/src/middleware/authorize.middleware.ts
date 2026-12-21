import type { SubscriptionGuard } from '#app/services/billing/subscription-guard.js';
import type { RequestHandler } from 'express';
import { type Permission, ROLE_RANK, type Role, roleSatisfies } from '#app/constants/rbac.js';
import type { MembershipResolver } from '#app/services/rbac/membership-resolver.service.js';
import { ForbiddenException } from '#app/utils/http-exceptions.js';

/**
 * Minimum base role in the organization (OWNER > ADMIN > MANAGER > MEMBER > VIEWER). When several are
 * listed, the least privileged one is the threshold. Reserved for human-only actions: API keys are refused.
 */
export const createRequireRoles =
  (memberships: MembershipResolver) =>
  (...roles: [Role, ...Role[]]): RequestHandler => {
    const required = roles.reduce((min, r) => (ROLE_RANK[r] < ROLE_RANK[min] ? r : min));
    return async (req, _res, next) => {
      const membership = await memberships.resolve(req);
      if (membership.principal === 'api_key') {
        throw new ForbiddenException({ message: 'This action cannot be performed with an API key', code: 'API_KEY_FORBIDDEN' });
      }
      if (!roleSatisfies(membership.role, required)) {
        throw new ForbiddenException({
          message: `Requires ${required} role or higher`,
          code: 'INSUFFICIENT_ROLE',
          details: { required, actual: membership.role },
        });
      }
      next();
    };
  };

/** Requires ALL listed permissions, checked against the caller's effective set in the organization. */
export const createRequirePermissions =
  (memberships: MembershipResolver, subscriptions?: SubscriptionGuard) =>
  (...required: [Permission, ...Permission[]]): RequestHandler =>
  async (req, _res, next) => {
    const membership = await memberships.resolve(req);
    const missing = required.filter((p) => !membership.permissions.has(p));
    if (missing.length > 0) {
      throw new ForbiddenException({
        message: `Missing permission: ${missing.join(', ')}`,
        code: membership.principal === 'api_key' ? 'API_KEY_SCOPE_MISSING' : 'INSUFFICIENT_PERMISSIONS',
        details: { missing, role: membership.role },
      });
    }
    await subscriptions?.request(req, membership.organizationId, membership.principal === 'user' ? membership.userId : null, true);
    next();
  };
