import { beforeEach, describe, expect, it } from "vitest";
import type { Paginated } from "@/shared/models/types";
import type { AgentTestResult, VoiceAgent, VoiceKnowledgeSource, VoiceWorkflow, WorkflowRunTrace } from "@/features/voice-platform/shared/models/types";
import type { AgentReadiness } from "@/features/voice-platform/agents/models/constants";
import type { KnowledgeSearchResponse } from "@/features/voice-platform/knowledge/models/constants";
import { VOICE_SEED } from "@/services/mock/modules/voice/ids";
import { call, failure, ORG, signInAs } from "./helpers";

const V = `${ORG}/voice`;
const A = VOICE_SEED.agents;
const K = VOICE_SEED.knowledge;
const W = VOICE_SEED.workflows;
const db = async () => (await import("@/services/mock/db")).getDb();

describe("voice agents (mock)", () => {
  beforeEach(() => signInAs("admin"));

  it("seeds the seven agents with consistent links", async () => {
    const page = await call<Paginated<VoiceAgent>>("GET", `${V}/agents?pageSize=50`);
    expect(page.total).toBe(7);
    const byId = Object.fromEntries(page.items.map((a) => [a.id, a]));
    expect(byId[A.maya]?.status).toBe("PUBLISHED");
    expect(byId[A.kabir]?.status).toBe("PAUSED");
    expect(byId[A.ira]?.status).toBe("TESTING");
    expect(byId[A.dev]?.status).toBe("DRAFT");
    expect(byId[A.dev]?.wizardStep).toBe(4);
    expect(byId[A.maya]?.department?.id).toBe("dep_ops");
    expect(byId[A.maya]?.voiceProfile?.id).toBe(VOICE_SEED.profiles.frontDesk);
    expect(byId[A.maya]?.voiceProfile?.voiceName).toBeTruthy();
    expect(byId[A.maya]?.createdBy?.id).toBe("usr_priya");
    for (const a of page.items) {
      expect(a.stats.successRate).toBeGreaterThanOrEqual(0);
      expect(a.stats.successRate).toBeLessThanOrEqual(1);
    }

    const sources = await call<Paginated<VoiceKnowledgeSource>>("GET", `${V}/knowledge?pageSize=50`);
    expect(sources.total).toBe(8);
    for (const s of sources.items) for (const agentId of s.agentIds) expect(byId[agentId]?.knowledge.sourceIds).toContain(s.id);
    for (const a of page.items) for (const sid of a.knowledge.sourceIds) expect(sources.items.find((s) => s.id === sid)?.agentIds).toContain(a.id);
    expect(sources.items.some((s) => s.status === "ERROR" || s.status === "SYNCING")).toBe(true);

    const workflows = await call<Paginated<VoiceWorkflow>>("GET", `${V}/workflows`);
    expect(workflows.total).toBe(4);
    const inbound = workflows.items.find((w) => w.id === W.inboundSupport)!;
    expect(inbound.steps[0]?.type).toBe("agent_input");
    expect(inbound.steps.at(-1)?.type).toBe("voice_output");
    expect(inbound.steps).toHaveLength(10);
    expect([...inbound.agentIds].sort()).toEqual([A.maya, A.zara].sort());
  });

  it("filters, searches and sorts agents", async () => {
    const live = await call<Paginated<VoiceAgent>>("GET", `${V}/agents?status=PUBLISHED`);
    expect(live.items.every((a) => a.status === "PUBLISHED")).toBe(true);
    expect(live.total).toBe(4);
    const sales = await call<Paginated<VoiceAgent>>("GET", `${V}/agents?template=sales`);
    expect(sales.items.map((a) => a.id)).toEqual([A.arjun]);
    const cs = await call<Paginated<VoiceAgent>>("GET", `${V}/agents?departmentId=dep_cs`);
    expect(cs.items.map((a) => a.id).sort()).toEqual([A.nisha, A.zara].sort());
    const search = await call<Paginated<VoiceAgent>>("GET", `${V}/agents?search=collections`);
    expect(search.items[0]?.id).toBe(A.kabir);
    const sorted = await call<Paginated<VoiceAgent>>("GET", `${V}/agents?sort=status&order=asc`);
    expect(sorted.items[0]?.status).toBe("PUBLISHED");
    expect(sorted.items.at(-1)?.status).toBe("DRAFT");
  });

  it("creates a draft with template prefill and validates patches", async () => {
    const a = await call<VoiceAgent>("POST", `${V}/agents`, { name: "Riya", template: "healthcare" });
    expect(a.status).toBe("DRAFT");
    expect(a.role).toBe("Patient services assistant");
    expect(a.businessCategory).toBe("Healthcare");
    expect(a.personality.preset).toBe("formal");
    expect(a.personality.greeting).toContain("Riya");
    expect(a.avatar.value).toBe("RI");
    expect(a.createdBy?.id).toBe("usr_priya");
    expect((await failure(call("POST", `${V}/agents`, { template: "sales" }))).status).toBe(400);
    expect((await failure(call("POST", `${V}/agents`, { name: "X1", template: "nope" }))).status).toBe(400);

    const bad = async (body: object) => failure(call("PATCH", `${V}/agents/${a.id}`, body));
    expect((await bad({ voiceProfileId: "vpf_missing" })).code).toBe("PROFILE_NOT_FOUND");
    expect((await bad({ languages: { primary: "xx-XX" } })).status).toBe(400);
    expect((await bad({ knowledge: { sourceIds: ["vks_missing"] } })).code).toBe("KNOWLEDGE_NOT_FOUND");
    expect((await bad({ workflow: { workflowId: "vwf_missing" } })).code).toBe("WORKFLOW_NOT_FOUND");
    expect((await bad({ deployment: { channels: ["fax"] } })).status).toBe(400);
    expect((await bad({ deployment: { channels: ["phone"], phoneNumber: "12345" } })).status).toBe(400);
    expect((await bad({ deployment: { channels: ["phone"], phoneNumber: "+1 415 555 0101" } })).code).toBe("PHONE_IN_USE");
    expect((await bad({ personality: { preset: "custom", instructions: "" } })).status).toBe(400);
    expect((await bad({ workflow: { actions: ["launch_rockets"] } })).status).toBe(400);
    // A failed patch leaves the agent untouched (including knowledge links).
    expect((await bad({ knowledge: { sourceIds: [K.faqs] }, languages: { primary: "xx" } })).status).toBe(400);
    const faqs = await call<VoiceKnowledgeSource>("GET", `${V}/knowledge/${K.faqs}`);
    expect(faqs.agentIds).not.toContain(a.id);

    const ok = await call<VoiceAgent>("PATCH", `${V}/agents/${a.id}`, {
      voiceProfileId: VOICE_SEED.profiles.frontDesk,
      languages: { primary: "en-US", secondary: ["es-ES", "en-US"] },
      knowledge: { sourceIds: [K.faqs, K.policies] },
      workflow: { workflowId: W.appointmentBooking, transferRules: [{ when: "keyword:emergency", target: "+1 415 555 0911", targetType: "phone", warm: true }] },
      deployment: { channels: ["phone", "website"], phoneNumber: "+1 415 555 0177", websiteDomain: "https://clinic.example.com/" },
      wizardStep: 8,
    });
    expect(ok.voiceProfile?.id).toBe(VOICE_SEED.profiles.frontDesk);
    expect(ok.languages.secondary).toEqual(["es-ES"]);
    expect(ok.deployment.websiteDomain).toBe("clinic.example.com");
    expect(ok.workflow.transferRules[0]?.id).toBeTruthy();
    expect(ok.wizardStep).toBe(8);
    expect((await call<VoiceKnowledgeSource>("GET", `${V}/knowledge/${K.faqs}`)).agentIds).toContain(a.id);
    expect((await call<VoiceWorkflow>("GET", `${V}/workflows/${W.appointmentBooking}`)).agentIds).toContain(a.id);

    // Moving to another workflow removes it from the previous one.
    await call("PATCH", `${V}/agents/${a.id}`, { workflow: { workflowId: W.inboundSupport } });
    expect((await call<VoiceWorkflow>("GET", `${V}/workflows/${W.appointmentBooking}`)).agentIds).not.toContain(a.id);
    expect((await call<VoiceWorkflow>("GET", `${V}/workflows/${W.inboundSupport}`)).agentIds).toContain(a.id);

    const audit = (await db()).audit.find((x) => x.module === "Voice Agents");
    expect(audit?.entityId).toBe(a.id);
  });

  it("runs voice, conversation and stress tests and keeps the last three per kind", async () => {
    const voice = await call<AgentTestResult>("POST", `${V}/agents/${A.dev}/test`, { kind: "voice" });
    expect(voice.kind).toBe("voice");
    expect(voice.metrics.find((m) => m.label === "First-byte latency")).toBeTruthy();
    expect((await call<VoiceAgent>("GET", `${V}/agents/${A.dev}`)).status).toBe("TESTING");

    const convo = await call<AgentTestResult>("POST", `${V}/agents/${A.zara}/test`, { kind: "conversation" });
    expect(convo.transcript!.length).toBeGreaterThanOrEqual(6);
    expect(convo.transcript!.length).toBeLessThanOrEqual(12);
    expect(convo.transcript![0]).toMatchObject({ speaker: "agent" });
    expect(convo.transcript![0]!.text).toContain("Zara");
    expect(convo.notes.join(" ")).toContain("Help Center");

    const s10 = await call<AgentTestResult>("POST", `${V}/agents/${A.maya}/test`, { kind: "stress", concurrency: 10 });
    const s100 = await call<AgentTestResult>("POST", `${V}/agents/${A.maya}/test`, { kind: "stress", concurrency: 100 });
    const p95 = (r: AgentTestResult) => parseFloat(r.metrics.find((m) => m.label === "p95 latency")!.value) * (r.metrics.find((m) => m.label === "p95 latency")!.value.endsWith(" s") ? 1000 : 1);
    const err = (r: AgentTestResult) => parseFloat(r.metrics.find((m) => m.label === "Error rate")!.value);
    expect(p95(s100)).toBeGreaterThan(p95(s10));
    expect(err(s100)).toBeGreaterThan(err(s10));
    expect((await failure(call("POST", `${V}/agents/${A.maya}/test`, { kind: "stress", concurrency: 7 }))).status).toBe(400);
    expect((await failure(call("POST", `${V}/agents/${A.maya}/test`, { kind: "load" }))).status).toBe(400);

    await call("POST", `${V}/agents/${A.maya}/test`, { kind: "stress", concurrency: 50 });
    await call("POST", `${V}/agents/${A.maya}/test`, { kind: "stress", concurrency: 50 });
    const maya = await call<VoiceAgent>("GET", `${V}/agents/${A.maya}`);
    expect(maya.tests.filter((t) => t.kind === "stress")).toHaveLength(3);
    expect(maya.status).toBe("PUBLISHED");
  });

  it("refuses to publish an agent that isn't ready, then publishes it", async () => {
    const a = await call<VoiceAgent>("POST", `${V}/agents`, { name: "Leo", template: "support" });
    const err = await failure(call("POST", `${V}/agents/${a.id}/publish`));
    expect(err.code).toBe("AGENT_NOT_READY");
    const missing = (err.details as { missing: string[] }).missing;
    expect(missing).toEqual(expect.arrayContaining(["Voice profile", "Deployment channel"]));

    await call("PATCH", `${V}/agents/${a.id}`, { voiceProfileId: VOICE_SEED.profiles.support, deployment: { channels: ["phone"] } });
    const r1 = await call<AgentReadiness>("GET", `${V}/agents/${a.id}/readiness`);
    expect(r1.ready).toBe(false);
    expect(r1.missing).toEqual(["Phone number"]);
    expect(r1.items.find((i) => i.key === "phoneNumber")?.step).toBe(8);

    await call("PATCH", `${V}/agents/${a.id}`, { deployment: { channels: ["phone"], phoneNumber: "+1 415 555 0188" } });
    const r2 = await call<AgentReadiness>("GET", `${V}/agents/${a.id}/readiness`);
    expect(r2.ready).toBe(true);
    expect(r2.warnings).toContain("Passed test");

    const live = await call<VoiceAgent>("POST", `${V}/agents/${a.id}/publish`);
    expect(live.status).toBe("PUBLISHED");
    expect(live.version).toBe(2);
    expect(live.publishedAt).toBeTruthy();

    // Editing a live agent keeps it live.
    const edited = await call<VoiceAgent>("PATCH", `${V}/agents/${a.id}`, { description: "Tier 1 support" });
    expect(edited.status).toBe("PUBLISHED");

    const paused = await call<VoiceAgent>("POST", `${V}/agents/${a.id}/pause`);
    expect(paused.status).toBe("PAUSED");
    expect((await failure(call("POST", `${V}/agents/${a.id}/pause`))).status).toBe(409);
  });

  it("duplicates and deletes agents, cleaning up links", async () => {
    const copy = await call<VoiceAgent>("POST", `${V}/agents/${A.zara}/duplicate`);
    expect(copy.status).toBe("DRAFT");
    expect(copy.name).toBe("Zara (copy)");
    expect(copy.deployment.phoneNumber).toBeNull();
    expect(copy.tests).toEqual([]);
    expect((await call<VoiceKnowledgeSource>("GET", `${V}/knowledge/${K.helpCenter}`)).agentIds).toContain(copy.id);

    await call("DELETE", `${V}/agents/${copy.id}`);
    expect((await failure(call("GET", `${V}/agents/${copy.id}`))).code).toBe("AGENT_NOT_FOUND");
    expect((await call<VoiceKnowledgeSource>("GET", `${V}/knowledge/${K.helpCenter}`)).agentIds).not.toContain(copy.id);
    expect((await call<VoiceWorkflow>("GET", `${V}/workflows/${W.inboundSupport}`)).agentIds).not.toContain(copy.id);
  });
});

