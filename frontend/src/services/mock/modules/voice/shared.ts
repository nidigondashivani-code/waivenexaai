/**
 * Shared services of the mock voice backend: provider lookup and credentials, the gateway client,
 * usage metering and speech synthesis. Plays the role of the voice service: it alone holds provider
 * API keys and forwards them to the voice gateway (`${API_URL}/voice/gateway/*`).
 */
import { getProviderDefinition } from "@/features/voice-platform/providers/services/catalog";
import { applyPronunciation } from "@/features/voice-platform/providers/services/core/text";
import { GatewayError, voiceGateway, type GatewayOptions } from "@/features/voice-platform/providers/services/gateway/client";
import {
  DEFAULT_VOICE_SETTINGS,
  type SpeechRequest,
  type SpeechResult,
  type VoicePlatformSettings,
  type VoiceProviderKey,
  type VoiceRef,
  type VoiceSettings,
} from "@/features/voice-platform/shared/models/types";
import { badRequest, conflict, MockHttpError, notFound, nowIso, uid } from "@/services/mock/http";
import type { OrgContext } from "@/services/mock/router";
import type { MockDb } from "@/services/mock/core/tables";
import { ofOrg, voiceSingletons, voiceTables, type VoiceProviderRow, type VoiceRow, type VoiceUsageRow } from "./tables";

/* ------------------------------------------------------------------ gateway */

let gatewayOptions: GatewayOptions = {};
/** Tests inject a fetch for the gateway (the default is `fetch` against API_URL). */
export function setGatewayOptions(opts: GatewayOptions) {
  gatewayOptions = opts;
}

export function gatewayFor(p: VoiceProviderRow) {
  return voiceGateway(
    p.key,
    {
      apiKey: p.apiKey,
      baseUrl: p.baseUrl || undefined,
      model: p.model || undefined,
      streamingModel: p.streamingModel || undefined,
      sttModel: p.sttModel || undefined,
      outputFormat: p.outputFormat || undefined,
      timeoutMs: p.timeoutMs,
    },
    gatewayOptions,
  );
}

/** Gateway failures as API errors (same status and code). */
export function gatewayError(e: unknown): MockHttpError {
  if (e instanceof MockHttpError) return e;
  if (e instanceof GatewayError) return new MockHttpError(e.status >= 400 ? e.status : 502, e.code, e.message);
  return new MockHttpError(502, "PROVIDER_ERROR", "The voice provider request failed.");
}

/* ---------------------------------------------------------------- providers */

export const maskKey = (key: string | null) => (key ? `${key.slice(0, 3)}••••${key.slice(-4)}` : null);

