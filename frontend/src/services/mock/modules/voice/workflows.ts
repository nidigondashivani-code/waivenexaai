/**
 * Mock Voice Platform: workflows (`/organizations/:orgId/voice/workflows…`).
 *
 * The canonical pipeline: Voice agent → Knowledge search → Tool execution → API call → CRM →
 * Calendar → Email → WhatsApp → Generate response → Voice output. Agents use at most one workflow
 * (`agent.workflow.workflowId`); `workflow.agentIds` mirrors it. Test runs are simulated.
 */
import { WORKFLOW_STEP_TYPES } from "@/features/voice-platform/shared/models/constants";
import type { VoiceWorkflow, WorkflowRunTrace, WorkflowStep, WorkflowStepType } from "@/features/voice-platform/shared/models/types";
import { badRequest, daysAgo, matchesSearch, notFound, nowIso, paginate, prng, qs, uid } from "@/services/mock/http";
import type { MockModule, OrgContext, Router } from "@/services/mock/router";
import { logActivity, logAudit } from "@/services/mock/core/logs";
import { accessView, assertCanManage, canManage, canView, sectorFor } from "@/services/mock/core/sector";
import { DEMO_ORG_ID } from "@/services/mock/core/seed";
import type { MockDb } from "@/services/mock/core/tables";
import data from "@/services/mock/data/voice/workflows.json";
import { assertAgentIds, hashString, textField } from "./knowledge";
import { retrieveDemoKnowledge } from "../knowledge";
import { ofOrg, voiceTables, type VoiceWorkflowRow } from "./tables";

const MODULE = "Voice Workflows";
const STEP_TYPES = WORKFLOW_STEP_TYPES.map((s) => s.value);
const STEP_LABEL = Object.fromEntries(WORKFLOW_STEP_TYPES.map((s) => [s.value, s.label])) as Record<WorkflowStepType, string>;
const STATUSES: VoiceWorkflow["status"][] = ["ACTIVE", "DRAFT", "PAUSED"];
/** Steps that talk to systems we only simulate until a connector exists. */
export const SIMULATED_STEPS: WorkflowStepType[] = ["crm", "email", "whatsapp"];

/** Default configuration of each step type for new workflows. */
const DEFAULT_CONFIG: Record<WorkflowStepType, Record<string, string | number | boolean>> = {
  agent_input: { interruptions: true, endpointingMs: 450 },
  knowledge_search: { sources: "agent knowledge", topK: 3, minScore: 0.7 },
  tool: { tool: "create_ticket" },
  api_call: { method: "GET", endpoint: "", timeoutMs: 3000 },
  crm: { action: "log_call", object: "Contact" },
  calendar: { calendar: "Team calendar", slotMinutes: 30, lookaheadDays: 7 },
  email: { template: "Call summary", to: "{customer.email}" },
  whatsapp: { template: "follow_up", to: "{caller}" },
  generate_response: { model: "gpt-4o-mini", maxSentences: 3, tone: "helpful" },
  voice_output: { streaming: true, profile: "agent default" },
};

/** The full canonical pipeline; `enabled` lists the step types switched on. */
export function canonicalSteps(enabled: WorkflowStepType[], config: Partial<Record<WorkflowStepType, Record<string, string | number | boolean>>> = {}): WorkflowStep[] {
  return STEP_TYPES.map((type) => ({
    id: uid("vws", 8),
    type,
    label: STEP_LABEL[type],
    enabled: type === "agent_input" || type === "voice_output" || enabled.includes(type),
    config: { ...DEFAULT_CONFIG[type], ...(config[type] ?? {}) },
  }));
}

const workflowView = (ctx: OrgContext, row: VoiceWorkflowRow): VoiceWorkflow => {
  const { organizationId: _org, createdById: _by, ...rest } = row;
  void _org;
  void _by;
  const { enabled: _on, ...access } = accessView(ctx, row);
  void _on;
  return { ...rest, ...access };
};

export function requireWorkflow(ctx: OrgContext, id: string): VoiceWorkflowRow {
  const row = voiceTables.workflows(ctx.db).find((w) => w.id === id && w.organizationId === ctx.organizationId);
  if (!row || !canView(ctx, row)) throw notFound("Workflow", "WORKFLOW_NOT_FOUND");
  return row;
}

function managedWorkflow(ctx: OrgContext, id: string): VoiceWorkflowRow {
  const row = requireWorkflow(ctx, id);
  assertCanManage(ctx, row, "workflow");
  return row;
}

