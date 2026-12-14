/**
 * Database rows → API shapes (the same shapes the web app's Voice Platform types describe).
 * Enums are stored upper-case and exposed lower-case; secrets never appear in a view.
 */
import type { Prisma } from '../../generated/prisma/client.js';
import { toUserSummary, type UserSummary } from '../../foundation/shared/user-summary.js';
import {
  DEFAULT_VOICE_SETTINGS,
  type ProviderDefinition,
  type VoiceAge,
  type VoiceCategory,
  type VoiceGender,
  type VoiceProviderKey,
  type VoiceQuality,
  type VoiceSettings,
} from '../interfaces/voice-provider.interface.js';
import type { PronunciationRule } from './text.js';

export type ProviderRow = Prisma.VoiceProviderGetPayload<object>;
export type VoiceRow = Prisma.VoiceGetPayload<object>;
export type ProfileRow = Prisma.VoiceProfileGetPayload<object>;
export type CloneRow = Prisma.VoiceCloneGetPayload<object>;
export type GenerationRow = Prisma.VoiceGenerationGetPayload<object>;

export const keyToDb = (k: VoiceProviderKey) => k.toUpperCase() as ProviderRow['key'];
export const keyFromDb = (k: string) => k.toLowerCase() as VoiceProviderKey;
const lower = <T extends string>(v: string) => v.toLowerCase() as T;
export const upper = <T extends string>(v: string) => v.toUpperCase() as T;
const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);
const num = (v: unknown) => (v == null ? 0 : Number(v));

export interface ProviderUsage {
  requestsThisMonth: number;
  charactersThisMonth: number;
  audioSecondsThisMonth: number;
  costThisMonth: number;
  errorRate: number;
}

export type KeySource = 'organization' | 'environment' | null;

export function providerView(p: ProviderRow, def: ProviderDefinition | null, extra: { usage: ProviderUsage; voiceCount: number; keySource: KeySource }) {
  const health = p.healthStatus as 'healthy' | 'degraded' | 'down' | 'unknown';
  return {
    id: p.id,
    key: keyFromDb(p.key),
    name: p.name,
    description: def?.description ?? '',
    status: p.status,
    mode: p.status === 'CONNECTED' ? ('live' as const) : ('demo' as const),
    enabled: p.enabled,
    isDefault: p.isDefault,
    capabilities: p.capabilities,
    apiKeyMasked: p.apiKeyLast4 ? `${(def?.apiKeyHint || '').slice(0, 3)}••••${p.apiKeyLast4}` : extra.keySource === 'environment' ? 'Platform key' : null,
    apiKeySource: extra.keySource,
    apiKeyUpdatedAt: iso(p.apiKeyUpdatedAt),
    baseUrl: p.baseUrl,
    region: p.region,
    model: p.model,
    streamingModel: p.streamingModel,
    sttModel: p.sttModel,
    outputFormat: p.outputFormat,
    timeoutMs: p.timeoutMs,
    costPer1kChars: num(p.costPer1kChars),
    costPerSttMinute: num(p.costPerSttMinute),
    health: {
      status: ['healthy', 'degraded', 'down'].includes(health) ? health : 'unknown',
      message: p.healthMessage ?? (p.status === 'DEMO' ? 'Demo mode: add an API key to use live voices.' : ''),
      latencyMs: p.latencyMs,
      checkedAt: iso(p.lastHealthCheckAt),
      quota: null as null | { used: number; limit: number; unit: string; resetsAt: string | null },
    },
    usage: extra.usage,
    voiceCount: extra.voiceCount,
    lastSyncedAt: iso(p.lastSyncedAt),
    createdAt: iso(p.createdAt)!,
    updatedAt: iso(p.updatedAt)!,
  };
}
export type ProviderView = ReturnType<typeof providerView>;

export function voiceView(v: VoiceRow & { favorites?: { userId: string }[] }, providerKey: VoiceProviderKey, userId: string | null) {
  const category = lower<VoiceCategory>(v.category);
  return {
    id: v.id,
    providerId: v.providerId,
    providerKey,
    provider: providerKey,
    providerVoiceId: v.providerVoiceId,
    name: v.name,
    description: v.description,
    language: v.language,
    languages: v.languages,
    gender: lower<VoiceGender>(v.gender),
    age: lower<VoiceAge>(v.age),
    accent: v.accent,
    emotions: v.emotions,
    speakingStyle: v.speakingStyle,
    category,
    cloneStatus: category === 'cloned' ? ('ready' as const) : ('none' as const),
    quality: lower<VoiceQuality>(v.quality),
    tags: v.tags,
    /** Raw provider labels (accent, age, gender, use case …) */
    labels: (v.labels && typeof v.labels === 'object' && !Array.isArray(v.labels) ? v.labels : {}) as Record<string, string>,
    previewText: v.previewText,
    previewUrl: v.previewUrl,
    favorite: !!userId && !!v.favorites?.some((f) => f.userId === userId),
    synced: v.synced,
    usageCount: v.usageCount,
    createdAt: iso(v.createdAt)!,
  };
}
export type VoiceView = ReturnType<typeof voiceView>;

