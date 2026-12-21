import { NotFoundException } from '#app/utils/http-exceptions.js';
import { paginated, type PaginationQueryDto } from '#app/dto/common/pagination.js';
import { getPlan, type BillingCycleName } from '#app/constants/billing/plans.js';
import { remainingCredits, type CreditService } from '#app/services/billing/credit.service.js';
import type { BillingService } from '#app/services/billing/billing.service.js';
import { addMonths } from '#app/services/billing/billing.service.js';
import type { AuditService } from '#app/services/audit/audit.service.js';
import type { PlatformService } from '#app/services/platform/platform.service.js';
import type { SuperAdminRepository } from '#app/repositories/platform/super-admin.repository.js';

const DEFAULT_FEATURES = [
  { key: 'voice_cloning', name: 'Voice Cloning', description: 'Instant and custom AI voice cloning', enabled: true, availablePlans: ['professional', 'business', 'enterprise'], usageLimit: null },
  { key: 'whatsapp_integration', name: 'WhatsApp Integration', description: 'WhatsApp Business AI messaging and campaigns', enabled: true, availablePlans: ['business', 'enterprise'], usageLimit: null },
  { key: 'multiple_agents', name: 'Multiple AI Agents', description: 'Create and deploy multiple custom AI voice agents', enabled: true, availablePlans: ['professional', 'business', 'enterprise'], usageLimit: null },
  { key: 'bulk_calling', name: 'Bulk Calling', description: 'High-volume outbound AI calling campaigns', enabled: true, availablePlans: ['enterprise'], usageLimit: null },
  { key: 'workflow_automation', name: 'Workflow Automation', description: 'Automated AI triggers, approvals, and webhooks', enabled: true, availablePlans: ['professional', 'business', 'enterprise'], usageLimit: null },
];

export class SuperAdminService {
  private seededFeatures = false;

  constructor(
    private readonly repo: SuperAdminRepository,
    private readonly platform: PlatformService,
    private readonly credits: CreditService,
    private readonly audit: AuditService,
    private readonly billing?: BillingService,
  ) {}

  async dashboard() {
    const [metrics, analytics] = await Promise.all([this.repo.dashboardMetrics(), this.repo.analyticsData()]);
    return { stats: metrics, analytics };
  }

  async organizations(q: PaginationQueryDto & { search?: string; status?: string }) {
    const [rows, total] = await this.repo.organizations(q);
    return paginated(
      rows.map((o) => {
        const owner = o.memberships[0]?.user ?? null;
        const planKey = o.subscription?.planKey ?? 'free';
        const totalCredits = o.creditWallet ? o.creditWallet.allocatedCredits + o.creditWallet.purchasedCredits : 0;
        const usedCredits = o.creditWallet?.usedCredits ?? 0;
        const remCredits = o.creditWallet ? remainingCredits(o.creditWallet) : 0;
        return {
          id: o.id,
          name: o.name,
          slug: o.slug,
          ownerName: owner?.name ?? '—',
          ownerEmail: owner?.email ?? '—',
          email: owner?.email ?? '—',
          plan: getPlan(planKey)?.name ?? planKey,
          planKey,
          subscriptionStatus: o.subscription?.status ?? 'TRIALING',
          status: o.status,
          credits: remCredits,
          totalCredits,
          usedCredits,
          remainingCredits: remCredits,
          totalUsers: o._count.memberships,
          members: o._count.memberships,
          aiAgents: o._count.voiceAgents,
          createdAt: o.createdAt,
        };
      }),
      total,
      q,
    );
  }

  async organization(id: string) {
    const detail = await this.repo.organizationDetail(id);
    if (!detail) throw new NotFoundException({ message: 'Organization not found', code: 'ORG_NOT_FOUND' });
    const { org, agentsCount, leadsCount, payments, creditTxs, aiUsage } = detail;
    const owner = org.memberships.find((m) => m.role === 'OWNER')?.user ?? null;
    const planKey = org.subscription?.planKey ?? 'free';
    const totalCredits = org.creditWallet ? org.creditWallet.allocatedCredits + org.creditWallet.purchasedCredits : 0;
    return {
      organization: { id: org.id, name: org.name, slug: org.slug, website: org.website, country: org.country, status: org.status, createdAt: org.createdAt },
      owner,
      employees: org.memberships.map((m) => ({ ...m.user, role: m.role, membershipStatus: m.status, lastActivity: m.user.lastLoginAt })),
      subscription: org.subscription
        ? {
            ...org.subscription,
            planName: getPlan(planKey)?.name ?? planKey,
            startDate: org.subscription.currentPeriodStart,
            expiryDate: org.subscription.trialEndsAt ?? org.subscription.currentPeriodEnd,
            nextBillingDate: org.subscription.currentPeriodEnd,
            stripeCustomerId: org.subscription.provider === 'stripe' ? org.subscription.providerCustomerId : null,
            stripeSubscriptionId: org.subscription.provider === 'stripe' ? org.subscription.providerSubscriptionId : null,
          }
        : null,
      credits: org.creditWallet
        ? {
            ...org.creditWallet,
            totalCredits,
            remainingCredits: remainingCredits(org.creditWallet),
            monthlyAllocation: org.creditWallet.allocatedCredits,
            transactions: creditTxs,
          }
        : null,
      aiUsage,
      agentsCreated: agentsCount,
      leadsGenerated: leadsCount,
      paymentHistory: payments,
    };
  }

