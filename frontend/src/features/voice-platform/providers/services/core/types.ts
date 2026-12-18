/**
 * The VoiceProvider interface: the only way the platform talks to a speech vendor.
 *
 * Framework-free on purpose (no React): the backend voice gateway runs the same adapters, and they
 * can move unchanged into the voice service / packages/voice-sdk later.
 */
import type { ProviderCapability, VoiceAge, VoiceCategory, VoiceGender, VoiceProviderKey, VoiceQuality, VoiceSettings } from "@/features/voice-platform/shared/models/types";

export interface ProviderConfig {
  apiKey: string | null;
  baseUrl?: string;
  region?: string | null;
  model?: string;
  streamingModel?: string;
  sttModel?: string;
  outputFormat?: string;
  timeoutMs?: number;
  /** Injected for tests and for runtimes with a custom fetch. */
  fetch?: typeof fetch;
}

/** A voice as a provider describes it, normalized. */
export interface ProviderVoice {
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

export interface SynthesisRequest {
  text: string;
  providerVoiceId: string;
  settings?: Partial<VoiceSettings>;
  /** BCP 47; adapters convert to what the vendor expects. */
  language?: string;
  model?: string;
  outputFormat?: string;
  signal?: AbortSignal;
}

export interface SynthesizedAudio {
  audio: ArrayBuffer;
  contentType: string;
  characters: number;
  latencyMs: number;
  requestId: string | null;
}

export interface AudioStream {
  stream: ReadableStream<Uint8Array>;
  contentType: string;
  /** Time to first byte. */
  latencyMs: number;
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

export interface TranscriptionRequest {
  audio: Blob;
  fileName?: string;
  language?: string;
  diarize?: boolean;
}

export interface Transcription {
  text: string;
  language: string | null;
  languageProbability: number | null;
  words: { text: string; startSec: number; endSec: number; speaker: string | null }[];
}

export interface ProviderHealthResult {
  status: "healthy" | "degraded" | "down";
  message: string;
  latencyMs: number | null;
  quota: { used: number; limit: number; unit: string; resetsAt: string | null } | null;
}

export interface ProviderConnectionResult {
  ok: boolean;
  message: string;
  latencyMs: number | null;
  account: { tier: string | null; charactersUsed: number | null; characterLimit: number | null } | null;
}

export interface VoiceProvider {
  readonly key: VoiceProviderKey;
  readonly name: string;
  readonly capabilities: ReadonlySet<ProviderCapability>;

  /** Validates configuration; must be called before any other method. */
  initialize(config: ProviderConfig): Promise<void>;
  testConnection(): Promise<ProviderConnectionResult>;
  getVoices(query?: { search?: string; limit?: number }): Promise<ProviderVoice[]>;
  getVoice(providerVoiceId: string): Promise<ProviderVoice>;
  createVoiceClone(request: CloneRequest): Promise<CloneResult>;
  deleteVoiceClone(providerVoiceId: string): Promise<void>;
  textToSpeech(request: SynthesisRequest): Promise<SynthesizedAudio>;
  streamSpeech(request: SynthesisRequest): Promise<AudioStream>;
  speechToText(request: TranscriptionRequest): Promise<Transcription>;
  /** Short sample of a voice (the provider's hosted preview or a synthesized one). */
  previewVoice(providerVoiceId: string, text?: string): Promise<SynthesizedAudio>;
  healthCheck(): Promise<ProviderHealthResult>;
}

/** Constructs a fresh, uninitialized adapter. Registered per provider key. */
export type VoiceProviderFactory = () => VoiceProvider;
