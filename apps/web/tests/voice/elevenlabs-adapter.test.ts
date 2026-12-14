import { describe, expect, it, vi } from "vitest";
import { ElevenLabsProvider, VoiceProviderError, applyPronunciation, applySentencePauses, createVoiceProvider, hasVoiceProvider } from "@/modules/voice-platform/providers";
import { handleVoiceGateway } from "@/modules/voice-platform/providers/gateway/server";
import { voiceGateway } from "@/modules/voice-platform/providers/gateway/client";

type Call = { url: string; init: RequestInit };

/** A fetch that answers like the ElevenLabs API and records what it was asked. */
function fakeElevenLabs(overrides: Record<string, () => Response> = {}) {
  const calls: Call[] = [];
  const fetch = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    const path = new URL(url).pathname;
    const key = `${init.method ?? "GET"} ${path}`;
    if (overrides[key]) return overrides[key]();
    // Hosted previews are public URLs: no API key involved.
    if (url.startsWith("https://storage.example/")) return new Response(new Uint8Array([9]), { headers: { "content-type": "audio/mpeg" } });
    const headers = new Headers(init.headers);
    if (headers.get("xi-api-key") !== "sk_test_key") return Response.json({ detail: { status: "invalid_api_key", message: "Invalid API key" } }, { status: 401 });
    if (key === "GET /v1/user/subscription") return Response.json({ tier: "creator", character_count: 1200, character_limit: 100000, next_character_count_reset_unix: 1_800_000_000 });
    if (key === "GET /v2/voices")
      return Response.json({
        voices: [
          {
            voice_id: "v1",
            name: "Lena",
            category: "premade",
            labels: { accent: "british", gender: "female", age: "middle aged", descriptive: "warm", use_case: "conversational" },
            preview_url: "https://storage.example/lena.mp3",
          },
          { voice_id: "v2", name: "Clone", category: "cloned", labels: {}, verified_languages: [{ language: "hi", locale: "hi-IN" }] },
        ],
        has_more: false,
      });
    if (key === "GET /v1/voices/v1") return Response.json({ voice_id: "v1", name: "Lena", category: "premade", labels: { gender: "female" }, preview_url: "https://storage.example/lena.mp3" });
    if (key.startsWith("POST /v1/text-to-speech/v1")) return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/mpeg", "request-id": "req_1" } });
    if (key === "POST /v1/voices/add") return Response.json({ voice_id: "new_clone", requires_verification: false });
    if (key === "DELETE /v1/voices/new_clone") return Response.json({ status: "ok" });
    if (key === "POST /v1/speech-to-text")
      return Response.json({ text: "Hello there", language_code: "en", language_probability: 0.98, words: [{ text: "Hello", start: 0, end: 0.4, type: "word", speaker_id: "s1" }, { text: " ", type: "spacing" }, { text: "there", start: 0.5, end: 0.9, type: "word" }] });
    return Response.json({ detail: "not found" }, { status: 404 });
  });
  return { fetch: fetch as unknown as typeof globalThis.fetch, calls };
}

async function provider(fetch: typeof globalThis.fetch, apiKey = "sk_test_key") {
  const p = new ElevenLabsProvider();
  await p.initialize({ apiKey, fetch });
  return p;
}