/** An agent's workflow changed: it is listed on that workflow only. */
export function syncAgentWorkflow(db: MockDb, organizationId: string, agentId: string, workflowId: string | null) {
  for (const w of ofOrg(voiceTables.workflows(db), organizationId)) {
    const want = w.id === workflowId;
    const has = w.agentIds.includes(agentId);
    if (want && !has) w.agentIds = [...w.agentIds, agentId];
    if (!want && has) w.agentIds = w.agentIds.filter((a) => a !== agentId);
  }
}

/** A workflow's agents changed: those agents move to it, agents removed are left without one. */
function setWorkflowAgents(db: MockDb, wf: VoiceWorkflowRow, agentIds: string[]) {
  for (const a of ofOrg(voiceTables.agents(db), wf.organizationId)) {
    if (agentIds.includes(a.id)) {
      if (a.workflow.workflowId !== wf.id) {
        a.workflow = { ...a.workflow, workflowId: wf.id };
        syncAgentWorkflow(db, wf.organizationId, a.id, wf.id);
      }
    } else if (a.workflow.workflowId === wf.id) {
      a.workflow = { ...a.workflow, workflowId: null };
    }
  }
  wf.agentIds = agentIds;
}

/** Steps: known types, voice agent first and voice output last (both always on), unique ids. */
function validateSteps(raw: unknown): WorkflowStep[] {
  if (!Array.isArray(raw) || raw.length < 2) throw badRequest("A workflow needs at least a voice agent and a voice output step.", "INVALID_STEPS", { steps: ["Invalid"] });
  if (raw.length > 30) throw badRequest("A workflow can have at most 30 steps.", "INVALID_STEPS", { steps: ["Too many steps"] });
  const ids = new Set<string>();
  const steps = raw.map((s: unknown, i): WorkflowStep => {
    const step = (s ?? {}) as Record<string, unknown>;
    const type = step.type as WorkflowStepType;
    if (!STEP_TYPES.includes(type)) throw badRequest(`Step ${i + 1} has an unknown type "${String(step.type)}".`, "INVALID_STEPS", { [`steps.${i}.type`]: ["Unknown type"] });
    const id = typeof step.id === "string" && step.id ? step.id : uid("vws", 8);
    if (ids.has(id)) throw badRequest("Step ids must be unique.", "INVALID_STEPS", { [`steps.${i}.id`]: ["Duplicate"] });
    ids.add(id);
    const label = typeof step.label === "string" && step.label.trim() ? step.label.trim().slice(0, 60) : STEP_LABEL[type];
    const cfgIn = step.config ?? {};
    if (typeof cfgIn !== "object" || cfgIn === null || Array.isArray(cfgIn)) throw badRequest(`Step ${i + 1} has an invalid configuration.`, "INVALID_STEPS");
    const config: WorkflowStep["config"] = {};
    for (const [k, v] of Object.entries(cfgIn as Record<string, unknown>)) {
      if (!/^[A-Za-z][\w.-]{0,39}$/.test(k)) throw badRequest(`Invalid configuration key "${k}".`, "INVALID_STEPS", { [`steps.${i}.config`]: ["Invalid key"] });
      if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") throw badRequest(`Invalid value for "${k}".`, "INVALID_STEPS", { [`steps.${i}.config.${k}`]: ["Invalid value"] });
      config[k] = typeof v === "string" ? v.slice(0, 500) : v;
    }
    return { id, type, label, enabled: step.enabled !== false, config };
  });
  if (steps[0]!.type !== "agent_input") throw badRequest("The first step must be the voice agent input.", "INVALID_STEPS", { steps: ["agent_input must be first"] });
  if (steps[steps.length - 1]!.type !== "voice_output") throw badRequest("The last step must be voice output.", "INVALID_STEPS", { steps: ["voice_output must be last"] });
  if (steps.filter((s) => s.type === "agent_input").length > 1 || steps.filter((s) => s.type === "voice_output").length > 1)
    throw badRequest("Voice agent input and voice output can appear only once.", "INVALID_STEPS", { steps: ["Duplicate input/output"] });
  steps[0]!.enabled = true;
  steps[steps.length - 1]!.enabled = true;
  return steps;
}

/* -------------------------------------------------------------- simulation */

export interface DetectedIntent {
  key: string;
  label: string;
  reply: string;
}

