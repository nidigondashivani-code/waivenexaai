/**
 * Mock Voice Platform: platform settings (`/organizations/:orgId/voice/settings`): defaults,
 * fallback, recording, streaming, cache, the global pronunciation dictionary and voice policies.
 */
import { OUTPUT_FORMATS } from "@/features/voice-platform/providers/manager/models/constants";
import { VOICE_LANGUAGES } from "@/features/voice-platform/shared/models/constants";
import type { VoicePlatformSettings } from "@/features/voice-platform/shared/models/types";
import { nowIso } from "@/services/mock/http";
import type { MockModule, OrgContext, Router } from "@/services/mock/router";
import { logActivity, logAudit } from "@/services/mock/core/logs";
import { DEMO_ORG_ID } from "@/services/mock/core/seed";
import type { MockDb } from "@/services/mock/core/tables";
import { VOICE_SEED } from "./ids";
import { throwIfErrors, validateRules } from "./profiles";
import { orgProviders, platformSettings } from "./shared";
import { ofOrg, voiceTables } from "./tables";

type Errors = Record<string, string[]>;
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});

function num(errors: Errors, field: string, v: unknown, fallback: number, min: number, max: number, int = true): number {
  if (v === undefined) return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) {
    errors[field] = [`Must be ${int ? "a whole number " : ""}between ${min.toLocaleString()} and ${max.toLocaleString()}.`];
    return fallback;
  }
  return n;
}
const bool = (v: unknown, fallback: boolean) => (v === undefined ? fallback : !!v);
const LANGS = VOICE_LANGUAGES as readonly string[];

/** Merges a (partial) settings body over the current settings, validating everything. */
function validate(ctx: OrgContext, cur: VoicePlatformSettings, raw: unknown): VoicePlatformSettings {
  const b = obj(raw);
  const errors: Errors = {};
  const providers = orgProviders(ctx.db, ctx.organizationId);
  const providerRef = (field: string, v: unknown, fallback: string | null) => {
    if (v === undefined) return fallback;
    if (v === null || v === "") return null;
    if (!providers.some((p) => p.id === v)) errors[field] = ["Choose one of your registered providers."];
    return String(v);
  };

  const defaultProviderId = providerRef("defaultProviderId", b.defaultProviderId, cur.defaultProviderId);
  if (defaultProviderId && providers.find((p) => p.id === defaultProviderId)?.enabled === false) errors.defaultProviderId = ["The default provider must be enabled."];
  const fallbackProviderId = providerRef("fallbackProviderId", b.fallbackProviderId, cur.fallbackProviderId);
  let fallbackVoiceId = cur.fallbackVoiceId;
  if (b.fallbackVoiceId !== undefined) {
    fallbackVoiceId = b.fallbackVoiceId ? String(b.fallbackVoiceId) : null;
    if (fallbackVoiceId && !voiceTables.voices(ctx.db).some((v) => v.id === fallbackVoiceId && v.organizationId === ctx.organizationId))
      errors.fallbackVoiceId = ["That voice doesn't exist in your library."];
  }
  let defaultLanguage = cur.defaultLanguage;
  if (b.defaultLanguage !== undefined) {
    defaultLanguage = String(b.defaultLanguage);
    if (!LANGS.includes(defaultLanguage)) errors.defaultLanguage = ["Choose a supported language."];
  }

  const rec = obj(b.recording);
  const recording: VoicePlatformSettings["recording"] = {
    enabled: bool(rec.enabled, cur.recording.enabled),
    announce: bool(rec.announce, cur.recording.announce),
    retentionDays: num(errors, "recording.retentionDays", rec.retentionDays, cur.recording.retentionDays, 1, 3650),
    redactPii: bool(rec.redactPii, cur.recording.redactPii),
    format: rec.format === undefined ? cur.recording.format : rec.format === "wav" ? "wav" : rec.format === "mp3" ? "mp3" : ((errors["recording.format"] = ["Use mp3 or wav."]), cur.recording.format),
  };

  const st = obj(b.streaming);
  let outputFormat = cur.streaming.outputFormat;
  if (st.outputFormat !== undefined) {
    outputFormat = String(st.outputFormat);
    if (!OUTPUT_FORMATS.some((f) => f.value === outputFormat)) errors["streaming.outputFormat"] = ["Unsupported output format."];
  }
  const streaming: VoicePlatformSettings["streaming"] = {
    enabled: bool(st.enabled, cur.streaming.enabled),
    latencyOptimization: num(errors, "streaming.latencyOptimization", st.latencyOptimization, cur.streaming.latencyOptimization, 0, 4),
    outputFormat,
    chunkMs: num(errors, "streaming.chunkMs", st.chunkMs, cur.streaming.chunkMs, 50, 2000),
  };

  const ca = obj(b.cache);
  const cache: VoicePlatformSettings["cache"] = {
    enabled: bool(ca.enabled, cur.cache.enabled),
    ttlHours: num(errors, "cache.ttlHours", ca.ttlHours, cur.cache.ttlHours, 1, 720),
    maxSizeMb: num(errors, "cache.maxSizeMb", ca.maxSizeMb, cur.cache.maxSizeMb, 16, 10_240),
    usedMb: cur.cache.usedMb, // measured by the platform, not editable
  };

  const pronunciation = b.pronunciation === undefined ? cur.pronunciation : validateRules(b.pronunciation, "pronunciation", errors, 200);

  const po = obj(b.policies);
  const aiDisclosure = bool(po.aiDisclosure, cur.policies.aiDisclosure);
  const disclosureMessage = po.disclosureMessage === undefined ? cur.policies.disclosureMessage : String(po.disclosureMessage ?? "").trim();
  if (disclosureMessage.length > 300) errors["policies.disclosureMessage"] = ["Use 300 characters or fewer."];
  else if (aiDisclosure && !disclosureMessage) errors["policies.disclosureMessage"] = ["Enter the disclosure message callers hear."];
  let blockedWords = cur.policies.blockedWords;
  if (po.blockedWords !== undefined) {
    if (!Array.isArray(po.blockedWords)) errors["policies.blockedWords"] = ["Blocked words must be a list."];
    else {
      blockedWords = [...new Set(po.blockedWords.map((w) => String(w).trim().toLowerCase()).filter(Boolean))];
      if (blockedWords.length > 200) errors["policies.blockedWords"] = ["Use at most 200 blocked words."];
      else if (blockedWords.some((w) => w.length > 40)) errors["policies.blockedWords"] = ["Blocked words are limited to 40 characters."];
    }
  }
  let allowedLanguages = cur.policies.allowedLanguages;
  if (po.allowedLanguages !== undefined) {
    if (!Array.isArray(po.allowedLanguages)) errors["policies.allowedLanguages"] = ["Allowed languages must be a list."];
    else {
      allowedLanguages = [...new Set(po.allowedLanguages.map(String))];
      const bad = allowedLanguages.filter((l) => !LANGS.includes(l));
      if (bad.length) errors["policies.allowedLanguages"] = [`Unsupported language: ${bad.join(", ")}.`];
    }
  }
  const policies: VoicePlatformSettings["policies"] = {
    requireCloneConsent: bool(po.requireCloneConsent, cur.policies.requireCloneConsent),
    aiDisclosure,
    disclosureMessage,
    profanityFilter: bool(po.profanityFilter, cur.policies.profanityFilter),
    blockedWords,
    maxCallMinutes: num(errors, "policies.maxCallMinutes", po.maxCallMinutes, cur.policies.maxCallMinutes, 1, 240),
    allowedLanguages,
  };
  if (!errors.defaultLanguage && allowedLanguages.length && !allowedLanguages.includes(defaultLanguage))
    errors.defaultLanguage = ["The default language must be one of the allowed languages."];

  throwIfErrors(errors);
  return { defaultProviderId, defaultLanguage, fallbackVoiceId, fallbackProviderId, recording, streaming, cache, pronunciation, policies, updatedAt: nowIso() };
}