export const voiceRef = (v: VoiceRow, providerKey: VoiceProviderKey) => ({
  id: v.id,
  name: v.name,
  gender: lower<VoiceGender>(v.gender),
  language: v.language,
  accent: v.accent,
  providerKey,
});

/** Stored settings JSON → complete VoiceSettings (unknown keys dropped, missing ones defaulted). */
export function readSettings(raw: unknown): VoiceSettings {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof VoiceSettings, unknown>>;
  const n = (k: keyof VoiceSettings) => (typeof s[k] === 'number' && Number.isFinite(s[k]) ? (s[k] as number) : (DEFAULT_VOICE_SETTINGS[k] as number));
  return {
    pitch: n('pitch'),
    speed: n('speed'),
    stability: n('stability'),
    similarity: n('similarity'),
    style: n('style'),
    volume: n('volume'),
    pauseMs: n('pauseMs'),
    emotion: typeof s.emotion === 'string' ? s.emotion : DEFAULT_VOICE_SETTINGS.emotion,
    speakerBoost: typeof s.speakerBoost === 'boolean' ? s.speakerBoost : DEFAULT_VOICE_SETTINGS.speakerBoost,
  };
}

export const readRules = (raw: unknown): PronunciationRule[] => (Array.isArray(raw) ? (raw as PronunciationRule[]) : []);

export function profileView(
  p: ProfileRow,
  voice: VoiceRow | null,
  providerKey: VoiceProviderKey,
  extra: { usedByAgents: number; createdBy: UserSummary | null },
) {
  const settings = readSettings(p.settings);
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    providerId: voice?.providerId ?? '',
    providerKey,
    provider: providerKey,
    voiceId: p.voiceId,
    providerVoiceId: voice?.providerVoiceId ?? null,
    voiceName: voice?.name ?? null,
    voice: voice ? voiceRef(voice, providerKey) : null,
    language: p.language,
    accent: p.accent,
    settings,
    // Flat copies of the ElevenLabs-relevant settings, for integrations that read them directly.
    stability: settings.stability,
    similarity: settings.similarity,
    style: settings.style,
    speakerBoost: settings.speakerBoost,
    pronunciation: readRules(p.pronunciation),
    isDefault: p.isDefault,
    usedByAgents: extra.usedByAgents,
    createdBy: extra.createdBy,
    createdAt: iso(p.createdAt)!,
    updatedAt: iso(p.updatedAt)!,
  };
}

export interface CloneSample {
  id: string;
  name: string;
  durationSec: number;
  sizeBytes: number;
  source: 'upload' | 'recording';
}

export function cloneView(c: CloneRow, providerKey: VoiceProviderKey, users: Map<string, UserSummary>) {
  return {
    id: c.id,
    name: c.name,
    description: c.description,
    providerId: c.providerId,
    providerKey,
    providerVoiceId: c.providerVoiceId,
    voiceId: c.voiceId,
    type: lower<'instant' | 'professional'>(c.type),
    status: c.status,
    progress: c.progress,
    stage: c.stage,
    samples: (Array.isArray(c.samples) ? c.samples : []) as unknown as CloneSample[],
    detectedLanguage: c.detectedLanguage,
    qualityScore: c.qualityScore,
    qualityNotes: c.qualityNotes,
    consent: {
      confirmed: !!c.consentConfirmedAt,
      speakerName: c.consentSpeakerName,
      confirmedBy: c.consentConfirmedById ? (users.get(c.consentConfirmedById) ?? null) : null,
      confirmedAt: iso(c.consentConfirmedAt),
    },
    permissions: { visibility: lower<'private' | 'team' | 'organization'>(c.visibility), userIds: c.sharedUserIds },
    error: c.error,
    createdBy: c.createdById ? (users.get(c.createdById) ?? null) : null,
    createdAt: iso(c.createdAt)!,
    readyAt: iso(c.readyAt),
  };
}

export function generationView(g: GenerationRow) {
  return {
    id: g.id,
    organizationId: g.organizationId,
    userId: g.userId,
    agentId: g.agentId,
    providerId: g.providerId,
    providerKey: keyFromDb(g.providerKey),
    voiceId: g.voiceId,
    providerVoiceId: g.providerVoiceId,
    voiceName: g.voiceName,
    profileId: g.profileId,
    kind: lower<string>(g.kind),
    status: g.status,
    errorCode: g.errorCode,
    model: g.model,
    outputFormat: g.outputFormat,
    contentType: g.contentType,
    characters: g.characters,
    durationSec: g.durationSec,
    sizeBytes: g.sizeBytes,
    latencyMs: g.latencyMs,
    totalMs: g.totalMs,
    streamed: g.streamed,
    retries: g.retries,
    cost: num(g.cost),
    storage: g.storage,
    hasAudio: !!g.storageKey,
    generatedAt: iso(g.createdAt)!,
  };
}

export const toUsers = (rows: { id: string; name: string; email: string; avatarUrl: string | null }[]) =>
  new Map(rows.map((u) => [u.id, toUserSummary(u)!]));