const INTENTS: { re: RegExp; key: string; label: string; reply: string }[] = [
  { re: /book|appointment|schedul|slot|reschedul|visit/i, key: "book_appointment", label: "Book appointment", reply: "I've booked you in for tomorrow at 11:30 am and sent the confirmation to your WhatsApp." },
  { re: /order|deliver|track|ship|parcel/i, key: "order_status", label: "Order status", reply: "Your order is out for delivery and should arrive by 6 pm today. I've sent the tracking link to your phone." },
  { re: /refund|return|cancel/i, key: "refund", label: "Refund or cancellation", reply: "I've started the refund. You'll see it on your statement within 5–7 business days." },
  { re: /price|pricing|plan|cost|demo|quote/i, key: "pricing", label: "Pricing and demo", reply: "The Business plan includes call routing, analytics and 10,000 minutes. Shall I book a 30-minute demo with our team?" },
  { re: /pay|invoice|bill|due|overdue|emi/i, key: "payment", label: "Payment", reply: "Your invoice of $240 is due on Friday. I've sent a secure payment link to your WhatsApp." },
  { re: /password|login|log in|sign in|access|locked/i, key: "account_access", label: "Account access", reply: "I've sent a password reset link to your registered email. It's valid for 30 minutes." },
  { re: /human|person|manager|supervisor|representative/i, key: "transfer", label: "Talk to a person", reply: "Of course — I'm connecting you to a member of our team now. Please stay on the line." },
  { re: /job|interview|apply|candidate|resume|position/i, key: "recruiting", label: "Job application", reply: "Thanks for applying! I've scheduled your first-round interview for Thursday at 3 pm." },
];

export function detectIntent(text: string): DetectedIntent & { confidence: number } {
  const hit = INTENTS.find((i) => i.re.test(text));
  const confidence = hit ? 0.86 + (hashString(text) % 12) / 100 : 0.62;
  return hit
    ? { key: hit.key, label: hit.label, reply: hit.reply, confidence }
    : { key: "general_question", label: "General question", reply: "Happy to help — based on our help center, here's what you need to know. Is there anything else I can do for you?", confidence };
}

/** A simulated run of every enabled step for `input`. */
export function simulateRun(ctx: OrgContext, wf: VoiceWorkflowRow, input: string): WorkflowRunTrace {
  const rand = prng(hashString(`${wf.id}|${input}`));
  const intent = detectIntent(input);
  const words = input.split(/\s+/).filter(Boolean).length;
  let failed = false;
  const steps = wf.steps.map((s): WorkflowRunTrace["steps"][number] => {
    const base = { stepId: s.id, type: s.type, label: s.label };
    if (!s.enabled) return { ...base, status: "skipped", durationMs: 0, detail: "Step disabled" };
    if (failed && s.type !== "voice_output" && s.type !== "generate_response") return { ...base, status: "skipped", durationMs: 0, detail: "Skipped after an earlier error" };
    const c = s.config;
    switch (s.type) {
      case "agent_input":
        return { ...base, status: "ok", durationMs: rand.int(180, 320), detail: `Transcribed ${words} word${words === 1 ? "" : "s"} · intent "${intent.label}" (${intent.confidence.toFixed(2)})` };
      case "knowledge_search": {
        const topK = Math.max(1, Math.min(50, Math.trunc(Number(c.topK) || 3)));
        const result = retrieveDemoKnowledge(ctx, true, { query: input, topK, consumer: "workflow",
          ...(typeof c.baseId === "string" ? { baseId: c.baseId } : {}) });
        return { ...base, status: "ok", durationMs: result.latencyMs, detail: result.hits.length
          ? `Retrieved ${result.hits.length} passages from ${[...new Set(result.hits.map((hit) => hit.title))].join(", ")}`
          : "No matching passages in the Knowledge Platform" };
      }
      case "tool":
        return { ...base, status: "ok", durationMs: rand.int(40, 130), detail: `Ran ${String(c.tool || "tool")} → ok` };
      case "api_call": {
        const endpoint = String(c.endpoint ?? "").trim();
        if (!endpoint) {
          failed = true;
          return { ...base, status: "error", durationMs: rand.int(5, 20), detail: "No endpoint configured: set the endpoint in this step's configuration." };
        }
        return { ...base, status: "ok", durationMs: rand.int(120, 380), detail: `${String(c.method || "GET")} ${endpoint} → 200 OK (simulated)` };
      }
      case "crm":
        return { ...base, status: "ok", durationMs: rand.int(20, 60), detail: `Simulated — integration not connected. Would ${String(c.action || "log_call").replace(/_/g, " ")} on ${String(c.object || "Contact")}.` };
      case "calendar":
        return { ...base, status: "ok", durationMs: rand.int(90, 210), detail: `Found ${rand.int(2, 5)} open slots in ${String(c.calendar || "calendar")}; held tomorrow 11:30 am (simulated)` };
      case "email":
        return { ...base, status: "ok", durationMs: rand.int(20, 60), detail: `Simulated — integration not connected. Would send "${String(c.template || "email")}" to ${String(c.to || "the customer")}.` };
      case "whatsapp":
        return { ...base, status: "ok", durationMs: rand.int(20, 60), detail: `Simulated — integration not connected. Would send template "${String(c.template || "message")}" to ${String(c.to || "the caller")}.` };
      case "generate_response": {
        const sentences = intent.reply.split(/(?<=[.!?])\s+/).length;
        return { ...base, status: "ok", durationMs: rand.int(350, 720), detail: `Composed a ${sentences}-sentence reply with ${String(c.model || "the default model")} (tone: ${String(c.tone || "helpful")})` };
      }
      case "voice_output": {
        const secs = Math.max(1.5, intent.reply.split(/\s+/).length / 2.6);
        return { ...base, status: "ok", durationMs: rand.int(180, 300), detail: `Streamed ${secs.toFixed(1)} s of audio${c.streaming === false ? "" : `, first byte in ${rand.int(160, 260)} ms`}` };
      }
    }
  });
  const totalMs = steps.reduce((n, s) => n + s.durationMs, 0);
  const output = failed ? "I'm sorry, I couldn't look that up right now. Let me take your details and someone will call you back shortly." : intent.reply;
  return { workflowId: wf.id, input, output, totalMs, steps };
}

