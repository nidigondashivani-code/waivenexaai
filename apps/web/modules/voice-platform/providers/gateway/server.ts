/**
 * Voice gateway (server side): runs provider adapters behind `/api/voice/providers/:key/*`.
 *
 * The platform never calls a vendor from the browser. Whoever owns tenant credentials (today the
 * in-browser mock API, later the voice service) forwards them per request in
 * `x-voice-provider-key` / `x-voice-provider-config`. In development an `ELEVENLABS_API_KEY`
 * environment variable can stand in.
 *
 * Framework-free: takes a Fetch `Request`, returns a `Response`.
 */
import { getProviderDefinition } from "../catalog";
import { VoiceProviderError } from "../core/errors";
import type { ProviderConfig, SynthesisRequest } from "../core/types";
import { createVoiceProvider, hasVoiceProvider } from "../registry";

import { PROVIDER_CONFIG_HEADER, PROVIDER_KEY_HEADER } from "./constants";

/** Hosts each provider's base URL may point at (credentials are never sent anywhere else). */
const ALLOWED_HOSTS: Record<string, RegExp> = {
  elevenlabs: /^(api\.elevenlabs\.io|api\.[a-z0-9-]+\.elevenlabs\.io|api\.[a-z0-9-]+\.residency\.elevenlabs\.io)$/,
};

const ROUTES = new Set(["POST test", "POST health", "GET voices", "GET voices/:id", "POST tts", "POST stream", "POST preview", "POST stt", "POST clones", "DELETE clones/:id"]);
const ENV_KEYS: Record<string, string> = { elevenlabs: "ELEVENLABS_API_KEY" };
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_TEXT = 5000;

export interface GatewayEnv {
  get(name: string): string | undefined;
  production: boolean;
}

const processEnv: GatewayEnv = {
  get: (n) => process.env[n],
  production: process.env.NODE_ENV === "production",
};

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
const fail = (status: number, code: string, message: string) => json({ statusCode: status, code, message }, status);

