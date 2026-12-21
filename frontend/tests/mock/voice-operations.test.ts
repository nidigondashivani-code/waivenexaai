import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Paginated } from "@/shared/models/types";
import type { CallEngineConfig, VoiceAnalytics, VoiceCall, VoiceConversation, VoiceConversationDetail, VoiceDashboard, VoiceRecording } from "@/features/voice-platform/shared/models/types";
import type { LiveCallBoard, SimulateInboundResult, VoiceCallDetail } from "@/features/voice-platform/call-engine/models/types";
import type { RecordingsSummary } from "@/features/voice-platform/recordings/models/types";
import { mockDownload } from "@/services/mock";
import { getDb } from "@/services/mock/db";
import { VOICE_SEED } from "@/services/mock/modules/voice/ids";
import { voiceTables } from "@/services/mock/modules/voice/tables";
import { call, failure, ORG, signInAs } from "./helpers";

const V = `${ORG}/voice`;
const A = VOICE_SEED.agents;

async function download(path: string): Promise<string> {
  let blob: Blob | null = null;
  Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => ((blob = b), "blob:mock")), revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  await mockDownload(path, "file.txt");
  expect(blob).not.toBeNull();
  return (blob as unknown as Blob).text();
}

const allOpen = (cfg: CallEngineConfig, closed = false): CallEngineConfig => ({
  ...cfg,
  businessHours: { ...cfg.businessHours, days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: "00:00", close: "23:59", closed })) },
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("voice operations: seed", () => {
  beforeEach(() => signInAs("admin"));

  it("keeps the voice tables small enough for localStorage, with realistic volumes", () => {
    const db = getDb() as Record<string, unknown>;
    const voiceKeys = Object.keys(db).filter((k) => k.startsWith("voice"));
    const size = voiceKeys.reduce((t, k) => t + JSON.stringify(db[k]).length, 0);
    expect(size).toBeLessThan(1_500_000);

    const calls = voiceTables.calls(getDb()).filter((c) => c.organizationId === "org_waivenexa");
    expect(calls.length).toBeGreaterThan(600);
    expect(calls.length).toBeLessThan(1500);
    const statuses = new Set(calls.map((c) => c.status));
    for (const s of ["COMPLETED", "TRANSFERRED", "MISSED", "VOICEMAIL", "FAILED", "IN_PROGRESS", "QUEUED", "RINGING", "SCHEDULED"]) expect(statuses, s).toContain(s);
    expect(new Set(calls.map((c) => c.language)).size).toBeGreaterThanOrEqual(4);
    expect(calls.filter((c) => c.status === "IN_PROGRESS")).toHaveLength(2);
    expect(calls.filter((c) => c.status === "SCHEDULED")).toHaveLength(2);
    // Only published / paused agents take calls; more volume for Maya and Zara.
    const per = (id: string) => calls.filter((c) => c.agentId === id).length;
    expect(per(A.ira) + per(A.dev)).toBe(0);
    expect(per(A.maya)).toBeGreaterThan(per(A.nisha));
    expect(per(A.zara)).toBeGreaterThan(per(A.kabir));

    const convs = voiceTables.conversations(getDb());
    expect(convs.length).toBeGreaterThan(50);
    expect(convs.length).toBeLessThanOrEqual(150);
    for (const c of convs.filter((x) => x.status !== "ACTIVE")) {
      expect(c.turns.length).toBeGreaterThanOrEqual(8);
      expect(c.turns.length).toBeLessThanOrEqual(14);
    }
    expect(voiceTables.recordings(getDb()).length).toBeGreaterThan(40);
    const usage = voiceTables.usage(getDb());
    expect(usage.some((u) => !u.success && u.errorCode === "RATE_LIMITED")).toBe(true);
  });
});