/** A provider row for `key` with catalog defaults, in demo mode (no credentials). */
export function newProviderRow(organizationId: string, key: VoiceProviderKey, id = uid("vpr")): VoiceProviderRow {
  const def = getProviderDefinition(key);
  if (!def) throw badRequest(`Unknown voice provider "${key}".`, "UNKNOWN_PROVIDER");
  const now = nowIso();
  return {
    id,
    organizationId,
    key,
    name: def.name,
    description: def.description,
    status: "DEMO",
    mode: "demo",
    enabled: true,
    isDefault: false,
    capabilities: [...def.capabilities],
    apiKey: null,
    apiKeyUpdatedAt: null,
    baseUrl: def.defaultBaseUrl,
    region: null,
    model: def.defaultModel,
    streamingModel: def.defaultStreamingModel,
    sttModel: def.defaultSttModel,
    outputFormat: def.defaultOutputFormat,
    timeoutMs: 30_000,
    costPer1kChars: def.costPer1kChars,
    costPerSttMinute: def.costPerSttMinute,
    health: { status: "unknown", message: "Demo mode: add an API key to use live voices.", latencyMs: null, checkedAt: null, quota: null },
    lastSyncedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * The organization's providers. Every organization gets ElevenLabs (demo mode) on first use, so
 * new organizations can use the Voice Platform immediately.
 */
export function orgProviders(db: MockDb, organizationId: string): VoiceProviderRow[] {
  const all = voiceTables.providers(db);
  let rows = ofOrg(all, organizationId);
  if (!rows.length) {
    all.push({ ...newProviderRow(organizationId, "elevenlabs"), isDefault: true });
    rows = ofOrg(all, organizationId);
  }
  return rows;
}

export function requireProvider(db: MockDb, organizationId: string, idOrKey: string): VoiceProviderRow {
  const p = orgProviders(db, organizationId).find((x) => x.id === idOrKey || x.key === idOrKey);
  if (!p) throw notFound("Voice provider", "PROVIDER_NOT_FOUND");
  return p;
}

/** Live = credentials stored, enabled and connected: real provider calls are made. */
export const isLive = (p: VoiceProviderRow) => p.enabled && p.mode === "live" && !!p.apiKey && p.status !== "ERROR";

export function defaultProvider(db: MockDb, organizationId: string): VoiceProviderRow | undefined {
  const rows = orgProviders(db, organizationId).filter((p) => p.enabled);
  return rows.find((p) => p.isDefault) ?? rows[0];
}

/* ------------------------------------------------------------------- voices */

export const voiceRef = (v: VoiceRow): VoiceRef => ({ id: v.id, name: v.name, gender: v.gender, language: v.language, accent: v.accent, providerKey: v.providerKey });

export function requireVoice(db: MockDb, organizationId: string, id: string): VoiceRow {
  const v = voiceTables.voices(db).find((x) => x.id === id && x.organizationId === organizationId);
  if (!v) throw notFound("Voice", "VOICE_NOT_FOUND");
  return v;
}

/* ------------------------------------------------------------------ settings */

export function defaultPlatformSettings(db: MockDb, organizationId: string): VoicePlatformSettings {
  const provider = defaultProvider(db, organizationId);
  return {
    defaultProviderId: provider?.id ?? null,
    defaultLanguage: "en-US",
    fallbackVoiceId: null,
    fallbackProviderId: null,
    recording: { enabled: true, announce: true, retentionDays: 90, redactPii: true, format: "mp3" },
    streaming: { enabled: true, latencyOptimization: 2, outputFormat: "mp3_44100_128", chunkMs: 250 },
    cache: { enabled: true, ttlHours: 24, maxSizeMb: 512, usedMb: 0 },
    pronunciation: [],
    policies: {
      requireCloneConsent: true,
      aiDisclosure: true,
      disclosureMessage: "This call is handled by an AI assistant and may be recorded for quality.",
      profanityFilter: true,
      blockedWords: [],
      maxCallMinutes: 30,
      allowedLanguages: [],
    },
    updatedAt: nowIso(),
  };
}

export const platformSettings = (db: MockDb, organizationId: string) => voiceSingletons.settings(db, organizationId, (orgId) => defaultPlatformSettings(db, orgId));

/* --------------------------------------------------------------------- usage */

export function recordVoiceUsage(db: MockDb, entry: Omit<VoiceUsageRow, "id" | "at" | "cost"> & { at?: string; cost?: number }): VoiceUsageRow {
  const provider = ofOrg(voiceTables.providers(db), entry.organizationId).find((p) => p.key === entry.providerKey);
  const rate = provider?.costPer1kChars ?? getProviderDefinition(entry.providerKey)?.costPer1kChars ?? 0;
  const sttRate = provider?.costPerSttMinute ?? 0;
  const cost = entry.cost ?? (entry.kind === "stt" ? (entry.audioSec / 60) * sttRate : (entry.characters / 1000) * rate);
  const row: VoiceUsageRow = { ...entry, id: uid("vus"), at: entry.at ?? nowIso(), cost: Math.round(cost * 10_000) / 10_000 };
  voiceTables.usage(db).unshift(row);
  return row;
}

/* -------------------------------------------------------------------- speech */

const objectUrl = (blob: Blob) => (typeof URL !== "undefined" && typeof URL.createObjectURL === "function" ? URL.createObjectURL(blob) : null);

/**
 * Speaks text with a library voice or a voice profile. Uses the provider through the gateway when
 * it is live and the voice exists there; otherwise returns a simulated result the browser speaks.
 */
export async function synthesize(ctx: OrgContext, req: SpeechRequest & { agentId?: string | null }): Promise<SpeechResult> {
  const { db, organizationId } = ctx;
  const text = String(req.text ?? "").trim();
  if (!text) throw badRequest("Enter some text to speak.", "TEXT_REQUIRED", { text: ["Required"] });
  if (text.length > 2500) throw badRequest("Previews are limited to 2,500 characters.", "TEXT_TOO_LONG");

  let voiceId = req.voiceId;
  let settings: VoiceSettings = { ...DEFAULT_VOICE_SETTINGS };
  let rules = [...platformSettings(db, organizationId).pronunciation];
  let language = req.language;
  if (req.profileId) {
    const profile = voiceTables.profiles(db).find((p) => p.id === req.profileId && p.organizationId === organizationId);
    if (!profile) throw notFound("Voice profile", "PROFILE_NOT_FOUND");
    if (profile.enabled === false) throw conflict("This voice profile was disabled by the organization owner.", "VOICE_PROFILE_DISABLED");
    voiceId ??= profile.voiceId;
    settings = { ...settings, ...profile.settings };
    rules = [...profile.pronunciation, ...rules];
    language ??= profile.language;
  }
  if (!voiceId) throw badRequest("Choose a voice or a voice profile.", "VOICE_REQUIRED");
  const voice = requireVoice(db, organizationId, voiceId);
  settings = { ...settings, ...(req.settings ?? {}) };
  language ??= voice.language;
  const spoken = applyPronunciation(text, rules);
  const provider = voiceTables.providers(db).find((p) => p.id === voice.providerId);
  voice.usageCount += 1;

  const base = { text: spoken, voice: voiceRef(voice), settings, characters: text.length, providerKey: voice.providerKey };
  if (provider && isLive(provider) && voice.synced) {
    try {
      const audio = await gatewayFor(provider).tts({ providerVoiceId: voice.providerVoiceId, text: spoken, settings, language });
      recordVoiceUsage(db, { organizationId, providerKey: provider.key, kind: "tts", characters: audio.characters || text.length, audioSec: 0, latencyMs: audio.latencyMs, success: true, errorCode: null, mode: "provider", agentId: req.agentId ?? null });
      return { ...base, mode: "provider", audioUrl: objectUrl(audio.blob), contentType: audio.contentType, latencyMs: audio.latencyMs, note: null };
    } catch (e) {
      const err = gatewayError(e);
      recordVoiceUsage(db, { organizationId, providerKey: provider.key, kind: "tts", characters: 0, audioSec: 0, latencyMs: 0, success: false, errorCode: err.code, mode: "provider", agentId: req.agentId ?? null });
      throw err;
    }
  }

  const note = !provider
    ? "Provider not found: using a simulated voice."
    : !provider.enabled
      ? `${provider.name} is disabled: using a simulated voice.`
      : !isLive(provider)
        ? `${provider.name} is in demo mode: add an API key under Voice Providers for real audio.`
        : "This is a demo voice: sync voices from the provider for real audio.";
  recordVoiceUsage(db, { organizationId, providerKey: voice.providerKey, kind: "preview", characters: text.length, audioSec: 0, latencyMs: 0, success: true, errorCode: null, mode: "simulated", agentId: req.agentId ?? null, cost: 0 });
  return { ...base, mode: "simulated", audioUrl: null, contentType: null, latencyMs: 0, note };
}