function routes(r: Router) {
  r.org.get("voice/settings", (ctx) => structuredClone(platformSettings(ctx.db, ctx.organizationId)), { permission: "voice:read" });

  r.org.put(
    "voice/settings",
    (ctx) => {
      const cur = platformSettings(ctx.db, ctx.organizationId);
      const next = validate(ctx, cur, ctx.body);
      const before = structuredClone(cur);
      Object.assign(cur, next);
      // Keep the providers' default flag in step with the setting.
      if (next.defaultProviderId && next.defaultProviderId !== before.defaultProviderId)
        for (const p of orgProviders(ctx.db, ctx.organizationId)) p.isDefault = p.id === next.defaultProviderId;
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.settings.updated", description: "updated the Voice Platform settings", target: { type: "voice_settings", id: ctx.organizationId } });
      const { updatedAt: _a, ...oldValue } = before;
      const { updatedAt: _b, ...newValue } = cur;
      logAudit(ctx, { module: "Voice Platform", action: "UPDATE", entityType: "VoiceSettings", entityId: ctx.organizationId, oldValue, newValue });
      return structuredClone(cur);
    },
    { permission: "voice:manage" },
  );

  r.org.post(
    "voice/settings/cache/clear",
    (ctx) => {
      const cur = platformSettings(ctx.db, ctx.organizationId);
      const freed = cur.cache.usedMb;
      cur.cache.usedMb = 0;
      cur.updatedAt = nowIso();
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.cache.cleared", description: `cleared the voice cache (${freed} MB)`, target: { type: "voice_settings", id: ctx.organizationId } });
      return structuredClone(cur);
    },
    { permission: "voice:manage" },
  );
}

function seed(db: MockDb) {
  if (!ofOrg(voiceTables.providers(db), DEMO_ORG_ID).length) return;
  const s = platformSettings(db, DEMO_ORG_ID);
  s.fallbackVoiceId = VOICE_SEED.voices.aria;
  s.fallbackProviderId = VOICE_SEED.provider.elevenlabs;
  s.cache.usedMb = 137;
  s.pronunciation = [
    { id: "pr_g_brand", term: "WaiveNexa", replacement: "wave nexa", type: "alias", alphabet: null, caseSensitive: false },
    { id: "pr_g_saas", term: "SaaS", replacement: "sass", type: "alias", alphabet: null, caseSensitive: true },
    { id: "pr_g_kyc", term: "KYC", replacement: "K Y C", type: "alias", alphabet: null, caseSensitive: true },
    { id: "pr_g_gif", term: "GIF", replacement: "ɡɪf", type: "phoneme", alphabet: "ipa", caseSensitive: true },
  ];
  s.policies.blockedWords = ["guarantee", "risk-free"];
  s.policies.allowedLanguages = [];
}

const mockModule: MockModule = { name: "voice-settings", seed, routes };

export { mockModule as module };