describe("voice operations: calls", () => {
  beforeEach(() => signInAs("admin"));

  it("lists, filters and paginates call history with agent names", async () => {
    const page = await call<Paginated<VoiceCall>>("GET", `${V}/calls?page=1&pageSize=20`);
    expect(page.items).toHaveLength(20);
    expect(page.total).toBeGreaterThan(600);
    expect(page.items[0]!.agent?.name).toBeTruthy();
    expect(page.items[0]).not.toHaveProperty("sim");
    expect(page.items[0]).not.toHaveProperty("organizationId");

    const missed = await call<Paginated<VoiceCall>>("GET", `${V}/calls?status=MISSED&pageSize=100`);
    expect(missed.total).toBeGreaterThan(0);
    expect(missed.items.every((c) => c.status === "MISSED")).toBe(true);

    const out = await call<Paginated<VoiceCall>>("GET", `${V}/calls?direction=outbound&agentId=${A.arjun}&pageSize=100`);
    expect(out.items.every((c) => c.direction === "outbound" && c.agent?.id === A.arjun)).toBe(true);

    const neg = await call<Paginated<VoiceCall>>("GET", `${V}/calls?sentiment=negative&pageSize=100`);
    expect(neg.items.every((c) => c.sentiment === "negative")).toBe(true);

    const byDuration = await call<Paginated<VoiceCall>>("GET", `${V}/calls?sort=durationSec&order=desc&pageSize=10`);
    const durs = byDuration.items.map((c) => c.durationSec);
    expect([...durs].sort((a, b) => b - a)).toEqual(durs);

    const someone = page.items.find((c) => c.customer.name)!.customer.name;
    const search = await call<Paginated<VoiceCall>>("GET", `${V}/calls?search=${encodeURIComponent(someone)}`);
    expect(search.items.every((c) => c.customer.name === someone || c.outcome?.includes(someone))).toBe(true);

    expect((await failure(call("GET", `${V}/calls?from=2026-02-01&to=2026-01-01`))).code).toBe("INVALID_DATE_RANGE");
    const detail = await call<VoiceCallDetail>("GET", `${V}/calls/${page.items[0]!.id}`);
    expect(detail.timeline.length).toBeGreaterThan(0);
    expect((await failure(call("GET", `${V}/calls/vcl_nope`))).status).toBe(404);
  });

  it("advances the live board with time: queued → ringing → in progress → completed", async () => {
    const t0 = Date.now();
    const board = await call<LiveCallBoard>("GET", `${V}/calls/live`);
    expect(board.telephony).toBe("simulated");
    expect(board.inProgress).toHaveLength(2);
    expect(board.queued.length + board.ringing.length).toBe(3);
    expect(board.scheduled).toHaveLength(2);

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(t0 + 3 * 60_000);
    const later = await call<LiveCallBoard>("GET", `${V}/calls/live`);
    expect(later.queued).toHaveLength(0);
    expect(later.ringing).toHaveLength(0);
    expect(later.inProgress).toHaveLength(5);

    vi.setSystemTime(t0 + 30 * 60_000);
    const done = await call<LiveCallBoard>("GET", `${V}/calls/live`);
    expect(done.inProgress).toHaveLength(0);
    const finished = await call<VoiceCallDetail>("GET", `${V}/calls/${board.inProgress[0]!.id}`);
    expect(finished.status).toBe("COMPLETED");
    expect(finished.durationSec).toBeGreaterThan(60);
    expect(finished.conversationId).toBeTruthy();
    const conv = await call<VoiceConversationDetail>("GET", `${V}/conversations/${finished.conversationId}`);
    expect(conv.status).not.toBe("ACTIVE");
    expect(conv.turns.length).toBeGreaterThanOrEqual(8);
    expect(finished.recordingId).toBeTruthy();

    vi.setSystemTime(t0 + 5 * 3_600_000);
    const evening = await call<LiveCallBoard>("GET", `${V}/calls/live`);
    expect(evening.scheduled).toHaveLength(0);
    const scheduled = await call<VoiceCallDetail>("GET", `${V}/calls/${board.scheduled[0]!.id}`);
    expect(["COMPLETED", "MISSED"]).toContain(scheduled.status);
  });

  it("validates outbound calls: published agent and phone format", async () => {
    const bad = await failure(call("POST", `${V}/calls/outbound`, { agentId: A.kabir, to: "+91 98765 43210", customerName: "Rohit Bansal" }));
    expect(bad.status).toBe(400);
    expect(bad.code).toBe("AGENT_NOT_PUBLISHED");
    const phone = await failure(call("POST", `${V}/calls/outbound`, { agentId: A.arjun, to: "call me", customerName: "Rohit Bansal" }));
    expect(phone.status).toBe(400);
    expect((await failure(call("POST", `${V}/calls/outbound`, { agentId: "vag_nope", to: "+1 415 555 0100", customerName: "Al" }))).status).toBe(404);

    const now = await call<VoiceCall>("POST", `${V}/calls/outbound`, { agentId: A.arjun, to: "+1 (415) 555-0199", customerName: "Grace Lee" });
    expect(now.status).toBe("QUEUED");
    expect(now.direction).toBe("outbound");
    expect(now.agent?.name).toBeTruthy();
    const later = await call<VoiceCall>("POST", `${V}/calls/outbound`, { agentId: A.nisha, to: "+91 98111 22334", customerName: "Amit Kumar", scheduledAt: new Date(Date.now() + 3_600_000).toISOString() });
    expect(later.status).toBe("SCHEDULED");
  });

  it("routes simulated inbound calls with business hours, rules and fallback", async () => {
    const cfg = await call<CallEngineConfig>("GET", `${V}/calls/config`);
    await call("PUT", `${V}/calls/config`, allOpen(cfg));
    const hindi = await call<SimulateInboundResult>("POST", `${V}/calls/simulate-inbound`, { language: "hi-IN" });
    expect(hindi.routedTo.agentId).toBe(A.nisha);
    expect(hindi.call.status).toBe("QUEUED");
    expect(hindi.decision.some((d) => d.includes("language:hi-IN"))).toBe(true);

    const billing = await call<SimulateInboundResult>("POST", `${V}/calls/simulate-inbound`, { language: "en-US", intent: "billing" });
    expect(billing.routedTo.agentId).toBe(A.zara);
    const plain = await call<SimulateInboundResult>("POST", `${V}/calls/simulate-inbound`, { language: "en-US" });
    expect(plain.routedTo.agentId).toBe(A.maya);
    expect(plain.decision.some((d) => d.includes("default agent"))).toBe(true);
    const vip = await call<SimulateInboundResult>("POST", `${V}/calls/simulate-inbound`, { vip: true });
    expect(vip.routedTo.kind).toBe("human");
    expect(vip.call.status).toBe("TRANSFERRED");

    await call("PUT", `${V}/calls/config`, allOpen(cfg, true));
    const closed = await call<SimulateInboundResult>("POST", `${V}/calls/simulate-inbound`, { language: "hi-IN" });
    expect(closed.call.status).toBe("VOICEMAIL");
    expect(closed.routedTo.kind).toBe("voicemail");
    expect(closed.decision.some((d) => d.includes("closed"))).toBe(true);

    expect((await failure(call("POST", `${V}/calls/simulate-inbound`, { from: "nope" }))).status).toBe(400);
  });

  it("transfers, ends and retries calls by their state", async () => {
    const board = await call<LiveCallBoard>("GET", `${V}/calls/live`);
    const active = board.inProgress[0]!;
    const transferred = await call<VoiceCallDetail>("POST", `${V}/calls/${active.id}/transfer`, { target: "Tier 2 Support" });
    expect(transferred.status).toBe("TRANSFERRED");
    expect(transferred.transferredTo).toBe("Tier 2 Support");
    expect(transferred.timeline.some((e) => e.kind === "transferred")).toBe(true);
    expect((await failure(call("POST", `${V}/calls/${active.id}/transfer`, { target: "Ops" }))).code).toBe("CALL_NOT_ACTIVE");
    expect((await failure(call("POST", `${V}/calls/${board.inProgress[1]!.id}/transfer`, { target: "" }))).status).toBe(400);

    const ended = await call<VoiceCallDetail>("POST", `${V}/calls/${board.inProgress[1]!.id}/end`);
    expect(ended.status).toBe("COMPLETED");
    expect(ended.endedAt).toBeTruthy();
    expect((await failure(call("POST", `${V}/calls/${ended.id}/end`))).code).toBe("CALL_NOT_ACTIVE");
    expect((await failure(call("POST", `${V}/calls/${ended.id}/retry`))).code).toBe("CALL_NOT_RETRYABLE");

    const queued = [...board.queued, ...board.ringing][0]!;
    const dropped = await call<VoiceCallDetail>("POST", `${V}/calls/${queued.id}/end`);
    expect(dropped.status).toBe("MISSED");
    const retried = await call<VoiceCallDetail>("POST", `${V}/calls/${queued.id}/retry`);
    expect(retried.status).toBe("QUEUED");
    expect(retried.attempts).toBe(2);
    await call("POST", `${V}/calls/${queued.id}/end`);
    await call("POST", `${V}/calls/${queued.id}/retry`);
    await call("POST", `${V}/calls/${queued.id}/end`);
    expect((await failure(call("POST", `${V}/calls/${queued.id}/retry`))).code).toBe("RETRY_LIMIT_REACHED");
  });

  it("validates the call engine config and requires voice:manage to change it", async () => {
    const cfg = await call<CallEngineConfig>("GET", `${V}/calls/config`);
    expect(cfg.defaultAgentId).toBe(A.maya);
    expect(cfg.routing.some((r) => r.condition === "language:hi-IN" && r.agentId === A.nisha)).toBe(true);
    expect(cfg.businessHours.timezone).toBe("Asia/Kolkata");
    expect(cfg.businessHours.days.find((d) => d.day === 6)).toMatchObject({ open: "10:00", close: "14:00", closed: false });

    const badHours = structuredClone(cfg);
    badHours.businessHours.days[1] = { day: 1, open: "18:00", close: "09:00", closed: false };
    expect((await failure(call("PUT", `${V}/calls/config`, badHours))).code).toBe("VALIDATION_FAILED");
    expect((await failure(call("PUT", `${V}/calls/config`, { ...cfg, businessHours: { ...cfg.businessHours, days: cfg.businessHours.days.map((d) => ({ ...d, open: "9am" })) } }))).status).toBe(400);
    expect((await failure(call("PUT", `${V}/calls/config`, { ...cfg, defaultAgentId: "vag_nope" }))).status).toBe(400);
    expect((await failure(call("PUT", `${V}/calls/config`, { ...cfg, businessHours: { ...cfg.businessHours, timezone: "Mars/Olympus" } }))).status).toBe(400);
    expect((await failure(call("PUT", `${V}/calls/config`, { ...cfg, routing: [{ name: "x", condition: "weather:rain", agentId: null, priority: 1, enabled: true }] }))).status).toBe(400);

    const saved = await call<CallEngineConfig>("PUT", `${V}/calls/config`, { ...cfg, queue: { ...cfg.queue, maxSize: 5 }, routing: [...cfg.routing, { id: "", name: "Spanish", condition: "language:es-ES", agentId: A.maya, priority: 9, enabled: true }] });
    expect(saved.queue.maxSize).toBe(5);
    expect(saved.routing).toHaveLength(cfg.routing.length + 1);
    expect(saved.routing.every((r) => r.id)).toBe(true);

    signInAs("employee");
    expect((await call<CallEngineConfig>("GET", `${V}/calls/config`)).defaultAgentId).toBe(A.maya);
    expect((await failure(call("PUT", `${V}/calls/config`, cfg))).status).toBe(403);
  });
});