describe("ElevenLabs adapter", () => {
  it("is registered behind the VoiceProvider registry", async () => {
    expect(hasVoiceProvider("elevenlabs")).toBe(true);
    expect(hasVoiceProvider("azure")).toBe(false);
    await expect(createVoiceProvider("azure", { apiKey: "x" })).rejects.toMatchObject({ code: "UNSUPPORTED" });
    await expect(createVoiceProvider("elevenlabs", { apiKey: "" })).rejects.toMatchObject({ code: "MISSING_CREDENTIALS" });
  });

  it("tests the connection and reports quota", async () => {
    const { fetch, calls } = fakeElevenLabs();
    const p = await provider(fetch);
    const r = await p.testConnection();
    expect(r).toMatchObject({ ok: true, account: { tier: "creator", charactersUsed: 1200, characterLimit: 100000 } });
    expect(calls[0]!.url).toBe("https://api.elevenlabs.io/v1/user/subscription");
    expect(new Headers(calls[0]!.init.headers).get("xi-api-key")).toBe("sk_test_key");
    const health = await p.healthCheck();
    expect(health.status).toBe("healthy");
    expect(health.quota).toMatchObject({ used: 1200, limit: 100000, unit: "characters" });
  });

  it("reports an invalid key as a failed test, not an exception", async () => {
    const { fetch } = fakeElevenLabs();
    const p = await provider(fetch, "sk_wrong");
    const r = await p.testConnection();
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/rejected the API key/);
    expect((await p.healthCheck()).status).toBe("down");
  });

  it("normalizes voices", async () => {
    const { fetch } = fakeElevenLabs();
    const voices = await (await provider(fetch)).getVoices();
    expect(voices[0]).toMatchObject({ providerVoiceId: "v1", name: "Lena", gender: "female", age: "middle_aged", accent: "British", language: "en-GB", category: "premade", speakingStyle: "Conversational", previewUrl: "https://storage.example/lena.mp3" });
    expect(voices[1]).toMatchObject({ category: "cloned", language: "hi-IN", gender: "neutral" });
  });

  it("synthesizes speech with mapped voice settings and sentence pauses", async () => {
    const { fetch, calls } = fakeElevenLabs();
    const p = await provider(fetch);
    const audio = await p.textToSpeech({ providerVoiceId: "v1", text: "Hello. How are you?", settings: { stability: 0.4, similarity: 0.8, style: 0.1, speed: 1.6, pitch: 3, pauseMs: 500 }, language: "en-US" });
    expect(audio).toMatchObject({ contentType: "audio/mpeg", characters: 19, requestId: "req_1" });
    expect(audio.audio.byteLength).toBe(3);
    const call = calls.at(-1)!;
    expect(call.url).toContain("/v1/text-to-speech/v1?output_format=mp3_44100_128");
    const body = JSON.parse(String(call.init.body));
    expect(body.model_id).toBe("eleven_multilingual_v2");
    // Speed is clamped to ElevenLabs' 0.7–1.2; pitch has no ElevenLabs equivalent.
    expect(body.voice_settings).toEqual({ stability: 0.4, similarity_boost: 0.8, style: 0.1, speed: 1.2 });
    expect(body.text).toBe('Hello. <break time="0.5s" /> How are you?');
    // multilingual_v2 does not take language_code.
    expect(body.language_code).toBeUndefined();
  });

  it("sends language_code to models that enforce a language", async () => {
    const { fetch, calls } = fakeElevenLabs();
    await (await provider(fetch)).textToSpeech({ providerVoiceId: "v1", text: "Namaste", language: "hi-IN", model: "eleven_flash_v2_5" });
    expect(JSON.parse(String(calls.at(-1)!.init.body)).language_code).toBe("hi");
  });

  it("previews with the hosted sample when no text is given", async () => {
    const { fetch, calls } = fakeElevenLabs();
    const audio = await (await provider(fetch)).previewVoice("v1");
    expect(audio.characters).toBe(0);
    expect(calls.at(-1)!.url).toBe("https://storage.example/lena.mp3");
    // The API key is never sent to the sample's host.
    expect(new Headers(calls.at(-1)!.init.headers).get("xi-api-key")).toBeNull();
  });

  it("clones, deletes clones and transcribes", async () => {
    const { fetch, calls } = fakeElevenLabs();
    const p = await provider(fetch);
    const clone = await p.createVoiceClone({ name: "Mine", files: [{ name: "a.wav", data: new Blob([new Uint8Array(10)], { type: "audio/wav" }) }], labels: { accent: "indian" } });
    expect(clone).toEqual({ providerVoiceId: "new_clone", requiresVerification: false });
    const form = calls.at(-1)!.init.body as FormData;
    expect(form.get("name")).toBe("Mine");
    expect(form.getAll("files")).toHaveLength(1);
    await expect(p.createVoiceClone({ name: "x", files: [] })).rejects.toMatchObject({ code: "INVALID_REQUEST" });
    await p.deleteVoiceClone("new_clone");
    const stt = await p.speechToText({ audio: new Blob([new Uint8Array(4)]), language: "en-US", diarize: true });
    expect(stt).toMatchObject({ text: "Hello there", language: "en", words: [{ text: "Hello", speaker: "s1" }, { text: "there" }] });
  });

  it("translates provider errors into platform codes", async () => {
    const quota = () => Response.json({ detail: { status: "quota_exceeded", message: "Quota exceeded" } }, { status: 401 });
    const { fetch } = fakeElevenLabs({ "POST /v1/text-to-speech/v1": quota, "GET /v1/voices/missing": () => Response.json({ detail: { status: "voice_not_found" } }, { status: 404 }) });
    const p = await provider(fetch);
    await expect(p.textToSpeech({ providerVoiceId: "v1", text: "hi" })).rejects.toMatchObject({ code: "QUOTA_EXCEEDED", status: 402 });
    await expect(p.getVoice("missing")).rejects.toBeInstanceOf(VoiceProviderError);
    const down = fakeElevenLabs({ "GET /v1/user/subscription": () => new Response("oops", { status: 503 }) });
    expect((await (await provider(down.fetch)).healthCheck()).status).toBe("down");
  });
});

