import { Injectable, NotFoundException } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CacheService } from '../../common/cache/cache.service.js';
import { RedisService } from '../../common/cache/redis.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ActivityQueryService } from '../activity/activity-query.service.js';
import { getPlan, planLimits } from '../billing/plans.js';
import { UsageService, monthStart } from '../billing/usage.service.js';
import type { DailyPoint, DashboardOverview } from './dashboard.types.js';
import { DEFAULT_SECURITY, securityScore } from './security-score.js';

const CACHE_TTL_SECONDS = 30;
const DAY_MS = 86_400_000;
const FREE_PLAN = 'free';

/** Which permission reveals which section (sections the caller can't read are removed). */
const SECTION_PERMISSIONS: Record<Exclude<keyof DashboardOverview, 'generatedAt' | 'organization'>, string[]> = {
  workspaces: ['workspace:read'],
  subscription: ['billing:read'],
  storage: ['storage:read'],
  people: ['member:read'],
  departments: ['department:read'],
  teams: ['team:read'],
  roles: ['role:read'],
  apiUsage: ['apikey:read'],
  webhooks: ['webhook:read'],
  integrations: ['integration:read'],
  usage: ['billing:read'],
  security: ['security:read'],
  recentActivity: ['activity:read'],
  system: ['settings:read'],
};

const utcDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

function readVersion(): string {
  if (process.env.APP_VERSION) return process.env.APP_VERSION;
  if (process.env.npm_package_version) return process.env.npm_package_version;
  try {
    return (JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as { version?: string }).version ?? 'unknown';
  } catch {
    return 'unknown';
  }
}
const VERSION = readVersion();

/**
 * Foundation dashboard overview: one round trip for every widget. The full overview is computed
 * once per organization and cached for 30 s; each caller then sees only the sections their
 * permissions allow. Every number is real data (zero when nothing has happened yet).
 */