describe("voice operations: conversations and recordings", () => {
  beforeEach(() => signInAs("admin"));

  it("lists conversations with filters and serves detail with turns", async () => {
    const page = await call<Paginated<VoiceConversation>>("GET", `${V}/conversations?pageSize=25`);
    expect(page.total).toBeGreaterThan(50);
    expect(page.items[0]).not.toHaveProperty("turns");
    const esc = await call<Paginated<VoiceConversation>>("GET", `${V}/conversations?escalated=true&pageSize=100`);
    expect(esc.total).toBeGreaterThan(0);
    expect(esc.items.every((c) => c.escalated && c.escalationReason)).toBe(true);
    const web = await call<Paginated<VoiceConversation>>("GET", `${V}/conversations?channel=website&pageSize=100`);
    expect(web.total).toBe(8);
    const maya = await call<Paginated<VoiceConversation>>("GET", `${V}/conversations?agentId=${A.maya}&sentiment=positive&pageSize=100`);
    expect(maya.items.every((c) => c.agent?.id === A.maya && c.sentiment.overall === "positive")).toBe(true);
    const active = await call<Paginated<VoiceConversation>>("GET", `${V}/conversations?status=ACTIVE`);
    expect(active.total).toBe(2);

    const ended = page.items.find((c) => c.status !== "ACTIVE" && c.callId)!;
    const d = await call<VoiceConversationDetail>("GET", `${V}/conversations/${ended.id}`);
    expect(d.turns.length).toBe(d.turnCount);
    expect(d.turns.some((t) => t.speaker === "agent" && t.latencyMs)).toBe(true);
    expect(d.decisions.length).toBeGreaterThan(0);
    expect(d.sentimentTimeline.length).toBeGreaterThan(0);
    expect(d.intents[0]!.confidence).toBeGreaterThan(0);
    expect(d.summary).toContain(d.customer.name);
    expect(d.turns.some((t) => t.text.includes("{"))).toBe(false);
    expect((await failure(call("GET", `${V}/conversations/vcv_nope`))).status).toBe(404);
  });

  it("summarizes, downloads transcripts and deletes recordings with voice:delete", async () => {
    const summary = await call<RecordingsSummary>("GET", `${V}/recordings/summary`);
    const list = await call<Paginated<VoiceRecording>>("GET", `${V}/recordings?pageSize=10`);
    expect(summary.count).toBe(list.total);
    expect(summary.bytes).toBeGreaterThan(0);
    expect(summary.retentionDays).toBe(90);
    const rec = list.items[0]!;
    expect(rec.agent?.name).toBeTruthy();
    expect(rec.retentionUntil).toBeTruthy();

    const text = await download(`${V}/recordings/${rec.id}/transcript`);
    expect(text).toContain("Transcript");
    expect(text).toContain(rec.customer.name);

    // An employee sees the recordings of their own sector's agents only.
    signInAs("employee");
    const own = await call<Paginated<VoiceRecording>>("GET", `${V}/recordings?pageSize=200`);
    expect(own.total).toBeLessThan(list.total);
    expect(own.items.every((r) => ["Zara", "Nisha", "Dev"].includes(r.agent!.name))).toBe(true);
    signInAs("admin");
    await call("DELETE", `${V}/recordings/${rec.id}`);
    expect((await failure(call("GET", `${V}/recordings/${rec.id}`))).status).toBe(404);
    const after = await call<RecordingsSummary>("GET", `${V}/recordings/summary`);
    expect(after.count).toBe(summary.count - 1);
    const c = await call<VoiceCallDetail>("GET", `${V}/calls/${rec.callId}`);
    expect(c.recordingId).toBeNull();
  });
});

