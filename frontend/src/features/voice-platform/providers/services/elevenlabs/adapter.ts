/**
 * ElevenLabs adapter: implements VoiceProvider over the ElevenLabs REST API
 * (https://elevenlabs.io/docs/api-reference). Plain fetch, no SDK, so nothing else in the platform
 * depends on ElevenLabs.
 */
import type { ProviderCapability } from "@/features/voice-platform/shared/models/types";
import { getProviderDefinition } from "../catalog";
import { VoiceProviderError } from "../core/errors";
import { applySentencePauses, languageCode } from "../core/text";
import type {
  AudioStream,
  CloneRequest,
  CloneResult,
  ProviderConfig,
  ProviderConnectionResult,
  ProviderHealthResult,
  ProviderVoice,
  SynthesisRequest,
  SynthesizedAudio,
  Transcription,
  TranscriptionRequest,
  VoiceProvider,
} from "../core/types";
import { errorDetail, toProviderVoice, toVoiceSettings, type ElevenLabsVoice } from "./mapper";

const DEF = getProviderDefinition("elevenlabs")!;
const PREVIEW_TEXT = "Hi there! This is a quick preview of my voice. How can I help you today?";
/** Models that accept `language_code`. */
const LANGUAGE_ENFORCING = /v2_5|v3/;

interface Subscription {
  tier?: string;
  character_count?: number;
  character_limit?: number;
  next_character_count_reset_unix?: number;
}

export class ElevenLabsProvider implements VoiceProvider {
  readonly key = "elevenlabs" as const;
  readonly name = DEF.name;
  readonly capabilities: ReadonlySet<ProviderCapability> = new Set(DEF.capabilities);

  private config: Required<Omit<ProviderConfig, "region" | "fetch" | "apiKey">> & { apiKey: string; fetch: typeof fetch } = null!;

  async initialize(config: ProviderConfig): Promise<void> {
    const apiKey = config.apiKey?.trim();
    if (!apiKey) throw new VoiceProviderError("MISSING_CREDENTIALS", "Add an ElevenLabs API key to use live voices.", 400);
    this.config = {
      apiKey,
      baseUrl: (config.baseUrl || DEF.defaultBaseUrl).replace(/\/+$/, ""),
      model: config.model || DEF.defaultModel,
      streamingModel: config.streamingModel || DEF.defaultStreamingModel,
      sttModel: config.sttModel || DEF.defaultSttModel,
      outputFormat: config.outputFormat || DEF.defaultOutputFormat,
      timeoutMs: config.timeoutMs ?? 30_000,
      fetch: config.fetch ?? ((...args) => fetch(...args)),
    };
  }

  /* ---------------------------------------------------------------- account */

  async testConnection(): Promise<ProviderConnectionResult> {
    const started = Date.now();
    try {
      const sub = await this.json<Subscription>("GET", "/v1/user/subscription");
      return {
        ok: true,
        message: `Connected to ElevenLabs${sub.tier ? ` (${sub.tier} plan)` : ""}.`,
        latencyMs: Date.now() - started,
        account: { tier: sub.tier ?? null, charactersUsed: sub.character_count ?? null, characterLimit: sub.character_limit ?? null },
      };
    } catch (e) {
      const err = e instanceof VoiceProviderError ? e : new VoiceProviderError("PROVIDER_ERROR", String(e));
      return { ok: false, message: err.message, latencyMs: Date.now() - started, account: null };
    }
  }

  async healthCheck(): Promise<ProviderHealthResult> {
    const started = Date.now();
    try {
      const sub = await this.json<Subscription>("GET", "/v1/user/subscription");
      const latencyMs = Date.now() - started;
      const used = sub.character_count ?? 0;
      const limit = sub.character_limit ?? 0;
      const nearlyOut = limit > 0 && used / limit >= 0.95;
      return {
        status: nearlyOut || latencyMs > 2500 ? "degraded" : "healthy",
        message: nearlyOut ? "Character quota almost used up." : latencyMs > 2500 ? "Responding slowly." : "Operational.",
        latencyMs,
        quota: limit
          ? { used, limit, unit: "characters", resetsAt: sub.next_character_count_reset_unix ? new Date(sub.next_character_count_reset_unix * 1000).toISOString() : null }
          : null,
      };
    } catch (e) {
      const err = e instanceof VoiceProviderError ? e : new VoiceProviderError("PROVIDER_ERROR", String(e));
      const down = err.code === "PROVIDER_UNAVAILABLE" || err.code === "TIMEOUT" || err.code === "INVALID_CREDENTIALS";
      return { status: down ? "down" : "degraded", message: err.message, latencyMs: Date.now() - started, quota: null };
    }
  }

