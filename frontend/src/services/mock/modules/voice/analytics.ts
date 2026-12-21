/**
 * Mock Voice Platform: analytics (`/organizations/:orgId/voice/analytics`). Everything is computed
 * from voice_calls (volume, outcomes, duration, sentiment-derived CSAT, escalations, cost),
 * voice_conversations and voice_analytics usage rows (characters, latency, provider errors).
 */
import { getProviderDefinition } from "@/features/voice-platform/providers/services/catalog";
import { languageName } from "@/features/voice-platform/shared/models/constants";
import type { AnalyticsRange, CallStatus, Sentiment, VoiceAnalytics, VoiceProviderKey } from "@/features/voice-platform/shared/models/types";
import { badRequest, file, toCsv } from "@/services/mock/http";
import type { MockModule, Router } from "@/services/mock/router";
import type { MockDb } from "@/services/mock/core/tables";
import { advanceCalls, agentInfo, callAt, callTable, lastDays, orgTimeZone, usageTable, zoned, type CallRow, type UsageRow } from "./calls";
import { scopedDb } from "./sectors";
import { ofOrg, voiceTables } from "./tables";

export const RANGE_DAYS: Record<AnalyticsRange, number> = { "7d": 7, "30d": 30, "90d": 90 };

/** CSAT (1–5) inferred from call sentiment. */
const CSAT: Record<Sentiment, number> = { positive: 4.7, neutral: 3.9, negative: 2.3 };
const SUCCESS: CallStatus[] = ["COMPLETED", "TRANSFERRED"];
const PENDING: CallStatus[] = ["SCHEDULED", "QUEUED", "RINGING"];
const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

/** Percent change; 0 → n counts as +100 %. */
export const pctDelta = (cur: number, prev: number) => (prev === 0 ? (cur > 0 ? 100 : 0) : round(((cur - prev) / Math.abs(prev)) * 100));

const ERROR_MESSAGES: Record<string, string> = {
  RATE_LIMITED: "Provider rate limit reached (HTTP 429)",
  PROVIDER_UNAVAILABLE: "Provider temporarily unavailable (HTTP 503)",
  TIMEOUT: "Synthesis request timed out",
  CALL_FAILED: "Calls that failed to connect (simulated carrier)",
  INVALID_API_KEY: "Provider rejected the API key",
  QUOTA_EXCEEDED: "Provider character quota exceeded",
};

/** Calls that happened (not still pending) on the given org-time-zone days. */
export function callsOnDays(db: MockDb, organizationId: string, days: Set<string>, tz: string): (CallRow & { day: string })[] {
  return callTable(db)
    .filter((c) => c.organizationId === organizationId && !PENDING.includes(c.status))
    .map((c) => ({ ...c, day: zoned(Date.parse(callAt(c)), tz).date }))
    .filter((c) => days.has(c.day));
}

export function usageOnDays(db: MockDb, organizationId: string, days: Set<string>, tz: string): (UsageRow & { day: string })[] {
  return usageTable(db)
    .filter((u) => u.organizationId === organizationId && u.kind !== "preview")
    .map((u) => ({ ...u, day: zoned(Date.parse(u.at), tz).date }))
    .filter((u) => days.has(u.day));
}

const reqs = (u: UsageRow) => u.requests ?? 1;

