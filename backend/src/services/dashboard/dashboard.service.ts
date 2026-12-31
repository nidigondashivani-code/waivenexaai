import { NotFoundException } from '#app/utils/http-exceptions.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CacheService } from '#app/services/cache/cache.service.js';
import { RedisService } from '#app/services/cache/redis.service.js';
import { ActivityQueryService } from '#app/services/activity/activity-query.service.js';
import { getPlan, planLimits } from '#app/constants/billing/plans.js';
import { UsageService, monthStart } from '#app/services/billing/usage.service.js';
import { DashboardRepository, type StatusCount } from '#app/repositories/dashboard/dashboard.repository.js';
import type { DailyPoint, DashboardOverview } from '#app/interfaces/dashboard/dashboard.types.js';
import { DEFAULT_SECURITY, securityScore } from '#app/utils/dashboard/security-score.js';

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
const countOf = (groups: StatusCount[], status: string) => groups.find((g) => g.status === status)?.count ?? 0;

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
export class DashboardService {
  constructor(
    private readonly repo: DashboardRepository,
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
    const [orgResult, dashboardParts] = await Promise.all([
      this.repo
        .organization(organizationId)
        .then((org) => ({ org, dbLatency: Date.now() - dbStarted })),
      Promise.all([
        this.repo.branding(organizationId),
        this.repo.subscription(organizationId),
        this.workspaces(organizationId),
        this.storage(organizationId),
        this.people(organizationId),
        this.repo.countDepartments(organizationId),
        this.repo.countTeams(organizationId),
        this.repo.countRoles(organizationId),
        this.apiUsage(organizationId),
        this.webhooks(organizationId),
        this.integrations(organizationId),
        this.usage.forPeriod(organizationId),
        this.security(organizationId),
        this.activity.recent(organizationId, 10),
        this.repo.recentAgentSessions(organizationId, 8),
        this.repo.recentAgentCalls(organizationId, 8),
        this.redis.ping(),
      ]),
    ]);

    const { org, dbLatency } = orgResult;
    if (!org) throw new NotFoundException({ message: 'Organization not found', code: 'ORGANIZATION_NOT_FOUND' });

    const [branding, subscription, workspaces, storage, people, departments, teams, roles, apiUsage, webhooks, integrations, usage, security, orgActivity, agentSessions, agentCalls, redis] = dashboardParts;

    const agentEvents = [
      ...agentSessions.map((s) => {
        const agentName = s.agent?.name ?? 'AI Agent';
        const customer = s.customerName || s.customerPhone || 'Caller';
        const preview = s.summary ? `: "${s.summary.slice(0, 90)}${s.summary.length > 90 ? '…' : ''}"` : '';
        return {
          id: `session-${s.id}`,
          category: 'SYSTEM' as const,
          action: `agent.${s.channel || 'conversation'}`,
          description: `${agentName} handled ${s.channel || 'voice'} conversation with ${customer}${preview}`,
          actor: { type: 'system' as const, user: null, apiKeyId: null, label: agentName },
          target: s.agentId ? { type: 'VoiceAgent', id: s.agentId } : null,
          ip: null,
          userAgent: null,
          browser: null,
          scope: 'organization' as const,
          createdAt: s.endedAt ?? s.startedAt ?? s.createdAt,
        };
      }),
      ...agentCalls.map((c) => {
        const agentName = c.agent?.name ?? 'AI Agent';
        const customer = c.customerName || c.customerPhone || 'Caller';
        return {
          id: `call-${c.id}`,
          category: 'SYSTEM' as const,
          action: `agent.call.${c.direction.toLowerCase()}`,
          description: `${agentName} ${c.direction === 'OUTBOUND' ? 'called' : 'answered'} ${customer} (${c.status.toLowerCase().replace('_', ' ')})`,
          actor: { type: 'system' as const, user: null, apiKeyId: null, label: agentName },
          target: c.agentId ? { type: 'VoiceAgent', id: c.agentId } : null,
          ip: null,
          userAgent: null,
          browser: null,
          scope: 'organization' as const,
          createdAt: c.startedAt ?? c.createdAt,
        };
      }),
    ];

    const recentActivity = [...agentEvents, ...orgActivity]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 10);