  /* ----------------------------------------------------------------- voices */

  async getVoices(query: { search?: string; limit?: number } = {}): Promise<ProviderVoice[]> {
    const limit = query.limit ?? 500;
    const voices: ProviderVoice[] = [];
    let token: string | undefined;
    do {
      const params = new URLSearchParams({ page_size: "100", include_total_count: "false" });
      if (query.search) params.set("search", query.search);
      if (token) params.set("next_page_token", token);
      const page = await this.json<{ voices: ElevenLabsVoice[]; has_more?: boolean; next_page_token?: string | null }>("GET", `/v2/voices?${params}`);
      voices.push(...page.voices.map(toProviderVoice));
      token = page.has_more && page.next_page_token ? page.next_page_token : undefined;
    } while (token && voices.length < limit);
    return voices.slice(0, limit);
  }

  async getVoice(providerVoiceId: string): Promise<ProviderVoice> {
    return toProviderVoice(await this.json<ElevenLabsVoice>("GET", `/v1/voices/${encodeURIComponent(providerVoiceId)}`));
  }

  /* ---------------------------------------------------------------- cloning */

  async createVoiceClone(request: CloneRequest): Promise<CloneResult> {
    if (!request.files.length) throw new VoiceProviderError("INVALID_REQUEST", "Add at least one audio sample.", 400);
    const form = new FormData();
    form.append("name", request.name);
    if (request.description) form.append("description", request.description);
    if (request.labels) form.append("labels", JSON.stringify(request.labels));
    if (request.removeBackgroundNoise) form.append("remove_background_noise", "true");
    for (const f of request.files) form.append("files", f.data, f.name);
    const res = await this.json<{ voice_id: string; requires_verification?: boolean }>("POST", "/v1/voices/add", form);
    return { providerVoiceId: res.voice_id, requiresVerification: !!res.requires_verification };
  }

  async deleteVoiceClone(providerVoiceId: string): Promise<void> {
    await this.json("DELETE", `/v1/voices/${encodeURIComponent(providerVoiceId)}`);
  }

  /* ----------------------------------------------------------------- speech */

  private speechBody(req: SynthesisRequest, model: string) {
    const text = applySentencePauses(req.text, req.settings?.pauseMs ?? 0);
    if (!text.trim()) throw new VoiceProviderError("INVALID_REQUEST", "Enter some text to speak.", 400);
    const body: Record<string, unknown> = { text, model_id: model };
    const vs = toVoiceSettings(req.settings);
    if (vs) body.voice_settings = vs;
    const lang = languageCode(req.language);
    if (lang && LANGUAGE_ENFORCING.test(model)) body.language_code = lang;
    return body;
  }

  async textToSpeech(req: SynthesisRequest): Promise<SynthesizedAudio> {
    const started = Date.now();
    const format = req.outputFormat ?? this.config.outputFormat;
    const res = await this.send("POST", `/v1/text-to-speech/${encodeURIComponent(req.providerVoiceId)}?output_format=${encodeURIComponent(format)}`, JSON.stringify(this.speechBody(req, req.model ?? this.config.model)), {
      accept: "audio/mpeg",
      signal: req.signal,
    });
    const audio = await res.arrayBuffer();
    return {
      audio,
      contentType: res.headers.get("content-type") ?? "audio/mpeg",
      characters: req.text.length,
      latencyMs: Date.now() - started,
      requestId: res.headers.get("request-id"),
    };
  }

  async streamSpeech(req: SynthesisRequest): Promise<AudioStream> {
    const started = Date.now();
    const format = req.outputFormat ?? this.config.outputFormat;
    const res = await this.send(
      "POST",
      `/v1/text-to-speech/${encodeURIComponent(req.providerVoiceId)}/stream?output_format=${encodeURIComponent(format)}`,
      JSON.stringify(this.speechBody(req, req.model ?? this.config.streamingModel)),
      { accept: "audio/mpeg", signal: req.signal },
    );
    if (!res.body) throw new VoiceProviderError("PROVIDER_ERROR", "ElevenLabs returned no audio stream.");
    return { stream: res.body, contentType: res.headers.get("content-type") ?? "audio/mpeg", latencyMs: Date.now() - started };
  }

