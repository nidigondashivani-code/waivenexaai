import type { RequestHandler } from 'express';
import type { Permission } from '#app/constants/rbac.js';
import { currentUser } from '#app/helpers/request.js';
import type { CreditService } from '#app/services/billing/credit.service.js';
import type { PlanAccessService, PlanFeature } from '#app/services/billing/plan-access.service.js';
import type { PlatformService } from '#app/services/platform/platform.service.js';
import type { MembershipResolver } from '#app/services/rbac/membership-resolver.service.js';

/**
 * Permission groups that need a usable subscription (trial running or plan paid). Once the trial or
 * the plan has expired these answer 402 SUBSCRIPTION_REQUIRED; the profile, billing, plans, payment
 * history, team directory and organization settings stay reachable so the owner can upgrade.
 */
const PREMIUM_PERMISSION_GROUPS = new Set(['ai', 'voice', 'knowledge', 'lead', 'task', 'analytics', 'integration', 'webhook']);

export const isPremiumPermission = (permission: Permission | string): boolean => PREMIUM_PERMISSION_GROUPS.has(permission.split(':')[0]!);

/**
 * requireActiveSubscription: the organization of the request must have a usable subscription.
 * `requirePermissions` applies the same check by itself for every premium permission, so routes only
 * list this guard when they have no permission that says so.
 */
export const createRequireActiveSubscription =
  (memberships: MembershipResolver, planAccess: PlanAccessService): RequestHandler =>
  async (req, _res, next) => {
    const membership = await memberships.resolve(req);
    await planAccess.assertSubscription(membership.organizationId);
    next();
  };

/** requireFeature('voiceCloning'): the organization's plan must include the feature (read from the plan table). */
export const createRequireFeature =
  (memberships: MembershipResolver, planAccess: PlanAccessService) =>
  (feature: PlanFeature): RequestHandler =>
  async (req, _res, next) => {
    const membership = await memberships.resolve(req);
    await planAccess.assertSubscription(membership.organizationId);
    await planAccess.assertFeature(membership.organizationId, feature);
    next();
  };

/** checkCredits(n): a usable subscription with at least `n` credits left, before an AI operation starts. */
export const createCheckCredits =
  (memberships: MembershipResolver, credits: CreditService) =>
  (required = 1): RequestHandler =>
  async (req, _res, next) => {
    const membership = await memberships.resolve(req);
    await credits.assertBalance(membership.organizationId, required);
    next();
  };

/** requireSuperAdmin: a signed-in platform administrator (never an API key). */
export const createRequireSuperAdmin =
  (platform: PlatformService): RequestHandler =>
  async (req, _res, next) => {
    await platform.assertAdmin(currentUser(req).id);
    next();
  };
