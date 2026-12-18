/**
 * The VoiceProvider interface: the only way the Voice Platform talks to a speech vendor.
 *
 *   Application → Voice Platform (controllers/services) → VoiceProviderManager → VoiceProvider → vendor API
 *
 * Adding a vendor (Azure, Google, Polly, OpenAI, Cartesia, Deepgram, the WaiveNexa engine) means
 * implementing this interface and registering a factory in voice-provider.registry.ts. Nothing in the
 * platform imports an adapter directly, and no business module calls a vendor.
 */
import type { VoiceProviderErrorCode } from '#modules/voice-platform/services/exceptions/voice-provider.error.js';

export type VoiceProviderKey = 'elevenlabs' | 'azure' | 'google' | 'polly' | 'openai' | 'cartesia' | 'deepgram' | 'waivenexa';
export const VOICE_PROVIDER_KEYS: readonly VoiceProviderKey[] = ['elevenlabs', 'azure', 'google', 'polly', 'openai', 'cartesia', 'deepgram', 'waivenexa'];

export type ProviderCapability = 'tts' | 'streaming' | 'stt' | 'cloning' | 'voice_library' | 'voice_changer' | 'ssml_breaks';
export type VoiceGender = 'male' | 'female' | 'neutral';
export type VoiceAge = 'young' | 'middle_aged' | 'old';
export type VoiceCategory = 'premade' | 'professional' | 'cloned' | 'generated' | 'community';
export type VoiceQuality = 'standard' | 'high' | 'studio';

/** Provider-neutral synthesis settings; adapters map what their vendor supports and ignore the rest. */
export interface VoiceSettings {
  /** Semitones, -12 … 12 */
  pitch: number;
  /** 0.5 … 2.0 (ElevenLabs accepts 0.7 … 1.2) */
  speed: number;
  /** 0 … 1 */
  stability: number;
  /** 0 … 1 (ElevenLabs similarity_boost) */
  similarity: number;
  /** 0 … 1 style exaggeration */
  style: number;
  /** 0 … 1 output gain */
  volume: number;
  /** Extra pause after each sentence, ms (0 … 2000) */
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
  emotion: 'neutral',
  speakerBoost: true,
};

export interface ProviderConfig {
  apiKey: string | null;
  baseUrl?: string;
  region?: string | null;
  model?: string;
  streamingModel?: string;
  sttModel?: string;
  outputFormat?: string;
  timeoutMs?: number;
  /** Injected for tests and custom runtimes. */
  fetch?: typeof fetch;
}

/** A voice as a provider describes it, normalized. */
export interface ProviderVoice {
  providerVoiceId: string;
  name: string;
  description: string;
  /** BCP 47 */
  language: string;
  languages: string[];
  gender: VoiceGender;
  age: VoiceAge;
  accent: string;
  category: VoiceCategory;
  speakingStyle: string;
  emotions: string[];
  quality: VoiceQuality;
  tags: string[];
  /** Raw vendor labels (accent, age, use case …) */
  labels: Record<string, string>;
  previewUrl: string | null;
}

export interface VoicePage {
  voices: ProviderVoice[];
  /** Opaque cursor for the next page, null when done */
  nextCursor: string | null;
}

export interface SynthesisRequest {
  text: string;
  providerVoiceId: string;
  settings?: Partial<VoiceSettings>;
  /** BCP 47; adapters convert to what the vendor expects. */
  language?: string;
  model?: string;
  outputFormat?: string;
  /** Surrounding text, for natural prosody across chunks of long text. */
  previousText?: string;
  nextText?: string;
  signal?: AbortSignal;
}

export interface SynthesizedAudio {
  audio: Buffer;
  contentType: string;
  characters: number;
  /** Request start to complete body */
  latencyMs: number;
  requestId: string | null;
}

export interface AudioStream {
  stream: ReadableStream<Uint8Array>;
  contentType: string;
  /** Time to response headers (first byte follows immediately) */
  latencyMs: number;
  requestId: string | null;
}

export interface CloneRequest {
  name: string;
  description?: string;
  files: { name: string; data: Blob }[];
  labels?: Record<string, string>;
  removeBackgroundNoise?: boolean;
}