function summarize(calls: CallRow[], usage: UsageRow[]) {
  const n = calls.length;
  const successful = calls.filter((c) => SUCCESS.includes(c.status)).length;
  const answered = calls.filter((c) => c.durationSec > 0 && c.status !== "VOICEMAIL");
  const rated = calls.filter((c) => c.sentiment);
  const requests = usage.reduce((t, u) => t + reqs(u), 0);
  const failed = usage.filter((u) => !u.success).reduce((t, u) => t + reqs(u), 0);
  const latencyWeight = usage.filter((u) => u.success && u.kind !== "stt").reduce((t, u) => t + reqs(u), 0);
  const latency = latencyWeight ? usage.filter((u) => u.success && u.kind !== "stt").reduce((t, u) => t + u.latencyMs * reqs(u), 0) / latencyWeight : 0;
  return {
    calls: n,
    successful,
    successRate: n ? round(successful / n, 4) : 0,
    avgDurationSec: answered.length ? Math.round(answered.reduce((t, c) => t + c.durationSec, 0) / answered.length) : 0,
    csat: rated.length ? round(rated.reduce((t, c) => t + CSAT[c.sentiment!], 0) / rated.length, 2) : 0,
    escalations: calls.filter((c) => c.esc).length,
    transfers: calls.filter((c) => c.status === "TRANSFERRED").length,
    minutes: Math.round(calls.reduce((t, c) => t + c.durationSec, 0) / 60),
    characters: usage.reduce((t, u) => t + u.characters, 0),
    cost: round(calls.reduce((t, c) => t + c.cost, 0), 2),
    avgLatencyMs: Math.round(latency),
    errorRate: requests ? round(failed / requests, 4) : 0,
    requests,
    failed,
  };
}

export function computeAnalytics(db: MockDb, organizationId: string, range: AnalyticsRange, now = Date.now()): VoiceAnalytics {
  advanceCalls(db, organizationId, now);
  const tz = orgTimeZone(db, organizationId);
  const n = RANGE_DAYS[range];
  const days = lastDays(n, tz, now);
  const prevDays = lastDays(n, tz, now, n);
  const daySet = new Set(days);
  const calls = callsOnDays(db, organizationId, daySet, tz);
  const usage = usageOnDays(db, organizationId, daySet, tz);
  const prev = summarize(callsOnDays(db, organizationId, new Set(prevDays), tz), usageOnDays(db, organizationId, new Set(prevDays), tz));
  const cur = summarize(calls, usage);

  const series = days.map((date) => {
    const dc = calls.filter((c) => c.day === date);
    const du = usage.filter((u) => u.day === date);
    const s = summarize(dc, du);
    return {
      date,
      calls: s.calls,
      successful: s.successful,
      escalations: s.escalations,
      transfers: s.transfers,
      minutes: s.minutes,
      cost: s.cost,
      latencyMs: s.avgLatencyMs,
      errors: s.failed + dc.filter((c) => c.status === "FAILED").length,
    };
  });

  const outcomeLabels: [CallStatus, string][] = [
    ["COMPLETED", "Completed"],
    ["TRANSFERRED", "Transferred"],
    ["VOICEMAIL", "Voicemail"],
    ["MISSED", "Missed"],
    ["FAILED", "Failed"],
    ["IN_PROGRESS", "In progress"],
  ];
  const outcomes = outcomeLabels.map(([s, label]) => ({ label, value: calls.filter((c) => c.status === s).length })).filter((o) => o.value > 0);

  const providers = ofOrg(voiceTables.providers(db), organizationId);
  const byProviderMap = new Map<VoiceProviderKey, UsageRow[]>();
  for (const u of usage) byProviderMap.set(u.providerKey, [...(byProviderMap.get(u.providerKey) ?? []), u]);
  const byProvider = [...byProviderMap.entries()].map(([key, rows]) => {
    const s = summarize([], rows);
    return {
      providerKey: key,
      name: providers.find((p) => p.key === key)?.name ?? getProviderDefinition(key)?.name ?? key,
      requests: s.requests,
      characters: s.characters,
      cost: round(rows.reduce((t, u) => t + u.cost, 0), 2),
      avgLatencyMs: s.avgLatencyMs,
      errorRate: s.errorRate,
    };
  });

  const byAgent = new Map<string, CallRow[]>();
  for (const c of calls) if (c.agentId) byAgent.set(c.agentId, [...(byAgent.get(c.agentId) ?? []), c]);
  const topAgents = [...byAgent.entries()]
    .map(([agentId, rows]) => {
      const s = summarize(rows, []);
      return { agentId, name: agentInfo(db, organizationId, agentId)?.name ?? "Deleted agent", calls: s.calls, successRate: s.successRate, csat: s.csat, avgDurationSec: s.avgDurationSec };
    })
    .sort((a, b) => b.calls - a.calls || b.successRate - a.successRate)
    .slice(0, 8);

  const langs = new Map<string, number>();
  for (const c of calls) langs.set(c.language, (langs.get(c.language) ?? 0) + 1);
  const byLanguage = [...langs.entries()].map(([language, count]) => ({ language, calls: count })).sort((a, b) => b.calls - a.calls);

  const errs = new Map<string, number>();
  for (const u of usage) if (!u.success && u.errorCode) errs.set(u.errorCode, (errs.get(u.errorCode) ?? 0) + reqs(u));
  const failedCalls = calls.filter((c) => c.status === "FAILED").length;
  if (failedCalls) errs.set("CALL_FAILED", failedCalls);
  const errors = [...errs.entries()].map(([code, count]) => ({ code, message: ERROR_MESSAGES[code] ?? code.replace(/_/g, " ").toLowerCase(), count })).sort((a, b) => b.count - a.count);

  return {
    range,
    totals: {
      calls: cur.calls,
      successRate: cur.successRate,
      avgDurationSec: cur.avgDurationSec,
      csat: cur.csat,
      escalations: cur.escalations,
      transfers: cur.transfers,
      minutes: cur.minutes,
      characters: cur.characters,
      cost: cur.cost,
      avgLatencyMs: cur.avgLatencyMs,
      errorRate: cur.errorRate,
    },
    deltas: {
      calls: pctDelta(cur.calls, prev.calls),
      successRate: pctDelta(cur.successRate, prev.successRate),
      avgDurationSec: pctDelta(cur.avgDurationSec, prev.avgDurationSec),
      csat: pctDelta(cur.csat, prev.csat),
      cost: pctDelta(cur.cost, prev.cost),
      avgLatencyMs: pctDelta(cur.avgLatencyMs, prev.avgLatencyMs),
    },
    series,
    outcomes,
    byProvider,
    topAgents,
    byLanguage,
    errors,
  };
}

