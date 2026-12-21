import type { Transaction } from '#app/prisma/unit-of-work.js';
import { RequestContext } from '#app/utils/request-context.js';
import type { Request } from 'express';
import type { PrismaService } from '#app/prisma/prisma.service.js';
import type { Subscription } from '#app/prisma/generated/prisma/client.js';
import { ForbiddenException } from '#app/utils/http-exceptions.js';

export function effectiveStatus(sub: Subscription, now = Date.now()) {
  if (sub.status === 'TRIAL_ACTIVE' && (!sub.trialEndsAt || sub.trialEndsAt.getTime() <= now)) return 'TRIAL_EXPIRED';
  if (sub.trialUsed && sub.status === 'ACTIVE' && sub.currentPeriodEnd.getTime() <= now)
    return sub.cancelAtPeriodEnd ? 'CANCELLED' : 'EXPIRED';
  return sub.status;
}

// Reserve inside the insert transaction. Failed inserts roll back, edits do not
// spend slots and deleting a record cannot reset the organization's allowance.
export async function reserveTrialVoice(tx: Transaction, organizationId: string, kind: 'agent' | 'call', simulated = false) {
  const sub = await tx.subscription.findUnique({ where: { organizationId } });
  if (!sub?.trialUsed || effectiveStatus(sub) === 'ACTIVE') return;
  const actor = RequestContext.get();
  if (actor?.sessionId && actor.userId && actor.organizationId === organizationId) {
    const user = await tx.user.findUnique({ where: { id: actor.userId }, select: { platformRole: true, emailVerifiedAt: true } });
    if (user?.emailVerifiedAt && user.platformRole === 'SUPER_ADMIN') return;
  }
  if (kind === 'call' && !simulated) throw new ForbiddenException('Customer calls require a paid subscription.');
  const field = kind === 'agent' ? 'trialAgents' : 'trialCalls';
  const { count } = await tx.subscription.updateMany({
    where: { organizationId, status: 'TRIAL_ACTIVE', trialEndsAt: { gt: new Date() }, [field]: { lt: 5 } },
    data: { [field]: { increment: 1 } },
  });
  if (!count) throw new ForbiddenException({
    code: 'TRIAL_LIMIT',
    message: kind === 'agent' ? 'Your trial includes up to 5 AI agents.' : 'Your trial includes 5 simulated calls.',
  });
}

export class UsageLimitGuard {
  constructor(private readonly db: PrismaService) {}

  async reserve(organizationId: string) {
    // The predicate is rechecked after any concurrent writer releases the row lock.
    const changed = await this.db.$executeRaw`
      UPDATE subscriptions SET "trialUsage"="trialUsage"+1, "updatedAt"=clock_timestamp() AT TIME ZONE 'UTC'
      WHERE "organizationId"=${organizationId}::uuid AND status='TRIAL_ACTIVE'
      AND "trialEndsAt" > (clock_timestamp() AT TIME ZONE 'UTC') AND "trialUsage"<"trialLimit"`;
    if (!changed) throw new ForbiddenException({ code: 'TRIAL_LIMIT', message: 'Trial ended or operation limit reached.' });
  }
}

export class TrialGuard {
  constructor(private readonly usage: UsageLimitGuard) {}

  async check(sub: Subscription, metered: boolean, customerCall: boolean) {
    if (customerCall) throw new ForbiddenException({ code: 'PLAN_REQUIRED', message: 'Customer calls require a paid subscription.' });
    if (metered) await this.usage.reserve(sub.organizationId);
  }
}

export class SubscriptionGuard {
  private readonly trial: TrialGuard;
  constructor(private readonly db: PrismaService) {
    this.trial = new TrialGuard(new UsageLimitGuard(db));
  }

  async superAdmin(userId: string | null) {
    if (!userId) return false;
    const user = await this.db.user.findUnique({ where: { id: userId }, select: { platformRole: true, emailVerifiedAt: true } });
    return !!user?.emailVerifiedAt && user.platformRole === 'SUPER_ADMIN';
  }

  async operation(organizationId: string, metered = false, customerCall = false, userId: string | null = null) {
    const sub = await this.db.subscription.findUnique({ where: { organizationId } });
    if (!sub || (!sub.trialUsed && ['ACTIVE', 'TRIALING'].includes(sub.status))) return;
    if (userId && await this.superAdmin(userId)) return;
    const status = effectiveStatus(sub);
    if (status === 'ACTIVE') return;
    if (status === 'TRIAL_ACTIVE') return this.trial.check(sub, metered, customerCall);
    throw new ForbiddenException({ code: status, message: 'An active subscription is required.' });
  }

  async provider(organizationId: string) {
    const actor = RequestContext.get();
    const userId = actor?.sessionId && actor.organizationId === organizationId ? actor.userId : null;
    await this.operation(organizationId, true, false, userId);
  }

  async request(req: Request, organizationId: string, userId: string | null, reserve = false) {
    const path = (req.baseUrl + req.path).toLowerCase().replace(/\/+$/, '');
    const route = path.replace(/^\/api(?:\/v1)?\/organizations\/[^/]+/, '');
    const read = req.method === 'GET' || req.method === 'HEAD';
    if (/^\/(trial|billing|security|notifications)(\/|$)/.test(route)) return;
    if (read && (!route || /^\/(workspaces|permissions|profile|settings)$/.test(route))) return;
    const resource = /^\/(voice|knowledge|settings\/ai|integrations|webhooks|workflows|whatsapp|crm|api\/v1\/(knowledge|voice))(\/|$)/.test(route);
    const gateway = path.startsWith('/api/v1/voice/gateway/');
    const call = /\/calls\/[^/]+\/(retry|transfer)$/.test(route);
    const metered = gateway || (resource && !read && req.method !== 'DELETE');
    // Check access during membership resolution. Reserve only after RBAC has granted the operation.
    if (reserve && !metered) return;
    await this.operation(organizationId, reserve, call, userId);
  }
}
