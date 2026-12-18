/**
 * The contract of the stateless voice gateway (`/voice/gateway/:providerKey/*`): one adapter per
 * vendor, initialized per request with the credentials the caller forwards. Ported unchanged from
 * the web app's gateway (frontend/modules/voice-platform/providers/core/types.ts) so the browser
 * client keeps working against this API.
 */
import type {
  ProviderCapability,
  VoiceAge,
  VoiceCategory,
  VoiceGender,
  VoiceProviderKey,
  VoiceQuality,
  VoiceSettings,
} from '#modules/voice-platform/models/interfaces/voice-provider.interface.js';

export interface GatewayProviderConfig {
  apiKey: string | null;
  baseUrl?: string;
  model?: string;
  streamingModel?: string;
  sttModel?: string;
  outputFormat?: string;
  timeoutMs?: number;
  /** Injected for tests and custom runtimes. */
  fetch?: typeof fetch;
}

/** A voice as the gateway returns it (no raw vendor labels, unlike the platform's ProviderVoice). */
export interface GatewayVoice {
  providerVoiceId: string;
  name: string;
  description: string;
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
  previewUrl: string | null;
}

export interface GatewaySynthesisRequest {
  text: string;
  providerVoiceId: string;
  settings?: Partial<VoiceSettings>;
  /** BCP 47; adapters convert to what the vendor expects. */
  language?: string;
  model?: string;
  outputFormat?: string;
  signal?: AbortSignal;
}

export interface GatewayAudio {
  audio: ArrayBuffer;
  contentType: string;
  characters: number;
  latencyMs: number;
  requestId: string | null;
}

export interface GatewayAudioStream {
  stream: ReadableStream<Uint8Array>;
  contentType: string;
  /** Time to first byte. */
  latencyMs: number;
}

export interface GatewayCloneRequest {
  name: string;
  description?: string;
  files: { name: string; data: Blob }[];
  labels?: Record<string, string>;
  removeBackgroundNoise?: boolean;
}

export interface GatewayCloneResult {
  providerVoiceId: string;
  requiresVerification: boolean;
}

export interface GatewayTranscriptionRequest {
  audio: Blob;
  fileName?: string;
  language?: string;
  diarize?: boolean;
}

export interface GatewayTranscription {
  text: string;
  language: string | null;
  languageProbability: number | null;
  words: { text: string; startSec: number; endSec: number; speaker: string | null }[];
}

export interface GatewayHealthResult {
  status: 'healthy' | 'degraded' | 'down';
  message: string;
  latencyMs: number | null;
  quota: { used: number; limit: number; unit: string; resetsAt: string | null } | null;
}

export interface GatewayConnectionResult {
  ok: boolean;
  message: string;
  latencyMs: number | null;
  account: { tier: string | null; charactersUsed: number | null; characterLimit: number | null } | null;
}

export interface GatewayVoiceProvider {
  readonly key: VoiceProviderKey;
  readonly name: string;
  readonly capabilities: ReadonlySet<ProviderCapability>;

  /** Validates configuration; must be called before any other method. */
  initialize(config: GatewayProviderConfig): Promise<void>;
  testConnection(): Promise<GatewayConnectionResult>;
  getVoices(query?: { search?: string; limit?: number }): Promise<GatewayVoice[]>;
  getVoice(providerVoiceId: string): Promise<GatewayVoice>;
  createVoiceClone(request: GatewayCloneRequest): Promise<GatewayCloneResult>;
  deleteVoiceClone(providerVoiceId: string): Promise<void>;
  textToSpeech(request: GatewaySynthesisRequest): Promise<GatewayAudio>;
  streamSpeech(request: GatewaySynthesisRequest): Promise<GatewayAudioStream>;
  speechToText(request: GatewayTranscriptionRequest): Promise<GatewayTranscription>;
  /** Short sample of a voice (the provider's hosted preview or a synthesized one). */
  previewVoice(providerVoiceId: string, text?: string): Promise<GatewayAudio>;
  healthCheck(): Promise<GatewayHealthResult>;
}

/* ------------------------------------------------------------ controller ↔ service */

/** One gateway call, independent of the HTTP framework. */
export interface GatewayCall {
  method: string;
  /** Path after `/voice/gateway/`, e.g. ["elevenlabs", "voices", "abc"]. */
  segments: string[];
  header(name: string): string | undefined;
  query(name: string): string | undefined;
  /** The JSON body; rejects (SyntaxError) when it is not JSON. */
  json(): Promise<unknown>;
  /** The multipart (or urlencoded) body. */
  formData(): Promise<FormData>;
}

export type GatewayReply =
  | { kind: 'json'; status: number; body: unknown }
  | { kind: 'audio'; data: ArrayBuffer; contentType: string; characters: number; latencyMs: number }
  | { kind: 'stream'; stream: ReadableStream<Uint8Array>; contentType: string; latencyMs: number };