@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly redis: RedisService,
    private readonly usage: UsageService,
    private readonly activity: ActivityQueryService,
  ) {}

  async overview(organizationId: string, permissions: ReadonlySet<string>): Promise<DashboardOverview> {
    const full = await this.cache.wrap(`dashboard:overview:${organizationId}`, CACHE_TTL_SECONDS, () => this.compute(organizationId));
    const visible: DashboardOverview = { generatedAt: full.generatedAt, organization: full.organization };
    for (const [section, required] of Object.entries(SECTION_PERMISSIONS) as [keyof typeof SECTION_PERMISSIONS, string[]][]) {
      if (full[section] !== undefined && required.every((p) => permissions.has(p))) {
        (visible as unknown as Record<string, unknown>)[section] = full[section];
      }
    }
    return visible;
  }

  /** Drops the cached overview (e.g. after a bulk change you want reflected immediately). */
  invalidate(organizationId: string): Promise<void> {
    return this.cache.del(`dashboard:overview:${organizationId}`);
  }

  private async compute(organizationId: string): Promise<DashboardOverview> {
    const dbStarted = Date.now();
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, slug: true, createdAt: true },
    });
    const dbLatency = Date.now() - dbStarted;
    if (!org) throw new NotFoundException({ message: 'Organization not found', code: 'ORGANIZATION_NOT_FOUND' });

    const [branding, subscription, workspaces, storage, people, departments, teams, roles, apiUsage, webhooks, integrations, usage, security, recentActivity, redis] =
      await Promise.all([
        this.prisma.organizationBranding.findUnique({ where: { organizationId }, select: { logoUrl: true } }),
        this.prisma.subscription.findUnique({ where: { organizationId } }),
        this.workspaces(organizationId),
        this.storage(organizationId),
        this.people(organizationId),
        this.prisma.department.count({ where: { organizationId } }),
        this.prisma.team.count({ where: { organizationId } }),
        this.prisma.role.count({ where: { organizationId } }),
        this.apiUsage(organizationId),
        this.webhooks(organizationId),
        this.integrations(organizationId),
        this.usage.forPeriod(organizationId),
        this.security(organizationId),
        this.activity.recent(organizationId, 10),
        this.redis.ping(),
      ]);

    const planKey = subscription?.planKey ?? FREE_PLAN;
    const planName = getPlan(planKey)?.name ?? planKey;
    const limits = planLimits(planKey);
    return {
      generatedAt: new Date().toISOString(),
      organization: { ...org, logoUrl: branding?.logoUrl ?? null, planKey, planName },
      workspaces,
      subscription: subscription
        ? {
            planKey,
            planName,
            status: subscription.status,
            billingCycle: subscription.billingCycle,
            renewsAt: subscription.cancelAtPeriodEnd || subscription.status === 'CANCELED' ? null : subscription.currentPeriodEnd,
            cancelAtPeriodEnd: subscription.cancelAtPeriodEnd,
            trialEndsAt: subscription.trialEndsAt ?? null,
            seats: subscription.seats,
            source: 'subscription',
          }
        : { planKey: FREE_PLAN, planName, status: 'ACTIVE', billingCycle: null, renewsAt: null, cancelAtPeriodEnd: false, trialEndsAt: null, seats: null, source: 'free' },
      storage: { ...storage, quotaBytes: limits.storageGb === null ? null : limits.storageGb * 1024 ** 3 },
      people: { ...people, seatLimit: limits.seats },
      departments: { total: departments },
      teams: { total: teams },
      roles: { custom: roles },
      apiUsage: { ...apiUsage, callsThisMonth: usage.api_calls },
      webhooks,
      integrations,
      usage: {
        periodStart: isoDay(monthStart()),
        aiCredits: usage.ai_credits,
        voiceMinutes: usage.voice_minutes,
        whatsappMessages: usage.whatsapp_messages,
        apiCalls: usage.api_calls,
        limits: { aiCredits: limits.aiCredits, voiceMinutes: limits.voiceMinutes, whatsappMessages: limits.whatsappMessages, apiCalls: limits.apiCalls },
      },
      security,
      recentActivity,
      system: {
        database: { status: 'up', latencyMs: dbLatency },
        redis,
        uptimeSeconds: Math.round(process.uptime()),
        version: VERSION,
        nodeVersion: process.version,
      },
    };
  }

  private async workspaces(organizationId: string) {
    const groups = await this.prisma.workspace.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } });
    const n = (s: string) => groups.find((g) => g.status === s)?._count._all ?? 0;
    return { total: n('ACTIVE') + n('ARCHIVED'), active: n('ACTIVE'), archived: n('ARCHIVED') };
  }

  private async storage(organizationId: string) {
    const agg = await this.prisma.storedFile.aggregate({ where: { organizationId, deletedAt: null }, _sum: { size: true }, _count: { id: true } });
    return { usedBytes: agg._sum.size ?? 0, fileCount: agg._count.id };
  }

  private async people(organizationId: string) {
    const groups = await this.prisma.membership.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } });
    const n = (s: string) => groups.find((g) => g.status === s)?._count._all ?? 0;
    return { active: n('ACTIVE'), invited: n('INVITED'), deactivated: n('DEACTIVATED') };
  }

  /** Daily requests across the organization's API keys for the last 14 days (UTC), zero-filled. */
  private async apiUsage(organizationId: string): Promise<{ last14Days: DailyPoint[]; activeKeys: number }> {
    const today = utcDay(new Date());
    const start = new Date(today.getTime() - 13 * DAY_MS);
    const keys = await this.prisma.apiKey.findMany({ where: { organizationId }, select: { id: true, revokedAt: true, expiresAt: true } });
    const rows = keys.length
      ? await this.prisma.apiKeyUsage.findMany({ where: { apiKeyId: { in: keys.map((k) => k.id) }, date: { gte: start } }, select: { date: true, count: true, errors: true } })
      : [];
    const byDay = new Map<string, { count: number; errors: number }>();
    for (const r of rows) {
      const k = isoDay(new Date(r.date));
      const cur = byDay.get(k) ?? { count: 0, errors: 0 };
      byDay.set(k, { count: cur.count + r.count, errors: cur.errors + r.errors });
    }
    const last14Days = Array.from({ length: 14 }, (_, i) => {
      const date = isoDay(new Date(start.getTime() + i * DAY_MS));
      return { date, ...(byDay.get(date) ?? { count: 0, errors: 0 }) };
    });
    const now = new Date();
    const activeKeys = keys.filter((k) => !k.revokedAt && (!k.expiresAt || new Date(k.expiresAt) > now)).length;
    return { last14Days, activeKeys };
  }

  private async webhooks(organizationId: string) {
    const since = new Date(Date.now() - 7 * DAY_MS);
    const [endpoints, deliveries] = await Promise.all([
      this.prisma.webhook.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } }),
      this.prisma.webhookDelivery.groupBy({ by: ['status'], where: { organizationId, createdAt: { gte: since } }, _count: { _all: true } }),
    ]);
    const d = (s: string) => deliveries.find((g) => g.status === s)?._count._all ?? 0;
    const last7Days = { SUCCEEDED: d('SUCCEEDED'), FAILED: d('FAILED'), RETRYING: d('RETRYING'), PENDING: d('PENDING'), total: 0 };
    last7Days.total = last7Days.SUCCEEDED + last7Days.FAILED + last7Days.RETRYING + last7Days.PENDING;
    const finished = last7Days.SUCCEEDED + last7Days.FAILED;
    return {
      endpoints: endpoints.reduce((t, g) => t + g._count._all, 0),
      activeEndpoints: endpoints.find((g) => g.status === 'ACTIVE')?._count._all ?? 0,
      last7Days,
      successRate: finished ? Math.round((last7Days.SUCCEEDED / finished) * 1000) / 10 : null,
    };
  }

  private async integrations(organizationId: string) {
    const groups = await this.prisma.integration.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } });
    const n = (s: string) => groups.find((g) => g.status === s)?._count._all ?? 0;
    return { connected: n('CONNECTED'), errored: n('ERROR'), total: groups.reduce((t, g) => t + g._count._all, 0) };
  }

  private async security(organizationId: string) {
    const [settings, blockedIpCount, members] = await Promise.all([
      this.prisma.securitySettings.findUnique({ where: { organizationId } }),
      this.prisma.blockedIp.count({ where: { organizationId } }),
      this.prisma.membership.findMany({ where: { organizationId, status: 'ACTIVE' }, select: { user: { select: { mfaEnabledAt: true } } } }),
    ]);
    const s = settings ?? DEFAULT_SECURITY;
    const mfaEnabled = members.filter((m) => !!m.user.mfaEnabledAt).length;
    const result = securityScore({
      require2fa: s.require2fa,
      passwordMinLength: s.passwordMinLength,
      passwordRequireUpper: s.passwordRequireUpper,
      passwordRequireLower: s.passwordRequireLower,
      passwordRequireNumber: s.passwordRequireNumber,
      passwordRequireSymbol: s.passwordRequireSymbol,
      sessionTimeoutMinutes: s.sessionTimeoutMinutes ?? null,
      ipAllowlist: s.ipAllowlist,
      allowedDomains: s.allowedDomains,
      ssoEnabled: s.ssoEnabled,
      blockedIpCount,
      mfaEnabled,
      activeMembers: members.length,
    });
    return { ...result, mfaAdoption: { enabled: mfaEnabled, total: members.length } };
  }
}
