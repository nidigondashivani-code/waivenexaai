import { PrismaService } from '#app/prisma/prisma.service.js';
import type { DbClient } from '#app/prisma/unit-of-work.js';
import type { CreditTransaction, CreditWallet, Prisma, SubscriptionPlan } from '#app/prisma/generated/prisma/client.js';
import { pageArgs } from '#app/dto/common/pagination.js';

export type { CreditTransaction, CreditWallet, SubscriptionPlan } from '#app/prisma/generated/prisma/client.js';

export interface TransactionFilter {
  userId?: string;
  feature?: string;
  kind?: string;
  from?: Date;
  to?: Date;
}

const where = (organizationId: string, f: TransactionFilter): Prisma.CreditTransactionWhereInput => ({
  organizationId,
  ...(f.userId ? { userId: f.userId } : {}),
  ...(f.feature ? { feature: f.feature } : {}),
  ...(f.kind ? { kind: f.kind } : {}),
  ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
});

/** Data access for the plan catalog, credit wallets and their transactions. Every wallet query is scoped by organization. */
export class CreditsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ── Plan catalog ──
  plans(): Promise<SubscriptionPlan[]> {
    return this.prisma.subscriptionPlan.findMany({ orderBy: { sortOrder: 'asc' } });
  }

  /** Users (active and invited), voice agents or knowledge documents the organization has. */
  countResource(organizationId: string, resource: 'users' | 'agents' | 'documents' | 'calls', db: DbClient = this.prisma): Promise<number> {
    if (resource === 'users') return db.membership.count({ where: { organizationId, status: { in: ['ACTIVE', 'INVITED'] } } });
    if (resource === 'agents') return db.voiceAgent.count({ where: { organizationId, status: { not: 'ARCHIVED' } } });
    if (resource === 'calls') return db.voiceCall.count({ where: { organizationId } });
    return db.knowledgeDocument.count({ where: { organizationId } });
  }

  planByKey(key: string, db: DbClient = this.prisma): Promise<SubscriptionPlan | null> {
    return db.subscriptionPlan.findUnique({ where: { key } });
  }

  /** Adds the plan when it is missing; an existing row keeps what a platform administrator set. */
  ensurePlan(data: Prisma.SubscriptionPlanCreateInput): Promise<SubscriptionPlan> {
    return this.prisma.subscriptionPlan.upsert({ where: { key: data.key }, create: data, update: {} });
  }

  deletePlan(key: string): Promise<SubscriptionPlan> {
    return this.prisma.subscriptionPlan.delete({ where: { key } });
  }

  /** Running subscriptions per plan (an expired or canceled one no longer counts as a subscriber). */
  subscribersByPlan() {
    return this.prisma.subscription.groupBy({
      by: ['planKey'],
      where: { status: { in: ['TRIALING', 'ACTIVE', 'PAST_DUE', 'PAUSED'] } },
      _count: { _all: true },
    });
  }

  updatePlan(key: string, data: Prisma.SubscriptionPlanUpdateInput): Promise<SubscriptionPlan> {
    return this.prisma.subscriptionPlan.update({ where: { key }, data });
  }

  // ── Subscription (read, and the first row of a new organization) ──
  subscription(organizationId: string, db: DbClient = this.prisma) {
    return db.subscription.findUnique({ where: { organizationId } });
  }

  createSubscription(data: Prisma.SubscriptionUncheckedCreateInput, db: DbClient = this.prisma) {
    return db.subscription.create({ data });
  }

  linkPlan(organizationId: string, planId: string): Promise<{ count: number }> {
    return this.prisma.subscription.updateMany({ where: { organizationId }, data: { planId } });
  }

  // ── Wallet ──
  wallet(organizationId: string, db: DbClient = this.prisma): Promise<CreditWallet | null> {
    return db.creditWallet.findUnique({ where: { organizationId } });
  }

  createWallet(data: Prisma.CreditWalletUncheckedCreateInput, db: DbClient = this.prisma): Promise<CreditWallet> {
    return db.creditWallet.create({ data });
  }

  /**
   * Changes the wallet only if nobody changed it since it was read (`seen`), so two requests can
   * never both spend the same credits or both roll the same period. Returns false when it lost the race.
   */
  async updateWalletIfUnchanged(seen: CreditWallet, data: Prisma.CreditWalletUncheckedUpdateManyInput, db: DbClient = this.prisma): Promise<boolean> {
    const { count } = await db.creditWallet.updateMany({
      where: { id: seen.id, organizationId: seen.organizationId, usedCredits: seen.usedCredits, purchasedCredits: seen.purchasedCredits, periodStart: seen.periodStart },
      data,
    });
    return count === 1;
  }

  // ── Transactions ──
  addTransaction(data: Prisma.CreditTransactionUncheckedCreateInput, db: DbClient = this.prisma): Promise<CreditTransaction> {
    return db.creditTransaction.create({ data });
  }

  transactionsPage(organizationId: string, filter: TransactionFilter, q: { page: number; pageSize: number }) {
    const w = where(organizationId, filter);
    return Promise.all([
      this.prisma.creditTransaction.findMany({
        where: w,
        orderBy: { createdAt: 'desc' },
        include: { user: { select: { id: true, name: true, email: true } } },
        ...pageArgs(q),
      }),
      this.prisma.creditTransaction.count({ where: w }),
    ]);
  }

  /** Usage rows of a period, smallest shape possible: the service buckets them by day, week or month. */
  usageRows(organizationId: string, filter: TransactionFilter) {
    return this.prisma.creditTransaction.findMany({
      where: where(organizationId, { ...filter, kind: 'USAGE' }),
      select: { amount: true, feature: true, userId: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  usageByFeature(organizationId: string, filter: TransactionFilter) {
    return this.prisma.creditTransaction.groupBy({
      by: ['feature'],
      where: where(organizationId, { ...filter, kind: 'USAGE' }),
      _sum: { amount: true },
      _count: { _all: true },
    });
  }

  usageByUser(organizationId: string, filter: TransactionFilter) {
    return this.prisma.creditTransaction.groupBy({
      by: ['userId'],
      where: where(organizationId, { ...filter, kind: 'USAGE' }),
      _sum: { amount: true },
      _count: { _all: true },
    });
  }
}
