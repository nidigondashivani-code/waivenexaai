import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from '#app/utils/http-exceptions.js';
import { paginated } from '#app/dto/common/pagination.js';
import { getPlan } from '#app/constants/billing/plans.js';
import { CREDIT_FEATURES } from '#app/constants/billing/credits.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import type { AuditService } from '#app/services/audit/audit.service.js';
import type { DomainEventsService } from '#app/events/domain-events.service.js';
import { remainingCredits, type CreditService } from '#app/services/billing/credit.service.js';
import type { PlatformOrganizationRow, PlatformRepository } from '#app/repositories/platform/platform.repository.js';
import type { GrantCreditsDto, ListPlatformOrganizationsQueryDto, PlatformAuditQueryDto, UpdatePlanDto } from '#app/dto/platform/platform.dto.js';

const MODULE = 'platform';
const DAY = 86_400_000;
const SETTING_KEY = /^[a-z][a-zA-Z0-9_.-]{1,59}$/;

function organizationView(o: PlatformOrganizationRow) {
  const planKey = o.subscription?.planKey ?? 'free';
  return {
    id: o.id,
    name: o.name,
    slug: o.slug,
    industry: o.industry ?? null,
    country: o.country ?? null,
    status: o.status,
    suspendedAt: o.suspendedAt ?? null,
    suspendedReason: o.suspendedReason ?? null,
    members: o._count.memberships,
    plan: { key: planKey, name: getPlan(planKey)?.name ?? planKey, status: o.subscription?.status ?? 'ACTIVE', billingCycle: o.subscription?.billingCycle ?? 'MONTHLY', currentPeriodEnd: o.subscription?.currentPeriodEnd ?? null },
    credits: o.creditWallet
      ? { allocated: o.creditWallet.allocatedCredits, purchased: o.creditWallet.purchasedCredits, used: o.creditWallet.usedCredits, remaining: remainingCredits(o.creditWallet), expired: o.creditWallet.expiredCredits }
      : null,
    createdAt: o.createdAt,
  };
}

/**
 * The platform administrator's side of the product (GAVOX AI staff): every organization, suspension,
 * the plan catalog, platform-wide analytics, audit logs and settings. Nothing here is scoped to one
 * organization, so every route that reaches this service is guarded by `requirePlatformAdmin`.
 */