describe("voice knowledge (mock)", () => {
  beforeEach(() => signInAs("admin"));

  it("lists, filters and creates type-specific sources", async () => {
    const faq = await call<Paginated<VoiceKnowledgeSource>>("GET", `${V}/knowledge?type=faq`);
    expect(faq.items.map((s) => s.id)).toEqual([K.faqs]);
    const errored = await call<Paginated<VoiceKnowledgeSource>>("GET", `${V}/knowledge?status=ERROR`);
    expect(errored.items.map((s) => s.id)).toEqual([K.ordersApi]);

    expect((await failure(call("POST", `${V}/knowledge`, { name: "Warehouse DB", type: "database", config: { displayName: "Warehouse" } }))).status).toBe(400);
    expect((await failure(call("POST", `${V}/knowledge`, { name: "Orders", type: "api", config: { baseUrl: "https://x.io", apiKey: "sk_live" } }))).code).toBe("SECRETS_NOT_ALLOWED");
    expect((await failure(call("POST", `${V}/knowledge`, { name: "KB", type: "knowledge_base", config: { url: "not a url" } }))).status).toBe(400);

    const db1 = await call<VoiceKnowledgeSource>("POST", `${V}/knowledge`, { name: "Warehouse DB", type: "database", config: { displayName: "Warehouse", tables: "orders, stock, sites" } });
    expect(db1.itemCount).toBe(3);
    expect(db1.itemLabel).toBe("3 tables");
    expect(db1.status).toBe("SYNCED");
  });

  it("syncs, connects agents both ways, searches and deletes", async () => {
    const synced = await call<VoiceKnowledgeSource>("POST", `${V}/knowledge/${K.ordersApi}/sync`);
    expect(synced.status).toBe("SYNCED");
    expect(synced.config.lastError).toBeUndefined();
    expect(new Date(synced.lastSyncedAt!).getTime()).toBeGreaterThan(Date.now() - 5000);

    const connected = await call<VoiceKnowledgeSource>("PUT", `${V}/knowledge/${K.productDocs}/agents`, { agentIds: [A.maya, A.zara] });
    expect(connected.agentIds.sort()).toEqual([A.maya, A.zara].sort());
    expect((await call<VoiceAgent>("GET", `${V}/agents/${A.maya}`)).knowledge.sourceIds).toContain(K.productDocs);
    expect((await call<VoiceAgent>("GET", `${V}/agents/${A.arjun}`)).knowledge.sourceIds).not.toContain(K.productDocs);
    expect((await failure(call("PUT", `${V}/knowledge/${K.productDocs}/agents`, { agentIds: ["vag_nobody"] }))).code).toBe("AGENT_NOT_FOUND");

    const q = "how do I reset my password";
    const search = await call<KnowledgeSearchResponse>("GET", `${V}/knowledge/${K.helpCenter}/search?q=${encodeURIComponent(q)}`);
    expect(search.results.length).toBeGreaterThan(0);
    expect(search.results[0]?.title).toBe("Resetting your password");
    expect(search.results.map((r) => r.score)).toEqual([...search.results.map((r) => r.score)].sort((a, b) => b - a));
    const again = await call<KnowledgeSearchResponse>("GET", `${V}/knowledge/${K.helpCenter}/search?q=${encodeURIComponent(q)}`);
    expect(again).toEqual(search);
    expect((await failure(call("GET", `${V}/knowledge/${K.helpCenter}/search?q=`))).status).toBe(400);

    await call("DELETE", `${V}/knowledge/${K.faqs}`);
    const agents = await call<Paginated<VoiceAgent>>("GET", `${V}/agents?pageSize=50`);
    expect(agents.items.some((a) => a.knowledge.sourceIds.includes(K.faqs))).toBe(false);
  });
});

