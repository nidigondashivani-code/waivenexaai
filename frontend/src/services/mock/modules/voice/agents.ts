/**
 * Mock Voice Platform: agents (`/organizations/:orgId/voice/agents…`).
 *
 * The builder saves step by step with PATCH; tests, readiness and publishing are computed here so
 * the UI holds no business rules. Stats come from the calls table at request time.
 */
import { AGENT_ACTION_VALUES, BUILDER_STEPS, PHONE_PATTERN, STRESS_LEVELS, type AgentReadiness, type AgentReadinessItem } from "@/features/voice-platform/agents/models/constants";
import { AGENT_TEMPLATES, DEPLOYMENT_CHANNELS, PERSONALITIES, VOICE_LANGUAGES } from "@/features/voice-platform/shared/models/constants";
import type { AgentPersonality, AgentStatus, AgentReply, AgentTemplate, AgentTestResult, DeploymentChannel, TransferRule, VoiceAgent, VoiceCall } from "@/features/voice-platform/shared/models/types";
import { badRequest, conflict, daysAgo, forbidden, matchesSearch, notFound, nowIso, paginate, prng, qs, uid } from "@/services/mock/http";
import type { MockModule, OrgContext, Router } from "@/services/mock/router";
import { logActivity, logAudit } from "@/services/mock/core/logs";
import { DEMO_ORG_ID } from "@/services/mock/core/seed";
import type { MockDb } from "@/services/mock/core/tables";
import { userSummary } from "@/services/mock/core/views";
import { accessView, assertCanManage, canManage, canView, sectorFor } from "@/services/mock/core/sector";
import { retrieveDemoKnowledge } from "../knowledge";
import data from "@/services/mock/data/voice/agents.json";
import { assertKnowledgeIds, hashString, isHttpUrl, syncAgentKnowledge, textField } from "./knowledge";
import { isLive, platformSettings, recordVoiceUsage, synthesize } from "./shared";
import { ofOrg, voiceTables, type VoiceAgentRow } from "./tables";
import { detectIntent, syncAgentWorkflow } from "./workflows";

const MODULE = "Voice Agents";
const AVATAR_PALETTE = ["#2563EB", "#7C3AED", "#0891B2", "#059669", "#D97706", "#DB2777", "#4F46E5", "#DC2626", "#0F766E", "#475569"];
const STATUS_ORDER: Record<AgentStatus, number> = { PUBLISHED: 0, TESTING: 1, PAUSED: 2, DRAFT: 3, ARCHIVED: 4 };
const ENDED: VoiceCall["status"][] = ["COMPLETED", "MISSED", "FAILED", "VOICEMAIL", "TRANSFERRED"];
const CSAT = { positive: 4.8, neutral: 4.0, negative: 2.6 } as const;

/* ------------------------------------------------------------------- views */

function statsOf(db: MockDb, row: VoiceAgentRow): VoiceAgent["stats"] {
  const calls = ofOrg(voiceTables.calls(db), row.organizationId).filter((c) => c.agentId === row.id);
  if (!calls.length) return { callsToday: 0, totalCalls: 0, avgDurationSec: 0, successRate: 0, csat: 0 };
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const callsToday = calls.filter((c) => new Date(c.startedAt ?? c.queuedAt ?? c.createdAt).getTime() >= startOfDay.getTime()).length;
  const ended = calls.filter((c) => ENDED.includes(c.status));
  const avgDurationSec = ended.length ? Math.round(ended.reduce((n, c) => n + (c.durationSec || 0), 0) / ended.length) : 0;
  const successRate = ended.length ? Math.round((ended.filter((c) => c.status === "COMPLETED" || c.status === "TRANSFERRED").length / ended.length) * 1000) / 1000 : 0;
  const rated = calls.filter((c) => c.sentiment);
  const csat = rated.length ? Math.round((rated.reduce((n, c) => n + CSAT[c.sentiment!], 0) / rated.length) * 10) / 10 : 0;
  return { callsToday, totalCalls: calls.length, avgDurationSec, successRate, csat };
}

export function agentView(db: MockDb, row: VoiceAgentRow): VoiceAgent {
  const { organizationId, createdById, ...rest } = row;
  const dep = row.departmentId ? db.departments.find((d) => d.id === row.departmentId && d.organizationId === organizationId) : undefined;
  const profile = row.voiceProfileId ? voiceTables.profiles(db).find((p) => p.id === row.voiceProfileId && p.organizationId === organizationId) : undefined;
  const voice = profile ? voiceTables.voices(db).find((v) => v.id === profile.voiceId) : undefined;
  return {
    ...structuredClone(rest),
    department: dep ? { id: dep.id, name: dep.name } : null,
    voiceProfile: profile ? { id: profile.id, name: profile.name, voiceName: voice?.name ?? null, enabled: profile.enabled !== false } : null,
    stats: statsOf(db, row),
    createdBy: userSummary(db, createdById),
  };
}

export function requireAgent(ctx: OrgContext, id: string): VoiceAgentRow {
  const row = voiceTables.agents(ctx.db).find((a) => a.id === id && a.organizationId === ctx.organizationId);
  if (!row || !canView(ctx, row)) throw notFound("Voice agent", "AGENT_NOT_FOUND");
  return row;
}

/** The agent, for a change to it. */
function managedAgent(ctx: OrgContext, id: string): VoiceAgentRow {
  const row = requireAgent(ctx, id);
  assertCanManage(ctx, row, "agent");
  return row;
}

const viewFor = (ctx: OrgContext, row: VoiceAgentRow): VoiceAgent => ({ ...agentView(ctx.db, row), ...accessView(ctx, row) });

/* -------------------------------------------------------------- templates */