    const planKey = subscription?.planKey ?? FREE_PLAN;
    const planName = getPlan(planKey)?.name ?? planKey;
    const limits = planLimits(planKey);
    return {
      generatedAt: new Date().toISOString(),
      organization: { ...org, logoUrl: branding?.logoUrl ?? null, planKey, planName },
      workspaces,
      // Every organization has a subscription row from the day it is created: the free trial at first,
      // reported with its real status (TRIALING, then EXPIRED) and the date the trial ends.
      subscription: subscription
        ? {
            planKey,
            planName,
            status: subscription.status,
            billingCycle: subscription.billingCycle,
            renewsAt: subscription.cancelAtPeriodEnd || !['ACTIVE', 'PAST_DUE'].includes(subscription.status) || subscription.planKey === FREE_PLAN ? null : subscription.currentPeriodEnd,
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
    const groups = await this.repo.workspaceStatusCounts(organizationId);
    const n = (s: string) => countOf(groups, s);
    return { total: n('ACTIVE') + n('ARCHIVED'), active: n('ACTIVE'), archived: n('ARCHIVED') };
  }

  private async storage(organizationId: string) {
    return this.repo.storageTotals(organizationId);
  }

  private async people(organizationId: string) {
    const groups = await this.repo.membershipStatusCounts(organizationId);
    const n = (s: string) => countOf(groups, s);
    return { active: n('ACTIVE'), invited: n('INVITED'), deactivated: n('DEACTIVATED') };
  }

  /** Daily requests across the organization's API keys for the last 14 days (UTC), zero-filled. */
  private async apiUsage(organizationId: string): Promise<{ last14Days: DailyPoint[]; activeKeys: number }> {
    const today = utcDay(new Date());
    const start = new Date(today.getTime() - 13 * DAY_MS);
    const now = new Date();
    const [activeKeys, rows] = await Promise.all([
      this.repo.countActiveApiKeys(organizationId, now),
      this.repo.dailyApiUsage(organizationId, start),
    ]);
    const byDay = new Map(rows.map((row) => [isoDay(new Date(row.date)), { count: row.count, errors: row.errors }]));
    const last14Days = Array.from({ length: 14 }, (_, i) => {
      const date = isoDay(new Date(start.getTime() + i * DAY_MS));
      return { date, ...(byDay.get(date) ?? { count: 0, errors: 0 }) };
    });
    return { last14Days, activeKeys };
  }

  private async webhooks(organizationId: string) {
    const since = new Date(Date.now() - 7 * DAY_MS);
    const [endpoints, deliveries] = await Promise.all([
      this.repo.webhookStatusCounts(organizationId),
      this.repo.webhookDeliveryStatusCounts(organizationId, since),
    ]);
    const d = (s: string) => countOf(deliveries, s);
    const last7Days = { SUCCEEDED: d('SUCCEEDED'), FAILED: d('FAILED'), RETRYING: d('RETRYING'), PENDING: d('PENDING'), total: 0 };
    last7Days.total = last7Days.SUCCEEDED + last7Days.FAILED + last7Days.RETRYING + last7Days.PENDING;
    const finished = last7Days.SUCCEEDED + last7Days.FAILED;
    return {
      endpoints: endpoints.reduce((t, g) => t + g.count, 0),
      activeEndpoints: countOf(endpoints, 'ACTIVE'),
      last7Days,
      successRate: finished ? Math.round((last7Days.SUCCEEDED / finished) * 1000) / 10 : null,
    };
  }

  private async integrations(organizationId: string) {
    const groups = await this.repo.integrationStatusCounts(organizationId);
    const n = (s: string) => countOf(groups, s);
    return { connected: n('CONNECTED'), errored: n('ERROR'), total: groups.reduce((t, g) => t + g.count, 0) };
  }

  private async security(organizationId: string) {
    const [settings, blockedIpCount, activeMembers, mfaEnabled] = await Promise.all([
      this.repo.securitySettings(organizationId),
      this.repo.countBlockedIps(organizationId),
      this.repo.countActiveMembers(organizationId),
      this.repo.countActiveMembersWithMfa(organizationId),
    ]);
    const s = settings ?? DEFAULT_SECURITY;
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
      activeMembers,
    });
    return { ...result, mfaAdoption: { enabled: mfaEnabled, total: activeMembers } };
  }
}
