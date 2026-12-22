import { HttpException } from '#app/utils/http-exceptions.js';
import { getPlan, planCapabilities, planLimits, type PlanCapabilities } from '#app/constants/billing/plans.js';
import type { DbClient } from '#app/prisma/unit-of-work.js';
import type { CreditsRepository } from '#app/repositories/billing/credits.repository.js';
import { SUBSCRIPTION_REQUIRED_MESSAGE, subscriptionAccess } from './subscription-state.js';

export type PlanResource = 'users' | 'agents' | 'documents';
export type PlanFeature = 'voiceCloning' | 'whatsapp' | 'multipleAgents' | 'bulkCalling' | 'automation' | 'apiAccess';

const FEATURES: Record<PlanFeature, { flag: keyof PlanCapabilities; label: string; code: string }> = {
  voiceCloning: { flag: 'voiceCloningEnabled', label: 'Voice Cloning', code: 'VOICE_CLONING_NOT_IN_PLAN' },
  whatsapp: { flag: 'whatsappEnabled', label: 'WhatsApp Integration', code: 'WHATSAPP_NOT_IN_PLAN' },
  multipleAgents: { flag: 'multipleAgentsEnabled', label: 'Multiple AI Agents', code: 'MULTIPLE_AGENTS_NOT_IN_PLAN' },
  bulkCalling: { flag: 'bulkCallingEnabled', label: 'Bulk Calling', code: 'BULK_CALLING_NOT_IN_PLAN' },
  automation: { flag: 'automationEnabled', label: 'Workflow Automation', code: 'AUTOMATION_NOT_IN_PLAN' },
  apiAccess: { flag: 'apiAccessEnabled', label: 'API Access', code: 'API_ACCESS_NOT_IN_PLAN' },
};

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

  /**
   * The lock on premium modules: 402 SUBSCRIPTION_REQUIRED once the trial or the plan has expired or
   * is paused. `details.reason` says which (TRIAL_EXPIRED, SUBSCRIPTION_EXPIRED, SUBSCRIPTION_PAUSED).
   * Nothing is deleted: the data is there again as soon as a plan is active.
   */
  async assertSubscription(organizationId: string, db?: DbClient): Promise<void> {
    const access = subscriptionAccess(await this.repo.subscription(organizationId, db));
    if (!access.usable) {
      throw new HttpException(
        { message: SUBSCRIPTION_REQUIRED_MESSAGE, code: 'SUBSCRIPTION_REQUIRED', details: { state: access.state, reason: access.code, explanation: access.message } },
        402,
      );
    }
  }

  /** Call before using a plan-gated feature (Voice Cloning, WhatsApp, Multiple Agents, Bulk Calling, etc.). */
  async assertFeature(organizationId: string, feature: PlanFeature, db?: DbClient): Promise<void> {
    const sub = await this.repo.subscription(organizationId, db);
    // Older organizations may have a subscription row without a linked catalog plan. Preserve their
    // existing module access until the owner chooses a concrete plan; newly provisioned organizations
    // always have planId populated by CreditService.provision().
    if (sub && !sub.planId) return;
    const access = subscriptionAccess(sub);
    if (!access.usable) throw new HttpException({ message: access.message!, code: access.code! }, 402);
    const planKey = sub?.planKey ?? 'free';
    const meta = FEATURES[feature];
    const allowed = planCapabilities(planKey)[meta.flag];
    if (!allowed) {
      const name = getPlan(planKey)?.name ?? 'Your plan';
      throw new HttpException(
        {
          message: `${meta.label} is not included in ${name}. Upgrade your plan to unlock it.`,
          code: meta.code,
          details: { feature, planKey },
        },
        402,
      );
    }
  }

  /** Call before starting a call or viewing call conversations/recordings: Free Trial stops after 5 calls. */
  async assertCallAccess(organizationId: string, db?: DbClient): Promise<void> {
    const limit = 5;
    const sub = await this.repo.subscription(organizationId, db);
    const access = subscriptionAccess(sub);
    if (!access.usable) throw new HttpException({ message: access.message!, code: access.code! }, 402);
    const planKey = sub?.planKey ?? 'free';
    if (planKey === 'free') {
      const used = await this.repo.countResource(organizationId, 'calls', db);
      if (used >= limit) {
        throw new HttpException(
          {
            message: `Free Trial is limited to ${limit} calls. Upgrade your plan to continue using Calling, Call Conversations, and Recordings.`,
            code: 'CALL_LIMIT_REACHED',
            details: { resource: 'calls', limit, used, planKey },
          },
          402,
        );
      }
    }
  }

  /** Call before adding one user, agent or document: 402 when the plan is expired or already at its maximum. */
  async assertCanAdd(organizationId: string, resource: PlanResource, db?: DbClient): Promise<void> {
    const sub = await this.repo.subscription(organizationId, db);
    if (sub && !sub.planId) return;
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