const TEMPLATE_DEFAULTS: Record<AgentTemplate, { preset: AgentPersonality; greeting: string; actions: string[]; emoji: string }> = {
  receptionist: { preset: "friendly", greeting: "Hi, thanks for calling {org}! This is {name}. How can I help you today?", actions: ["take_message", "transfer_call"], emoji: "📞" },
  sales: { preset: "sales", greeting: "Hello, this is {name} from {org}. I'd love to learn what you're looking for — do you have two minutes?", actions: ["update_crm", "book_appointment", "send_email"], emoji: "🚀" },
  support: { preset: "friendly", greeting: "Hi, you've reached {org} support. I'm {name} — tell me what's going on and I'll help you sort it out.", actions: ["create_ticket", "send_email", "transfer_call"], emoji: "🎧" },
  recruiter: { preset: "professional", greeting: "Hi, this is {name} from the {org} talent team. Thanks for applying — is now a good time for a short screening call?", actions: ["book_appointment", "send_email"], emoji: "💼" },
  interviewer: { preset: "professional", greeting: "Hello, I'm {name}, and I'll be running your first-round interview for {org} today. Shall we begin?", actions: ["update_crm", "send_email"], emoji: "🧠" },
  appointments: { preset: "friendly", greeting: "Hi, this is {name} from {org}. Would you like to book a new appointment or change an existing one?", actions: ["book_appointment", "send_whatsapp"], emoji: "📅" },
  collections: { preset: "formal", greeting: "Good day, this is {name} calling from {org} accounts regarding your account. Is now a good time to talk?", actions: ["update_crm", "send_whatsapp", "take_message"], emoji: "💳" },
  reminders: { preset: "friendly", greeting: "Hi, this is {name} from {org} with a quick reminder about your upcoming appointment.", actions: ["send_whatsapp", "send_email"], emoji: "⏰" },
  healthcare: { preset: "formal", greeting: "Hello, you've reached the {org} patient line. I'm {name}. Are you calling to book a visit or about an existing appointment?", actions: ["book_appointment", "take_message", "transfer_call"], emoji: "🩺" },
  banking: { preset: "formal", greeting: "Welcome to {org} banking. I'm {name}, your virtual assistant. How may I help you with your account today?", actions: ["create_ticket", "transfer_call"], emoji: "🏦" },
  custom: { preset: "professional", greeting: "Hello, this is {name} from {org}. How can I help you today?", actions: [], emoji: "🤖" },
};

const initialsOf = (name: string) => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words.length > 1 ? words.map((w) => w[0]).join("") : (words[0] ?? "")).slice(0, 2) || "AI").toUpperCase();
};
const fill = (s: string, name: string, org: string) => s.replace(/\{name\}/g, name).replace(/\{org\}/g, org);

function newAgentRow(ctx: OrgContext, name: string, template: AgentTemplate): VoiceAgentRow {
  const t = AGENT_TEMPLATES.find((x) => x.value === template)!;
  const d = TEMPLATE_DEFAULTS[template];
  const p = PERSONALITIES.find((x) => x.value === d.preset)!;
  const now = nowIso();
  return {
    id: uid("vag"),
    organizationId: ctx.organizationId,
    name,
    description: template === "custom" ? "" : t.description,
    avatar: { kind: "initials", value: initialsOf(name), color: AVATAR_PALETTE[hashString(name) % AVATAR_PALETTE.length]! },
    departmentId: null,
    role: t.role,
    template,
    businessCategory: t.category,
    voiceProfileId: null,
    personality: { preset: d.preset, instructions: "", greeting: fill(d.greeting, name, ctx.org.name), traits: [...p.traits] },
    languages: { primary: platformSettings(ctx.db, ctx.organizationId).defaultLanguage || "en-US", secondary: [], autoDetect: false, translation: false },
    knowledge: { sourceIds: [], faqs: true, documents: false, policies: false, websiteUrl: null },
    memory: { conversation: true, customer: false, organization: false, retentionDays: 30 },
    workflow: {
      workflowId: null,
      businessHoursOnly: false,
      afterHours: "message",
      escalation: { enabled: false, negativeSentiment: true, keywords: [], target: "" },
      transferRules: [],
      actions: [...d.actions],
    },
    deployment: { channels: [], phoneNumber: null, websiteDomain: null },
    tests: [],
    status: "DRAFT",
    wizardStep: 1,
    version: 1,
    publishedAt: null,
    createdById: ctx.user.id,
    createdAt: now,
    updatedAt: now,
  };
}

/* -------------------------------------------------------------- validation */

const fail = (field: string, message: string, code = "VALIDATION_FAILED") => badRequest(message, code, { [field]: [message] });
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const bool = (v: unknown, field: string, fallback: boolean) => {
  if (v === undefined) return fallback;
  if (typeof v !== "boolean") throw fail(field, `${field} must be true or false.`);
  return v;
};
const strList = (v: unknown, field: string, max = 50, itemMax = 80): string[] => {
  if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) throw fail(field, `${field} must be a list of text values.`);
  const list = [...new Set((v as string[]).map((x) => x.trim()).filter(Boolean))];
  if (list.length > max) throw fail(field, `At most ${max} values.`);
  if (list.some((x) => x.length > itemMax)) throw fail(field, `Values must be at most ${itemMax} characters.`);
  return list;
};
const LANGS = VOICE_LANGUAGES as readonly string[];
const CHANNELS = DEPLOYMENT_CHANNELS.map((c) => c.value);
const DOMAIN = /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