export interface CloneResult {
  providerVoiceId: string;
  requiresVerification: boolean;
}

export interface CloneUpdate {
  name?: string;
  description?: string;
  labels?: Record<string, string>;
}

export interface ProviderHealthResult {
  status: 'healthy' | 'degraded' | 'down';
  message: string;
  latencyMs: number | null;
  quota: { used: number; limit: number; unit: string; resetsAt: string | null } | null;
}

export interface ProviderAccount {
  tier: string | null;
  charactersUsed: number | null;
  characterLimit: number | null;
  /** Feature flags the vendor reports for this account (null = unknown) */
  features: { instantCloning: boolean | null; professionalCloning: boolean | null };
  voiceLimit: number | null;
}

export interface ProviderConnectionResult {
  ok: boolean;
  message: string;
  latencyMs: number | null;
  account: ProviderAccount | null;
  /** Set when the check failed */
  errorCode?: VoiceProviderErrorCode;
}

export interface ApiKeyValidation {
  valid: boolean;
  message: string;
  /** True when the key works but lacks permission to read account details (restricted keys). */
  restricted: boolean;
}

/** In-process state of an adapter instance (no network call). */
export interface ProviderRuntimeStatus {
  key: VoiceProviderKey;
  name: string;
  initialized: boolean;
  hasCredentials: boolean;
  baseUrl: string | null;
  capabilities: ProviderCapability[];
}

/** Static description of a provider: catalog entry, defaults and list prices. */
export interface ProviderDefinition {
  key: VoiceProviderKey;
  name: string;
  description: string;
  capabilities: ProviderCapability[];
  /** True when an adapter is registered */
  available: boolean;
  docsUrl: string;
  defaultBaseUrl: string;
  /** Hosts a base URL may point at (credentials are never sent anywhere else) */
  allowedHosts: RegExp | null;
  defaultModel: string;
  defaultStreamingModel: string;
  defaultSttModel: string;
  defaultOutputFormat: string;
  outputFormats: string[];
  /** USD list prices for cost estimates until the provider reports spend */
  costPer1kChars: number;
  costPerSttMinute: number;
  models: { id: string; name: string; description: string }[];
  /** Longest text one synthesis call accepts */
  maxCharsPerRequest: number;
  /** Typical key prefix, used for a format warning */
  apiKeyHint: string;
  /** Environment variable with the platform key */
  envKey: string | null;
}

export interface VoiceProvider {
  readonly key: VoiceProviderKey;
  readonly name: string;
  readonly capabilities: ReadonlySet<ProviderCapability>;

  /** Validates configuration; must be called before any other method. Never calls the network. */
  initialize(config: ProviderConfig): Promise<void>;
  /** Is the key accepted by the vendor? Cheap call; distinguishes restricted keys. */
  validateApiKey(): Promise<ApiKeyValidation>;
  /** Full connection test with account details. Never throws. */
  testConnection(): Promise<ProviderConnectionResult>;
  /** Health with latency and quota. Never throws. */
  healthCheck(): Promise<ProviderHealthResult>;
  /** In-process state, no network. */
  providerStatus(): ProviderRuntimeStatus;

  listVoices(query?: { search?: string; pageSize?: number; cursor?: string | null }): Promise<VoicePage>;
  getVoice(providerVoiceId: string): Promise<ProviderVoice>;

  textToSpeech(request: SynthesisRequest): Promise<SynthesizedAudio>;
  streamSpeech(request: SynthesisRequest): Promise<AudioStream>;
  /** Short sample of a voice (the vendor's hosted preview when no text is given, else synthesized). */
  previewVoice(providerVoiceId: string, text?: string, signal?: AbortSignal): Promise<SynthesizedAudio>;

  createVoiceClone(request: CloneRequest): Promise<CloneResult>;
  updateVoiceClone(providerVoiceId: string, update: CloneUpdate): Promise<void>;
  deleteVoiceClone(providerVoiceId: string): Promise<void>;
}

/** Builds a fresh, uninitialized adapter. */
export interface VoiceProviderFactory {
  readonly definition: ProviderDefinition;
  create(): VoiceProvider;
}
