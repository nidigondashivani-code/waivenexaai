import { Injectable } from '@nestjs/common';
import { CacheService } from '../../common/cache/cache.service.js';
import { planLimits } from '../../foundation/billing/plans.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { keyFromDb } from '../utils/views.js';
import { VoiceCallsService } from './voice-calls.service.js';

type Hour = { day: string; hour: number; calls: number; cost: number; seconds: number; answered: number; talk: number };
const money = (n: number) => Math.round(n * 100) / 100;

@Injectable()
export class VoiceDashboardService {
  constructor(private readonly db: PrismaService, private readonly calls: VoiceCallsService, private readonly cache: CacheService) {}

  private readonly loading = new Map<string, Promise<Awaited<ReturnType<VoiceDashboardService['compute']>>>>();

  load(organizationId: string) {
    const pending = this.loading.get(organizationId);
    if (pending) return pending;
    const request = this.cache.wrap('voice:dashboard:' + organizationId, 3, () => this.compute(organizationId))
      .finally(() => this.loading.delete(organizationId));
    this.loading.set(organizationId, request);
    return request;
  }

  private async compute(organizationId: string) {
    const where = { organizationId };
    const org = await this.db.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } });
    const zone = org.timezone || 'UTC';
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date());
    const day = (offset: number) => new Date(Date.parse(today) - offset * 86400000).toISOString().slice(0, 10);
    const [agents, providers, availableVoices, profiles, clones, files, sub, recentCalls, hours, pendingCalls, activeConversations] = await Promise.all([
      this.db.voiceAgent.findMany({ where: { ...where, status: { not: 'ARCHIVED' } }, select: { status: true, languages: true } }),
      this.db.voiceProvider.findMany({ where, select: { name: true, key: true, enabled: true, status: true, healthStatus: true, latencyMs: true } }),
      this.db.voice.count({ where }),
      this.db.voiceProfile.count({ where }),
      this.db.voiceClone.findMany({ where, select: { status: true, samples: true } }),
      this.db.voiceRecording.aggregate({ where, _sum: { sizeBytes: true } }),
      this.db.subscription.findUnique({ where, select: { planKey: true } }),
      this.calls.recent(organizationId),
      // Prisma stores UTC wall time. Group in the organization's timezone, including DST changes.
      this.db.$queryRaw<Hour[]>`
        SELECT localtime_at::date::text AS day, extract(hour from localtime_at)::int AS hour,
          count(*)::int AS calls, sum(cost)::float8 AS cost, sum(duration)::float8 AS seconds,
          count(*) FILTER (WHERE duration > 0 AND status <> 'VOICEMAIL')::int AS answered,
          sum(CASE WHEN duration > 0 AND status <> 'VOICEMAIL' THEN duration ELSE 0 END)::float8 AS talk
        FROM (
          SELECT coalesce("startedAt", "queuedAt", "createdAt") AT TIME ZONE 'UTC' AT TIME ZONE ${zone} AS localtime_at,
            cost, "durationSec" AS duration, status
          FROM voice_calls WHERE "organizationId" = ${organizationId}::uuid
            AND status NOT IN ('SCHEDULED','QUEUED','RINGING')
        ) c WHERE localtime_at::date BETWEEN ${day(30)}::date AND ${today}::date
        GROUP BY 1,2`,
      this.db.voiceCall.count({ where: { organizationId, OR: [
        { status: { in: ['QUEUED', 'RINGING'] } },
        { status: 'SCHEDULED', scheduledAt: { gte: new Date(), lt: new Date(Date.now() + 86400000) } },
      ] } }),
      this.db.voiceCall.count({ where: { organizationId, status: 'IN_PROGRESS' } }),
    ]);
    const languages = new Set<string>();
    for (const { languages: value } of agents) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
      for (const lang of [value.primary, ...Array.isArray(value.secondary) ? value.secondary : []]) {
        if (typeof lang === 'string' && lang) languages.add(lang);
      }
    }
    let storageUsedBytes = files._sum.sizeBytes ?? 0;
    for (const clone of clones) {
      if (Array.isArray(clone.samples)) for (const sample of clone.samples) {
        if (sample && typeof sample === 'object' && !Array.isArray(sample) && typeof sample.sizeBytes === 'number') storageUsedBytes += sample.sizeBytes;
      }
    }
    const byDay = Array.from({ length: 14 }, (_, i) => ({ date: day(13 - i), cost: 0 }));
    const callsByHour = Array.from({ length: 24 }, (_, hour) => ({ hour, calls: 0 }));
    const yesterday = day(1), start = day(29);
    let month = 0, seconds = 0, talk = 0, answered = 0, callsToday = 0, callsYesterday = 0;
    for (const h of hours) {
      if (h.day === today) { callsToday += h.calls; callsByHour[h.hour]!.calls += h.calls; }
      if (h.day === yesterday) callsYesterday += h.calls;
      if (h.day >= start) { talk += h.talk; answered += h.answered; }
      if (h.day.slice(0, 7) === today.slice(0, 7)) { month += h.cost; seconds += h.seconds; }
      const bucket = byDay.find(b => b.date === h.day);
      if (bucket) bucket.cost += h.cost;
    }
    const days = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).getUTCDate();
    return {
      activeAgents: agents.filter(a => a.status === 'PUBLISHED').length, totalAgents: agents.length,
      providers: { total: providers.length, connected: providers.filter(p => p.enabled && p.status === 'CONNECTED').length,
        demo: providers.filter(p => p.status === 'DEMO').length },
      availableVoices, profiles, callsToday, callsYesterday, avgCallDurationSec: answered ? Math.round(talk / answered) : 0,
      voiceMinutes: { used: Math.round(seconds / 60), limit: planLimits(sub?.planKey ?? 'free').voiceMinutes ?? 5000 },
      languages: [...languages].sort(), pendingCalls, activeConversations,
      clones: { total: clones.length, processing: clones.filter(c => c.status === 'PROCESSING').length },
      storageUsedBytes, apiHealth: providers.filter(p => p.enabled).map(p => ({
        providerKey: keyFromDb(p.key), name: p.name, status: p.healthStatus, latencyMs: p.latencyMs,
      })),
      cost: { today: money(byDay[13]!.cost), month: money(month), projected: money(month * days / Number(today.slice(-2))),
        byDay: byDay.map(b => ({ date: b.date, cost: money(b.cost) })) },
      callsByHour, recentCalls,
    };
  }
}