/** Applies a (partial) VoiceAgentInput to the row, validating every field present. */
function applyInput(ctx: OrgContext, row: VoiceAgentRow, body: Record<string, unknown>) {
  const { db, organizationId } = ctx;
  if (body.name !== undefined) row.name = textField(body.name, "name", { required: true, min: 2, max: 60, label: "Name" });
  if (body.description !== undefined) row.description = textField(body.description, "description", { max: 500, label: "Description" });
  if (body.role !== undefined) row.role = textField(body.role, "role", { max: 80, label: "Role" });
  if (body.businessCategory !== undefined) row.businessCategory = textField(body.businessCategory, "businessCategory", { max: 80, label: "Business category" });
  if (body.template !== undefined) {
    if (!AGENT_TEMPLATES.some((t) => t.value === body.template)) throw fail("template", "Unknown template.");
    row.template = body.template as AgentTemplate;
  }
  if (body.avatar !== undefined) {
    const a = body.avatar;
    if (!isObj(a) || (a.kind !== "initials" && a.kind !== "emoji")) throw fail("avatar", "Choose initials or an emoji for the avatar.");
    const value = typeof a.value === "string" ? a.value.trim() : "";
    if ([...value].length > (a.kind === "emoji" ? 4 : 2)) throw fail("avatar.value", a.kind === "emoji" ? "Use a single emoji." : "Use at most 2 initials.");
    if (typeof a.color !== "string" || !/^#[0-9a-f]{6}$/i.test(a.color)) throw fail("avatar.color", "Choose a color.");
    row.avatar = { kind: a.kind, value: a.kind === "initials" ? value.toUpperCase() : value, color: a.color };
  }
  if (body.departmentId !== undefined) {
    const id = body.departmentId === null || body.departmentId === "" ? null : String(body.departmentId);
    if (id && !db.departments.some((d) => d.id === id && d.organizationId === organizationId)) throw fail("departmentId", "Department not found.", "DEPARTMENT_NOT_FOUND");
    if (id !== row.departmentId) row.departmentId = sectorFor(ctx, id);
  }
  if (body.voiceProfileId !== undefined) {
    const id = body.voiceProfileId === null || body.voiceProfileId === "" ? null : String(body.voiceProfileId);
    if (id && !voiceTables.profiles(db).some((p) => p.id === id && p.organizationId === organizationId)) throw fail("voiceProfileId", "Voice profile not found.", "PROFILE_NOT_FOUND");
    row.voiceProfileId = id;
  }
  if (body.personality !== undefined) {
    if (!isObj(body.personality)) throw fail("personality", "Invalid personality.");
    const p = body.personality;
    const next = { ...row.personality };
    if (p.preset !== undefined) {
      if (!PERSONALITIES.some((x) => x.value === p.preset)) throw fail("personality.preset", "Unknown personality.");
      next.preset = p.preset as AgentPersonality;
    }
    if (p.instructions !== undefined) next.instructions = textField(p.instructions, "personality.instructions", { max: 4000, label: "Instructions" });
    if (p.greeting !== undefined) next.greeting = textField(p.greeting, "personality.greeting", { max: 500, label: "Greeting" });
    if (p.traits !== undefined) next.traits = strList(p.traits, "personality.traits", 12, 30);
    if (next.preset === "custom" && !next.instructions) throw fail("personality.instructions", "Custom personalities need instructions.");
    row.personality = next;
  }
  if (body.languages !== undefined) {
    if (!isObj(body.languages)) throw fail("languages", "Invalid languages.");
    const l = body.languages;
    const next = { ...row.languages };
    if (l.primary !== undefined) {
      if (typeof l.primary !== "string" || !LANGS.includes(l.primary)) throw fail("languages.primary", "Choose a supported primary language.");
      next.primary = l.primary;
    }
    if (l.secondary !== undefined) {
      const sec = strList(l.secondary, "languages.secondary", 10, 10);
      const bad = sec.filter((x) => !LANGS.includes(x));
      if (bad.length) throw fail("languages.secondary", `Unsupported language: ${bad.join(", ")}.`);
      next.secondary = sec;
    }
    next.secondary = next.secondary.filter((x) => x !== next.primary);
    next.autoDetect = bool(l.autoDetect, "languages.autoDetect", next.autoDetect);
    next.translation = bool(l.translation, "languages.translation", next.translation);
    row.languages = next;
  }
  if (body.knowledge !== undefined) {
    if (!isObj(body.knowledge)) throw fail("knowledge", "Invalid knowledge settings.");
    const k = body.knowledge;
    const next = { ...row.knowledge };
    if (k.sourceIds !== undefined) next.sourceIds = assertKnowledgeIds(db, organizationId, k.sourceIds, "knowledge.sourceIds");
    next.faqs = bool(k.faqs, "knowledge.faqs", next.faqs);
    next.documents = bool(k.documents, "knowledge.documents", next.documents);
    next.policies = bool(k.policies, "knowledge.policies", next.policies);
    if (k.websiteUrl !== undefined) {
      const url = k.websiteUrl === null ? "" : textField(k.websiteUrl, "knowledge.websiteUrl", { max: 300, label: "Website URL" });
      if (url && !isHttpUrl(url)) throw fail("knowledge.websiteUrl", "Enter a valid http(s) URL.");
      next.websiteUrl = url || null;
    }
    row.knowledge = next;
  }
  if (body.memory !== undefined) {
    if (!isObj(body.memory)) throw fail("memory", "Invalid memory settings.");
    const m = body.memory;
    const next = { ...row.memory };
    next.conversation = bool(m.conversation, "memory.conversation", next.conversation);
    next.customer = bool(m.customer, "memory.customer", next.customer);
    next.organization = bool(m.organization, "memory.organization", next.organization);
    if (m.retentionDays !== undefined) {
      const n = Number(m.retentionDays);
      if (!Number.isInteger(n) || n < 1 || n > 3650) throw fail("memory.retentionDays", "Retention must be between 1 and 3,650 days.");
      next.retentionDays = n;
    }
    row.memory = next;
  }
  if (body.workflow !== undefined) {
    if (!isObj(body.workflow)) throw fail("workflow", "Invalid workflow settings.");
    const w = body.workflow;
    const next = { ...row.workflow, escalation: { ...row.workflow.escalation } };
    if (w.workflowId !== undefined) {
      const id = w.workflowId === null || w.workflowId === "" ? null : String(w.workflowId);
      if (id && !voiceTables.workflows(db).some((x) => x.id === id && x.organizationId === organizationId)) throw fail("workflow.workflowId", "Workflow not found.", "WORKFLOW_NOT_FOUND");
      next.workflowId = id;
    }
    next.businessHoursOnly = bool(w.businessHoursOnly, "workflow.businessHoursOnly", next.businessHoursOnly);
    if (w.afterHours !== undefined) {
      if (!["voicemail", "message", "transfer", "ai"].includes(String(w.afterHours))) throw fail("workflow.afterHours", "Invalid after-hours behavior.");
      next.afterHours = w.afterHours as VoiceAgent["workflow"]["afterHours"];
    }
    if (w.escalation !== undefined) {
      if (!isObj(w.escalation)) throw fail("workflow.escalation", "Invalid escalation settings.");
      const e = w.escalation;
      next.escalation.enabled = bool(e.enabled, "workflow.escalation.enabled", next.escalation.enabled);
      next.escalation.negativeSentiment = bool(e.negativeSentiment, "workflow.escalation.negativeSentiment", next.escalation.negativeSentiment);
      if (e.keywords !== undefined) next.escalation.keywords = strList(e.keywords, "workflow.escalation.keywords", 30, 40);
      if (e.target !== undefined) next.escalation.target = textField(e.target, "workflow.escalation.target", { max: 80, label: "Escalation target" });
      if (next.escalation.enabled && !next.escalation.target) throw fail("workflow.escalation.target", "Choose where escalations go.");
    }
    if (w.transferRules !== undefined) {
      if (!Array.isArray(w.transferRules) || w.transferRules.length > 20) throw fail("workflow.transferRules", "Invalid transfer rules.");
      next.transferRules = w.transferRules.map((r: unknown, i): TransferRule => {
        if (!isObj(r)) throw fail(`workflow.transferRules.${i}`, "Invalid transfer rule.");
        const when = textField(r.when, `workflow.transferRules.${i}.when`, { required: true, max: 80, label: `Rule ${i + 1}: condition` });
        const target = textField(r.target, `workflow.transferRules.${i}.target`, { required: true, max: 80, label: `Rule ${i + 1}: target` });
        const targetType = r.targetType as TransferRule["targetType"];
        if (!["department", "team", "phone", "agent"].includes(targetType)) throw fail(`workflow.transferRules.${i}.targetType`, `Rule ${i + 1}: choose a target type.`);
        if (targetType === "phone" && !PHONE_PATTERN.test(target)) throw fail(`workflow.transferRules.${i}.target`, `Rule ${i + 1}: enter a phone number like +1 415 555 0100.`);
        if (targetType === "agent" && !voiceTables.agents(db).some((a) => a.organizationId === organizationId && a.id === target)) throw fail(`workflow.transferRules.${i}.target`, `Rule ${i + 1}: agent not found.`);
        return { id: typeof r.id === "string" && r.id ? r.id : uid("tr", 8), when, target, targetType, warm: r.warm === true };
      });
    }
    if (w.actions !== undefined) {
      const actions = strList(w.actions, "workflow.actions", 20);
      const bad = actions.filter((a) => !AGENT_ACTION_VALUES.includes(a));
      if (bad.length) throw fail("workflow.actions", `Unknown action: ${bad.join(", ")}.`);
      next.actions = actions;
    }
    row.workflow = next;
  }
  if (body.deployment !== undefined) {
    if (!isObj(body.deployment)) throw fail("deployment", "Invalid deployment settings.");
    const d = body.deployment;
    const next = { ...row.deployment };
    if (d.channels !== undefined) {
      const ch = strList(d.channels, "deployment.channels", 10);
      const bad = ch.filter((c) => !CHANNELS.includes(c as DeploymentChannel));
      if (bad.length) throw fail("deployment.channels", `Unknown channel: ${bad.join(", ")}.`);
      next.channels = ch as DeploymentChannel[];
    }
    if (d.phoneNumber !== undefined) next.phoneNumber = d.phoneNumber === null ? null : textField(d.phoneNumber, "deployment.phoneNumber", { max: 24, label: "Phone number" }) || null;
    if (d.websiteDomain !== undefined) next.websiteDomain = d.websiteDomain === null ? null : textField(d.websiteDomain, "deployment.websiteDomain", { max: 120, label: "Website domain" }).replace(/^https?:\/\//i, "").replace(/\/.*$/, "") || null;
    if (next.channels.includes("phone") && next.phoneNumber) {
      if (!PHONE_PATTERN.test(next.phoneNumber)) throw fail("deployment.phoneNumber", "Enter a phone number in international format, e.g. +1 415 555 0100.");
      const digits = next.phoneNumber.replace(/\D/g, "");
      const taken = ofOrg(voiceTables.agents(db), organizationId).find((a) => a.id !== row.id && a.deployment.phoneNumber?.replace(/\D/g, "") === digits);
      if (taken) throw conflict(`${next.phoneNumber} is already used by ${taken.name}.`, "PHONE_IN_USE");
    }
    if (!next.channels.includes("phone")) next.phoneNumber = null;
    if (next.channels.includes("website") && next.websiteDomain && !DOMAIN.test(next.websiteDomain)) throw fail("deployment.websiteDomain", "Enter a domain like example.com.");
    if (!next.channels.includes("website")) next.websiteDomain = null;
    row.deployment = next;
  }
  if (body.wizardStep !== undefined) {
    const n = Number(body.wizardStep);
    if (!Number.isInteger(n) || n < 1 || n > 10) throw fail("wizardStep", "Invalid step.");
    row.wizardStep = Math.max(row.wizardStep, n);
  }
}

/** Mirrors the agent's knowledge and workflow on the sources / workflows (after a successful write). */
function syncLinks(db: MockDb, row: VoiceAgentRow) {
  syncAgentKnowledge(db, row.organizationId, row.id, row.knowledge.sourceIds);
  syncAgentWorkflow(db, row.organizationId, row.id, row.workflow.workflowId);
}

/* --------------------------------------------------------------- readiness */

export function readinessOf(db: MockDb, row: VoiceAgentRow): AgentReadiness {
  const profile = row.voiceProfileId ? voiceTables.profiles(db).find((p) => p.id === row.voiceProfileId && p.organizationId === row.organizationId) : undefined;
  const ch = row.deployment.channels;
  const step = (key: string) => BUILDER_STEPS.find((s) => s.key === key)!.step;
  const items: AgentReadinessItem[] = [
    { key: "name", label: "Name", ok: row.name.trim().length >= 2, required: true, step: step("basics"), hint: "Give the agent a name." },
    { key: "voiceProfile", label: "Voice profile", ok: !!profile, required: true, step: step("voice"), hint: "Choose how the agent sounds." },
    { key: "greeting", label: "Greeting", ok: !!row.personality.greeting.trim(), required: false, step: step("personality"), hint: "Callers hear the greeting first." },
    { key: "instructions", label: "Custom instructions", ok: row.personality.preset !== "custom" || !!row.personality.instructions.trim(), required: true, step: step("personality"), hint: "Custom personalities need instructions." },
    { key: "primaryLanguage", label: "Primary language", ok: LANGS.includes(row.languages.primary), required: true, step: step("language"), hint: "Choose the main language." },
    { key: "knowledge", label: "Knowledge source", ok: row.knowledge.sourceIds.length > 0, required: false, step: step("knowledge"), hint: "Grounded answers need at least one source." },
    { key: "workflow", label: "Workflow", ok: !!row.workflow.workflowId, required: false, step: step("workflow"), hint: "A workflow lets the agent take actions." },
    { key: "channel", label: "Deployment channel", ok: ch.length > 0, required: true, step: step("deployment"), hint: "Choose at least one channel." },
    { key: "phoneNumber", label: "Phone number", ok: !ch.includes("phone") || (!!row.deployment.phoneNumber && PHONE_PATTERN.test(row.deployment.phoneNumber)), required: ch.includes("phone"), step: step("deployment"), hint: "The phone channel needs a number." },
    { key: "websiteDomain", label: "Website domain", ok: !ch.includes("website") || !!row.deployment.websiteDomain, required: false, step: step("deployment"), hint: "Where the website widget runs." },
    { key: "test", label: "Passed test", ok: row.tests.some((t) => t.status === "passed"), required: false, step: step("testing"), hint: "Run at least one simulation before going live." },
  ];
  const missing = items.filter((i) => i.required && !i.ok).map((i) => i.label);
  const warnings = items.filter((i) => !i.required && !i.ok).map((i) => i.label);
  return { ready: missing.length === 0, missing, warnings, items };
}

/* ------------------------------------------------------------------- tests */

const ms = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)} s` : `${Math.round(n)} ms`);

/** Template-specific dialogue: [customer, agent] exchanges after the greeting. `{kb}` = a knowledge source. */
const SCRIPTS: Record<AgentTemplate, [string, string][]> = {
  receptionist: [
    ["Hi, I'd like to speak with someone about my invoice.", "I can help with that. May I have your name and the company you're calling from?"],
    ["It's Rahul Mehta from Brightline Logistics.", "Thanks, Rahul. Billing questions go to our finance desk — they're available until 6 pm today."],
    ["Can you put me through now?", "Connecting you now with a warm transfer; I've shared your details so you won't need to repeat them."],
  ],
  sales: [
    ["Hi, we're looking at voice agents for our support team.", "Great timing. How many support calls does your team handle in a typical week?"],
    ["Around two thousand, mostly order questions.", "That's a strong fit — teams like yours automate about 60% of those calls. According to {kb}, the Business plan covers that volume."],
    ["What would it cost?", "For 2,000 calls a week you'd be on Business. I can walk you through exact pricing on a 30-minute demo."],
    ["Sure, Thursday works.", "Done — you're booked for Thursday at 11 am. I've emailed the invite and updated your record in the CRM."],
  ],
  support: [
    ["My calls keep dropping after about thirty seconds.", "Sorry about that. Let's fix it together. Are the drops happening on every call or only outbound ones?"],
    ["Every call, since yesterday.", "Thanks. {kb} shows this is usually a firewall blocking media traffic. Could you check that UDP ports 10000 to 20000 are open?"],
    ["Our IT team just opened them.", "Perfect. Please place a test call now — I'll stay on the line."],
    ["It works now!", "Great news. I've logged this in a ticket for your records and emailed you the summary."],
  ],
  recruiter: [
    ["Yes, I have a few minutes.", "Wonderful. Could you tell me briefly about your current role and experience?"],
    ["I'm a backend engineer with five years of experience in Node and Postgres.", "That matches the role well. Are you open to a hybrid setup, three days a week in the office?"],
    ["Yes, that's fine.", "Great. I've scheduled your first-round interview for Thursday at 3 pm and emailed the details."],
  ],
  interviewer: [
    ["Yes, I'm ready.", "Let's start. Can you describe a project where you improved system performance?"],
    ["I cut API latency by 40% by adding caching and query indexes.", "Impressive. How did you measure the improvement and make sure nothing regressed?"],
    ["We used p95 dashboards and load tests before each release.", "Thank you — that's a thorough approach. That's the end of the technical questions."],
  ],
  appointments: [
    ["I'd like to book a consultation.", "Of course. Which day works best for you, and do you prefer a morning or afternoon slot?"],
    ["Tomorrow morning, if possible.", "Tomorrow I have 10:00 and 11:30 am at the Indiranagar clinic. According to {kb}, consultations take 30 minutes."],
    ["11:30 please.", "You're booked for tomorrow at 11:30 am at Indiranagar. I've sent the confirmation to your WhatsApp."],
  ],
  collections: [
    ["Yes, what's this about?", "I'm calling about invoice 1042 for $240, which was due last week. Would you be able to settle it this week?"],
    ["I can pay on Friday.", "Thank you. I've noted a promise to pay on Friday. Shall I send a secure payment link to your WhatsApp?"],
    ["Yes, please.", "Done. The link is valid for seven days. Per {kb}, you can also request a payment plan at any time."],
  ],
  reminders: [
    ["Oh right, what time was it again?", "Your appointment is tomorrow at 10 am at the Koramangala clinic. Can you still make it?"],
    ["Yes, I'll be there.", "Perfect, I've confirmed your attendance. You'll get one more reminder two hours before."],
  ],
  healthcare: [
    ["I've had a sore throat and mild fever for two days.", "I'm sorry you're unwell. I can't give a diagnosis, but I can book you with a doctor. Any difficulty breathing?"],
    ["No, just tired.", "Thanks. Per {kb}, a general consultation is 30 minutes. The earliest slot is today at 4:30 pm."],
    ["That works.", "You're booked for 4:30 pm today. If symptoms get worse, please call emergency services right away."],
  ],
  banking: [
    ["I think my card was charged twice.", "I can help. For your security, can you confirm the last four digits of the card?"],
    ["It's 4821.", "Thank you. I see two charges of $56 at the same merchant. I've raised a dispute for the duplicate charge."],
    ["How long will it take?", "According to {kb}, disputes are resolved within 7 business days. I've sent the reference number by SMS."],
  ],
  custom: [
    ["Hi, I have a quick question about your services.", "Of course — what would you like to know?"],
    ["What are your opening hours?", "Based on {kb}, we're open Monday to Saturday from 9 am to 7 pm."],
    ["Great, thanks.", "You're welcome. Is there anything else I can help you with?"],
  ],
};

const STYLE: Record<AgentPersonality, string[]> = {
  professional: ["Sure.", "Understood.", ""],
  friendly: ["Absolutely!", "Of course!", "Happy to help!"],
  sales: ["Great question —", "Love that —", ""],
  formal: ["Certainly.", "Thank you.", ""],
  technical: ["Got it.", "Let's check that step by step.", ""],
  custom: ["", "", ""],
};

function runTest(ctx: OrgContext, row: VoiceAgentRow, kind: AgentTestResult["kind"], concurrency: number): AgentTestResult {
  const { db } = ctx;
  const rand = prng(hashString(`${row.id}|${kind}|${concurrency}|${row.tests.length}|${row.updatedAt}`));
  const ranAt = nowIso();
  const profile = row.voiceProfileId ? voiceTables.profiles(db).find((p) => p.id === row.voiceProfileId && p.organizationId === row.organizationId) : undefined;
  const voice = profile ? voiceTables.voices(db).find((v) => v.id === profile.voiceId && v.organizationId === row.organizationId) : undefined;
  const provider = voice ? voiceTables.providers(db).find((p) => p.id === voice.providerId) : undefined;
  const live = !!provider && isLive(provider);
  const sources = ofOrg(voiceTables.knowledge(db), row.organizationId).filter((k) => row.knowledge.sourceIds.includes(k.id));
  const usable = sources.filter((k) => k.status !== "ERROR");

  if (kind === "voice") {
    const notes: string[] = [];
    if (!profile) return { kind, status: "failed", score: 0, ranAt, metrics: [{ label: "Voice profile", value: "Missing" }], notes: ["Choose a voice profile in step 2, then run the test again."] };
    if (!voice) return { kind, status: "failed", score: 10, ranAt, metrics: [{ label: "Voice profile", value: profile.name }, { label: "Voice", value: "Not found" }], notes: ["The profile's voice no longer exists in the library."] };
    const latency = (live ? 170 : 205) + rand.int(0, 90);
    const langMatch = profile.language.split("-")[0] === row.languages.primary.split("-")[0];
    if (!provider?.enabled) notes.push(`${provider?.name ?? "The provider"} is disabled: speech falls back to the fallback voice.`);
    if (!live) notes.push(`${provider?.name ?? "Provider"} is in demo mode: audio is simulated in the browser.`);
    if (!langMatch) notes.push(`The profile speaks ${profile.language} but the agent's primary language is ${row.languages.primary}.`);
    if (!row.personality.greeting.trim()) notes.push("No greeting set: callers will hear a default greeting.");
    if (!notes.length) notes.push("Voice profile and provider are reachable.");
    const status: AgentTestResult["status"] = !provider?.enabled ? "failed" : !langMatch ? "warning" : "passed";
    recordVoiceUsage(db, { organizationId: row.organizationId, providerKey: voice.providerKey, kind: "test", characters: row.personality.greeting.length, audioSec: 0, latencyMs: latency, success: status !== "failed", errorCode: null, mode: live ? "provider" : "simulated", agentId: row.id, cost: 0 });
    return {
      kind,
      status,
      score: Math.max(0, Math.min(100, Math.round(100 - latency / 25 - (langMatch ? 0 : 20) - (status === "failed" ? 50 : 0)))),
      ranAt,
      metrics: [
        { label: "First-byte latency", value: ms(latency) },
        { label: "Voice", value: voice.name },
        { label: "Provider", value: `${provider?.name ?? voice.providerKey}${live ? "" : " (demo)"}` },
        { label: "Language match", value: langMatch ? "Yes" : "No" },
        { label: "Greeting", value: `${row.personality.greeting.length} chars` },
      ],
      notes,
    };
  }

  if (kind === "conversation") {
    const script = SCRIPTS[row.template] ?? SCRIPTS.custom;
    const kb = usable[0]?.name ?? "our records";
    const style = STYLE[row.personality.preset];
    const greeting = row.personality.greeting.trim() || fill(TEMPLATE_DEFAULTS[row.template].greeting, row.name, ctx.org.name);
    const transcript: NonNullable<AgentTestResult["transcript"]> = [{ speaker: "agent", text: greeting, latencyMs: rand.int(220, 380) }];
    script.forEach(([customer, agent], i) => {
      transcript.push({ speaker: "customer", text: customer });
      const prefix = style[i % style.length];
      transcript.push({ speaker: "agent", text: `${prefix ? `${prefix} ` : ""}${agent.replace("{kb}", kb)}`, latencyMs: rand.int(480, 900) + (usable.length ? 0 : 120) });
    });
    transcript.push({ speaker: "customer", text: "That's all, thank you." });
    transcript.push({ speaker: "agent", text: `Thanks for calling${ctx.org.name ? ` ${ctx.org.name}` : ""}. Have a great day!`, latencyMs: rand.int(300, 520) });
    const latencies = transcript.filter((t) => t.latencyMs).map((t) => t.latencyMs!);
    const avg = Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
    const intent = detectIntent(script.map(([c]) => c).join(" "));
    const notes: string[] = [];
    if (usable.length) notes.push(`Grounded on ${usable.slice(0, 3).map((k) => k.name).join(", ")}${usable.length > 3 ? ` and ${usable.length - 3} more` : ""}.`);
    else notes.push("No knowledge sources connected: answers are generic. Add sources in step 5.");
    if (sources.length > usable.length) notes.push(`${sources.length - usable.length} knowledge source(s) are failing to sync and were skipped.`);
    if (!profile) notes.push("No voice profile: the transcript was simulated without speech.");
    if (row.personality.preset === "custom" && !row.personality.instructions) notes.push("Custom personality without instructions.");
    const status: AgentTestResult["status"] = !profile ? "failed" : !usable.length || avg > 900 ? "warning" : "passed";
    return {
      kind,
      status,
      score: Math.max(0, Math.min(100, Math.round(100 - avg / 40 + (usable.length ? 8 : -10) - (profile ? 0 : 40)))),
      ranAt,
      metrics: [
        { label: "Turns", value: String(transcript.length) },
        { label: "Avg response", value: ms(avg) },
        { label: "Intent", value: intent.label },
        { label: "Knowledge hits", value: String(usable.length ? Math.min(script.length, usable.length + 1) : 0) },
        { label: "Resolution", value: row.workflow.actions.length ? "Resolved" : "Answered" },
      ],
      transcript,
      notes,
    };
  }

  // stress
  if (!profile) return { kind, status: "failed", score: 0, ranAt, metrics: [{ label: "Concurrency", value: `${concurrency} calls` }], notes: ["Choose a voice profile before running a stress test."] };
  const factor = concurrency >= 100 ? 1.55 : concurrency >= 50 ? 1.18 : 1;
  const p50 = Math.round((380 + (live ? 0 : 40) + (usable.length ? 30 : 0)) * factor + rand.int(0, 60));
  const p95 = Math.round(p50 * (concurrency >= 100 ? 2.5 : concurrency >= 50 ? 1.9 : 1.6) + rand.int(0, 80));
  const errorRate = concurrency >= 100 ? 1.4 + rand.next() * 1.8 : concurrency >= 50 ? 0.2 + rand.next() * 0.5 : rand.next() * 0.15;
  const throughput = Math.round(((concurrency * 60) / 24) * (1 - errorRate / 100));
  const status: AgentTestResult["status"] = errorRate < 1 && p95 < 1500 ? "passed" : errorRate < 5 ? "warning" : "failed";
  return {
    kind,
    status,
    score: Math.max(0, Math.min(100, Math.round(100 - p95 / 50 - errorRate * 6))),
    ranAt,
    metrics: [
      { label: "Concurrency", value: `${concurrency} calls` },
      { label: "p50 latency", value: ms(p50) },
      { label: "p95 latency", value: ms(p95) },
      { label: "Error rate", value: `${errorRate.toFixed(1)}%` },
      { label: "Throughput", value: `${throughput} calls/min` },
    ],
    notes:
      status === "passed"
        ? [`Healthy at ${concurrency} concurrent calls.`]
        : [`Latency degrades at ${concurrency} concurrent calls (p95 ${ms(p95)}).`, "Consider streaming output and a lower-latency model for peak hours."],
  };
}