function readConfig(req: Request, key: string, env: GatewayEnv): ProviderConfig {
  let extra: Partial<ProviderConfig> = {};
  const raw = req.headers.get(PROVIDER_CONFIG_HEADER);
  if (raw) {
    try {
      extra = JSON.parse(raw) as Partial<ProviderConfig>;
    } catch {
      throw new VoiceProviderError("INVALID_REQUEST", "Invalid provider configuration header.", 400);
    }
  }
  if (extra.baseUrl) {
    let url: URL;
    try {
      url = new URL(extra.baseUrl);
    } catch {
      throw new VoiceProviderError("INVALID_REQUEST", "The base URL is not a valid URL.", 400);
    }
    const allowed = ALLOWED_HOSTS[key];
    if (url.protocol !== "https:" || !allowed?.test(url.hostname)) {
      throw new VoiceProviderError("INVALID_REQUEST", `The base URL must be an https ${getProviderDefinition(key)?.name ?? key} API host.`, 400);
    }
    extra.baseUrl = url.origin;
  }
  // The environment key is a development convenience only: production always forwards tenant keys.
  const apiKey = req.headers.get(PROVIDER_KEY_HEADER) || (!env.production ? env.get(ENV_KEYS[key] ?? "") : undefined) || null;
  return {
    apiKey,
    baseUrl: extra.baseUrl,
    model: str(extra.model),
    streamingModel: str(extra.streamingModel),
    sttModel: str(extra.sttModel),
    outputFormat: str(extra.outputFormat),
    timeoutMs: typeof extra.timeoutMs === "number" ? Math.min(Math.max(extra.timeoutMs, 1000), 120_000) : undefined,
  };
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

function audio(data: ArrayBuffer, contentType: string, meta: { characters: number; latencyMs: number }) {
  return new Response(data, {
    headers: {
      "content-type": contentType,
      "cache-control": "no-store",
      "x-voice-characters": String(meta.characters),
      "x-voice-latency-ms": String(meta.latencyMs),
    },
  });
}

async function readSynthesis(req: Request): Promise<SynthesisRequest> {
  const body = (await req.json().catch(() => null)) as Partial<SynthesisRequest> | null;
  if (!body || typeof body.providerVoiceId !== "string" || !body.providerVoiceId) throw new VoiceProviderError("INVALID_REQUEST", "providerVoiceId is required.", 400);
  const text = typeof body.text === "string" ? body.text : "";
  if (text.length > MAX_TEXT) throw new VoiceProviderError("INVALID_REQUEST", `Text is limited to ${MAX_TEXT} characters per request.`, 400);
  return { providerVoiceId: body.providerVoiceId, text, settings: body.settings, language: str(body.language), model: str(body.model), outputFormat: str(body.outputFormat) };
}

/**
 * Handles one gateway call. `segments` is the path after `/api/voice/providers/`, e.g.
 * ["elevenlabs", "voices", "abc"].
 */
export async function handleVoiceGateway(req: Request, segments: string[], env: GatewayEnv = processEnv): Promise<Response> {
  if (env.production && env.get("VOICE_GATEWAY_ENABLED") === "false") return fail(404, "NOT_FOUND", "Not found.");
  const [key, op, id] = segments;
  if (!key || !op) return fail(404, "NOT_FOUND", "Unknown voice gateway route.");
  if (!hasVoiceProvider(key)) return fail(501, "UNSUPPORTED", `The ${getProviderDefinition(key)?.name ?? key} provider is not available yet.`);
  const route = `${req.method} ${op}${id ? "/:id" : ""}`;
  if (!ROUTES.has(route) || segments.length > 3) return fail(404, "NOT_FOUND", "Unknown voice gateway route.");

  try {
    const config = readConfig(req, key, env);
    // A connection test without credentials is an answer, not an error.
    if (route === "POST test" && !config.apiKey) return json({ ok: false, message: "No API key configured.", latencyMs: null, account: null });
    if (route === "POST health" && !config.apiKey) return json({ status: "down", message: "No API key configured.", latencyMs: null, quota: null });
    const provider = await createVoiceProvider(key, config);

    switch (route) {
      case "POST test":
        return json(await provider.testConnection());
      case "POST health":
        return json(await provider.healthCheck());
      case "GET voices": {
        const url = new URL(req.url);
        return json({ voices: await provider.getVoices({ search: url.searchParams.get("search") ?? undefined }) });
      }
      case "GET voices/:id":
        return json(await provider.getVoice(id!));
      case "POST tts": {
        const r = await provider.textToSpeech(await readSynthesis(req));
        return audio(r.audio, r.contentType, r);
      }
      case "POST stream": {
        const r = await provider.streamSpeech(await readSynthesis(req));
        return new Response(r.stream, { headers: { "content-type": r.contentType, "cache-control": "no-store", "x-voice-latency-ms": String(r.latencyMs) } });
      }
      case "POST preview": {
        const body = (await req.json().catch(() => ({}))) as { providerVoiceId?: string; text?: string };
        if (!body.providerVoiceId) throw new VoiceProviderError("INVALID_REQUEST", "providerVoiceId is required.", 400);
        const r = await provider.previewVoice(body.providerVoiceId, body.text?.slice(0, MAX_TEXT));
        return audio(r.audio, r.contentType, r);
      }
      case "POST stt": {
        const form = await req.formData();
        const file = form.get("file");
        if (!(file instanceof Blob)) throw new VoiceProviderError("INVALID_REQUEST", "Attach an audio file.", 400);
        if (file.size > MAX_UPLOAD_BYTES) throw new VoiceProviderError("INVALID_REQUEST", "Audio files are limited to 25 MB.", 413);
        return json(
          await provider.speechToText({
            audio: file,
            fileName: (file as File).name,
            language: str(form.get("language")),
            diarize: form.get("diarize") === "true",
          }),
        );
      }
      case "POST clones": {
        const form = await req.formData();
        const files = form.getAll("files").filter((f): f is File => f instanceof Blob);
        const total = files.reduce((n, f) => n + f.size, 0);
        if (total > MAX_UPLOAD_BYTES) throw new VoiceProviderError("INVALID_REQUEST", "Samples are limited to 25 MB in total.", 413);
        const name = str(form.get("name"));
        if (!name) throw new VoiceProviderError("INVALID_REQUEST", "Name the voice.", 400);
        let labels: Record<string, string> | undefined;
        const rawLabels = form.get("labels");
        if (typeof rawLabels === "string" && rawLabels) labels = JSON.parse(rawLabels) as Record<string, string>;
        return json(
          await provider.createVoiceClone({
            name,
            description: str(form.get("description")),
            labels,
            removeBackgroundNoise: form.get("removeBackgroundNoise") === "true",
            files: files.map((f) => ({ name: f.name || "sample.webm", data: f })),
          }),
          201,
        );
      }
      case "DELETE clones/:id":
        await provider.deleteVoiceClone(id!);
        return json({ success: true });
      default:
        return fail(404, "NOT_FOUND", "Unknown voice gateway route.");
    }
  } catch (e) {
    if (e instanceof VoiceProviderError) return fail(e.status, e.code, e.message);
    if (e instanceof SyntaxError) return fail(400, "INVALID_REQUEST", "Malformed request body.");
    return fail(500, "INTERNAL_ERROR", "The voice gateway failed unexpectedly.");
  }
}
