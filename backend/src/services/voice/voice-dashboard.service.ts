import { CacheService } from '#app/services/cache/cache.service.js';
import { planLimits } from '#app/constants/billing/plans.js';
import { keyFromDb } from '#app/helpers/voice/views.js';
import { VoiceReportsRepository } from '#app/repositories/voice/voice-reports.repository.js';
import { sectorKey } from '#app/utils/sector-scope.js';
import { VoiceCallsService } from './voice-calls.service.js';

const money = (n: number) => Math.round(n * 100) / 100;

export class VoiceDashboardService {
  constructor(private readonly repo: VoiceReportsRepository, private readonly calls: VoiceCallsService, private readonly cache: CacheService) {}

  private readonly loading = new Map<string, Promise<Awaited<ReturnType<VoiceDashboardService['compute']>>>>();

  load(organizationId: string) {
    const key = organizationId + ':' + sectorKey();
    const pending = this.loading.get(key);
    if (pending) return pending;
    const request = this.cache.wrap('voice:dashboard:' + key, 3, () => this.compute(organizationId))
      .finally(() => this.loading.delete(key));
    this.loading.set(key, request);
    return request;
  }

  private async hourlyActivity(organizationId: string) {
    const org = await this.repo.organizationTimezone(organizationId);
    const zone = org.timezone || 'UTC';
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date());
    const day = (offset: number) => new Date(Date.parse(today) - offset * 86400000).toISOString().slice(0, 10);
    return { today, day, hours: await this.repo.callsByLocalHour(organizationId, zone, day(30), today) };
  }

  private async compute(organizationId: string) {
    const [{ today, day, hours }, agents, providers, availableVoices, profiles, clones, files, sub, recentCalls, pendingCalls, activeConversations] = await Promise.all([
      this.hourlyActivity(organizationId),
      this.repo.activeAgents(organizationId),
      this.repo.providers(organizationId),
      this.repo.countVoices(organizationId),
      this.repo.countProfiles(organizationId),
      this.repo.clones(organizationId),
      this.repo.recordingBytes(organizationId),
      this.repo.subscriptionPlan(organizationId),
      this.calls.recent(organizationId),
      this.repo.countPendingCalls(organizationId),
      this.repo.countActiveCalls(organizationId),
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