/** Demo mode has no language model: the agent answers with the best passage of its own knowledge. */
function answerFrom(ctx: OrgContext, row: VoiceAgentRow, message: string): { text: string; sources: AgentReply["sources"]; handoff: boolean } {
  if (/^\W*(hi|hello|hey|good (morning|afternoon|evening))\b\W*$/i.test(message)) return { text: row.personality.greeting || `Hello, this is ${row.name}. How can I help you?`, sources: [], handoff: false };
  const attached = ofOrg(voiceTables.knowledge(ctx.db), ctx.organizationId).filter((k) => row.knowledge.sourceIds.includes(k.id) && k.enabled !== false && k.status !== "ERROR");
  const best = attached
    .flatMap((k) => retrieveDemoKnowledge(ctx, true, { query: message, consumer: "voice-agent", topK: 3, ...(k.baseId ? { baseId: k.baseId } : { tag: `voice-source:${k.id}` }) }).hits)
    .sort((a, b) => b.score - a.score)[0];
  if (!best || best.score < 0.25) return { text: "I don't have that information yet. Let me connect you with a colleague who can help.", sources: [], handoff: true };
  let text = best.text;
  try {
    text = (JSON.parse(best.text) as { answer: string }).answer; // FAQs are stored as question and answer
  } catch {
    if (text.startsWith(`${best.title}\n`)) text = text.slice(best.title.length).trim();
  }
  return { text: text.slice(0, 600), sources: [{ documentId: best.documentId, title: best.title }], handoff: false };
}