const parseRange = (v: string | undefined): AnalyticsRange => {
  const range = (v ?? "30d") as AnalyticsRange;
  if (!(range in RANGE_DAYS)) throw badRequest("Range must be 7d, 30d or 90d.", "INVALID_RANGE");
  return range;
};

function routes(r: Router) {
  r.org.get("/voice/analytics", (ctx) => computeAnalytics(scopedDb(ctx), ctx.organizationId, parseRange(ctx.query.range as string | undefined)), { permission: "voice:read" });

  r.org.get(
    "/voice/analytics/export",
    (ctx) => {
      const range = parseRange(ctx.query.range as string | undefined);
      const a = computeAnalytics(scopedDb(ctx), ctx.organizationId, range);
      const daily = toCsv(
        ["date", "calls", "successful", "escalations", "transfers", "minutes", "cost_usd", "avg_latency_ms", "errors"],
        a.series.map((s) => [s.date, s.calls, s.successful, s.escalations, s.transfers, s.minutes, s.cost.toFixed(2), s.latencyMs, s.errors]),
      );
      const agents = toCsv(["agent", "calls", "success_rate", "csat", "avg_duration_sec"], a.topAgents.map((t) => [t.name, t.calls, (t.successRate * 100).toFixed(1) + "%", t.csat, t.avgDurationSec]));
      const languages = toCsv(["language", "name", "calls"], a.byLanguage.map((l) => [l.language, languageName(l.language), l.calls]));
      const totals = toCsv(["metric", "value"], Object.entries(a.totals).map(([k, v]) => [k, v]));
      return file(`voice-analytics-${range}.csv`, [`# Voice analytics (${range})`, totals, "", "# Daily", daily, "", "# Agents", agents, "", "# Languages", languages].join("\n"));
    },
    { permission: "voice:read" },
  );
}

const mockModule: MockModule = { name: "voice-analytics", routes };

export { mockModule as module };