describe("text preparation", () => {
  it("applies pronunciation aliases and phonemes", () => {
    const rules = [
      { id: "1", term: "WaiveNexa", replacement: "wave nexa", type: "alias" as const, alphabet: null, caseSensitive: false },
      { id: "2", term: "Nguyen", replacement: "wɪn", type: "phoneme" as const, alphabet: "ipa" as const, caseSensitive: true },
    ];
    expect(applyPronunciation("Welcome to waivenexa, Mr Nguyen", rules)).toBe("Welcome to wave nexa, Mr Nguyen");
    expect(applyPronunciation("Mr Nguyen", rules, { phonemes: true })).toBe('Mr <phoneme alphabet="ipa" ph="wɪn">Nguyen</phoneme>');
    expect(applySentencePauses("One. Two", 0)).toBe("One. Two");
  });
});

describe("voice gateway", () => {
  const env = (vars: Record<string, string> = {}, production = false) => ({ get: (n: string) => vars[n], production });
  const req = (path: string, init: RequestInit = {}) => new Request(`http://localhost/api/voice/providers/${path}`, init);
  const segs = (path: string) => path.split("/");

  it("answers a connection test without credentials", async () => {
    const res = await handleVoiceGateway(req("elevenlabs/test", { method: "POST" }), segs("elevenlabs/test"), env());
    expect(await res.json()).toMatchObject({ ok: false, message: "No API key configured." });
  });

  it("rejects unknown providers and routes", async () => {
    expect((await handleVoiceGateway(req("azure/test", { method: "POST" }), segs("azure/test"), env())).status).toBe(501);
    expect((await handleVoiceGateway(req("elevenlabs/nope", { method: "POST" }), segs("elevenlabs/nope"), env())).status).toBe(404);
  });

  it("only sends credentials to the provider's own hosts", async () => {
    const headers = { "x-voice-provider-key": "sk_test_key", "x-voice-provider-config": JSON.stringify({ baseUrl: "https://evil.example.com" }) };
    const res = await handleVoiceGateway(req("elevenlabs/voices", { headers }), segs("elevenlabs/voices"), env());
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("INVALID_REQUEST");
  });

  it("uses the environment key only outside production", async () => {
    const original = globalThis.fetch;
    const { fetch } = fakeElevenLabs();
    globalThis.fetch = fetch;
    try {
      const dev = await handleVoiceGateway(req("elevenlabs/test", { method: "POST" }), segs("elevenlabs/test"), env({ ELEVENLABS_API_KEY: "sk_test_key" }));
      expect((await dev.json()).ok).toBe(true);
      const prod = await handleVoiceGateway(req("elevenlabs/test", { method: "POST" }), segs("elevenlabs/test"), env({ ELEVENLABS_API_KEY: "sk_test_key" }, true));
      expect((await prod.json()).ok).toBe(false);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("round-trips speech through the client and server", async () => {
    const original = globalThis.fetch;
    const { fetch } = fakeElevenLabs();
    globalThis.fetch = fetch;
    try {
      // The client's fetch hands requests straight to the gateway handler.
      const viaGateway = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(input), "http://localhost");
        return handleVoiceGateway(new Request(url, init), url.pathname.replace("/api/voice/providers/", "").split("/"), env());
      }) as typeof globalThis.fetch;
      const gw = voiceGateway("elevenlabs", { apiKey: "sk_test_key" }, { fetch: viaGateway });
      const audio = await gw.tts({ providerVoiceId: "v1", text: "Hello" });
      expect(audio.contentType).toBe("audio/mpeg");
      expect(audio.characters).toBe(5);
      expect((await gw.voices()).map((v) => v.providerVoiceId)).toEqual(["v1", "v2"]);
      await expect(voiceGateway("elevenlabs", { apiKey: "sk_wrong" }, { fetch: viaGateway }).voices()).rejects.toMatchObject({ status: 401, code: "INVALID_CREDENTIALS" });
    } finally {
      globalThis.fetch = original;
    }
  });
});