export class PlatformService {
  constructor(
    private readonly repo: PlatformRepository,
    private readonly credits: CreditService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  /** 403 PLATFORM_ADMIN_REQUIRED unless the user is a platform administrator (read on every request). */
  async assertAdmin(userId: string): Promise<void> {
    if ((await this.repo.platformRole(userId)) !== 'SUPER_ADMIN') {
      throw new ForbiddenException({ message: 'Platform administrator access required', code: 'PLATFORM_ADMIN_REQUIRED' });
    }
  }

  /** Platform sign-in only accepts administrators; anyone else gets the same answer as a wrong password. */
  async assertAdminEmail(email: unknown): Promise<void> {
    const ok = typeof email === 'string' && (await this.repo.isPlatformAdminEmail(email.trim().toLowerCase()));
    if (!ok) throw new UnauthorizedException({ message: 'Invalid email or password', code: 'INVALID_CREDENTIALS' });
  }

  // ── Analytics ───────────────────────────────────────────────────────────

  async overview() {
    const now = Date.now();
    const month = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));
    const [byStatus, newOrganizations, users, activeUsers, subs, usage] = await Promise.all([
      this.repo.organizationsByStatus(),
      this.repo.organizationsCreatedSince(new Date(now - 30 * DAY)),
      this.repo.users(),
      this.repo.activeUsersSince(new Date(now - 30 * DAY)),
      this.repo.subscriptionsByPlan(),
      this.repo.creditUsageSince(month),
    ]);
    const status = Object.fromEntries(byStatus.map((s) => [s.status, s._count._all]));
    const total = byStatus.reduce((t, s) => t + s._count._all, 0);
    const plans = new Map<string, number>();
    for (const s of subs) plans.set(s.planKey, (plans.get(s.planKey) ?? 0) + s._count._all);
    const subscribed = subs.reduce((t, s) => t + s._count._all, 0);
    // Organizations that never opened billing have no subscription row yet: they are on Free.
    plans.set('free', (plans.get('free') ?? 0) + Math.max(0, total - subscribed));
    return {
      generatedAt: new Date(),
      organizations: { total, active: status.ACTIVE ?? 0, suspended: status.SUSPENDED ?? 0, newLast30Days: newOrganizations },
      users: { total: users, activeLast30Days: activeUsers },
      subscriptions: {
        byPlan: [...plans.entries()].map(([key, organizations]) => ({ key, name: getPlan(key)?.name ?? key, organizations })).sort((a, b) => b.organizations - a.organizations),
        pastDue: subs.filter((s) => s.status === 'PAST_DUE').reduce((t, s) => t + s._count._all, 0),
        paid: subs.filter((s) => s.planKey !== 'free').reduce((t, s) => t + s._count._all, 0),
      },
      ai: {
        periodStart: month,
        requests: usage.reduce((t, u) => t + u._count._all, 0),
        creditsUsed: usage.reduce((t, u) => t + (u._sum.amount ?? 0), 0),
        byFeature: usage.map((u) => ({
          feature: u.feature,
          label: (CREDIT_FEATURES as Record<string, { label: string }>)[u.feature]?.label ?? u.feature,
          requests: u._count._all,
          credits: u._sum.amount ?? 0,
        })),
      },
    };
  }

  // ── Organizations ───────────────────────────────────────────────────────

  async organizations(q: ListPlatformOrganizationsQueryDto) {
    const [rows, total] = await this.repo.organizationsPage(q);
    return paginated(rows.map(organizationView), total, q);
  }

  private async require(id: string): Promise<PlatformOrganizationRow> {
    const org = await this.repo.organization(id);
    if (!org) throw new NotFoundException({ message: 'Organization not found', code: 'ORGANIZATION_NOT_FOUND' });
    return org;
  }

  async organization(id: string) {
    const org = await this.require(id);
    const [owners, members] = await Promise.all([this.repo.owners(id), this.repo.membersByStatus(id)]);
    const count = Object.fromEntries(members.map((m) => [m.status, m._count._all]));
    return {
      ...organizationView(org),
      legalName: org.legalName ?? null,
      website: org.website ?? null,
      timezone: org.timezone,
      currency: org.currency,
      owners: owners.map((o) => ({ id: o.user.id, name: o.user.name, email: o.user.email, avatarUrl: o.user.avatarUrl ?? null })),
      people: { active: count.ACTIVE ?? 0, invited: count.INVITED ?? 0, deactivated: count.DEACTIVATED ?? 0 },
    };
  }

  async suspend(id: string, reason: string) {
    const before = await this.require(id);
    if (before.status === 'SUSPENDED') throw new ConflictException({ message: 'This organization is already suspended', code: 'ORGANIZATION_SUSPENDED' });
    const after = await this.repo.setStatus(id, { status: 'SUSPENDED', suspendedAt: new Date(), suspendedReason: reason });
    await this.audit.updated(MODULE, 'Organization', { id, status: before.status, suspendedReason: before.suspendedReason }, { id, status: after.status, suspendedReason: after.suspendedReason }, id);
    this.events.publish('organization.suspended', id, { name: after.name, reason }, { target: { type: 'organization', id } });
    return organizationView(after);
  }

  async reactivate(id: string) {
    const before = await this.require(id);
    if (before.status !== 'SUSPENDED') throw new ConflictException({ message: 'This organization is not suspended', code: 'ORGANIZATION_NOT_SUSPENDED' });
    const after = await this.repo.setStatus(id, { status: 'ACTIVE', suspendedAt: null, suspendedReason: null });
    await this.audit.updated(MODULE, 'Organization', { id, status: before.status, suspendedReason: before.suspendedReason }, { id, status: after.status, suspendedReason: null }, id);
    this.events.publish('organization.reactivated', id, { name: after.name }, { target: { type: 'organization', id } });
    return organizationView(after);
  }

  async grantCredits(id: string, dto: GrantCreditsDto, adminId: string) {
    await this.require(id);
    return this.credits.grant(id, dto.amount, dto.reason ?? null, adminId);
  }

  // ── Plans ───────────────────────────────────────────────────────────────

  async plans() {
    return { plans: await this.credits.plans() };
  }

  async updatePlan(key: string, dto: UpdatePlanDto) {
    const { userLimit, ...rest } = dto;
    const patch = { ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== undefined)), ...(userLimit !== undefined ? { teamLimit: userLimit } : {}) };
    if (!Object.keys(patch).length) throw new BadRequestException({ message: 'Nothing to change', code: 'EMPTY_UPDATE' });
    const before = (await this.credits.plans()).find((p) => p.key === key);
    const after = await this.credits.updatePlan(key, patch);
    if (before) await this.audit.updated(MODULE, 'SubscriptionPlan', before, after, null);
    return after;
  }

  // ── Audit ───────────────────────────────────────────────────────────────

  async auditLogs(q: PlatformAuditQueryDto) {
    const [rows, total] = await this.repo.auditPage(q);
    const names = new Map((await this.repo.organizationNames([...new Set(rows.flatMap((r) => (r.organizationId ? [r.organizationId] : [])))])).map((o) => [o.id, o.name]));
    return paginated(
      rows.map((r) => ({
        id: r.id,
        organization: r.organizationId ? { id: r.organizationId, name: names.get(r.organizationId) ?? null } : null,
        module: r.module,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        changedFields: r.changedFields,
        actor: { userId: r.actorUserId, apiKeyId: r.actorApiKeyId, label: r.actorLabel },
        ip: r.ip,
        browser: r.browser,
        requestId: r.requestId,
        createdAt: r.createdAt,
      })),
      total,
      q,
    );
  }

  // ── Settings ────────────────────────────────────────────────────────────

  async settings() {
    const rows = await this.repo.settings();
    return { settings: Object.fromEntries(rows.map((r) => [r.key, r.value])), updatedAt: rows.reduce<Date | null>((latest, r) => (!latest || r.updatedAt > latest ? r.updatedAt : latest), null) };
  }

  async updateSettings(settings: Record<string, unknown>, adminId: string) {
    const entries = Object.entries(settings);
    if (entries.length > 50) throw new BadRequestException({ message: 'At most 50 settings can be changed at once', code: 'TOO_MANY_SETTINGS' });
    const invalid = entries.filter(([key]) => !SETTING_KEY.test(key)).map(([key]) => key);
    if (invalid.length) throw new BadRequestException({ message: 'Setting keys must start with a lower-case letter and use letters, digits, dots, dashes or underscores', code: 'SETTING_KEY_INVALID', details: { keys: invalid } });
    const before = await this.settings();
    for (const [key, value] of entries) {
      if (value === null) await this.repo.removeSetting(key);
      else await this.repo.setSetting(key, value as Prisma.InputJsonValue, adminId);
    }
    const after = await this.settings();
    await this.audit.updated(MODULE, 'PlatformSettings', { id: 'platform', ...before.settings }, { id: 'platform', ...after.settings }, null);
    return after;
  }
}