describe("voice workflows (mock)", () => {
  beforeEach(() => signInAs("admin"));

  it("runs a simulated test trace", async () => {
    const trace = await call<WorkflowRunTrace>("POST", `${V}/workflows/${W.appointmentBooking}/test`, { input: "I'd like to book an appointment tomorrow" });
    expect(trace.steps).toHaveLength(10);
    expect(trace.steps.find((s) => s.type === "tool")?.status).toBe("skipped");
    expect(trace.steps.find((s) => s.type === "crm")?.detail).toMatch(/simulated — integration not connected/i);
    expect(trace.steps.find((s) => s.type === "whatsapp")?.detail).toMatch(/simulated/i);
    expect(trace.totalMs).toBe(trace.steps.reduce((n, s) => n + s.durationMs, 0));
    expect(trace.output).toMatch(/booked/i);
    expect((await failure(call("POST", `${V}/workflows/${W.appointmentBooking}/test`, { input: "" }))).status).toBe(400);
  });

  it("creates, validates steps, duplicates, assigns agents and deletes", async () => {
    const wf = await call<VoiceWorkflow>("POST", `${V}/workflows`, { name: "After-hours triage" });
    expect(wf.status).toBe("DRAFT");
    expect(wf.steps.map((s) => s.type)).toEqual(["agent_input", "knowledge_search", "tool", "api_call", "crm", "calendar", "email", "whatsapp", "generate_response", "voice_output"]);

    const steps = wf.steps;
    const moved = [steps[0], steps[2], steps[1], ...steps.slice(3)];
    const patched = await call<VoiceWorkflow>("PATCH", `${V}/workflows/${wf.id}`, { steps: moved, status: "ACTIVE" });
    expect(patched.steps[1]?.type).toBe("tool");
    expect(patched.status).toBe("ACTIVE");

    const bad = async (s: unknown) => (await failure(call("PATCH", `${V}/workflows/${wf.id}`, { steps: s }))).code;
    expect(await bad([steps[1], steps[0], ...steps.slice(2)])).toBe("INVALID_STEPS");
    expect(await bad(steps.slice(0, -1))).toBe("INVALID_STEPS");
    expect(await bad([...steps.slice(0, -1), { ...steps[1], type: "teleport" }, steps.at(-1)])).toBe("INVALID_STEPS");
    const forced = await call<VoiceWorkflow>("PATCH", `${V}/workflows/${wf.id}`, { steps: steps.map((s) => ({ ...s, enabled: false })) });
    expect(forced.steps[0]?.enabled).toBe(true);
    expect(forced.steps.at(-1)?.enabled).toBe(true);

    // An enabled API step without an endpoint errors in the trace.
    const api = forced.steps.map((s) => (s.type === "api_call" ? { ...s, enabled: true } : s));
    await call("PATCH", `${V}/workflows/${wf.id}`, { steps: api });
    const trace = await call<WorkflowRunTrace>("POST", `${V}/workflows/${wf.id}/test`, { input: "Where is my order?" });
    expect(trace.steps.find((s) => s.type === "api_call")?.status).toBe("error");

    const assigned = await call<VoiceWorkflow>("PATCH", `${V}/workflows/${wf.id}`, { agentIds: [A.maya] });
    expect(assigned.agentIds).toEqual([A.maya]);
    expect((await call<VoiceAgent>("GET", `${V}/agents/${A.maya}`)).workflow.workflowId).toBe(wf.id);
    expect((await call<VoiceWorkflow>("GET", `${V}/workflows/${W.inboundSupport}`)).agentIds).not.toContain(A.maya);

    const dup = await call<VoiceWorkflow>("POST", `${V}/workflows/${wf.id}/duplicate`);
    expect(dup.name).toBe("After-hours triage (copy)");
    expect(dup.agentIds).toEqual([]);
    expect(dup.steps.map((s) => s.id)).not.toContain(wf.steps[0]!.id);

    await call("DELETE", `${V}/workflows/${wf.id}`);
    expect((await call<VoiceAgent>("GET", `${V}/agents/${A.maya}`)).workflow.workflowId).toBeNull();
  });
});