/** Newest first, at most 3 per kind. */
function keepRecent(tests: AgentTestResult[]): AgentTestResult[] {
  const count: Record<string, number> = {};
  return tests.filter((t) => (count[t.kind] = (count[t.kind] ?? 0) + 1) <= 3);
}

/* ------------------------------------------------------------------- seed */

function seed(db: MockDb) {
  const rows = voiceTables.agents(db);
  for (const a of data.agents) {
    const { publishedDaysAgo, createdDaysAgo, updatedDaysAgo, tests, ...rest } = a;
    rows.push({
      ...(structuredClone(rest) as unknown as Omit<VoiceAgentRow, "organizationId" | "publishedAt" | "createdAt" | "updatedAt" | "tests">),
      organizationId: DEMO_ORG_ID,
      tests: tests.map(({ ranDaysAgo, ...t }) => ({ ...(t as Omit<AgentTestResult, "ranAt">), ranAt: daysAgo(ranDaysAgo, 2) })),
      publishedAt: publishedDaysAgo === null ? null : daysAgo(publishedDaysAgo),
      createdAt: daysAgo(createdDaysAgo),
      updatedAt: daysAgo(updatedDaysAgo, 1),
    });
  }
  // Both sides of the agent ⇄ knowledge / workflow links follow the agents.
  for (const a of rows.filter((x) => x.organizationId === DEMO_ORG_ID)) syncLinks(db, a);
}

