import { sectorKey } from '#app/utils/sector-scope.js';
import { CacheService } from '#app/services/cache/cache.service.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import { keyFromDb } from '#app/helpers/voice/views.js';
import { toCsv } from '#app/utils/voice/csv.js';
import { VoiceReportsRepository, type CallCount as Count, type UsageEventRow as Usage } from '#app/repositories/voice/voice-reports.repository.js';

const round = (n: number, digits = 2) => Number(n.toFixed(digits));
const ratio = (a: number, b: number) => b ? round(a / b, 4) : 0;
const delta = (x: number, y: number) => y ? round(100 * (x - y) / y, 1) : x ? 100 : 0;
function group<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const bucket = groups.get(k);
    if (bucket) bucket.push(row);
    else groups.set(k, [row]);
  }
  return groups;
}
function sum<T>(rows: T[], key: keyof T) {
  return rows.reduce((n, row) => n + Number(row[key]), 0);
}
function usage(rows: Usage[]) {
  const requests = sum(rows, 'requests');
  return { requests, characters: sum(rows, 'characters'), errorRate: ratio(sum(rows, 'errors'), requests),
    avgLatencyMs: Math.round(ratio(sum(rows, 'latency'), sum(rows, 'samples'))) };
}
function totals(rows: Count[], events: Usage[]) {
  const calls = sum(rows, 'calls');
  return { calls, successful: sum(rows, 'successful'), successRate: ratio(sum(rows, 'successful'), calls),
    avgDurationSec: Math.round(ratio(sum(rows, 'talk'), sum(rows, 'answered'))),
    csat: round(ratio(sum(rows, 'rating'), sum(rows, 'rated'))), transfers: sum(rows, 'transfers'),
    escalations: sum(rows, 'escalations'), minutes: Math.round(sum(rows, 'seconds') / 60),
    cost: round(sum(rows, 'cost')), errors: sum(events, 'errors'), ...usage(events) };
}

export class VoiceMetricsService {
  constructor(private readonly repo: VoiceReportsRepository, private readonly cache: CacheService) {}

  report(org: string, range = '30d') {
    if (!['7d','30d','90d'].includes(range)) throw voiceError(400, 'INVALID_RANGE', 'Choose 7d, 30d or 90d.');
    return this.cache.wrap('voice:analytics:' + org + ':' + sectorKey() + ':' + range, 30, () => this.compute(org, range));
  }

  /** The report's daily series as CSV. */
  async exportCsv(org: string, range?: string) {
    const { series } = await this.report(org, range);
    return toCsv(series);
  }

  private async compute(org: string, range: string) {
    const days = parseInt(range, 10);
    const { timezone: zone } = await this.repo.organizationTimezone(org);
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date());
    const date = (n: number) => new Date(Date.parse(today) - n * 86400000).toISOString().slice(0, 10);
    const start = date(days - 1), previous = date(days * 2 - 1);
    const [calls, events] = await Promise.all([
      this.repo.callCounts(org, zone, previous),
      this.repo.usageEvents(org, zone, previous),
    ]);
    const current = calls.filter(c => c.day >= start && c.day <= today);
    const now = events.filter(e => e.day >= start && e.day <= today);
    const a = totals(current, now);
    const b = totals(calls.filter(c => c.day < start), events.filter(e => e.day < start));
    const deltas = Object.fromEntries((['calls','successRate','avgDurationSec','csat','cost','avgLatencyMs'] as const)
      .map(key => [key, delta(a[key], b[key])]));
    const daily = group(current, c => c.day);
    const dailyUsage = group(now, e => e.day);
    const series = Array.from({ length: days }, (_, i) => {
      const d = date(days - 1 - i);
      const t = totals(daily.get(d) ?? [], dailyUsage.get(d) ?? []);
      return { date: d, calls: t.calls, successful: t.successful, transfers: t.transfers, escalations: t.escalations,
        minutes: t.minutes, cost: t.cost, latencyMs: t.avgLatencyMs, errors: t.errors };
    });
    const byProvider = [...group(now.filter(e => e.key), e => e.key!)].map(([key, rows]) =>
      ({ providerKey: keyFromDb(key), name: rows[0]!.name, ...usage(rows), cost: round(sum(rows, 'cost'), 4) }));
    const topAgents = [...group(current.filter(c => c.agent), c => c.agent!)].map(([agentId, rows]) => {
      const { calls, successRate, csat, avgDurationSec } = totals(rows, []);
      return { agentId, name: rows[0]!.name, calls, successRate, csat, avgDurationSec };
    }).sort((x,y) => y.calls - x.calls).slice(0,10);
    const byLanguage = [...group(current, c => c.language)].map(([language, rows]) => ({ language, calls: sum(rows,'calls') }));
    const outcomes = [...group(current, c => c.status)].map(([label, rows]) => ({ label, value: sum(rows,'calls') }));
    const errors = [...group(now.filter(e => e.errors), e => e.code ?? 'UNKNOWN')].map(([code, rows]) =>
      ({ code, message: code.replaceAll('_',' '), count: sum(rows,'errors') }));
    return { range, totals: a, deltas, series, byProvider, topAgents, byLanguage, outcomes, errors };
  }
}