describe("voice agents permissions (mock)", () => {
  it("lets employees run their own sector's agents, and only those", async () => {
    signInAs("employee"); // Customer Success; created Dev in another department
    const list = await call<Paginated<VoiceAgent>>("GET", `${V}/agents`);
    expect(list.items.map((a) => a.id).sort()).toEqual([A.dev, A.ira, A.nisha, A.zara].sort());
    const mine = await call<VoiceAgent>("POST", `${V}/agents`, { name: "Sam", template: "reminders" });
    expect(mine).toMatchObject({ status: "DRAFT", canEdit: true, department: { id: "dep_cs" } });
    expect((await failure(call("POST", `${V}/agents`, { name: "Max", template: "sales", departmentId: "dep_sales" }))).code).toBe("SECTOR_FORBIDDEN");
    // Shared with the organization: visible, not theirs to change.
    expect((await failure(call("POST", `${V}/agents/${A.ira}/publish`))).code).toBe("SECTOR_FORBIDDEN");
    // Another department's: not found.
    expect((await failure(call("POST", `${V}/agents/${A.maya}/pause`))).status).toBe(404);
    expect((await call<VoiceAgent>("POST", `${V}/agents/${A.zara}/pause`)).status).toBe("PAUSED");
    await call("DELETE", `${V}/agents/${mine.id}`);
    expect((await failure(call("DELETE", `${V}/knowledge/${K.faqs}`))).status).toBe(403);
    expect((await failure(call("DELETE", `${V}/workflows/${W.inboundSupport}`))).status).toBe(403);
  });

  it("lets managers publish and delete", async () => {
    signInAs("manager"); // Sales; created Ira
    const live = await call<VoiceAgent>("POST", `${V}/agents/${A.ira}/publish`);
    expect(live.status).toBe("PUBLISHED");
    await call("DELETE", `${V}/agents/${A.arjun}`);
    expect((await failure(call("GET", `${V}/agents/${A.arjun}`))).status).toBe(404);
  });
});
