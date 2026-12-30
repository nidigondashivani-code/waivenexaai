/**
 * Voice Platform contract: the shapes the UI, the mock API and (later) the voice service share.
 * Mirrors the Prisma models in prisma/schema.prisma (Voice*).
 *
 * Business modules (AI Receptionist, AI Sales Agent …) only ever see these types and the
 * `/organizations/:orgId/voice/*` API. Nothing here mentions a specific vendor SDK.
 */
import type { UserSummary } from "@/shared/models/types";

export type { Paginated, ListQuery, UserSummary } from "@/shared/models/types";

/* ------------------------------------------------------------------ Providers */

/** Every provider the platform knows. Only those with an adapter in the registry are usable. */
export type VoiceProviderKey = "elevenlabs" | "azure" | "google" | "polly" | "openai" | "cartesia" | "deepgram" | "waivenexa";

export type ProviderCapability = "tts" | "streaming" | "stt" | "cloning" | "voice_library" | "voice_changer" | "ssml_breaks";

/**
 * `live`: credentials are stored and the connection test passed. `demo`: no credentials yet, so
 * the platform runs on the seeded catalog and simulated (in-browser) speech.
 */
export type ProviderMode = "live" | "demo";
export type ProviderStatus = "CONNECTED" | "DEMO" | "ERROR" | "DISABLED";
export type HealthLevel = "healthy" | "degraded" | "down" | "unknown";

export interface ProviderHealth {
  status: HealthLevel;
  message: string;
  latencyMs: number | null;
  checkedAt: string | null;
  /** Provider quota when the API reports it (ElevenLabs: characters per month). */
  quota?: { used: number; limit: number; unit: string; resetsAt: string | null } | null;
}

export interface ProviderUsage {
  requestsThisMonth: number;
  charactersThisMonth: number;
  audioSecondsThisMonth: number;
  costThisMonth: number;
  errorRate: number;
}