/* ------------------------------------------------------------------- seed */

function seed(db: MockDb) {
  const rows = voiceTables.workflows(db);
  for (const w of data.workflows) {
    const steps = canonicalSteps(w.enabled as WorkflowStepType[], w.config as unknown as Partial<Record<WorkflowStepType, Record<string, string | number | boolean>>>).map((s) => ({ ...s, id: `${w.id}_${s.type}` }));
    rows.push({
      id: w.id,
      organizationId: DEMO_ORG_ID,
      name: w.name,
      description: w.description,
      status: w.status as VoiceWorkflow["status"],
      steps,
      agentIds: [...w.agentIds],
      stats: { ...w.stats },
      createdAt: daysAgo(w.createdDaysAgo),
      updatedAt: daysAgo(w.updatedDaysAgo),
    });
  }
}

/* ----------------------------------------------------------------- routes */

const auditRow = (w: VoiceWorkflowRow) => ({ id: w.id, name: w.name, description: w.description, status: w.status, steps: w.steps.map((s) => `${s.type}${s.enabled ? "" : " (off)"}`), agentIds: w.agentIds });

function routes(r: Router) {
  r.org.get(
    "/voice/workflows",
    (ctx) => {
      const status = qs.str(ctx.query, "status");
      const search = qs.str(ctx.query, "search");
      const rows = ofOrg(voiceTables.workflows(ctx.db), ctx.organizationId)
        .filter((w) => canView(ctx, w))
        .filter((w) => !status || w.status === status)
        .filter((w) => matchesSearch(search, w.name, w.description))
        .map((w) => workflowView(ctx, w));
      return paginate(rows, ctx.query, { sorters: { name: (w) => w.name.toLowerCase(), updatedAt: (w) => w.updatedAt, status: (w) => w.status }, defaultSort: "name" });
    },
    { permission: "voice:read" },
  );

  r.org.get("/voice/workflows/:id", (ctx) => workflowView(ctx, requireWorkflow(ctx, ctx.params.id!)), { permission: "voice:read" });

  r.org.post(
    "/voice/workflows",
    (ctx) => {
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const name = textField(body.name, "name", { required: true, min: 2, max: 80, label: "Name" });
      const description = textField(body.description, "description", { max: 500, label: "Description" });
      const status = body.status === undefined ? "DRAFT" : (body.status as VoiceWorkflow["status"]);
      if (!STATUSES.includes(status)) throw badRequest("Invalid status.", "VALIDATION_FAILED", { status: ["Invalid"] });
      const now = nowIso();
      const row: VoiceWorkflowRow = {
        id: uid("vwf"),
        organizationId: ctx.organizationId,
        departmentId: sectorFor(ctx, body.departmentId),
        createdById: ctx.user.id,
        name,
        description,
        status,
        steps: body.steps !== undefined ? validateSteps(body.steps) : canonicalSteps(["knowledge_search", "generate_response"]),
        agentIds: [],
        stats: { runsToday: 0, successRate: 0, avgLatencyMs: 0 },
        createdAt: now,
        updatedAt: now,
      };
      voiceTables.workflows(ctx.db).unshift(row);
      if (body.agentIds !== undefined) setWorkflowAgents(ctx.db, row, assertAgentIds(ctx, body.agentIds));
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "VoiceWorkflow", entityId: row.id, newValue: auditRow(row) });
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.workflow.created", description: `created voice workflow "${row.name}"`, target: { type: "voice_workflow", id: row.id } });
      return workflowView(ctx, row);
    },
    { permission: "voice:create" },
  );

  r.org.patch(
    "/voice/workflows/:id",
    (ctx) => {
      const row = managedWorkflow(ctx, ctx.params.id!);
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const before = auditRow(row);
      if (body.name !== undefined) row.name = textField(body.name, "name", { required: true, min: 2, max: 80, label: "Name" });
      if (body.description !== undefined) row.description = textField(body.description, "description", { max: 500, label: "Description" });
      if (body.status !== undefined) {
        if (!STATUSES.includes(body.status as VoiceWorkflow["status"])) throw badRequest("Invalid status.", "VALIDATION_FAILED", { status: ["Invalid"] });
        row.status = body.status as VoiceWorkflow["status"];
      }
      if (body.steps !== undefined) row.steps = validateSteps(body.steps);
      if (body.agentIds !== undefined) setWorkflowAgents(ctx.db, row, assertAgentIds(ctx, body.agentIds));
      row.updatedAt = nowIso();
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "VoiceWorkflow", entityId: row.id, oldValue: before, newValue: auditRow(row) });
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.workflow.updated", description: `updated voice workflow "${row.name}"`, target: { type: "voice_workflow", id: row.id } });
      return workflowView(ctx, row);
    },
    { permission: "voice:create" },
  );

  r.org.post(
    "/voice/workflows/:id/duplicate",
    (ctx) => {
      const src = requireWorkflow(ctx, ctx.params.id!);
      const now = nowIso();
      const row: VoiceWorkflowRow = {
        ...structuredClone(src),
        id: uid("vwf"),
        departmentId: canManage(ctx, src) ? src.departmentId : sectorFor(ctx, null),
        createdById: ctx.user.id,
        name: `${src.name} (copy)`.slice(0, 80),
        status: "DRAFT",
        steps: src.steps.map((s) => ({ ...s, id: uid("vws", 8), config: { ...s.config } })),
        agentIds: [],
        stats: { runsToday: 0, successRate: 0, avgLatencyMs: 0 },
        createdAt: now,
        updatedAt: now,
      };
      const all = voiceTables.workflows(ctx.db);
      all.splice(all.indexOf(src) + 1, 0, row);
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "VoiceWorkflow", entityId: row.id, newValue: auditRow(row) });
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.workflow.duplicated", description: `duplicated voice workflow "${src.name}"`, target: { type: "voice_workflow", id: row.id } });
      return workflowView(ctx, row);
    },
    { permission: "voice:create" },
  );

  /** Deleting a workflow leaves its agents without one (they keep working on knowledge only). */
  r.org.delete(
    "/voice/workflows/:id",
    (ctx) => {
      const row = managedWorkflow(ctx, ctx.params.id!);
      setWorkflowAgents(ctx.db, row, []);
      const all = voiceTables.workflows(ctx.db);
      all.splice(all.indexOf(row), 1);
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "VoiceWorkflow", entityId: row.id, oldValue: auditRow(row) });
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.workflow.deleted", description: `deleted voice workflow "${row.name}"`, target: { type: "voice_workflow", id: row.id } });
      return { success: true };
    },
    { permission: "voice:delete" },
  );

  r.org.post(
    "/voice/workflows/:id/test",
    (ctx): WorkflowRunTrace => {
      const row = requireWorkflow(ctx, ctx.params.id!);
      const input = textField((ctx.body as Record<string, unknown>)?.input, "input", { required: true, max: 500, label: "Test input" });
      const trace = simulateRun(ctx, row, input);
      row.stats = {
        runsToday: row.stats.runsToday + 1,
        successRate: Math.round(((row.stats.successRate * row.stats.runsToday + (trace.steps.some((s) => s.status === "error") ? 0 : 1)) / (row.stats.runsToday + 1)) * 1000) / 1000,
        avgLatencyMs: row.stats.avgLatencyMs ? Math.round(row.stats.avgLatencyMs * 0.9 + trace.totalMs * 0.1) : trace.totalMs,
      };
      return trace;
    },
    { permission: "voice:create" },
  );
}

const mockModule: MockModule = { name: "voice-workflows", seed, routes };

export { mockModule as module };
