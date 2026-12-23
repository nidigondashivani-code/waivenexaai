import { PrismaService } from '#app/prisma/prisma.service.js';
import { ilike, pageArgs, type PaginationQueryDto } from '#app/dto/common/pagination.js';

export class SuperAdminRepository {
  constructor(private readonly prisma: PrismaService) {}

  async dashboardMetrics() {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [
      totalOrganizations,
      activeOrganizations,
      totalUsers,
      activeSubscriptions,
      trialUsers,
      monthlyRevenueAgg,
      monthlyCreditsAgg,
      voiceCalls,
      voiceAgents,
      activeAgents,
    ] = await Promise.all([
      this.prisma.organization.count(),
      this.prisma.organization.count({ where: { status: 'ACTIVE' } }),
      this.prisma.user.count(),
      this.prisma.subscription.count({ where: { status: 'ACTIVE' } }),
      this.prisma.subscription.count({ where: { status: 'TRIALING' } }),
      this.prisma.paymentTransaction.aggregate({
        where: { status: 'CAPTURED', createdAt: { gte: monthStart } },
        _sum: { amount: true },
      }),
      this.prisma.creditTransaction.aggregate({
        where: { kind: 'USAGE', createdAt: { gte: monthStart } },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.voiceCall.count(),
      this.prisma.voiceAgent.count(),
      this.prisma.voiceAgent.count({ where: { status: 'PUBLISHED' } }),
    ]);

    return {
      totalOrganizations,
      activeOrganizations,
      totalUsers,
      activeSubscriptions,
      trialUsers,
      monthlyRevenue: monthlyRevenueAgg._sum.amount ?? 0,
      aiCreditsConsumed: monthlyCreditsAgg._sum.amount ?? 0,
      aiRequestsProcessed: monthlyCreditsAgg._count._all ?? 0,
      aiCallsProcessed: voiceCalls,
      voiceAgents,
      activeAgents,
    };
  }

  async organizations(q: PaginationQueryDto & { search?: string; status?: string }) {
    const where = {
      ...(q.search ? { OR: [{ name: ilike(q.search) }, { slug: ilike(q.search) }] } : {}),
      ...(q.status ? { status: q.status } : {}),
    };
    return Promise.all([
      this.prisma.organization.findMany({
        where,
        include: {
          subscription: { select: { planKey: true, status: true, billingCycle: true, currentPeriodEnd: true } },
          creditWallet: { select: { allocatedCredits: true, purchasedCredits: true, usedCredits: true } },
          memberships: { where: { role: 'OWNER', status: 'ACTIVE' }, take: 1, select: { user: { select: { id: true, name: true, email: true } } } },
          _count: { select: { memberships: true, voiceAgents: true } },
        },
        orderBy: { createdAt: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.organization.count({ where }),
    ]);
  }

  async organizationDetail(id: string) {
    const now = Date.now();
    const dayAgo = new Date(now - 86_400_000);
    const weekAgo = new Date(now - 7 * 86_400_000);
    const monthAgo = new Date(now - 30 * 86_400_000);
    const [org, agentsCount, leadsCount, payments, usage, creditTxs, voiceCalls, dailyUsage, weeklyUsage, monthlyUsage] = await Promise.all([
      this.prisma.organization.findUnique({
        where: { id },
        include: {
          subscription: true,
          creditWallet: true,
          memberships: { include: { user: { select: { id: true, name: true, email: true, phone: true, status: true, lastLoginAt: true, createdAt: true } } } },
        },
      }),
      this.prisma.voiceAgent.count({ where: { organizationId: id } }),
      this.prisma.lead.count({ where: { organizationId: id } }),
      this.prisma.paymentTransaction.findMany({ where: { organizationId: id }, orderBy: { createdAt: 'desc' }, take: 20 }),
      this.prisma.creditTransaction.aggregate({ where: { organizationId: id, kind: 'USAGE' }, _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.creditTransaction.findMany({
        where: { organizationId: id },
        include: { user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.prisma.voiceCall.aggregate({ where: { organizationId: id }, _sum: { durationSec: true } }),
      this.prisma.creditTransaction.aggregate({ where: { organizationId: id, kind: 'USAGE', createdAt: { gte: dayAgo } }, _sum: { amount: true } }),
      this.prisma.creditTransaction.aggregate({ where: { organizationId: id, kind: 'USAGE', createdAt: { gte: weekAgo } }, _sum: { amount: true } }),
      this.prisma.creditTransaction.aggregate({ where: { organizationId: id, kind: 'USAGE', createdAt: { gte: monthAgo } }, _sum: { amount: true } }),
    ]);
    if (!org) return null;
    const callsCount = await this.prisma.voiceCall.count({ where: { organizationId: id } });
    return {
      org,
      agentsCount,
      leadsCount,
      payments,
      creditTxs,
      aiUsage: {
        credits: usage._sum.amount ?? 0,
        requests: usage._count._all ?? 0,
        calls: callsCount,
        voiceMinutes: Math.round((voiceCalls._sum.durationSec ?? 0) / 60),
        daily: dailyUsage._sum.amount ?? 0,
        weekly: weeklyUsage._sum.amount ?? 0,
        monthly: monthlyUsage._sum.amount ?? 0,
      },
    };
  }

  async usersPage(q: PaginationQueryDto & { search?: string }) {
    const where = q.search ? { OR: [{ name: ilike(q.search) }, { email: ilike(q.search) }] } : {};
    return Promise.all([
      this.prisma.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          email: true,
          status: true,
          platformRole: true,
          lastLoginAt: true,
          createdAt: true,
          memberships: { take: 1, select: { role: true, organization: { select: { id: true, name: true } } } },
        },
        orderBy: { createdAt: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.user.count({ where }),
    ]);
  }

  async setUserStatus(userId: string, status: 'ACTIVE' | 'SUSPENDED') {
    return this.prisma.user.update({ where: { id: userId }, data: { status }, select: { id: true, email: true, status: true } });
  }

  async subscriptionsPage(q: PaginationQueryDto) {
    return Promise.all([
      this.prisma.subscription.findMany({
        include: { organization: { select: { id: true, name: true, status: true } } },
        orderBy: { updatedAt: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.subscription.count(),
    ]);
  }

  async createPlan(data: {
    key: string;
    name: string;
    description?: string;
    price: number;
    currency?: string;
    monthlyCredits: number;
    voiceMinutes?: number;
    teamLimit?: number | null;
    maxAgents?: number | null;
    maxDocuments?: number | null;
    trialDays?: number;
    features?: string[];
    limitations?: string[];
    voiceCloningEnabled?: boolean;
    whatsappEnabled?: boolean;
    multipleAgentsEnabled?: boolean;
    bulkCallingEnabled?: boolean;
    automationEnabled?: boolean;
    apiAccessEnabled?: boolean;
  }) {
    return this.prisma.subscriptionPlan.create({
      data: {
        key: data.key,
        name: data.name,
        description: data.description ?? null,
        price: data.price,
        currency: data.currency ?? 'INR',
        monthlyCredits: data.monthlyCredits,
        voiceMinutes: data.voiceMinutes ?? 500,
        teamLimit: data.teamLimit ?? null,
        maxAgents: data.maxAgents ?? null,
        maxDocuments: data.maxDocuments ?? null,
        trialDays: data.trialDays ?? 0,
        features: data.features ?? [],
        limitations: data.limitations ?? [],
        voiceCloningEnabled: data.voiceCloningEnabled ?? false,
        whatsappEnabled: data.whatsappEnabled ?? false,
        multipleAgentsEnabled: data.multipleAgentsEnabled ?? false,
        bulkCallingEnabled: data.bulkCallingEnabled ?? false,
        automationEnabled: data.automationEnabled ?? false,
        apiAccessEnabled: data.apiAccessEnabled ?? false,
        active: true,
      },
    });
  }

  async creditsOverview(q: PaginationQueryDto) {
    const [wallets, txRows, txTotal] = await Promise.all([
      this.prisma.creditWallet.aggregate({ _sum: { allocatedCredits: true, purchasedCredits: true, usedCredits: true } }),
      this.prisma.creditTransaction.findMany({
        include: { organization: { select: { id: true, name: true } }, user: { select: { id: true, name: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.creditTransaction.count(),
    ]);
    const allocated = wallets._sum.allocatedCredits ?? 0;
    const purchased = wallets._sum.purchasedCredits ?? 0;
    const used = wallets._sum.usedCredits ?? 0;
    return {
      summary: {
        totalGenerated: allocated + purchased,
        totalUsed: used,
        totalRemaining: Math.max(0, allocated + purchased - used),
      },
      transactions: txRows,
      totalTransactions: txTotal,
    };
  }

  /** AI usage across every organization: credits and requests this month, by feature and by organization. */
  async aiUsage() {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const usage = { kind: 'USAGE', createdAt: { gte: monthStart } };
    const [month, allTime, byFeature, byOrganization, wallets, callUsage] = await Promise.all([
      this.prisma.creditTransaction.aggregate({ where: usage, _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.creditTransaction.aggregate({ where: { kind: 'USAGE' }, _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.creditTransaction.groupBy({ by: ['feature'], where: usage, _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.creditTransaction.groupBy({ by: ['organizationId'], where: usage, _sum: { amount: true }, _count: { _all: true } }),
      this.prisma.creditWallet.aggregate({ _sum: { allocatedCredits: true, purchasedCredits: true, usedCredits: true } }),
      this.prisma.voiceCallUsage.aggregate({ where: { createdAt: { gte: monthStart } }, _sum: { durationMinutes: true }, _count: { _all: true } }),
    ]);
    const top = [...byOrganization].sort((a, b) => (b._sum.amount ?? 0) - (a._sum.amount ?? 0)).slice(0, 10);
    const names = top.length
      ? await this.prisma.organization.findMany({ where: { id: { in: top.map((t) => t.organizationId) } }, select: { id: true, name: true } })
      : [];
    const available = (wallets._sum.allocatedCredits ?? 0) + (wallets._sum.purchasedCredits ?? 0);
    return {
      periodStart: monthStart,
      creditsConsumed: month._sum.amount ?? 0,
      requests: month._count._all ?? 0,
      creditsConsumedAllTime: allTime._sum.amount ?? 0,
      requestsAllTime: allTime._count._all ?? 0,
      creditsAllocated: available,
      creditsRemaining: Math.max(0, available - (wallets._sum.usedCredits ?? 0)),
      callsThisMonth: callUsage._count._all ?? 0,
      callMinutesThisMonth: callUsage._sum.durationMinutes ?? 0,
      byFeature: byFeature
        .map((f) => ({ feature: f.feature, credits: f._sum.amount ?? 0, requests: f._count._all ?? 0 }))
        .sort((a, b) => b.credits - a.credits),
      topOrganizations: top.map((t) => ({
        organizationId: t.organizationId,
        name: names.find((n) => n.id === t.organizationId)?.name ?? 'Unknown organization',
        credits: t._sum.amount ?? 0,
        requests: t._count._all ?? 0,
      })),
    };
  }

  async analyticsData() {
    const now = Date.now();
    const dayAgo = new Date(now - 86_400_000);
    const monthAgo = new Date(now - 30 * 86_400_000);
    const yearAgo = new Date(now - 365 * 86_400_000);
    const [dailyRev, monthlyRev, yearlyRev, subsByStatus, recentPayments, failedPayments, voiceAgents, publishedAgents, voiceCalls, voiceCallsCount, totalRev, voices, voiceClones] = await Promise.all([
      this.prisma.paymentTransaction.aggregate({ where: { status: 'CAPTURED', createdAt: { gte: dayAgo } }, _sum: { amount: true } }),
      this.prisma.paymentTransaction.aggregate({ where: { status: 'CAPTURED', createdAt: { gte: monthAgo } }, _sum: { amount: true } }),
      this.prisma.paymentTransaction.aggregate({ where: { status: 'CAPTURED', createdAt: { gte: yearAgo } }, _sum: { amount: true } }),
      this.prisma.subscription.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.paymentTransaction.findMany({ orderBy: { createdAt: 'desc' }, take: 20, include: { organization: { select: { id: true, name: true } } } }),
      this.prisma.paymentTransaction.count({ where: { status: 'FAILED' } }),
      this.prisma.voiceAgent.count(),
      this.prisma.voiceAgent.count({ where: { status: 'PUBLISHED' } }),
      this.prisma.voiceCall.aggregate({ _sum: { durationSec: true } }),
      this.prisma.voiceCall.count(),
      this.prisma.paymentTransaction.aggregate({ where: { status: 'CAPTURED' }, _sum: { amount: true } }),
      this.prisma.voice.count(),
      this.prisma.voiceClone.count(),
    ]);
    return {
      revenue: {
        total: totalRev._sum.amount ?? 0,
        daily: dailyRev._sum.amount ?? 0,
        monthly: monthlyRev._sum.amount ?? 0,
        yearly: yearlyRev._sum.amount ?? 0,
      },
      subscriptionsByStatus: Object.fromEntries(subsByStatus.map((s) => [s.status, s._count._all])),
      failedPayments,
      recentPayments,
      voice: {
        totalVoices: voices,
        voiceClones,
        totalAgents: voiceAgents,
        activeAgents: publishedAgents,
        totalCalls: voiceCallsCount,
        totalMinutes: Math.round((voiceCalls._sum.durationSec ?? 0) / 60),
      },
    };
  }

  async features() {
    return this.prisma.featureManagement.findMany({ orderBy: { key: 'asc' } });
  }

  async upsertFeature(key: string, data: { name: string; description?: string; enabled: boolean; availablePlans: string[]; usageLimit?: number | null }) {
    return this.prisma.featureManagement.upsert({
      where: { key },
      create: { key, name: data.name, description: data.description ?? null, enabled: data.enabled, availablePlans: data.availablePlans, usageLimit: data.usageLimit ?? null },
      update: { name: data.name, description: data.description ?? null, enabled: data.enabled, availablePlans: data.availablePlans, usageLimit: data.usageLimit ?? null },
    });
  }
}
