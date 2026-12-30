/**
 * Database rows → API shapes (the same shapes the web app's Voice Platform types describe).
 * Enums are stored upper-case and exposed lower-case; secrets never appear in a view.
 */
import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import { toUserSummary, type UserSummary } from '#app/models/user-summary.js';
import {
  DEFAULT_VOICE_SETTINGS,
  type ProviderDefinition,
  type VoiceAge,
  type VoiceCategory,
  type VoiceGender,
  type VoiceProviderKey,
  type VoiceQuality,
  type VoiceSettings,
} from '#app/interfaces/voice/voice-provider.interface.js';
import type { PronunciationRule } from '#app/utils/voice/text.js';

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
  extra: { usedByAgents: number; createdBy: UserSummary | null; department?: { id: string; name: string } | null; canEdit?: boolean },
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
    departmentId: p.departmentId,
    department: extra.department ? { id: extra.department.id, name: extra.department.name } : null,
    enabled: p.enabled,
    /** Whether the caller may change the profile (it belongs to their sector, or they created it) */
    canEdit: extra.canEdit ?? true,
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
    departmentId: c.departmentId,
    enabled: c.enabled,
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

/* ------------------------------------------------------------- agents */

export type AgentRow = Prisma.VoiceAgentGetPayload<object>;

export interface AgentStats {
  callsToday: number;
  totalCalls: number;
  avgDurationSec: number;
  /** Completed or transferred, of ended calls (0 … 1) */
  successRate: number;
  /** 1 … 5 from call sentiment; 0 when no call was rated */
  csat: number;
}

/** One `voiceCall.groupBy([agentId, status, sentiment])` bucket of an agent. */
export interface AgentCallGroup {
  status: string;
  sentiment: string | null;
  count: number;
  durationSec: number;
}

const ENDED_CALL = new Set(['COMPLETED', 'MISSED', 'FAILED', 'VOICEMAIL', 'TRANSFERRED']);
const SUCCESSFUL_CALL = new Set(['COMPLETED', 'TRANSFERRED']);
const CSAT_BY_SENTIMENT: Record<string, number> = { POSITIVE: 4.8, NEUTRAL: 4.0, NEGATIVE: 2.6 };

/** Call statistics of an agent, defined as the web app's mock API defines them. */
export function agentStats(groups: AgentCallGroup[], callsToday: number): AgentStats {
  let total = 0, ended = 0, endedSeconds = 0, successful = 0, rated = 0, csatSum = 0;
  for (const g of groups) {
    total += g.count;
    if (ENDED_CALL.has(g.status)) {
      ended += g.count;
      endedSeconds += g.durationSec;
      if (SUCCESSFUL_CALL.has(g.status)) successful += g.count;
    }
    const csat = g.sentiment ? CSAT_BY_SENTIMENT[g.sentiment] : undefined;
    if (csat !== undefined) {
      rated += g.count;
      csatSum += csat * g.count;
    }
  }
  return {
    callsToday,
    totalCalls: total,
    avgDurationSec: ended ? Math.round(endedSeconds / ended) : 0,
    successRate: ended ? Math.round((successful / ended) * 1000) / 1000 : 0,
    csat: rated ? Math.round((csatSum / rated) * 10) / 10 : 0,
  };
}

const obj = (raw: unknown): Record<string, unknown> => (raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {});

/**
 * A voice agent as the web app's `VoiceAgent` type describes it. JSON columns are completed with
 * defaults, so a partially configured agent never reaches the UI with a missing field.
 */
export function agentView(
  a: AgentRow,
  extra: {
    department: { id: string; name: string } | null;
    voiceProfile: { id: string; name: string; voiceName: string | null; enabled?: boolean } | null;
    knowledgeSourceIds: string[];
    stats: AgentStats;
    createdBy: UserSummary | null;
    canEdit?: boolean;
  },
) {
  const personality = obj(a.personality);
  const languages = obj(a.languages);
  const knowledge = obj(a.knowledge);
  const memory = obj(a.memory);
  const workflow = obj(a.workflowConfig);
  const deployment = obj(a.deployment);
  const escalation = obj(workflow.escalation);
  return {
    id: a.id,
    name: a.name,
    description: a.description,
    avatar: obj(a.avatar),
    departmentId: a.departmentId,
    department: extra.department,
    role: a.role,
    template: a.template,
    businessCategory: a.businessCategory,
    voiceProfileId: a.voiceProfileId,
    voiceProfile: extra.voiceProfile,
    personality: {
      preset: (personality.preset as string) ?? 'friendly',
      ...(personality.modelConfig ? { modelConfig: personality.modelConfig } : {}),
      instructions: (personality.instructions as string) ?? '',
      greeting: (personality.greeting as string) ?? '',
      traits: Array.isArray(personality.traits) ? (personality.traits as string[]) : [],
      ...(typeof personality.voiceChangerPresetId === 'string' ? { voiceChangerPresetId: personality.voiceChangerPresetId } : {}),
      ...(typeof personality.voiceChangerPresetName === 'string' ? { voiceChangerPresetName: personality.voiceChangerPresetName } : {}),
      ...(typeof personality.assignedVoiceId === 'string' ? { assignedVoiceId: personality.assignedVoiceId } : {}),
      ...(typeof personality.assignedVoiceName === 'string' ? { assignedVoiceName: personality.assignedVoiceName } : {}),
    },
    languages: {
      primary: (languages.primary as string) ?? 'en-US',
      secondary: Array.isArray(languages.secondary) ? (languages.secondary as string[]) : [],
      autoDetect: languages.autoDetect === true,
      translation: languages.translation === true,
    },
    knowledge: {
      sourceIds: extra.knowledgeSourceIds,
      faqs: knowledge.faqs === true,
      documents: knowledge.documents === true,
      policies: knowledge.policies === true,
      websiteUrl: (knowledge.websiteUrl as string | null) ?? null,
    },
    memory: {
      conversation: memory.conversation !== false,
      customer: memory.customer === true,
      organization: memory.organization === true,
      retentionDays: typeof memory.retentionDays === 'number' ? memory.retentionDays : 30,
    },
    workflow: {
      workflowId: a.workflowId,
      businessHoursOnly: workflow.businessHoursOnly === true,
      afterHours: (workflow.afterHours as string) ?? 'voicemail',
      escalation: {
        enabled: escalation.enabled === true,
        negativeSentiment: escalation.negativeSentiment === true,
        keywords: Array.isArray(escalation.keywords) ? (escalation.keywords as string[]) : [],
        target: (escalation.target as string) ?? '',
      },
      transferRules: Array.isArray(workflow.transferRules) ? workflow.transferRules : [],
      actions: Array.isArray(workflow.actions) ? (workflow.actions as string[]) : [],
    },
    deployment: {
      channels: Array.isArray(deployment.channels) ? (deployment.channels as string[]) : [],
      phoneNumber: (deployment.phoneNumber as string | null) ?? null,
      websiteDomain: (deployment.websiteDomain as string | null) ?? null,
    },
    tests: Array.isArray(a.tests) ? a.tests : [],
    status: a.status,
    enabled: a.enabled,
    /** Whether the caller may change, publish or delete the agent */
    canEdit: extra.canEdit ?? true,
    wizardStep: a.wizardStep,
    version: a.version,
    publishedAt: iso(a.publishedAt),
    stats: extra.stats,
    createdBy: extra.createdBy,
    createdAt: iso(a.createdAt)!,
    updatedAt: iso(a.updatedAt)!,
  };
}

export type AgentView = ReturnType<typeof agentView>;
