import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { BillingAccount, Prisma, Subscription } from '../../../generated/prisma/client.js';

export type { BillingAccount, Subscription } from '../../../generated/prisma/client.js';

/** Data access for subscriptions, billing accounts and the usage figures billing reads. */
@Injectable()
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