/** A registered provider (voice_providers). */
export interface VoiceProviderConfig {
  id: string;
  key: VoiceProviderKey;
  name: string;
  description: string;
  status: ProviderStatus;
  mode: ProviderMode;
  enabled: boolean;
  isDefault: boolean;
  capabilities: ProviderCapability[];
  /** e.g. "sk_••••3f9a"; never the secret itself. */
  apiKeyMasked: string | null;
  apiKeyUpdatedAt: string | null;
  baseUrl: string;
  region: string | null;
  /** Default synthesis model (ElevenLabs: eleven_multilingual_v2). */
  model: string;
  streamingModel: string;
  sttModel: string;
  outputFormat: string;
  timeoutMs: number;
  /** Cost in USD per 1,000 characters synthesized; used for cost analytics. */
  costPer1kChars: number;
  costPerSttMinute: number;
  health: ProviderHealth;
  usage: ProviderUsage;
  voiceCount: number;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Entry of the provider catalog: what can be registered, including future providers. */
export interface ProviderCatalogEntry {
  key: VoiceProviderKey;
  name: string;
  description: string;
  capabilities: ProviderCapability[];
  /** True when an adapter is implemented. Others are shown as "coming soon". */
  available: boolean;
  docsUrl: string;
  defaultBaseUrl: string;
  defaultModel: string;
  models: { id: string; name: string; description: string }[];
  registered: boolean;
}

export interface RegisterProviderInput {
  key: VoiceProviderKey;
  apiKey?: string;
  baseUrl?: string;
  region?: string | null;
  model?: string;
}

export interface UpdateProviderInput {
  baseUrl?: string;
  region?: string | null;
  model?: string;
  streamingModel?: string;
  sttModel?: string;
  outputFormat?: string;
  timeoutMs?: number;
  costPer1kChars?: number;
  costPerSttMinute?: number;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
  latencyMs: number | null;
  /** Account details the provider returned (tier, quota). */
  account?: { tier: string | null; charactersUsed: number | null; characterLimit: number | null } | null;
  checkedAt: string;
}

/** Result of `PUT /voice/providers/:id/api-key`: the key is stored, then the connection is tested. */
export interface ProviderApiKeyResult {
  provider: VoiceProviderConfig;
  test: ConnectionTestResult;
  /** Non-blocking hint, e.g. the key does not look like an ElevenLabs key. */
  warning: string | null;
}

/** Result of `POST /voice/providers/:id/sync`. */
export interface ProviderSyncResult {
  provider: VoiceProviderConfig;
  added: number;
  updated: number;
  removed: number;
  total: number;
}

/* -------------------------------------------------------------------- Voices */

export type VoiceGender = "male" | "female" | "neutral";
export type VoiceAge = "young" | "middle_aged" | "old";
export type VoiceCategory = "premade" | "professional" | "cloned" | "generated" | "community";
export type VoiceQuality = "standard" | "high" | "studio";
export type CloneStatus = "none" | "processing" | "ready" | "failed";

/** A voice of the library (voices). */
export interface Voice {
  id: string;
  providerId: string;
  providerKey: VoiceProviderKey;
  /** The provider's own id. Seeded demo voices use `demo_*` ids until synced from a live provider. */
  providerVoiceId: string;
  name: string;
  description: string;
  /** Primary language, BCP 47 (e.g. "en-US"). */
  language: string;
  languages: string[];
  gender: VoiceGender;
  age: VoiceAge;
  accent: string;
  emotions: string[];
  speakingStyle: string;
  category: VoiceCategory;
  cloneStatus: CloneStatus;
  quality: VoiceQuality;
  tags: string[];
  previewText: string;
  /** Provider-hosted sample, when the provider has one. */
  previewUrl: string | null;
  favorite: boolean;
  /** True when the voice came from a live provider sync (real synthesis possible). */
  synced: boolean;
  usageCount: number;
  createdAt: string;
}

export interface VoiceRef {
  id: string;
  name: string;
  gender: VoiceGender;
  language: string;
  accent: string;
  providerKey: VoiceProviderKey;
}

export interface VoiceLibraryFacets {
  languages: string[];
  accents: string[];
  emotions: string[];
  styles: string[];
  tags: string[];
  providers: { key: VoiceProviderKey; name: string }[];
}

/* ------------------------------------------------------------ Synthesis */

/** Provider-neutral synthesis settings. Adapters map what they support and ignore the rest. */
export interface VoiceSettings {
  /** Semitones, -12 … 12 (applied by providers that support it, or by the voice changer). */
  pitch: number;
  /** 0.5 … 2.0 */
  speed: number;
  /** 0 … 1 */
  stability: number;
  /** 0 … 1 (ElevenLabs similarity_boost) */
  similarity: number;
  /** 0 … 1 style exaggeration */
  style: number;
  /** 0 … 1 output gain */
  volume: number;
  /** Extra pause after each sentence, ms (0 … 2000). */
  pauseMs: number;
  emotion: string;
  speakerBoost: boolean;
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  pitch: 0,
  speed: 1,
  stability: 0.5,
  similarity: 0.75,
  style: 0,
  volume: 0.9,
  pauseMs: 0,
  emotion: "neutral",
  speakerBoost: true,
};

export interface PronunciationRule {
  id: string;
  /** Text as written, e.g. "GAVOX AI" */
  term: string;
  /** How to say it: an alias ("gavox A I") or a phoneme string. */
  replacement: string;
  type: "alias" | "phoneme";
  alphabet: "ipa" | "cmu" | null;
  caseSensitive: boolean;
}

export interface SpeechRequest {
  text: string;
  /** Either a library voice or a profile (profile settings win). */
  voiceId?: string;
  profileId?: string;
  settings?: Partial<VoiceSettings>;
  language?: string;
}

/**
 * Result of `POST /voice/speech`. `provider`: real audio from the provider (`audioUrl` plays it).
 * `simulated`: no live provider for this voice, so the browser speaks it (see useVoicePlayer).
 */
export interface SpeechResult {
  mode: "provider" | "simulated";
  audioUrl: string | null;
  contentType: string | null;
  text: string;
  voice: VoiceRef;
  settings: VoiceSettings;
  characters: number;
  latencyMs: number;
  providerKey: VoiceProviderKey;
  /** Why the result is simulated, shown as a hint. */
  note: string | null;
}

/* ------------------------------------------------------------ Profiles */

/** A reusable voice configuration (voice_profiles). */
export interface VoiceProfile {
  id: string;
  departmentId?: string | null;
  department?: { id: string; name: string } | null;
  /** False = switched off by the organization owner. */
  enabled?: boolean;
  /** The signed-in person may change it (their sector's, their own, or they are an owner). */
  canEdit?: boolean;
  name: string;
  description: string;
  providerId: string;
  providerKey: VoiceProviderKey;
  voiceId: string;
  voice: VoiceRef | null;
  language: string;
  accent: string;
  settings: VoiceSettings;
  pronunciation: PronunciationRule[];
  isDefault: boolean;
  usedByAgents: number;
  createdBy: UserSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface VoiceProfileInput {
  name: string;
  description?: string;
  voiceId: string;
  language: string;
  accent?: string;
  settings: VoiceSettings;
  pronunciation?: PronunciationRule[];
  isDefault?: boolean;
  departmentId?: string | null;
}

/* ------------------------------------------------------------ Agents */

export type AgentStatus = "DRAFT" | "TESTING" | "PUBLISHED" | "PAUSED" | "ARCHIVED";
export type AgentPersonality = "professional" | "friendly" | "sales" | "formal" | "technical" | "custom";
export type DeploymentChannel = "website" | "phone" | "whatsapp" | "crm" | "slack" | "teams" | "api";
/** The business modules built on the Voice Platform: each is a template for an agent. */
export type AgentTemplate =
  | "receptionist"
  | "sales"
  | "support"
  | "recruiter"
  | "interviewer"
  | "appointments"
  | "collections"
  | "reminders"
  | "healthcare"
  | "banking"
  | "custom";

export interface AgentAvatar {
  kind: "initials" | "emoji";
  value: string;
  /** Tailwind-friendly hex color for the tile. */
  color: string;
}

export interface TransferRule {
  id: string;
  /** What triggers it, e.g. "intent:billing" or "keyword:manager" */
  when: string;
  /** Destination: department, team, phone number or another agent. */
  target: string;
  targetType: "department" | "team" | "phone" | "agent";
  warm: boolean;
}

export interface AgentTestResult {
  kind: "voice" | "conversation" | "stress";
  status: "passed" | "warning" | "failed";
  score: number;
  ranAt: string;
  metrics: { label: string; value: string }[];
  /** Conversation simulation transcript. */
  transcript?: { speaker: "agent" | "customer"; text: string; latencyMs?: number }[];
  notes: string[];
}

/** An AI voice employee (voice_agents). */
export interface VoiceAgent {
  id: string;
  name: string;
  description: string;
  avatar: AgentAvatar;
  departmentId: string | null;
  department: { id: string; name: string } | null;
  /** False = switched off by the organization owner. */
  enabled?: boolean;
  /** The signed-in person may change it (their sector's, their own, or they are an owner). */
  canEdit?: boolean;
  /** Job role, e.g. "Front desk receptionist" */
  role: string;
  template: AgentTemplate;
  businessCategory: string;
  voiceProfileId: string | null;
  voiceProfile: { id: string; name: string; voiceName: string | null; enabled?: boolean } | null;
  personality: {
    preset: AgentPersonality;
    /** Custom instructions (always used for "custom", appended otherwise). */
    modelConfig?: { model: string; fallback: string | null; context: number; temperature: number; maxTokens: number };
    instructions: string;
    greeting: string;
    traits: string[];
  };
  languages: { primary: string; secondary: string[]; autoDetect: boolean; translation: boolean };
  knowledge: {
    sourceIds: string[];
    faqs: boolean;
    documents: boolean;
    policies: boolean;
    websiteUrl: string | null;
  };
  memory: { conversation: boolean; customer: boolean; organization: boolean; retentionDays: number };
  workflow: {
    workflowId: string | null;
    businessHoursOnly: boolean;
    afterHours: "voicemail" | "message" | "transfer" | "ai";
    escalation: { enabled: boolean; negativeSentiment: boolean; keywords: string[]; target: string };
    transferRules: TransferRule[];
    actions: string[];
  };
  deployment: { channels: DeploymentChannel[]; phoneNumber: string | null; websiteDomain: string | null };
  tests: AgentTestResult[];
  status: AgentStatus;
  /** Highest wizard step completed (1 … 10). */
  wizardStep: number;
  version: number;
  publishedAt: string | null;
  stats: { callsToday: number; totalCalls: number; avgDurationSec: number; successRate: number; csat: number };
  createdBy: UserSummary | null;
  createdAt: string;
  updatedAt: string;
}

/** Body of create/update: any subset of the editable fields (the wizard saves step by step). */
export type VoiceAgentInput = Partial<
  Pick<
    VoiceAgent,
    "name" | "description" | "avatar" | "departmentId" | "role" | "template" | "businessCategory" | "voiceProfileId" | "personality" | "languages" | "knowledge" | "memory" | "workflow" | "deployment" | "wizardStep"
  >
>;

/** `POST /voice/agents/:id/respond`: one answer of the agent. */
export interface AgentReply {
  agentId: string;
  message: string;
  reply: string;
  language: string;
  handoff: boolean;
  sources: { documentId: string; title: string }[];
  audio: { mode: "provider" | "simulated"; audioUrl: string | null; contentType?: string | null; latencyMs: number; providerKey: VoiceProviderKey; note: string | null } | null;
  audioError?: { status: number; code: string; message: string };
}

/* ------------------------------------------------------------ Sectors */

/** A department the signed-in person builds agents for. */
export interface VoiceSector {
  id: string;
  name: string;
  description: string | null;
  memberCount: number;
  agents: number;
  publishedAgents: number;
  voiceProfiles: number;
  knowledgeSources: number;
}

export interface VoiceSectors {
  /** Owners work in every department. */
  everySector: boolean;
  defaultSectorId: string | null;
  items: VoiceSector[];
}

/* ------------------------------------------------------------ Cloning */

export type CloneJobStatus = "PROCESSING" | "READY" | "FAILED";

export interface CloneSample {
  id: string;
  name: string;
  durationSec: number;
  sizeBytes: number;
  source: "upload" | "recording";
}

/** A cloned voice (voice_clones). When READY it also appears in the library (`voiceId`). */
export interface VoiceClone {
  id: string;
  departmentId?: string | null;
  department?: { id: string; name: string } | null;
  /** False = switched off by the organization owner. */
  enabled?: boolean;
  /** The signed-in person may change it (their sector's, their own, or they are an owner). */
  canEdit?: boolean;
  name: string;
  description: string;
  providerId: string;
  providerKey: VoiceProviderKey;
  providerVoiceId: string | null;
  voiceId: string | null;
  type: "instant" | "professional";
  status: CloneJobStatus;
  progress: number;
  stage: string;
  samples: CloneSample[];
  detectedLanguage: string | null;
  qualityScore: number | null;
  qualityNotes: string[];
  consent: { confirmed: boolean; speakerName: string; confirmedBy: UserSummary | null; confirmedAt: string | null };
  permissions: { visibility: "private" | "team" | "organization"; userIds: string[] };
  error: string | null;
  createdBy: UserSummary | null;
  createdAt: string;
  readyAt: string | null;
}

/* ------------------------------------------------------------ Voice changer */

export interface VoiceChangerSettings {
  pitch: number;
  speed: number;
  tone: "neutral" | "warm" | "bright" | "deep" | "soft";
  emotion: string;
  gender: "none" | "masculine" | "feminine";
  age: "none" | "younger" | "older";
  accent: string | null;
  /** 0 … 1 */
  noiseReduction: number;
  echoRemoval: boolean;
  /** 0 … 1 */
  enhancement: number;
  /** 0 … 1 */
  stability?: number;
  /** 0 … 1 */
  similarity?: number;
  /** 0 … 1 */
  energy?: number;
  /** 0 … 1 */
  clarity?: number;
  /** 0 … 1 */
  accentStrength?: number;
  voiceStyle?: "conversational" | "narration" | "support" | "sales" | "formal";
}

export interface VoiceChangerPreset {
  id: string;
  name: string;
  description: string;
  settings: VoiceChangerSettings;
  targetVoiceId: string | null;
  isDefault: boolean;
  createdBy: UserSummary | null;
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------------------------------------ Calls */

export type CallDirection = "inbound" | "outbound";
export type CallStatus = "SCHEDULED" | "QUEUED" | "RINGING" | "IN_PROGRESS" | "COMPLETED" | "MISSED" | "FAILED" | "VOICEMAIL" | "TRANSFERRED";
export type Sentiment = "positive" | "neutral" | "negative";

/** A call (voice_calls). Telephony is simulated until a carrier adapter is added. */
export interface VoiceCall {
  id: string;
  direction: CallDirection;
  status: CallStatus;
  agentId: string | null;
  agent: { id: string; name: string } | null;
  from: string;
  to: string;
  customer: { name: string; phone: string };
  queuedAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  scheduledAt: string | null;
  durationSec: number;
  waitSec: number;
  outcome: string | null;
  transferredTo: string | null;
  attempts: number;
  recordingId: string | null;
  conversationId: string | null;
  sentiment: Sentiment | null;
  language: string;
  providerKey: VoiceProviderKey;
  cost: number;
  createdAt: string;
}

export interface CallRoutingRule {
  id: string;
  name: string;
  /** e.g. "number:+1 415 …", "language:hi-IN", "intent:billing", "vip" */
  condition: string;
  agentId: string | null;
  priority: number;
  enabled: boolean;
}

/** Call engine configuration (part of voice_settings). */
export interface CallEngineConfig {
  routing: CallRoutingRule[];
  defaultAgentId: string | null;
  businessHours: { timezone: string; days: { day: number; open: string; close: string; closed: boolean }[] };
  afterHours: "voicemail" | "ai" | "forward";
  forwardNumber: string | null;
  fallback: { agentId: string | null; message: string; humanNumber: string | null };
  retry: { enabled: boolean; maxAttempts: number; intervalMinutes: number; onStatuses: CallStatus[] };
  voicemail: { enabled: boolean; greeting: string; transcribe: boolean; notifyEmail: string | null };
  recording: { enabled: boolean; announce: boolean };
  queue: { maxWaitSec: number; holdMessage: string; maxSize: number };
}

/* ------------------------------------------------------------ Conversations */

export interface ConversationTurn {
  id: string;
  speaker: "agent" | "customer" | "system";
  text: string;
  /** Offset from the start of the conversation. */
  atMs: number;
  durationMs: number;
  sentiment: Sentiment | null;
  intent: string | null;
  /** Agent turns: time from end of customer speech to first audio. */
  latencyMs: number | null;
}

export interface AiDecision {
  id: string;
  atMs: number;
  type: "knowledge_search" | "tool_call" | "api_call" | "transfer" | "escalation" | "intent" | "response";
  label: string;
  detail: string;
  durationMs: number;
  success: boolean;
}

/** A conversation (voice_sessions + voice_transcripts). */
export interface VoiceConversation {
  id: string;
  callId: string | null;
  agent: { id: string; name: string } | null;
  customer: { name: string; phone: string | null };
  channel: DeploymentChannel;
  status: "ACTIVE" | "ENDED" | "ESCALATED";
  startedAt: string;
  endedAt: string | null;
  durationSec: number;
  language: string;
  sentiment: { overall: Sentiment; score: number };
  intents: { name: string; confidence: number }[];
  entities: { type: string; value: string }[];
  summary: string;
  avgResponseMs: number;
  escalated: boolean;
  escalationReason: string | null;
  turnCount: number;
}

export interface VoiceConversationDetail extends VoiceConversation {
  turns: ConversationTurn[];
  decisions: AiDecision[];
  sentimentTimeline: { atMs: number; score: number }[];
  recordingId: string | null;
}

/* ------------------------------------------------------------ Recordings */

export interface VoiceRecording {
  id: string;
  callId: string | null;
  conversationId: string | null;
  agent: { id: string; name: string } | null;
  customer: { name: string; phone: string | null };
  durationSec: number;
  sizeBytes: number;
  format: "mp3" | "wav";
  channels: "mono" | "stereo";
  transcriptAvailable: boolean;
  redacted: boolean;
  createdAt: string;
  retentionUntil: string | null;
}

/* ------------------------------------------------------------ Knowledge */

export type KnowledgeSourceType = "knowledge_base" | "document" | "faq" | "policy" | "database" | "api" | "workflow" | "rag";

export interface VoiceKnowledgeSource {
  id: string;
  departmentId?: string | null;
  department?: { id: string; name: string } | null;
  /** False = switched off by the organization owner. */
  enabled?: boolean;
  /** The signed-in person may change it (their sector's, their own, or they are an owner). */
  canEdit?: boolean;
  /** The knowledge base agents answer from when this source is attached. */
  base?: { id: string; name: string; archived: boolean } | null;
  name: string;
  type: KnowledgeSourceType;
  description: string;
  status: "SYNCED" | "SYNCING" | "ERROR" | "PENDING";
  itemCount: number;
  /** Shown per type: "142 articles", "12 endpoints" … */
  itemLabel: string;
  lastSyncedAt: string | null;
  agentIds: string[];
  config: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------------------------------------ Workflows */

export type WorkflowStepType =
  | "agent_input"
  | "knowledge_search"
  | "tool"
  | "api_call"
  | "crm"
  | "calendar"
  | "email"
  | "whatsapp"
  | "generate_response"
  | "voice_output";

export interface WorkflowStep {
  id: string;
  type: WorkflowStepType;
  label: string;
  enabled: boolean;
  config: Record<string, string | number | boolean>;
}

/** A voice workflow (voice_workflows). */
export interface VoiceWorkflow {
  id: string;
  departmentId?: string | null;
  department?: { id: string; name: string } | null;
  canEdit?: boolean;
  name: string;
  description: string;
  status: "ACTIVE" | "DRAFT" | "PAUSED";
  steps: WorkflowStep[];
  agentIds: string[];
  stats: { runsToday: number; successRate: number; avgLatencyMs: number };
  createdAt: string;
  updatedAt: string;
}

export interface WorkflowRunTrace {
  workflowId: string;
  input: string;
  output: string;
  totalMs: number;
  steps: { stepId: string; type: WorkflowStepType; label: string; status: "ok" | "skipped" | "error"; durationMs: number; detail: string }[];
}

/* ------------------------------------------------------------ Settings */

export interface VoicePlatformSettings {
  defaultProviderId: string | null;
  defaultLanguage: string;
  fallbackVoiceId: string | null;
  fallbackProviderId: string | null;
  recording: { enabled: boolean; announce: boolean; retentionDays: number; redactPii: boolean; format: "mp3" | "wav" };
  streaming: { enabled: boolean; latencyOptimization: number; outputFormat: string; chunkMs: number };
  cache: { enabled: boolean; ttlHours: number; maxSizeMb: number; usedMb: number };
  pronunciation: PronunciationRule[];
  policies: {
    requireCloneConsent: boolean;
    aiDisclosure: boolean;
    disclosureMessage: string;
    profanityFilter: boolean;
    blockedWords: string[];
    maxCallMinutes: number;
    allowedLanguages: string[];
  };
  updatedAt: string;
}

/* ------------------------------------------------------------ Analytics & dashboard */

export type AnalyticsRange = "7d" | "30d" | "90d";

export interface VoiceAnalytics {
  range: AnalyticsRange;
  totals: {
    calls: number;
    successRate: number;
    avgDurationSec: number;
    csat: number;
    escalations: number;
    transfers: number;
    minutes: number;
    characters: number;
    cost: number;
    avgLatencyMs: number;
    errorRate: number;
  };
  /** Change vs the previous period, in percent. */
  deltas: { calls: number; successRate: number; avgDurationSec: number; csat: number; cost: number; avgLatencyMs: number };
  series: { date: string; calls: number; successful: number; escalations: number; transfers: number; minutes: number; cost: number; latencyMs: number; errors: number }[];
  outcomes: { label: string; value: number }[];
  byProvider: { providerKey: VoiceProviderKey; name: string; requests: number; characters: number; cost: number; avgLatencyMs: number; errorRate: number }[];
  topAgents: { agentId: string; name: string; calls: number; successRate: number; csat: number; avgDurationSec: number }[];
  byLanguage: { language: string; calls: number }[];
  errors: { code: string; message: string; count: number }[];
}

export interface VoiceDashboard {
  activeAgents: number;
  totalAgents: number;
  providers: { total: number; connected: number; demo: number };
  availableVoices: number;
  profiles: number;
  callsToday: number;
  callsYesterday: number;
  avgCallDurationSec: number;
  voiceMinutes: { used: number; limit: number };
  languages: string[];
  pendingCalls: number;
  activeConversations: number;
  clones: { total: number; processing: number };
  storageUsedBytes: number;
  apiHealth: { providerKey: VoiceProviderKey; name: string; status: HealthLevel; latencyMs: number | null }[];
  cost: { today: number; month: number; projected: number; byDay: { date: string; cost: number }[] };
  callsByHour: { hour: number; calls: number }[];
  recentCalls: VoiceCall[];
}
