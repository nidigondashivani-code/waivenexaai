import assert from "node:assert/strict";
import { PrismaService } from "../services/authentication-service/dist/prisma/prisma.service.js";
import { VoiceDashboardService } from "../services/authentication-service/dist/voice/services/voice-dashboard.service.js";
import { VoiceCallsService } from "../services/authentication-service/dist/voice/services/voice-calls.service.js";

export async function checkLocal(app) {
  const base = await app.getUrl();
  const res = await fetch(base + "/api/v1/health/db");
  assert.equal(res.status, 200);
  const db = app.get(PrismaService);
  const { id } = await db.organization.create({ data: { name: "Smoke", slug: "smoke", timezone: "Asia/Kolkata" } });
  const path = "/api/v1/organizations/" + id + "/voice/dashboard";
  assert.equal((await fetch(base + path)).status, 401);
  const dashboard = app.get(VoiceDashboardService);
  assert.equal((await dashboard.load(id)).callsToday, 0);
  const call = await db.voiceCall.create({ data: {
    organizationId: id, direction: "INBOUND", status: "COMPLETED", durationSec: 60,
    fromNumber: "test", toNumber: "test", language: "en", providerKey: "ELEVENLABS", cost: 0.25,
  } });
  const { CacheService } = await import("../services/authentication-service/dist/common/cache/cache.service.js");
  await app.get(CacheService).del("voice:dashboard:" + id);
  const summary = await dashboard.load(id);
  assert.equal(summary.callsToday, 1);
  assert.equal(summary.cost.today, 0.25);
  assert.equal(summary.voiceMinutes.used, 1);
  const calls = app.get(VoiceCallsService);
  assert.equal((await calls.detail(id, call.id)).direction, "inbound");
  assert.equal((await calls.list(id, { page: 1, pageSize: 10, order: "desc" })).total, 1);
  const service = async (file, key) => app.get((await import("../services/authentication-service/dist/voice/services/" + file + ".service.js"))[key]);
  const history = await service("voice-history", "VoiceHistoryService");
  const options = await service("voice-options", "VoiceOptionsService");
  const catalog = await service("voice-catalog", "VoiceCatalogService");
  const drafts = await service("agent-drafts", "AgentDraftsService");
  const caller = { organizationId: id, userId: null };
  const agent = await drafts.save(caller, { name: "Demo" });
  const page = { page: 1, pageSize: 10, order: "desc" };
  const workflow = await catalog.saveWorkflow(id, { name: "Welcome", agentIds: [agent.id] });
  const knowledge = await catalog.saveSource(id, { name: "Help", type: "faq", config: {}, agentIds: [agent.id] });
  assert.equal((await catalog.list(id, page, "knowledge")).items[0].agentIds[0], agent.id);
  assert.equal((await catalog.list(id, page, "workflows")).items[0].agentIds[0], agent.id);
  assert.equal((await catalog.sync(id, knowledge.id)).itemCount, 0);
  assert.equal((await catalog.test(id, workflow.id, { input: "Hello" })).output, "Hello");
  assert.equal((await drafts.simulate(id, agent.id, { kind: "stress", concurrency: 10 })).status, "warning");
  await catalog.remove(id, knowledge.id, "knowledge");
  await catalog.remove(id, workflow.id, "workflows");
  const other = await db.organization.create({ data: { name: "Other", slug: "other" } });
  await assert.rejects(drafts.save({ ...caller, organizationId: other.id }, { name: "Wrong" }, agent.id), err => err.getStatus() === 404);
  assert.equal((await calls.list(other.id, page)).total, 0);
  const config = await options.config(id);
  await options.save(id, config, true);
  const settings = JSON.parse(JSON.stringify(await options.get(id)));
  await options.save(id, settings, false);
  const session = await db.voiceSession.create({ data: {
    organizationId: id, channel: "phone", language: "en", startedAt: new Date(), callId: call.id,
    transcripts: { create: { sequence: 1, speaker: "CUSTOMER", text: "a@example.com", atMs: 1 } },
  } });
  const recording = await db.voiceRecording.create({ data: {
    organizationId: id, durationSec: 60, sizeBytes: 100, sessionId: session.id, redacted: true,
  } });
  assert.equal((await history.totals(id)).minutes, 1);
  assert.equal((await history.sessions(id, page)).total, 1);
  assert.equal((await history.recordings(id, page)).total, 1);
  assert.match(await history.transcript(id, recording.id, true), /\[email\]/);
  await history.remove(id, recording.id);
  const metrics = await service("voice-metrics", "VoiceMetricsService");
  const report = await metrics.report(id, "7d");
  assert.equal(report.totals.calls, 1);
  assert.equal(report.series.length, 7);
  const providers = await service("voice-providers", "VoiceProvidersService");
  const provider = (await providers.list(id)).items[0];
  assert.ok(provider);
  const usage = await service("voice-usage", "VoiceUsageService");
  await db.voiceGeneration.createMany({ data: Array.from({ length: 2001 }, () => ({
    organizationId: id, providerKey: "ELEVENLABS", providerId: provider.id, providerVoiceId: "local",
    kind: "TTS", characters: 2, createdAt: call.createdAt,
  })) });
  const summaryUsage = await usage.summary(id);
  assert.equal(summaryUsage.totals.requests, 2001);
  assert.equal(summaryUsage.byVoice[0].characters, 4002);
  assert.equal((await usage.providerUsage([provider.id])).get(provider.id).requestsThisMonth, 2001);
  const presets = await service("voice-presets", "VoicePresetsService");
  const preset = await presets.save(id, { name: "Default", settings: {
    pitch: 0, speed: 1, tone: "neutral", gender: "none", age: "none", emotion: "neutral",
    accent: null, noiseReduction: 0, echoRemoval: false, enhancement: 0,
  } });
  assert.equal(preset.isDefault, true);
  const copy = await presets.duplicate(id, preset.id);
  await presets.remove(id, preset.id);
  assert.equal((await presets.list(id, page)).items[0].isDefault, true);
  await presets.remove(id, copy.id);
  const outbound = await calls.outbound(id, { agentId: agent.id, customerName: "Local", to: "+12025550123" });
  assert.equal((await calls.transition(id, outbound.id, "transfer", { target: "Reception" })).status, "TRANSFERRED");
  await assert.rejects(calls.transition(id, outbound.id, "end"), err => err.getStatus() === 409);
  const inbound = await calls.inbound(id, {});
  assert.ok(inbound.decision.length);
  await drafts.remove(id, agent.id);
  const { audit } = await import("./audit-routes.mjs");
  assert.equal(await audit(base + "/docs/json"), 0);
  console.log("Database, authentication guard, dashboard and call checks passed.");
}
