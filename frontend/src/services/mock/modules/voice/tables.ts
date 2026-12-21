/**
 * Voice Platform tables of the mock database (mirror the Voice* Prisma models). Every row carries
 * `organizationId`; views turn rows into the API shapes of src/features/voice-platform/shared/types.
 */
import type {
  CallEngineConfig,
  CloneSample,
  VoiceAgent,
  VoiceCall,
  VoiceChangerPreset,
  VoiceClone,
  VoiceConversationDetail,
  VoiceKnowledgeSource,
  VoicePlatformSettings,
  VoiceProfile,
  VoiceProviderConfig,
  VoiceProviderKey,
  VoiceRecording,
  Voice,
  VoiceWorkflow,
} from "@/features/voice-platform/shared/models/types";
import { singleton, table, type MockDb } from "@/services/mock/core/tables";

/** voice_providers. `apiKey` is the secret (never returned by the API: views mask it). */
export interface VoiceProviderRow extends Omit<VoiceProviderConfig, "voiceCount" | "apiKeyMasked" | "usage"> {
  organizationId: string;
  apiKey: string | null;
}

/** voices. Favorites are per user. */
export interface VoiceRow extends Omit<Voice, "favorite"> {
  organizationId: string;
  favoritedBy: string[];
}

/** voice_profiles */
export interface VoiceProfileRow extends Omit<VoiceProfile, "voice" | "usedByAgents" | "createdBy" | "providerKey" | "providerId"> {
  organizationId: string;
  createdById: string | null;
}

/** voice_agents. `stats` are computed from voice_calls by the view. */
export interface VoiceAgentRow extends Omit<VoiceAgent, "department" | "voiceProfile" | "createdBy" | "stats"> {
  organizationId: string;
  createdById: string | null;
}

/** voice_clones. Progress advances with time while PROCESSING (see cloning module). */
export interface VoiceCloneRow extends Omit<VoiceClone, "createdBy" | "consent" | "samples"> {
  organizationId: string;
  createdById: string | null;
  consent: { confirmed: boolean; speakerName: string; confirmedById: string | null; confirmedAt: string | null };
  samples: CloneSample[];
}

/** voice_changer_presets */
export interface VoiceChangerPresetRow extends Omit<VoiceChangerPreset, "createdBy"> {
  organizationId: string;
  createdById: string | null;
}

/** voice_calls */
export interface VoiceCallRow extends Omit<VoiceCall, "agent"> {
  organizationId: string;
}

/** voice_sessions + voice_transcripts (turns) */
export interface VoiceConversationRow extends Omit<VoiceConversationDetail, "agent"> {
  organizationId: string;
  agentId: string | null;
}

/** voice_recordings */
export interface VoiceRecordingRow extends Omit<VoiceRecording, "agent"> {
  organizationId: string;
  agentId: string | null;
}

/** Knowledge sources a voice agent can use. */
export interface VoiceKnowledgeRow extends Omit<VoiceKnowledgeSource, "base" | "department" | "canEdit"> {
  organizationId: string;
  createdById?: string | null;
  baseId?: string | null;
}

/** voice_workflows */
export interface VoiceWorkflowRow extends Omit<VoiceWorkflow, "department" | "canEdit"> {
  organizationId: string;
  createdById?: string | null;
}

/** voice_analytics: one row per provider request (synthesis, transcription, cloning …). */
export interface VoiceUsageRow {
  id: string;
  organizationId: string;
  providerKey: VoiceProviderKey;
  kind: "tts" | "stream" | "stt" | "clone" | "preview" | "test";
  at: string;
  characters: number;
  audioSec: number;
  latencyMs: number;
  cost: number;
  success: boolean;
  errorCode: string | null;
  /** "provider" = real call through the gateway, "simulated" = demo mode. */
  mode: "provider" | "simulated";
  agentId: string | null;
  /** Provider requests the row stands for (history is stored as per-day roll-ups). Default 1. */
  requests?: number;
}

export const voiceTables = {
  providers: (db: MockDb) => table<VoiceProviderRow>(db, "voiceProviders"),
  voices: (db: MockDb) => table<VoiceRow>(db, "voices"),
  profiles: (db: MockDb) => table<VoiceProfileRow>(db, "voiceProfiles"),
  agents: (db: MockDb) => table<VoiceAgentRow>(db, "voiceAgents"),
  clones: (db: MockDb) => table<VoiceCloneRow>(db, "voiceClones"),
  presets: (db: MockDb) => table<VoiceChangerPresetRow>(db, "voiceChangerPresets"),
  calls: (db: MockDb) => table<VoiceCallRow>(db, "voiceCalls"),
  conversations: (db: MockDb) => table<VoiceConversationRow>(db, "voiceConversations"),
  recordings: (db: MockDb) => table<VoiceRecordingRow>(db, "voiceRecordings"),
  knowledge: (db: MockDb) => table<VoiceKnowledgeRow>(db, "voiceKnowledge"),
  workflows: (db: MockDb) => table<VoiceWorkflowRow>(db, "voiceWorkflows"),
  usage: (db: MockDb) => table<VoiceUsageRow>(db, "voiceUsage"),
};

/** Rows of one organization. */
export const ofOrg = <T extends { organizationId: string }>(rows: T[], organizationId: string) => rows.filter((r) => r.organizationId === organizationId);

/** Per-organization singletons: platform settings and the call engine configuration. */
export const voiceSingletons = {
  settings: (db: MockDb, organizationId: string, defaults: (orgId: string) => VoicePlatformSettings) =>
    singleton<VoicePlatformSettings>(db, "voiceSettings", organizationId, defaults),
  callEngine: (db: MockDb, organizationId: string, defaults: (orgId: string) => CallEngineConfig) =>
    singleton<CallEngineConfig>(db, "voiceCallEngine", organizationId, defaults),
};
