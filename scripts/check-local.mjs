import assert from "node:assert/strict";

export async function checkLocal(app) {
  const { prisma: db, services } = app.container;
  const base = app.url;
  const res = await fetch(base + "/api/v1/health/db");
  assert.equal(res.status, 200);
  const { id } = await db.organization.create({ data: { name: "Smoke", slug: "smoke", timezone: "Asia/Kolkata" } });
  const path = "/api/v1/organizations/" + id + "/voice/dashboard";
  assert.equal((await fetch(base + path)).status, 401);
  const dashboard = services.voiceDashboardService;
  assert.equal((await dashboard.load(id)).callsToday, 0);
  const call = await db.voiceCall.create({ data: {
    organizationId: id, direction: "INBOUND", status: "COMPLETED", durationSec: 60,
    fromNumber: "test", toNumber: "test", language: "en", providerKey: "ELEVENLABS", cost: 0.25,
  } });
  await services.cacheService.del("voice:dashboard:" + id + ":all");
  const summary = await dashboard.load(id);
  assert.equal(summary.callsToday, 1);
  assert.equal(summary.cost.today, 0.25);
  assert.equal(summary.voiceMinutes.used, 1);
  const calls = services.voiceCallsService;
  assert.equal((await calls.detail(id, call.id)).direction, "inbound");
  assert.equal((await calls.list(id, { page: 1, pageSize: 10, order: "desc" })).total, 1);
  const history = services.voiceHistoryService;
  const options = services.voiceOptionsService;
  const catalog = services.voiceCatalogService;
  const drafts = services.agentDraftsService;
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
  const metrics = services.voiceMetricsService;
  const report = await metrics.report(id, "7d");
  assert.equal(report.totals.calls, 1);
  assert.equal(report.series.length, 7);
  const providers = services.voiceProvidersService;
  const provider = (await providers.list(id)).items[0];
  assert.ok(provider);
  const usage = services.voiceUsageService;
  await db.voiceGeneration.createMany({ data: Array.from({ length: 2001 }, () => ({
    organizationId: id, providerKey: "ELEVENLABS", providerId: provider.id, providerVoiceId: "local",
    kind: "TTS", characters: 2, createdAt: call.createdAt,
  })) });
  const summaryUsage = await usage.summary(id);
  assert.equal(summaryUsage.totals.requests, 2001);
  assert.equal(summaryUsage.byVoice[0].characters, 4002);
  assert.equal((await usage.providerUsage([provider.id])).get(provider.id).requestsThisMonth, 2001);
  const presets = services.voicePresetsService;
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
  // An employee's sector scope reaches every query, raw SQL included.
  const { RequestContext } = await import("../backend/dist/utils/request-context.js");
  const sales = await db.department.create({ data: { organizationId: id, name: "Sales" } });
  const { id: userId } = await db.user.create({ data: { email: "employee@example.com", name: "Sales Employee" } });
  const asEmployee = fn => RequestContext.run({ requestId: "check", ip: null, userAgent: null, sector: { all: false, userId, departmentIds: [sales.id] } }, fn);
  assert.equal((await asEmployee(() => calls.list(id, page))).total, 0);
  assert.equal((await asEmployee(() => dashboard.load(id))).callsToday, 0);
  assert.equal((await asEmployee(() => metrics.report(id, "7d"))).totals.calls, 0);
  assert.equal((await asEmployee(() => usage.summary(id))).totals.requests, 0);
  await db.voiceAgent.update({ where: { id: agent.id }, data: { departmentId: sales.id } });
  assert.ok((await asEmployee(() => calls.list(id, page))).total > 0);
  assert.ok((await asEmployee(() => history.totals(id))).minutes >= 0);
  await drafts.remove(id, agent.id);
  const { audit } = await import("./audit-routes.mjs");
  assert.equal(await audit(base + "/docs/json"), 0);
  console.log("Database, authentication guard, dashboard and call checks passed.");
}