/* ----------------------------------------------------------------- routes */

const auditRow = (a: VoiceAgentRow) => ({
  id: a.id,
  name: a.name,
  status: a.status,
  template: a.template,
  role: a.role,
  departmentId: a.departmentId,
  voiceProfileId: a.voiceProfileId,
  personality: a.personality.preset,
  primaryLanguage: a.languages.primary,
  knowledge: a.knowledge.sourceIds,
  workflowId: a.workflow.workflowId,
  channels: a.deployment.channels,
  phoneNumber: a.deployment.phoneNumber,
  version: a.version,
});

function routes(r: Router) {
  r.org.get(
    "/voice/agents",
    (ctx) => {
      const search = qs.str(ctx.query, "search");
      const statuses = qs.list(ctx.query, "status");
      const template = qs.str(ctx.query, "template");
      const departmentId = qs.str(ctx.query, "departmentId");
      const rows = ofOrg(voiceTables.agents(ctx.db), ctx.organizationId)
        .filter((a) => canView(ctx, a))
        .filter((a) => !statuses.length || statuses.includes(a.status))
        .filter((a) => !template || a.template === template)
        .filter((a) => !departmentId || a.departmentId === departmentId)
        .filter((a) => matchesSearch(search, a.name, a.role, a.description, a.businessCategory))
        .map((a) => viewFor(ctx, a));
      return paginate(rows, ctx.query, {
        sorters: { name: (a) => a.name.toLowerCase(), updatedAt: (a) => a.updatedAt, status: (a) => STATUS_ORDER[a.status], createdAt: (a) => a.createdAt },
        defaultSort: "name",
      });
    },
    { permission: "voice:read" },
  );

  r.org.get("/voice/agents/:id", (ctx) => viewFor(ctx, requireAgent(ctx, ctx.params.id!)), { permission: "voice:read" });

  r.org.get("/voice/agents/:id/readiness", (ctx): AgentReadiness => readinessOf(ctx.db, requireAgent(ctx, ctx.params.id!)), { permission: "voice:read" });

  r.org.post(
    "/voice/agents",
    (ctx) => {
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const name = textField(body.name, "name", { required: true, min: 2, max: 60, label: "Name" });
      const template = (body.template ?? "custom") as AgentTemplate;
      if (!AGENT_TEMPLATES.some((t) => t.value === template)) throw fail("template", "Unknown template.");
      const row = newAgentRow(ctx, name, template);
      row.departmentId = sectorFor(ctx, body.departmentId);
      voiceTables.agents(ctx.db).unshift(row);
      try {
        const { name: _n, template: _t, ...rest } = body;
        void _n;
        void _t;
        applyInput(ctx, row, rest);
      } catch (e) {
        // Creation is atomic: drop the row on validation errors.
        const all = voiceTables.agents(ctx.db);
        all.splice(all.indexOf(row), 1);
        throw e;
      }
      syncLinks(ctx.db, row);
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "VoiceAgent", entityId: row.id, newValue: auditRow(row) });
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.agent.created", description: `created voice agent "${row.name}"`, target: { type: "voice_agent", id: row.id } });
      return viewFor(ctx, row);
    },
    { permission: "voice:create" },
  );

  r.org.patch(
    "/voice/agents/:id",
    (ctx) => {
      const row = managedAgent(ctx, ctx.params.id!);
      const before = auditRow(row);
      // Validate on a copy so a failing field leaves the agent untouched.
      const draft = structuredClone(row);
      applyInput(ctx, draft, (ctx.body ?? {}) as Record<string, unknown>);
      Object.assign(row, draft, { updatedAt: nowIso() });
      syncLinks(ctx.db, row);
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "VoiceAgent", entityId: row.id, oldValue: before, newValue: auditRow(row) });
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.agent.updated", description: `updated voice agent "${row.name}"`, target: { type: "voice_agent", id: row.id } });
      return viewFor(ctx, row);
    },
    { permission: "voice:create" },
  );

  r.org.post(
    "/voice/agents/:id/test",
    (ctx): AgentTestResult => {
      const row = managedAgent(ctx, ctx.params.id!);
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const kind = body.kind as AgentTestResult["kind"];
      if (!["voice", "conversation", "stress"].includes(kind)) throw fail("kind", "Choose a test: voice, conversation or stress.");
      const concurrency = body.concurrency === undefined ? 10 : Number(body.concurrency);
      if (kind === "stress" && !(STRESS_LEVELS as readonly number[]).includes(concurrency)) throw fail("concurrency", "Concurrency must be 10, 50 or 100.");
      const result = runTest(ctx, row, kind, concurrency);
      row.tests = keepRecent([result, ...row.tests]);
      if (row.status === "DRAFT") row.status = "TESTING";
      row.wizardStep = Math.max(row.wizardStep, 9);
      row.updatedAt = nowIso();
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.agent.tested", description: `ran a ${kind} test on voice agent "${row.name}"`, target: { type: "voice_agent", id: row.id }, metadata: { status: result.status, score: result.score } });
      return result;
    },
    { permission: "voice:create" },
  );

  r.org.post(
    "/voice/agents/:id/respond",
    async (ctx): Promise<AgentReply> => {
      const row = managedAgent(ctx, ctx.params.id!);
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const message = textField(body.message, "message", { required: true, max: 2000, label: "Message" });
      if (row.enabled === false) throw forbidden("This agent was disabled by the organization owner.", "AGENT_DISABLED");
      const { text: reply, sources, handoff } = answerFrom(ctx, row, message);
      const base = { agentId: row.id, message, reply, language: row.languages.primary, handoff, sources };
      if (body.speak === false) return { ...base, audio: null };
      if (!row.voiceProfileId) return { ...base, audio: null, audioError: { status: 400, code: "VOICE_REQUIRED", message: "Choose a voice for the agent to hear it speak." } };
      const s = await synthesize(ctx, { profileId: row.voiceProfileId, text: reply, agentId: row.id });
      return { ...base, audio: { mode: s.mode, audioUrl: s.audioUrl, contentType: s.contentType, latencyMs: s.latencyMs, providerKey: s.providerKey, note: s.note } };
    },
    { permission: "voice:create" },
  );

  r.org.post(
    "/voice/agents/:id/publish",
    (ctx) => {
      const row = managedAgent(ctx, ctx.params.id!);
      if (row.enabled === false) throw forbidden("This agent was disabled by the organization owner.", "AGENT_DISABLED");
      const readiness = readinessOf(ctx.db, row);
      if (!readiness.ready) throw badRequest(`${row.name} isn't ready to publish: ${readiness.missing.join(", ")} missing.`, "AGENT_NOT_READY", { missing: readiness.missing });
      const before = auditRow(row);
      const now = nowIso();
      row.status = "PUBLISHED";
      row.version += 1;
      row.publishedAt = now;
      row.wizardStep = 10;
      row.updatedAt = now;
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "VoiceAgent", entityId: row.id, oldValue: before, newValue: auditRow(row) });
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.agent.published", description: `published voice agent "${row.name}" (v${row.version})`, target: { type: "voice_agent", id: row.id }, metadata: { warnings: readiness.warnings } });
      return viewFor(ctx, row);
    },
    { permission: "voice:publish" },
  );

  r.org.post(
    "/voice/agents/:id/pause",
    (ctx) => {
      const row = managedAgent(ctx, ctx.params.id!);
      if (row.status !== "PUBLISHED") throw conflict(`${row.name} is not live.`, "AGENT_NOT_PUBLISHED");
      const before = auditRow(row);
      row.status = "PAUSED";
      row.updatedAt = nowIso();
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "VoiceAgent", entityId: row.id, oldValue: before, newValue: auditRow(row) });
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.agent.paused", description: `paused voice agent "${row.name}"`, target: { type: "voice_agent", id: row.id } });
      return viewFor(ctx, row);
    },
    { permission: "voice:publish" },
  );

  r.org.post(
    "/voice/agents/:id/duplicate",
    (ctx) => {
      const src = requireAgent(ctx, ctx.params.id!);
      const now = nowIso();
      const row: VoiceAgentRow = {
        ...structuredClone(src),
        id: uid("vag"),
        departmentId: canManage(ctx, src) ? src.departmentId : sectorFor(ctx, null),
        enabled: true,
        name: `${src.name} (copy)`.slice(0, 60),
        status: "DRAFT",
        tests: [],
        version: 1,
        publishedAt: null,
        deployment: { ...src.deployment, phoneNumber: null },
        createdById: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      };
      const all = voiceTables.agents(ctx.db);
      all.splice(all.indexOf(src) + 1, 0, row);
      syncLinks(ctx.db, row);
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "VoiceAgent", entityId: row.id, newValue: auditRow(row) });
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.agent.duplicated", description: `duplicated voice agent "${src.name}"`, target: { type: "voice_agent", id: row.id } });
      return viewFor(ctx, row);
    },
    { permission: "voice:create" },
  );

  r.org.delete(
    "/voice/agents/:id",
    (ctx) => {
      const row = managedAgent(ctx, ctx.params.id!);
      syncAgentKnowledge(ctx.db, ctx.organizationId, row.id, []);
      syncAgentWorkflow(ctx.db, ctx.organizationId, row.id, null);
      const all = voiceTables.agents(ctx.db);
      all.splice(all.indexOf(row), 1);
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "VoiceAgent", entityId: row.id, oldValue: auditRow(row) });
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.agent.deleted", description: `deleted voice agent "${row.name}"`, target: { type: "voice_agent", id: row.id } });
      return { success: true };
    },
    { permission: "voice:delete" },
  );
}

const mockModule: MockModule = { name: "voice-agents", seed, routes };

export { mockModule as module };
