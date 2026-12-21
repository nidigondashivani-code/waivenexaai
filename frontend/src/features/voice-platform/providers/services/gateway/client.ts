/**
 * Client for the voice gateway (`${API_URL}/voice/gateway/*`, served by the backend). Used by whatever holds tenant
 * credentials: the in-browser mock API today, a server-side caller later. UI components never use
 * this directly; they call the org-scoped `voice/*` API.
 */
import type { VoiceProviderKey, VoiceSettings } from "@/features/voice-platform/shared/models/types";
import type { CloneResult, ProviderConnectionResult, ProviderHealthResult, ProviderVoice, Transcription } from "../core/types";
import { readActiveOrganizationId } from "@/services/auth/active-organization";
import { tokenStore } from "@/services/api/client";
import { API_URL } from "@/config/runtime";
import { PROVIDER_CONFIG_HEADER, PROVIDER_KEY_HEADER } from "./constants";

export interface GatewayCredentials {
  apiKey: string | null;
  baseUrl?: string;
  model?: string;
  streamingModel?: string;
  sttModel?: string;
  outputFormat?: string;
  timeoutMs?: number;
}

export class GatewayError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "GatewayError";
  }
}

export interface GatewayAudio {
  blob: Blob;
  contentType: string;
  characters: number;
  latencyMs: number;
}

export interface GatewayOptions {
  fetch?: typeof fetch;
  /** Base URL of the API (including /api/v1). Defaults to API_URL. */
  origin?: string;
}

export function voiceGateway(provider: VoiceProviderKey, creds: GatewayCredentials, opts: GatewayOptions = {}) {
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const base = `${(opts.origin ?? API_URL).replace(/\/$/, "")}/voice/gateway/${provider}`;
  const { apiKey, ...config } = creds;
  const headers: Record<string, string> = {};
  if (apiKey) headers[PROVIDER_KEY_HEADER] = apiKey;
  if (Object.values(config).some((v) => v !== undefined)) headers[PROVIDER_CONFIG_HEADER] = JSON.stringify(config);

  async function call(method: string, path: string, body?: BodyInit, extra: Record<string, string> = {}): Promise<Response> {
    let res: Response;
    try {
      if (!opts.origin && !opts.fetch) {
        const token = tokenStore.get();
        const org = readActiveOrganizationId();
        if (token && org) extra = { ...extra, Authorization: "Bearer " + token, "x-organization-id": org };
      }
      res = await doFetch(`${base}${path}`, { method, headers: { ...headers, ...extra }, body });
    } catch {
      throw new GatewayError(503, "GATEWAY_UNREACHABLE", "The voice gateway could not be reached.");
    }
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
      throw new GatewayError(res.status, err?.code ?? "PROVIDER_ERROR", err?.message ?? `Voice gateway error (${res.status}).`);
    }
    return res;
  }
  const asJson = async <T>(p: Promise<Response>) => (await p).json() as Promise<T>;
  const asAudio = async (p: Promise<Response>): Promise<GatewayAudio> => {
    const res = await p;
    const contentType = res.headers.get("content-type") ?? "audio/mpeg";
    return {
      blob: new Blob([await res.arrayBuffer()], { type: contentType }),
      contentType,
      characters: Number(res.headers.get("x-voice-characters") ?? 0),
      latencyMs: Number(res.headers.get("x-voice-latency-ms") ?? 0),
    };
  };
  const jsonBody = (b: unknown) => JSON.stringify(b);
  const JSON_HEADERS = { "content-type": "application/json" };

  return {
    test: () => asJson<ProviderConnectionResult>(call("POST", "/test")),
    health: () => asJson<ProviderHealthResult>(call("POST", "/health")),
    voices: (search?: string) => asJson<{ voices: ProviderVoice[] }>(call("GET", `/voices${search ? `?search=${encodeURIComponent(search)}` : ""}`)).then((r) => r.voices),
    voice: (providerVoiceId: string) => asJson<ProviderVoice>(call("GET", `/voices/${encodeURIComponent(providerVoiceId)}`)),
    tts: (req: { providerVoiceId: string; text: string; settings?: Partial<VoiceSettings>; language?: string; model?: string }) =>
      asAudio(call("POST", "/tts", jsonBody(req), JSON_HEADERS)),
    preview: (providerVoiceId: string, text?: string) => asAudio(call("POST", "/preview", jsonBody({ providerVoiceId, text }), JSON_HEADERS)),
    stt: (audio: Blob, o: { fileName?: string; language?: string; diarize?: boolean } = {}) => {
      const form = new FormData();
      form.append("file", audio, o.fileName ?? "audio.webm");
      if (o.language) form.append("language", o.language);
      if (o.diarize) form.append("diarize", "true");
      return asJson<Transcription>(call("POST", "/stt", form));
    },
    createClone: (req: { name: string; description?: string; files: { name: string; data: Blob }[]; labels?: Record<string, string>; removeBackgroundNoise?: boolean }) => {
      const form = new FormData();
      form.append("name", req.name);
      if (req.description) form.append("description", req.description);
      if (req.labels) form.append("labels", JSON.stringify(req.labels));
      if (req.removeBackgroundNoise) form.append("removeBackgroundNoise", "true");
      for (const f of req.files) form.append("files", f.data, f.name);
      return asJson<CloneResult>(call("POST", "/clones", form));
    },
    deleteClone: (providerVoiceId: string) => asJson<{ success: boolean }>(call("DELETE", `/clones/${encodeURIComponent(providerVoiceId)}`)),
  };
}

export type VoiceGatewayClient = ReturnType<typeof voiceGateway>;
