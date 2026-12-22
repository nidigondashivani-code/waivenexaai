import { PrismaService } from '#app/prisma/prisma.service.js';
import type { BillingAccount, Prisma, Subscription } from '#app/prisma/generated/prisma/client.js';

export type { BillingAccount, Subscription } from '#app/prisma/generated/prisma/client.js';

/** Data access for subscriptions, billing accounts and the usage figures billing reads. */
export class BillingRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ── Subscription ──
  findSubscription(organizationId: string): Promise<Subscription | null> {
    return this.prisma.subscription.findUnique({ where: { organizationId } });
  }

  createSubscription(data: Prisma.SubscriptionUncheckedCreateInput): Promise<Subscription> {
    return this.prisma.subscription.create({ data });
  }

  updateSubscriptionByOrganization(organizationId: string, data: Prisma.SubscriptionUncheckedUpdateInput): Promise<Subscription> {
    return this.prisma.subscription.update({ where: { organizationId }, data });
  }

  updateSubscription(id: string, data: Prisma.SubscriptionUncheckedUpdateInput): Promise<Subscription> {
    return this.prisma.subscription.update({ where: { id }, data });
  }

  /** Subscriptions whose trial or canceled period has ended but are not marked expired yet. */
  findDueForExpiry(now: Date, take: number): Promise<{ organizationId: string }[]> {
    return this.prisma.subscription.findMany({
      where: {
        OR: [
          { status: 'TRIALING', trialEndsAt: { lte: now } },
          { status: 'CANCELED', currentPeriodEnd: { lte: now } },
          { status: { in: ['ACTIVE', 'PAST_DUE'] }, cancelAtPeriodEnd: true, currentPeriodEnd: { lte: now } },
        ],
      },
      select: { organizationId: true },
      orderBy: { currentPeriodEnd: 'asc' },
      take,
    });
  }

  /** Running trials that end inside the window. */
  findTrialsEndingBetween(from: Date, to: Date, take: number): Promise<Subscription[]> {
    return this.prisma.subscription.findMany({ where: { status: 'TRIALING', trialEndsAt: { gt: from, lte: to } }, orderBy: { trialEndsAt: 'asc' }, take });
  }

  async hasActivitySince(organizationId: string, action: string, since: Date): Promise<boolean> {
    return (await this.prisma.activityLog.count({ where: { organizationId, action, createdAt: { gte: since } } })) > 0;
  }

  findByProviderSubscription(provider: string, providerSubscriptionId: string): Promise<Subscription | null> {
    return this.prisma.subscription.findFirst({ where: { provider, providerSubscriptionId } });
  }

  // ── Billing account ──
  findAccount(organizationId: string): Promise<BillingAccount | null> {
    return this.prisma.billingAccount.findUnique({ where: { organizationId } });
  }

  findAccountCurrency(organizationId: string): Promise<{ currency: string } | null> {
    return this.prisma.billingAccount.findUnique({ where: { organizationId }, select: { currency: true } });
  }

  upsertAccount(organizationId: string, create: Prisma.BillingAccountUncheckedCreateInput, update: Prisma.BillingAccountUncheckedUpdateInput): Promise<BillingAccount> {
    return this.prisma.billingAccount.upsert({ where: { organizationId }, create, update });
  }

  organizationCurrency(organizationId: string): Promise<{ currency: string | null } | null> {
    return this.prisma.organization.findUnique({ where: { id: organizationId }, select: { currency: true } });
  }

  // ── Usage inputs ──
  countActiveMembers(organizationId: string): Promise<number> {
    return this.prisma.membership.count({ where: { organizationId, status: 'ACTIVE' } });
  }

  /** Bytes of live (not deleted) stored files. */
  async storageBytes(organizationId: string): Promise<number> {
    const agg = await this.prisma.storedFile.aggregate({ where: { organizationId, deletedAt: null }, _sum: { size: true } });
    return agg._sum.size ?? 0;
  }
}
