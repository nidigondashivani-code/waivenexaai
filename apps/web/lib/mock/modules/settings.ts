/**
 * Mock Settings › AI defaults (services/authentication-service/src/foundation/settings): the stored
 * defaults every AI module inherits. Stored per organization in singleton "aiSettings"
 * (read it with `aiSettings(db, orgId)`). No model is ever called.
 */
import type { AiSettings, AiSettingsOptions } from "@/foundation/settings/types";
import { badRequest, daysAgo, nowIso } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { logActivity, logAudit } from "../core/logs";
import { DEMO_ORG_ID } from "../core/seed";
import { singleton, type MockDb } from "../core/tables";

type AiFields = Omit<AiSettings, "organizationId" | "updatedAt">;

export const AI_MODELS = [
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", description: "Balanced quality and speed. Recommended default." },
  { id: "claude-opus-5-5", name: "Claude Opus 5.5", description: "Most capable, for complex reasoning." },
  { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", description: "Fastest and most economical." },
  { id: "claude-fable-5-2", name: "Claude Fable 5.2", description: "Tuned for natural, conversational replies." },
];
export const AI_TONES = ["professional", "friendly", "concise", "empathetic"];
export const AI_LIMITS: AiSettingsOptions["limits"] = {
  temperature: { min: 0, max: 1, step: 0.05 },
  maxOutputTokens: { min: 64, max: 32000 },
  dataRetentionDays: { min: 1, max: 3650 },
  systemPromptMaxLength: 8000,
  guardrailMaxLength: 300,
  guardrailsMax: 30,
  handoffMessageMaxLength: 500,
};
export const DEFAULT_AI_SETTINGS: AiFields = {
  aiDefaultModel: "claude-sonnet-5-5",
  aiTemperature: 0.4,
  aiMaxOutputTokens: 1024,
  aiResponseLanguage: "en",
  aiTone: "professional",
  aiDataRetentionDays: 90,
  aiPiiRedaction: true,
  defaultSystemPrompt: "",
  promptGuardrails: [],
  handoffMessage: "Let me connect you with a member of our team.",
};
const KEYS = Object.keys(DEFAULT_AI_SETTINGS) as (keyof AiFields)[];

type Stored = AiFields & { updatedAt: string | null };

export const aiSettings = (db: MockDb, organizationId: string) =>
  singleton<Stored>(db, "aiSettings", organizationId, () => ({ ...structuredClone(DEFAULT_AI_SETTINGS), updatedAt: null }));

const view = (db: MockDb, organizationId: string): AiSettings => ({ organizationId, ...structuredClone(aiSettings(db, organizationId)) });

/** Same checks as UpdateAiSettingsDto. */
function validate(patch: Partial<AiFields>) {
  const fail = (field: string, message: string) => {
    throw badRequest(message, "VALIDATION_FAILED", { field, fields: { [field]: message } });
  };
  const L = AI_LIMITS;
  if (patch.aiDefaultModel !== undefined && !AI_MODELS.some((m) => m.id === patch.aiDefaultModel)) fail("aiDefaultModel", "Choose one of the available models");
  if (patch.aiTemperature !== undefined && !(typeof patch.aiTemperature === "number" && patch.aiTemperature >= L.temperature.min && patch.aiTemperature <= L.temperature.max)) {
    fail("aiTemperature", `Temperature must be between ${L.temperature.min} and ${L.temperature.max}`);
  }
  if (patch.aiMaxOutputTokens !== undefined && !(Number.isInteger(patch.aiMaxOutputTokens) && patch.aiMaxOutputTokens >= L.maxOutputTokens.min && patch.aiMaxOutputTokens <= L.maxOutputTokens.max)) {
    fail("aiMaxOutputTokens", `Max output tokens must be ${L.maxOutputTokens.min}-${L.maxOutputTokens.max}`);
  }
  if (patch.aiDataRetentionDays !== undefined && !(Number.isInteger(patch.aiDataRetentionDays) && patch.aiDataRetentionDays >= L.dataRetentionDays.min && patch.aiDataRetentionDays <= L.dataRetentionDays.max)) {
    fail("aiDataRetentionDays", `Retention must be ${L.dataRetentionDays.min}-${L.dataRetentionDays.max} days`);
  }
  if (patch.aiTone !== undefined && !AI_TONES.includes(patch.aiTone)) fail("aiTone", "Choose one of the available tones");
  if (patch.aiResponseLanguage !== undefined && !(typeof patch.aiResponseLanguage === "string" && /^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/.test(patch.aiResponseLanguage))) {
    fail("aiResponseLanguage", "Choose a language");
  }
  if (patch.aiPiiRedaction !== undefined && typeof patch.aiPiiRedaction !== "boolean") fail("aiPiiRedaction", "Must be true or false");
  if (patch.defaultSystemPrompt !== undefined && !(typeof patch.defaultSystemPrompt === "string" && patch.defaultSystemPrompt.length <= L.systemPromptMaxLength)) {
    fail("defaultSystemPrompt", `Use ${L.systemPromptMaxLength} characters or fewer`);
  }
  if (patch.handoffMessage !== undefined && !(typeof patch.handoffMessage === "string" && patch.handoffMessage.length <= L.handoffMessageMaxLength)) {
    fail("handoffMessage", `Use ${L.handoffMessageMaxLength} characters or fewer`);
  }
  if (patch.promptGuardrails !== undefined) {
    const g = patch.promptGuardrails;
    if (!Array.isArray(g) || g.length > L.guardrailsMax) fail("promptGuardrails", `Add at most ${L.guardrailsMax} guardrails`);
    if (g.some((x) => typeof x !== "string" || x.trim() === "" || x.length > L.guardrailMaxLength)) fail("promptGuardrails", `Each guardrail must be 1-${L.guardrailMaxLength} characters`);
  }
}

function write(ctx: OrgContext, patch: Partial<AiFields>, section: string): AiSettings {
  const stored = aiSettings(ctx.db, ctx.organizationId);
  const { updatedAt: _b, ...before } = structuredClone(stored);
  for (const k of KEYS) if (patch[k] !== undefined) (stored as Record<string, unknown>)[k] = structuredClone(patch[k]);
  if (patch.promptGuardrails) stored.promptGuardrails = patch.promptGuardrails.map((g) => g.trim());
  stored.updatedAt = nowIso();
  const { updatedAt: _a, ...after } = structuredClone(stored);
  logActivity(ctx, { category: "ORGANIZATION", action: "settings.updated", description: `Updated ${section}`, target: { type: "organization_settings", id: ctx.organizationId }, metadata: { section } });
  logAudit(ctx, { module: "Settings", action: "UPDATE", entityType: "OrganizationSettings", entityId: ctx.organizationId, oldValue: { ...before }, newValue: { ...after } });
  return view(ctx.db, ctx.organizationId);
}

function routes(r: Router) {
  r.org.get("/settings/ai/options", (): AiSettingsOptions => ({ models: AI_MODELS, tones: AI_TONES, limits: AI_LIMITS, defaults: structuredClone(DEFAULT_AI_SETTINGS) }), {
    permission: "settings:read",
  });

  r.org.get("/settings/ai", (ctx) => view(ctx.db, ctx.organizationId), { permission: "settings:read" });

  r.org.patch(
    "/settings/ai",
    (ctx) => {
      const patch = Object.fromEntries(KEYS.filter((k) => ctx.body[k] !== undefined).map((k) => [k, ctx.body[k]])) as Partial<AiFields>;
      validate(patch);
      return write(ctx, patch, "AI defaults");
    },
    { permission: "settings:update" },
  );

  r.org.post("/settings/ai/reset", (ctx) => write(ctx, structuredClone(DEFAULT_AI_SETTINGS), "AI defaults (reset)"), { permission: "settings:update" });
}

const mockModule: MockModule = {
  name: "settings",
  seed: (db) => {
    Object.assign(aiSettings(db, DEMO_ORG_ID), {
      aiDefaultModel: "claude-sonnet-5-5",
      aiTemperature: 0.3,
      aiMaxOutputTokens: 2048,
      aiResponseLanguage: "en",
      aiTone: "friendly",
      aiDataRetentionDays: 180,
      aiPiiRedaction: true,
      defaultSystemPrompt:
        "You are a helpful assistant for WaiveNexa Technologies, an AI SaaS company based in Bengaluru. Answer clearly and politely, in the customer's language (English, Hindi, Kannada or Tamil). Quote prices in INR for Indian customers and USD otherwise. Never promise refunds or discounts; offer to connect the customer with the team instead.",
      promptGuardrails: [
        "Never share another customer's data or conversation history.",
        "Do not give legal, medical or financial advice.",
        "Mask Aadhaar, PAN and card numbers if a customer shares them.",
        "Escalate to a human when the customer asks to cancel or is upset.",
      ],
      handoffMessage: "I'm connecting you with someone from the WaiveNexa team. They'll reply here within a few minutes.",
      updatedAt: daysAgo(9),
    } satisfies Stored);
  },
  routes,
};

export { mockModule as module };