describe("voice operations: analytics and dashboard", () => {
  beforeEach(() => signInAs("admin"));

  it("computes analytics consistent with the call history", async () => {
    for (const range of ["7d", "30d", "90d"] as const) {
      const a = await call<VoiceAnalytics>("GET", `${V}/analytics?range=${range}`);
      expect(a.series).toHaveLength(Number(range.replace("d", "")));
      expect(a.series.reduce((t, s) => t + s.calls, 0)).toBe(a.totals.calls);
      expect(a.outcomes.reduce((t, o) => t + o.value, 0)).toBe(a.totals.calls);
      expect(Math.abs(a.series.reduce((t, s) => t + s.cost, 0) - a.totals.cost)).toBeLessThan(0.5);
      const happened = await call<Paginated<VoiceCall>>(
        "GET",
        `${V}/calls?status=COMPLETED,TRANSFERRED,MISSED,VOICEMAIL,FAILED,IN_PROGRESS&from=${a.series[0]!.date}&to=${a.series[a.series.length - 1]!.date}&pageSize=1`,
      );
      expect(happened.total).toBe(a.totals.calls);
      for (const k of ["calls", "successRate", "avgDurationSec", "csat", "cost", "avgLatencyMs"] as const) expect(Number.isFinite(a.deltas[k])).toBe(true);
      expect(a.byProvider[0]!.providerKey).toBe("elevenlabs");
      expect(a.topAgents.length).toBeGreaterThan(0);
      expect(a.byLanguage.reduce((t, l) => t + l.calls, 0)).toBe(a.totals.calls);
    }
    const a90 = await call<VoiceAnalytics>("GET", `${V}/analytics?range=90d`);
    expect(a90.totals.calls).toBeGreaterThan(600);
    expect(a90.errors.some((e) => e.code === "CALL_FAILED")).toBe(true);
    expect(a90.totals.errorRate).toBeGreaterThan(0);
    expect(a90.totals.errorRate).toBeLessThan(0.05);
    expect((await failure(call("GET", `${V}/analytics?range=1y`))).code).toBe("INVALID_RANGE");
    const csv = await download(`${V}/analytics/export?range=30d`);
    expect(csv).toContain("date,calls,successful");
  });

  it("builds the dashboard from the voice tables", async () => {
    const d = await call<VoiceDashboard>("GET", `${V}/dashboard`);
    const db = getDb();
    const agents = voiceTables.agents(db).filter((a) => a.organizationId === "org_waivenexa");
    expect(d.activeAgents).toBe(agents.filter((a) => a.status === "PUBLISHED").length);
    expect(d.availableVoices).toBe(voiceTables.voices(db).filter((v) => v.organizationId === "org_waivenexa").length);
    expect(d.profiles).toBe(voiceTables.profiles(db).filter((v) => v.organizationId === "org_waivenexa").length);
    expect(d.providers.total).toBeGreaterThanOrEqual(1);
    const board = await call<LiveCallBoard>("GET", `${V}/calls/live`);
    expect(d.activeConversations).toBe(board.inProgress.length);
    expect(d.pendingCalls).toBeGreaterThanOrEqual(board.queued.length + board.ringing.length);
    expect(d.pendingCalls).toBeLessThanOrEqual(board.queued.length + board.ringing.length + board.scheduled.length);
    expect(d.callsByHour).toHaveLength(24);
    expect(d.callsByHour.reduce((t, h) => t + h.calls, 0)).toBe(d.callsToday);
    expect(d.callsToday).toBeGreaterThan(0);
    expect(d.recentCalls).toHaveLength(8);
    expect(d.cost.byDay).toHaveLength(14);
    expect(d.cost.projected).toBeGreaterThanOrEqual(d.cost.month);
    expect(d.voiceMinutes.limit).toBeGreaterThan(0);
    const recBytes = voiceTables.recordings(db).reduce((t, r) => t + r.sizeBytes, 0);
    expect(d.storageUsedBytes).toBeGreaterThanOrEqual(recBytes);
    expect(d.languages).toContain("hi-IN");
    const a7 = await call<VoiceAnalytics>("GET", `${V}/analytics?range=7d`);
    expect(a7.series[a7.series.length - 1]!.calls).toBe(d.callsToday);
  });
});