  async speechToText(req: TranscriptionRequest): Promise<Transcription> {
    const form = new FormData();
    form.append("model_id", this.config.sttModel);
    form.append("file", req.audio, req.fileName ?? "audio.webm");
    const lang = languageCode(req.language);
    if (lang) form.append("language_code", lang);
    if (req.diarize) form.append("diarize", "true");
    const res = await this.json<{
      text: string;
      language_code?: string;
      language_probability?: number;
      words?: { text: string; start?: number; end?: number; type?: string; speaker_id?: string | null }[];
    }>("POST", "/v1/speech-to-text", form);
    return {
      text: res.text,
      language: res.language_code ?? null,
      languageProbability: res.language_probability ?? null,
      words: (res.words ?? []).filter((w) => w.type !== "spacing").map((w) => ({ text: w.text, startSec: w.start ?? 0, endSec: w.end ?? 0, speaker: w.speaker_id ?? null })),
    };
  }

  async previewVoice(providerVoiceId: string, text?: string): Promise<SynthesizedAudio> {
    // Prefer ElevenLabs' hosted sample: free, no characters used.
    if (!text) {
      const voice = await this.getVoice(providerVoiceId);
      if (voice.previewUrl?.startsWith("https://")) {
        const started = Date.now();
        const res = await this.config.fetch(voice.previewUrl);
        if (res.ok) return { audio: await res.arrayBuffer(), contentType: res.headers.get("content-type") ?? "audio/mpeg", characters: 0, latencyMs: Date.now() - started, requestId: null };
      }
    }
    return this.textToSpeech({ providerVoiceId, text: text ?? PREVIEW_TEXT, model: DEF.defaultStreamingModel });
  }

  /* -------------------------------------------------------------------- http */

  private async json<T = unknown>(method: string, path: string, body?: BodyInit): Promise<T> {
    const res = await this.send(method, path, body, { accept: "application/json" });
    const text = await res.text();
    return (text ? JSON.parse(text) : {}) as T;
  }

  private async send(method: string, path: string, body: BodyInit | undefined, opts: { accept: string; signal?: AbortSignal }): Promise<Response> {
    if (!this.config) throw new VoiceProviderError("NOT_INITIALIZED", "ElevenLabs adapter used before initialize().", 500);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.config.timeoutMs);
    opts.signal?.addEventListener("abort", () => controller.abort(), { once: true });
    const headers: Record<string, string> = { "xi-api-key": this.config.apiKey, accept: opts.accept };
    if (typeof body === "string") headers["content-type"] = "application/json";
    let res: Response;
    try {
      res = await this.config.fetch(`${this.config.baseUrl}${path}`, { method, headers, body, signal: controller.signal });
    } catch (e) {
      clearTimeout(timer);
      if ((e as Error).name === "AbortError") throw new VoiceProviderError("TIMEOUT", "ElevenLabs did not respond in time.", 504);
      throw new VoiceProviderError("PROVIDER_UNAVAILABLE", "Could not reach ElevenLabs.", 503);
    }
    // The timeout covers the time to response headers (streams then flow without a deadline).
    clearTimeout(timer);
    if (!res.ok) throw await this.toError(res);
    return res;
  }

  private async toError(res: Response): Promise<VoiceProviderError> {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      /* not JSON */
    }
    const { status, message } = errorDetail(body);
    const s = res.status;
    if (status === "quota_exceeded") return new VoiceProviderError("QUOTA_EXCEEDED", message ?? "ElevenLabs character quota exceeded.", 402, s);
    if (s === 401 || status === "invalid_api_key") return new VoiceProviderError("INVALID_CREDENTIALS", "ElevenLabs rejected the API key.", 401, s);
    if (s === 403) return new VoiceProviderError("INVALID_CREDENTIALS", message ?? "The API key lacks permission for this action.", 403, s);
    if (s === 404 || status === "voice_not_found") return new VoiceProviderError("VOICE_NOT_FOUND", message ?? "Voice not found at ElevenLabs.", 404, s);
    if (s === 429) return new VoiceProviderError("RATE_LIMITED", message ?? "Too many requests to ElevenLabs. Try again shortly.", 429, s);
    if (s === 400 || s === 422) return new VoiceProviderError("INVALID_REQUEST", message ?? "ElevenLabs rejected the request.", 400, s);
    if (s >= 500) return new VoiceProviderError("PROVIDER_UNAVAILABLE", "ElevenLabs is having problems. Try again shortly.", 503, s);
    return new VoiceProviderError("PROVIDER_ERROR", message ?? `ElevenLabs error (${s}).`, 502, s);
  }
}