  async updateOrganizationStatus(id: string, status: 'ACTIVE' | 'SUSPENDED' | 'BLOCKED', reason?: string) {
    if (status === 'ACTIVE') return this.platform.reactivate(id);
    return this.platform.suspend(id, reason ?? (status === 'BLOCKED' ? 'Blocked by Super Admin' : 'Suspended by Super Admin'));
  }

  async changeOrganizationPlan(id: string, planKey: string, billingCycle: BillingCycleName = 'MONTHLY', actorId: string) {
    const plan = getPlan(planKey);
    if (!plan) throw new NotFoundException({ message: 'Subscription plan not found', code: 'PLAN_NOT_FOUND' });
    const now = new Date();
    const end = addMonths(now, billingCycle === 'YEARLY' ? 12 : 1);
    const sub = this.billing
      ? await this.billing.activateFromGateway(id, {
          planKey,
          billingCycle,
          provider: 'manual',
          providerSubscriptionId: `admin_${actorId.slice(0, 8)}`,
          providerCustomerId: null,
          periodStart: now,
          periodEnd: end,
          payment: null,
        })
      : null;
    await this.credits.startPeriod(id, planKey, now, end);
    await this.audit.updated('platform', 'Subscription', { id } as Record<string, unknown>, { id, organizationId: id, planKey, billingCycle, actorId }, id);
    return { subscription: sub, planKey, planName: plan.name };
  }

  async users(q: PaginationQueryDto & { search?: string }) {
    const [rows, total] = await this.repo.usersPage(q);
    return paginated(
      rows.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.platformRole === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : u.memberships[0]?.role ?? 'USER',
        organization: u.memberships[0]?.organization?.name ?? (u.platformRole === 'SUPER_ADMIN' ? 'GAVOX Platform' : '—'),
        organizationId: u.memberships[0]?.organization?.id ?? null,
        status: u.status,
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
      })),
      total,
      q,
    );
  }

  async updateUserStatus(userId: string, status: 'ACTIVE' | 'SUSPENDED', actorId: string) {
    void actorId;
    const updated = await this.repo.setUserStatus(userId, status);
    await this.audit.updated('platform', 'User', { id: updated.id, status: 'previous' } as Record<string, unknown>, { id: updated.id, status, actorId }, null);
    return updated;
  }

  async subscriptions(q: PaginationQueryDto) {
    const [rows, total] = await this.repo.subscriptionsPage(q);
    return paginated(
      rows.map((s) => ({
        id: s.id,
        organizationId: s.organizationId,
        organizationName: s.organization.name,
        planKey: s.planKey,
        planName: getPlan(s.planKey)?.name ?? s.planKey,
        status: s.status,
        billingCycle: s.billingCycle,
        startDate: s.currentPeriodStart,
        renewalDate: s.currentPeriodEnd,
        stripeCustomerId: s.provider === 'stripe' ? s.providerCustomerId : null,
        stripeSubscriptionId: s.provider === 'stripe' ? s.providerSubscriptionId : null,
        provider: s.provider,
      })),
      total,
      q,
    );
  }

  async createPlan(input: Parameters<SuperAdminRepository['createPlan']>[0], actorId: string) {
    void actorId;
    const created = await this.repo.createPlan(input);
    await this.credits.reloadPlans();
    await this.audit.created('platform', 'SubscriptionPlan', { ...created, actorId }, null);
    return created;
  }

  async updatePlan(idOrKey: string, patch: Record<string, unknown>, actorId: string) {
    void actorId;
    const row = await this.credits.planRowByIdOrKey(idOrKey);
    if (!row) throw new NotFoundException({ message: 'Plan not found', code: 'PLAN_NOT_FOUND' });
    const updated = await this.platform.updatePlan(row.key, patch as Parameters<PlatformService['updatePlan']>[1]);
    await this.audit.updated('platform', 'SubscriptionPlan', { id: row.id, key: row.key } as Record<string, unknown>, { id: row.id, ...patch, actorId }, null);
    return updated;
  }

  async creditsOverview(q: PaginationQueryDto) {
    const data = await this.repo.creditsOverview(q);
    return {
      summary: data.summary,
      transactions: paginated(
        data.transactions.map((t) => ({
          id: t.id,
          organizationId: t.organizationId,
          organizationName: t.organization.name,
          feature: t.feature,
          kind: t.kind,
          creditsUsed: t.amount,
          user: t.user?.name ?? t.user?.email ?? 'System',
          createdAt: t.createdAt,
        })),
        data.totalTransactions,
        q,
      ),
    };
  }

  async addCredits(organizationId: string, amount: number, reason: string, actorId: string) {
    return this.platform.grantCredits(organizationId, { amount, reason }, actorId);
  }

  async analytics() {
    return this.repo.analyticsData();
  }

  async features() {
    if (!this.seededFeatures) {
      const existing = await this.repo.features();
      const keys = new Set(existing.map((f) => f.key));
      for (const f of DEFAULT_FEATURES) {
        if (!keys.has(f.key)) await this.repo.upsertFeature(f.key, f);
      }
      this.seededFeatures = true;
    }
    return { features: await this.repo.features() };
  }

  async updateFeature(key: string, body: { name: string; description?: string; enabled: boolean; availablePlans: string[]; usageLimit?: number | null }, actorId: string) {
    void actorId;
    const updated = await this.repo.upsertFeature(key, body);
    await this.audit.updated('platform', 'FeatureManagement', { id: updated.id, key } as Record<string, unknown>, { id: updated.id, ...body, actorId }, null);
    return updated;
  }
}
