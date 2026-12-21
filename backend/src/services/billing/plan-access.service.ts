import { HttpException } from '#app/utils/http-exceptions.js';
import { getPlan, planLimits } from '#app/constants/billing/plans.js';
import type { DbClient } from '#app/prisma/unit-of-work.js';
import type { CreditsRepository } from '#app/repositories/billing/credits.repository.js';
import { subscriptionAccess } from './subscription-state.js';

export type PlanResource = 'users' | 'agents' | 'documents';

const RESOURCES: Record<PlanResource, { limit: 'seats' | 'agents' | 'documents'; one: string; many: string; code: string }> = {
  users: { limit: 'seats', one: 'user', many: 'users', code: 'USER_LIMIT_REACHED' },
  agents: { limit: 'agents', one: 'voice agent', many: 'voice agents', code: 'AGENT_LIMIT_REACHED' },
  documents: { limit: 'documents', one: 'knowledge document', many: 'knowledge documents', code: 'DOCUMENT_LIMIT_REACHED' },
};

/**
 * What an organization's plan lets it do: premium features stop when the trial or subscription has
 * expired or is paused, and users, voice agents and documents stop at the plan's maximum.
 */
export class PlanAccessService {
  constructor(private readonly repo: CreditsRepository) {}

  /** 402 TRIAL_EXPIRED / SUBSCRIPTION_EXPIRED / SUBSCRIPTION_PAUSED when premium features are off. */
  async assertUsable(organizationId: string, db?: DbClient): Promise<void> {
    const access = subscriptionAccess(await this.repo.subscription(organizationId, db));
    if (!access.usable) throw new HttpException({ message: access.message!, code: access.code! }, 402);
  }

  /** Call before adding one user, agent or document: 402 when the plan is expired or already at its maximum. */
  async assertCanAdd(organizationId: string, resource: PlanResource, db?: DbClient): Promise<void> {
    const sub = await this.repo.subscription(organizationId, db);
    const access = subscriptionAccess(sub);
    if (!access.usable) throw new HttpException({ message: access.message!, code: access.code! }, 402);
    const meta = RESOURCES[resource];
    const planKey = sub?.planKey ?? 'free';
    const limit = planLimits(planKey)[meta.limit];
    if (limit === null) return;
    const used = await this.repo.countResource(organizationId, resource, db);
    if (used >= limit) {
      const name = getPlan(planKey)?.name ?? 'Your plan';
      throw new HttpException(
        {
          message: `${name} includes ${limit} ${limit === 1 ? meta.one : meta.many}. Upgrade your plan to add more.`,
          code: meta.code,
          details: { resource, limit, used, planKey },
        },
        402,
      );
    }
  }
}
