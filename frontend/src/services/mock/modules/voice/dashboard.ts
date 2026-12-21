/**
 * Mock Voice Platform: dashboard (`/organizations/:orgId/voice/dashboard`). Computed live from every
 * voice table: agents, providers, voices, profiles, calls, conversations, clones, recordings, usage.
 */
import type { CallStatus, VoiceDashboard } from "@/features/voice-platform/shared/models/types";
import type { MockModule, Router } from "@/services/mock/router";
import type { MockDb } from "@/services/mock/core/tables";
import { currentSubscription, planLimits } from "../billing";
import { advanceCalls, callAt, callTable, callView, lastDays, orgTimeZone, zoned } from "./calls";
import { isLive, orgProviders } from "./shared";
import { scopedDb } from "./sectors";
import { ofOrg, voiceTables } from "./tables";

const PENDING: CallStatus[] = ["SCHEDULED", "QUEUED", "RINGING"];
const DEFAULT_MINUTES_LIMIT = 5000;
const round2 = (n: number) => Math.round(n * 100) / 100;

function minutesLimit(db: MockDb, organizationId: string): number {
  try {
    const limit = planLimits(currentSubscription(db, organizationId).planKey).voiceMinutes;
    return typeof limit === "number" && limit > 0 ? limit : DEFAULT_MINUTES_LIMIT;
  } catch {
    return DEFAULT_MINUTES_LIMIT;
  }
}

export function computeDashboard(db: MockDb, organizationId: string, now = Date.now()): VoiceDashboard {
  advanceCalls(db, organizationId, now);
  const tz = orgTimeZone(db, organizationId);
  const today = zoned(now, tz).date;
  const [yesterday] = lastDays(1, tz, now, 1);
  const month = today.slice(0, 7);
  const last30 = new Set(lastDays(30, tz, now));

  const agents = ofOrg(voiceTables.agents(db), organizationId).filter((a) => a.status !== "ARCHIVED");
  const providers = orgProviders(db, organizationId);
  const calls = callTable(db)
    .filter((c) => c.organizationId === organizationId)
    .map((c) => ({ row: c, day: zoned(Date.parse(callAt(c)), tz).date, hour: zoned(Date.parse(callAt(c)), tz).hour }));
  const happened = calls.filter((c) => !PENDING.includes(c.row.status));

  const answered30 = happened.filter((c) => last30.has(c.day) && c.row.durationSec > 0 && c.row.status !== "VOICEMAIL");
  const monthCalls = happened.filter((c) => c.day.startsWith(month));
  const languages = [...new Set(agents.flatMap((a) => [a.languages?.primary, ...(a.languages?.secondary ?? [])]).filter((l): l is string => !!l))].sort();

  const clones = ofOrg(voiceTables.clones(db), organizationId);
  const recordings = ofOrg(voiceTables.recordings(db), organizationId);
  const storage = recordings.reduce((t, r) => t + r.sizeBytes, 0) + clones.reduce((t, c) => t + c.samples.reduce((s, x) => s + x.sizeBytes, 0), 0);

  const costOn = (day: string) => happened.filter((c) => c.day === day).reduce((t, c) => t + c.row.cost, 0);
  const monthCost = monthCalls.reduce((t, c) => t + c.row.cost, 0);
  const [y, m, d] = today.split("-").map(Number) as [number, number, number];
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();

  const todayCalls = happened.filter((c) => c.day === today);
  const callsByHour = Array.from({ length: 24 }, (_, hour) => ({ hour, calls: todayCalls.filter((c) => c.hour === hour).length }));

  return {
    activeAgents: agents.filter((a) => a.status === "PUBLISHED").length,
    totalAgents: agents.length,
    providers: { total: providers.length, connected: providers.filter(isLive).length, demo: providers.filter((p) => p.mode === "demo").length },
    availableVoices: ofOrg(voiceTables.voices(db), organizationId).length,
    profiles: ofOrg(voiceTables.profiles(db), organizationId).length,
    callsToday: todayCalls.length,
    callsYesterday: happened.filter((c) => c.day === yesterday).length,
    avgCallDurationSec: answered30.length ? Math.round(answered30.reduce((t, c) => t + c.row.durationSec, 0) / answered30.length) : 0,
    voiceMinutes: { used: Math.round(monthCalls.reduce((t, c) => t + c.row.durationSec, 0) / 60), limit: minutesLimit(db, organizationId) },
    languages,
    pendingCalls: calls.filter((c) => c.row.status === "QUEUED" || c.row.status === "RINGING" || (c.row.status === "SCHEDULED" && c.day === today)).length,
    activeConversations: calls.filter((c) => c.row.status === "IN_PROGRESS").length,
    clones: { total: clones.length, processing: clones.filter((c) => c.status === "PROCESSING").length },
    storageUsedBytes: storage,
    apiHealth: providers.filter((p) => p.enabled).map((p) => ({ providerKey: p.key, name: p.name, status: p.health.status, latencyMs: p.health.latencyMs })),
    cost: {
      today: round2(costOn(today)),
      month: round2(monthCost),
      projected: round2(d ? (monthCost / d) * daysInMonth : monthCost),
      byDay: lastDays(14, tz, now).map((date) => ({ date, cost: round2(costOn(date)) })),
    },
    callsByHour,
    recentCalls: happened
      .sort((a, b) => callAt(b.row).localeCompare(callAt(a.row)))
      .slice(0, 8)
      .map((c) => callView(db, c.row)),
  };
}

function routes(r: Router) {
  r.org.get("/voice/dashboard", (ctx) => {
    advanceCalls(ctx.db, ctx.organizationId);
    return computeDashboard(scopedDb(ctx), ctx.organizationId);
  }, { permission: "voice:read" });
}

const mockModule: MockModule = { name: "voice-dashboard", routes };

export { mockModule as module };
