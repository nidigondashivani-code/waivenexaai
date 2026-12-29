/** Builder form state: the editable part of a VoiceAgent, saved one step (slice) at a time. */
import { AGENT_TEMPLATES } from "@/features/voice-platform/shared/models/constants";
import type { AgentTemplate, VoiceAgent, VoiceAgentInput } from "@/features/voice-platform/shared/models/types";
import { AVATAR_COLORS, PHONE_PATTERN } from "@/features/voice-platform/agents/models/constants";

export type AgentForm = Pick<
  VoiceAgent,
  "name" | "description" | "avatar" | "departmentId" | "role" | "template" | "businessCategory" | "voiceProfileId" | "personality" | "languages" | "knowledge" | "memory" | "workflow" | "deployment"
>;

export type FormErrors = Record<string, string>;

/** Fields each step edits (and saves). Steps 9 and 10 run actions instead. */
export const STEP_FIELDS: Record<number, (keyof AgentForm)[]> = {
  1: ["name", "description", "avatar", "departmentId", "role", "template", "businessCategory"],
  2: ["voiceProfileId"],
  3: ["personality"],
  4: ["languages"],
  5: ["knowledge"],
  6: ["memory"],
  7: ["workflow"],
  8: ["deployment"],
  9: [],
  10: [],
};

export function fromAgent(a: VoiceAgent): AgentForm {
  return structuredClone({
    name: a.name,
    description: a.description,
    avatar: a.avatar,
    departmentId: a.departmentId,
    role: a.role,
    template: a.template,
    businessCategory: a.businessCategory,
    voiceProfileId: a.voiceProfileId,
    personality: a.personality,
    languages: a.languages,
    knowledge: a.knowledge,
    memory: a.memory,
    workflow: a.workflow,
    deployment: a.deployment,
  });
}

/** Defaults shown on /agents/new before the draft exists (the server fills in the rest on create). */
export function newForm(template: AgentTemplate, departmentId: string | null = null): AgentForm {
  const t = AGENT_TEMPLATES.find((x) => x.value === template) ?? AGENT_TEMPLATES[AGENT_TEMPLATES.length - 1]!;
  return {
    name: "",
    description: t.value === "custom" ? "" : t.description,
    avatar: { kind: "initials", value: "", color: AVATAR_COLORS[0] },
    departmentId,
    role: t.role,
    template: t.value,
    businessCategory: t.category,
    voiceProfileId: null,
    personality: { preset: "professional", instructions: "", greeting: "", traits: [] },
    languages: { primary: "en-US", secondary: [], autoDetect: false, translation: false },
    knowledge: { sourceIds: [], faqs: true, documents: false, policies: false, websiteUrl: null },
    memory: { conversation: true, customer: false, organization: false, retentionDays: 30 },
    workflow: { workflowId: null, businessHoursOnly: false, afterHours: "message", escalation: { enabled: false, negativeSentiment: true, keywords: [], target: "" }, transferRules: [], actions: [] },
    deployment: { channels: [], phoneNumber: null, websiteDomain: null },
  };
}

export function sliceOf(form: AgentForm, step: number): VoiceAgentInput {
  const out: Record<string, unknown> = {};
  for (const k of STEP_FIELDS[step] ?? []) out[k] = form[k];
  return out as VoiceAgentInput;
}

export const isDirty = (form: AgentForm, saved: AgentForm | null, step: number) =>
  !saved || (STEP_FIELDS[step] ?? []).some((k) => form[k] !== saved[k] && JSON.stringify(form[k]) !== JSON.stringify(saved[k]));

const URL_RE = /^https?:\/\/[^\s/$.?#][^\s]*$/i;
const DOMAIN_RE = /^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

/** Client-side checks before Next (the API validates again). */
export function validateStep(form: AgentForm, step: number): FormErrors {
  const e: FormErrors = {};
  switch (step) {
    case 1:
      if (form.name.trim().length < 2) e.name = "Give the agent a name (at least 2 characters).";
      if (form.avatar.kind === "initials" && [...form.avatar.value].length > 2) e.avatar = "Use at most 2 initials.";
      break;
    case 2:
      if (!form.voiceProfileId) e.voiceProfileId = "Choose a voice profile to continue.";
      break;
    case 3:
      if (form.personality.preset === "custom" && !form.personality.instructions.trim()) e.instructions = "Custom personalities need instructions.";
      if (!form.personality.greeting.trim()) e.greeting = "Add a greeting — it's the first thing callers hear.";
      break;
    case 4:
      if (!form.languages.primary) e.primary = "Choose a primary language.";
      break;
    case 5:
      if (form.knowledge.websiteUrl && !URL_RE.test(form.knowledge.websiteUrl)) e.websiteUrl = "Enter a valid URL starting with https://";
      break;
    case 6:
      if (!Number.isInteger(form.memory.retentionDays) || form.memory.retentionDays < 1 || form.memory.retentionDays > 3650) e.retentionDays = "Between 1 and 3,650 days.";
      break;
    case 7:
      if (form.workflow.escalation.enabled && !form.workflow.escalation.target.trim()) e.escalationTarget = "Where should escalations go?";
      form.workflow.transferRules.forEach((r, i) => {
        if (!r.when.trim()) e[`rule.${i}.when`] = "Required";
        if (!r.target.trim()) e[`rule.${i}.target`] = "Required";
        else if (r.targetType === "phone" && !PHONE_PATTERN.test(r.target)) e[`rule.${i}.target`] = "Use +1 415 555 0100 format";
      });
      break;
    case 8:
      if (!form.deployment.channels.length) e.channels = "Choose at least one channel.";
      if (form.deployment.channels.includes("phone") && !PHONE_PATTERN.test(form.deployment.phoneNumber ?? "")) e.phoneNumber = "Enter a number in international format, e.g. +1 415 555 0100.";
      if (form.deployment.channels.includes("website") && form.deployment.websiteDomain && !DOMAIN_RE.test(form.deployment.websiteDomain.replace(/^https?:\/\//i, "").replace(/\/.*$/, "")))
        e.websiteDomain = "Enter a domain like example.com.";
      break;
  }
  return e;
}
