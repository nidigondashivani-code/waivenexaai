import { ApiError } from "./client";

export function transient(error: unknown) {
  return error instanceof ApiError && [0, 408, 500, 502, 503, 504].includes(error.status)
    && !/BILLING|QUOTA|DISABLED|CONFIG|MODEL_NOT_FOUND|NOT_CONNECTED/.test(error.code ?? "");
}

export function retryRead(count: number, error: unknown) {
  return count < 3 && error instanceof ApiError && error.safeRead && transient(error);
}

export const retryDelay = (attempt: number) => Math.min(4000, 1000 * 2 ** attempt);

export function errorTitle(error: unknown) {
  if (!(error instanceof ApiError)) return "This section couldn’t be displayed";
  if (error.status === 0) return "Connection interrupted";
  if (error.status === 401) return "Check your sign-in";
  if (error.status === 403) return "Access restricted";
  if (error.status === 404) return "This item is unavailable";
  if (error.status === 429) return "Too many requests";
  if (error.status === 408 || error.status === 504) return "The request timed out";
  const code = error.code ?? "";
  if (/^LIVE_|LIVEKIT/.test(code)) return "Live voice connection interrupted";
  if (/WHISPER|^MIC_/.test(code)) return "Speech recognition unavailable";
  if (/KOKORO/.test(code)) return "Local speech generation unavailable";
  if (/SIP|TELEPHONY/.test(code)) return "Calling service unavailable";
  if (/ELEVENLABS|VOICE_PROVIDER|QUOTA_EXCEEDED/.test(code)) return "Voice provider unavailable";
  if (/OLLAMA|^LLM_/.test(code)) return "AI replies unavailable";
  return "We couldn’t complete the request";
}

// Never send request bodies, URLs, query keys, error text or credentials to diagnostics.
const logged = new WeakSet<object>();
export function reportFailure(error: unknown, source: "query" | "mutation" | "render" | "session") {
  if (error instanceof Error && error.name === "AbortError") return;
  if (error && typeof error === "object") {
    if (logged.has(error)) return;
    logged.add(error);
  }
  const api = error instanceof ApiError ? error : undefined;
  console.error("[GAVOX]", {
    source, status: api?.status,
    code: /^[A-Z0-9_]{1,64}$/.test(api?.code ?? "") ? api?.code : undefined,
    requestId: /^[\w-]{1,100}$/.test(api?.requestId ?? "") ? api?.requestId : undefined,
  });
}
