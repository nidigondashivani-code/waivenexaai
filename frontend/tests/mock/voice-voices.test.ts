import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  ConnectionTestResult,
  Paginated,
  ProviderApiKeyResult,
  ProviderCatalogEntry,
  ProviderHealth,
  ProviderSyncResult,
  SpeechResult,
  Voice,
  VoiceLibraryFacets,
  VoicePlatformSettings,
  VoiceProfile,
  VoiceProviderConfig,
} from "@/features/voice-platform/shared/models/types";
import { getDb } from "@/services/mock/db";
import { VOICE_SEED } from "@/services/mock/modules/voice/ids";
import { setGatewayOptions } from "@/services/mock/modules/voice/shared";
import { recordVoiceUsage } from "@/services/mock/modules/voice/shared";
import { voiceTables, type VoiceAgentRow } from "@/services/mock/modules/voice/tables";
import { DEMO_ORG_ID } from "@/services/mock/core/seed";
import { call, failure, ORG, signInAs } from "./helpers";

const V = `${ORG}/voice`;
const EL = VOICE_SEED.provider.elevenlabs;
const KEY = "sk_test_0123456789abcdef0123456789";

type Providers = { items: VoiceProviderConfig[]; catalog: ProviderCatalogEntry[] };

/** A fake voice gateway: ElevenLabs-gateway-like JSON for /test, /health, /voices and audio for /tts. */
function fakeGateway(opts: { ok?: boolean; voices?: { providerVoiceId: string; name: string }[] } = {}) {
  const calls: { url: string; key: string | null }[] = [];
  const voices = (opts.voices ?? [
    { providerVoiceId: "el_rachel", name: "Rachel" },
    { providerVoiceId: "el_adam", name: "Adam" },
  ]).map((v) => ({
    ...v,
    description: "Live voice",
    language: "en-US",
    languages: ["en-US"],
    gender: "female",
    age: "young",
    accent: "American",
    category: "premade",
    speakingStyle: "Conversational",
    emotions: ["warm"],
    quality: "high",
    tags: ["live"],
    previewUrl: null,
  }));
  const fetchFn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url, key: headers["x-voice-provider-key"] ?? null });
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (url.endsWith("/test"))
      return opts.ok === false
        ? json({ ok: false, message: "Invalid API key.", latencyMs: 120, account: null })
        : json({ ok: true, message: "Connected to ElevenLabs.", latencyMs: 84, account: { tier: "creator", charactersUsed: 1200, characterLimit: 100000 } });
    if (url.endsWith("/health")) return json({ status: "healthy", message: "Operational", latencyMs: 91, quota: { used: 1200, limit: 100000, unit: "characters", resetsAt: null } });
    if (url.includes("/voices")) return json({ voices });
    if (url.endsWith("/tts"))
      return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "content-type": "audio/mpeg", "x-voice-characters": "12", "x-voice-latency-ms": "210" } });
    return json({ code: "NOT_FOUND", message: "nope" }, 404);
  }) as typeof fetch;
  return { fetch: fetchFn, calls };
}

const goLive = async (gw = fakeGateway()) => {
  setGatewayOptions({ fetch: gw.fetch });
  return call<ProviderApiKeyResult>("PUT", `${V}/providers/${EL}/api-key`, { apiKey: KEY });
};

afterEach(() => setGatewayOptions({}));

describe("voice providers", () => {
  beforeEach(() => signInAs("superadmin"));

  it("seeds ElevenLabs in demo mode and the catalog with future providers", async () => {
    const res = await call<Providers>("GET", `${V}/providers`);
    expect(res.items).toHaveLength(1);
    expect(res.items[0]).toMatchObject({ id: EL, key: "elevenlabs", mode: "demo", status: "DEMO", isDefault: true, apiKeyMasked: null });
    expect(res.items[0]!.voiceCount).toBeGreaterThanOrEqual(36);
    expect(res.items[0]).not.toHaveProperty("apiKey");
    expect(res.catalog.find((c) => c.key === "elevenlabs")).toMatchObject({ available: true, registered: true });
    expect(res.catalog.find((c) => c.key === "azure")).toMatchObject({ available: false, registered: false });
  });

  it("computes this month's usage from voice usage rows", async () => {
    const db = getDb();
    recordVoiceUsage(db, { organizationId: DEMO_ORG_ID, providerKey: "elevenlabs", kind: "tts", characters: 1000, audioSec: 30, latencyMs: 200, success: true, errorCode: null, mode: "provider", agentId: null });
    recordVoiceUsage(db, { organizationId: DEMO_ORG_ID, providerKey: "elevenlabs", kind: "tts", characters: 0, audioSec: 0, latencyMs: 0, success: false, errorCode: "X", mode: "provider", agentId: null });
    recordVoiceUsage(db, { organizationId: DEMO_ORG_ID, providerKey: "elevenlabs", kind: "tts", characters: 999, audioSec: 0, latencyMs: 0, success: true, errorCode: null, mode: "provider", agentId: null, at: "2020-01-01T00:00:00.000Z" });
    const p = await call<VoiceProviderConfig>("GET", `${V}/providers/${EL}`);
    expect(p.usage.requestsThisMonth).toBeGreaterThanOrEqual(2);
    expect(p.usage.charactersThisMonth).toBeGreaterThanOrEqual(1000);
    expect(p.usage.errorRate).toBeGreaterThan(0);
  });

  it("rejects unknown, future and duplicate registrations", async () => {
    expect((await failure(call("POST", `${V}/providers`, { key: "nope" }))).code).toBe("UNKNOWN_PROVIDER");
    const future = await failure(call("POST", `${V}/providers`, { key: "azure" }));
    expect(future.status).toBe(501);
    expect(future.code).toBe("PROVIDER_NOT_AVAILABLE");
    expect((await failure(call("POST", `${V}/providers`, { key: "elevenlabs" }))).status).toBe(409);
  });

  it("validates configuration updates", async () => {
    const p = await call<VoiceProviderConfig>("PATCH", `${V}/providers/${EL}`, { model: "eleven_turbo_v2_5", timeoutMs: 15000, costPer1kChars: 0.3 });
    expect(p).toMatchObject({ model: "eleven_turbo_v2_5", timeoutMs: 15000, costPer1kChars: 0.3 });
    expect((await failure(call("PATCH", `${V}/providers/${EL}`, { model: "gpt-voice" }))).status).toBe(400);
    expect((await failure(call("PATCH", `${V}/providers/${EL}`, { timeoutMs: 500 }))).status).toBe(400);
    expect((await failure(call("PATCH", `${V}/providers/${EL}`, { costPer1kChars: -1 }))).status).toBe(400);
    expect((await failure(call("PATCH", `${V}/providers/${EL}`, { baseUrl: "http://api.elevenlabs.io" }))).status).toBe(400);
  });

  it("stores an API key, tests it through the gateway and goes live", async () => {
    const gw = fakeGateway();
    const res = await goLive(gw);
    expect(res.test.ok).toBe(true);
    expect(res.warning).toBeNull();
    expect(res.provider).toMatchObject({ mode: "live", status: "CONNECTED", apiKeyMasked: "sk_••••6789" });
    expect(res.provider.health).toMatchObject({ status: "healthy", latencyMs: 84 });
    expect(res.provider.health.quota).toMatchObject({ limit: 100000 });
    expect(gw.calls[0]).toMatchObject({ key: KEY });
    expect(JSON.stringify(getDb().audit.slice(0, 3))).not.toContain(KEY);
    expect(JSON.stringify(getDb().activity.slice(0, 3))).not.toContain(KEY);

    const health = await call<ProviderHealth>("POST", `${V}/providers/${EL}/health`);
    expect(health).toMatchObject({ status: "healthy", latencyMs: 91 });

    const removed = await call<VoiceProviderConfig>("DELETE", `${V}/providers/${EL}/api-key`);
    expect(removed).toMatchObject({ mode: "demo", status: "DEMO", apiKeyMasked: null });
  });

  it("keeps the key but marks ERROR when the connection test fails", async () => {
    const res = await goLive(fakeGateway({ ok: false }));
    expect(res.test).toMatchObject({ ok: false, message: "Invalid API key." });
    expect(res.provider).toMatchObject({ status: "ERROR", mode: "demo" });
    expect(res.provider.apiKeyMasked).not.toBeNull();
  });

  it("validates the key format and warns on unusual prefixes", async () => {
    expect((await failure(call("PUT", `${V}/providers/${EL}/api-key`, { apiKey: "" }))).code).toBe("API_KEY_REQUIRED");
    expect((await failure(call("PUT", `${V}/providers/${EL}/api-key`, { apiKey: "short" }))).code).toBe("API_KEY_INVALID");
    setGatewayOptions({ fetch: fakeGateway().fetch });
    const res = await call<ProviderApiKeyResult>("PUT", `${V}/providers/${EL}/api-key`, { apiKey: "xx_0123456789abcdef0123456789" });
    expect(res.warning).toMatch(/sk_/);
  });

  it("turns an unreachable gateway into a failed test result", async () => {
    setGatewayOptions({ fetch: (async () => Promise.reject(new TypeError("offline"))) as typeof fetch });
    const res = await call<ProviderApiKeyResult>("PUT", `${V}/providers/${EL}/api-key`, { apiKey: KEY });
    expect(res.test.ok).toBe(false);
    expect(res.provider.status).toBe("ERROR");
    const health = await call<ProviderHealth>("POST", `${V}/providers/${EL}/health`);
    expect(health.status).toBe("down");
  });

  it("tests in demo mode without calling the gateway", async () => {
    const r = await call<ConnectionTestResult>("POST", `${V}/providers/${EL}/test`);
    expect(r).toMatchObject({ ok: false, message: "No API key configured — the provider runs in demo mode." });
    const h = await call<ProviderHealth>("POST", `${V}/providers/${EL}/health`);
    expect(h).toMatchObject({ status: "unknown", message: "Demo mode" });
  });

  it("syncs voices from a live provider (upsert, keep favorites, remove stale)", async () => {
    expect((await failure(call("POST", `${V}/providers/${EL}/sync`))).code).toBe("PROVIDER_DEMO_MODE");
    const gw = fakeGateway();
    await goLive(gw);
    const first = await call<ProviderSyncResult>("POST", `${V}/providers/${EL}/sync`);
    expect(first).toMatchObject({ added: 2, updated: 0, removed: 0, total: 2 });
    const synced = await call<Paginated<Voice>>("GET", `${V}/library?synced=true`);
    expect(synced.items.map((v) => v.name).sort()).toEqual(["Adam", "Rachel"]);
    const rachel = synced.items.find((v) => v.name === "Rachel")!;
    await call("POST", `${V}/library/${rachel.id}/favorite`, { favorite: true });

    setGatewayOptions({ fetch: fakeGateway({ voices: [{ providerVoiceId: "el_rachel", name: "Rachel v2" }] }).fetch });
    const second = await call<ProviderSyncResult>("POST", `${V}/providers/${EL}/sync`);
    expect(second).toMatchObject({ added: 0, updated: 1, removed: 1, total: 1 });
    const after = await call<Voice>("GET", `${V}/library/${rachel.id}`);
    expect(after).toMatchObject({ name: "Rachel v2", favorite: true, synced: true });
    expect(second.provider.lastSyncedAt).not.toBeNull();
  });

  it("enables, disables, sets the default and protects the default from deletion", async () => {
    expect((await call<VoiceProviderConfig>("POST", `${V}/providers/${EL}/disable`)).status).toBe("DISABLED");
    expect((await failure(call("POST", `${V}/providers/${EL}/default`))).code).toBe("PROVIDER_DISABLED");
    expect((await call<VoiceProviderConfig>("POST", `${V}/providers/${EL}/enable`)).status).toBe("DEMO");
    expect((await call<VoiceProviderConfig>("POST", `${V}/providers/${EL}/default`)).isDefault).toBe(true);
    expect((await failure(call("DELETE", `${V}/providers/${EL}`))).code).toBe("PROVIDER_IN_USE");
  });

  it("is managed only with voice:manage", async () => {
    signInAs("employee");
    expect((await call<Providers>("GET", `${V}/providers`)).items).toHaveLength(1);
    expect((await failure(call("PUT", `${V}/providers/${EL}/api-key`, { apiKey: KEY }))).status).toBe(403);
    expect((await failure(call("PATCH", `${V}/providers/${EL}`, { timeoutMs: 5000 }))).status).toBe(403);
    expect((await failure(call("POST", `${V}/providers/${EL}/disable`))).status).toBe(403);
    expect((await failure(call("PUT", `${V}/settings`, { defaultLanguage: "en-GB" }))).status).toBe(403);
    expect((await failure(call("POST", `${V}/settings/cache/clear`))).status).toBe(403);
  });
});

describe("speech", () => {
  beforeEach(() => signInAs("superadmin"));

  it("is simulated in demo mode", async () => {
    const r = await call<SpeechResult>("POST", `${V}/speech`, { text: "Welcome to WaiveNexa", voiceId: VOICE_SEED.voices.aria });
    expect(r).toMatchObject({ mode: "simulated", audioUrl: null, providerKey: "elevenlabs" });
    expect(r.text).toContain("wave nexa"); // global pronunciation rule
    expect(r.note).toMatch(/demo mode/);
    expect((await failure(call("POST", `${V}/speech`, { text: "", voiceId: VOICE_SEED.voices.aria }))).code).toBe("TEXT_REQUIRED");
  });

  it("uses the provider for synced voices when live", async () => {
    await goLive();
    await call("POST", `${V}/providers/${EL}/sync`);
    const live = (await call<Paginated<Voice>>("GET", `${V}/library?synced=true`)).items[0]!;
    const r = await call<SpeechResult>("POST", `${V}/speech`, { text: "Hello there", voiceId: live.id });
    expect(r).toMatchObject({ mode: "provider", contentType: "audio/mpeg", latencyMs: 210 });
    // Demo voices stay simulated even when the provider is live.
    const demo = await call<SpeechResult>("POST", `${V}/speech`, { text: "Hello", voiceId: VOICE_SEED.voices.marcus });
    expect(demo.mode).toBe("simulated");
  });
});

describe("voice library", () => {
  beforeEach(() => signInAs("superadmin"));

  it("lists the seeded demo voices with the fixed ids", async () => {
    const page = await call<Paginated<Voice>>("GET", `${V}/library?pageSize=24`);
    expect(page.total).toBeGreaterThanOrEqual(36);
    expect(page.items).toHaveLength(24);
    for (const id of Object.values(VOICE_SEED.voices)) expect((await call<Voice>("GET", `${V}/library/${id}`)).providerVoiceId).toMatch(/^demo_/);
    expect(await call<Voice>("GET", `${V}/library/${VOICE_SEED.voices.priya}`)).toMatchObject({ language: "en-IN", gender: "female", synced: false });
  });

  it("filters, searches and sorts", async () => {
    const hindi = await call<Paginated<Voice>>("GET", `${V}/library?language=hi-IN`);
    expect(hindi.items.every((v) => v.language === "hi-IN" || v.languages.includes("hi-IN"))).toBe(true);
    const males = await call<Paginated<Voice>>("GET", `${V}/library?gender=male&accent=British`);
    expect(males.items.map((v) => v.id)).toContain(VOICE_SEED.voices.oliver);
    expect(males.items.every((v) => v.gender === "male" && v.accent === "British")).toBe(true);
    const calm = await call<Paginated<Voice>>("GET", `${V}/library?emotion=calm&category=premade&quality=high`);
    expect(calm.items.every((v) => v.emotions.includes("calm") && v.category === "premade" && v.quality === "high")).toBe(true);
    expect((await call<Paginated<Voice>>("GET", `${V}/library?search=sofía`)).items[0]!.id).toBe(VOICE_SEED.voices.sofia);
    expect((await call<Paginated<Voice>>("GET", `${V}/library?tag=sales&style=Sales`)).items.length).toBeGreaterThan(0);
    const top = await call<Paginated<Voice>>("GET", `${V}/library?sort=usageCount&order=desc&pageSize=3`);
    expect(top.items[0]!.usageCount).toBeGreaterThanOrEqual(top.items[1]!.usageCount);
  });

  it("returns facets", async () => {
    const f = await call<VoiceLibraryFacets>("GET", `${V}/library/facets`);
    expect(f.languages).toEqual(expect.arrayContaining(["en-US", "hi-IN", "ja-JP", "ar-SA"]));
    expect(f.accents).toContain("British");
    expect(f.providers).toEqual([{ key: "elevenlabs", name: "ElevenLabs" }]);
  });

  it("keeps favorites per user", async () => {
    const favs = await call<Paginated<Voice>>("GET", `${V}/library?favorite=true`);
    expect(favs.items.map((v) => v.id)).toContain(VOICE_SEED.voices.aria);
    const v = await call<Voice>("POST", `${V}/library/${VOICE_SEED.voices.oliver}/favorite`, { favorite: true });
    expect(v.favorite).toBe(true);
    expect((await call<Voice>("POST", `${V}/library/${VOICE_SEED.voices.aria}/favorite`, { favorite: false })).favorite).toBe(false);
    signInAs("employee");
    expect((await call<Paginated<Voice>>("GET", `${V}/library?favorite=true`)).total).toBe(0);
    expect((await call<Voice>("POST", `${V}/library/${VOICE_SEED.voices.oliver}/favorite`, { favorite: true })).favorite).toBe(true);
  });
});

describe("voice profiles", () => {
  beforeEach(() => signInAs("superadmin"));
  const settings = { pitch: 0, speed: 1, stability: 0.5, similarity: 0.75, style: 0, volume: 0.9, pauseMs: 0, emotion: "neutral", speakerBoost: true };

  it("seeds six profiles with the front desk as default", async () => {
    const page = await call<Paginated<VoiceProfile>>("GET", `${V}/profiles`);
    expect(page.total).toBe(6);
    const fd = await call<VoiceProfile>("GET", `${V}/profiles/${VOICE_SEED.profiles.frontDesk}`);
    expect(fd).toMatchObject({ isDefault: true, voiceId: VOICE_SEED.voices.aria, providerKey: "elevenlabs", providerId: EL });
    expect(fd.voice?.name).toBe("Aria");
    expect(fd.pronunciation.some((r) => r.term === "WaiveNexa")).toBe(true);
    expect((await call<Paginated<VoiceProfile>>("GET", `${V}/profiles?language=hi-IN`)).items.map((p) => p.id)).toEqual([VOICE_SEED.profiles.hindi]);
    expect((await call<Paginated<VoiceProfile>>("GET", `${V}/profiles?voiceId=${VOICE_SEED.voices.marcus}`)).items[0]!.id).toBe(VOICE_SEED.profiles.sales);
  });

  it("creates, updates, duplicates and sets the default", async () => {
    const p = await call<VoiceProfile>("POST", `${V}/profiles`, { name: "Night shift", voiceId: "vv_jade", language: "en-US", settings: { ...settings, speed: 0.9 } });
    expect(p).toMatchObject({ name: "Night shift", isDefault: false, usedByAgents: 0, accent: "American" });
    expect(p.createdBy?.id).toBeTruthy();
    expect((await failure(call("POST", `${V}/profiles`, { name: "night SHIFT", voiceId: "vv_jade", language: "en-US", settings }))).code).toBe("PROFILE_EXISTS");
    const u = await call<VoiceProfile>("PATCH", `${V}/profiles/${p.id}`, { settings: { pitch: -3 }, pronunciation: [{ term: "API", replacement: "A P I", type: "alias", caseSensitive: true }] });
    expect(u.settings).toMatchObject({ pitch: -3, speed: 0.9 });
    expect(u.pronunciation[0]!.id).toBeTruthy();
    const copy = await call<VoiceProfile>("POST", `${V}/profiles/${p.id}/duplicate`);
    expect(copy.name).toBe("Night shift (copy)");
    expect((await call<VoiceProfile>("POST", `${V}/profiles/${p.id}/duplicate`)).name).toBe("Night shift (copy 2)");
    await call("POST", `${V}/profiles/${copy.id}/default`);
    const all = await call<Paginated<VoiceProfile>>("GET", `${V}/profiles?pageSize=50`);
    expect(all.items.filter((x) => x.isDefault).map((x) => x.id)).toEqual([copy.id]);
  });

  it("validates voices and setting ranges", async () => {
    const base = { name: "Bad", voiceId: VOICE_SEED.voices.aria, language: "en-US", settings };
    expect((await failure(call("POST", `${V}/profiles`, { ...base, voiceId: "vv_missing" }))).details).toHaveProperty("voiceId");
    expect((await failure(call("POST", `${V}/profiles`, { ...base, settings: { ...settings, pitch: 13 } }))).details).toHaveProperty(["settings.pitch"]);
    expect((await failure(call("POST", `${V}/profiles`, { ...base, settings: { ...settings, speed: 3 } }))).status).toBe(400);
    expect((await failure(call("POST", `${V}/profiles`, { ...base, settings: { ...settings, pauseMs: 5000 } }))).status).toBe(400);
    expect((await failure(call("POST", `${V}/profiles`, { ...base, settings: { ...settings, stability: 1.5 } }))).status).toBe(400);
    expect((await failure(call("POST", `${V}/profiles`, { ...base, language: "xx-XX" }))).status).toBe(400);
  });

  it("refuses to delete a profile in use", async () => {
    const p = await call<VoiceProfile>("POST", `${V}/profiles`, { name: "Temp", voiceId: VOICE_SEED.voices.aria, language: "en-US", settings });
    voiceTables.agents(getDb()).push({ id: "vag_test", organizationId: DEMO_ORG_ID, name: "Test agent", voiceProfileId: p.id } as VoiceAgentRow);
    expect((await call<VoiceProfile>("GET", `${V}/profiles/${p.id}`)).usedByAgents).toBe(1);
    const err = await failure(call("DELETE", `${V}/profiles/${p.id}`));
    expect(err.status).toBe(409);
    expect(err.code).toBe("PROFILE_IN_USE");
    getDb().voiceAgents = voiceTables.agents(getDb()).filter((a) => a.id !== "vag_test");
    expect(await call("DELETE", `${V}/profiles/${p.id}`)).toEqual({ success: true });
  });

  it("needs voice:create / voice:delete", async () => {
    signInAs("employee");
    expect((await failure(call("DELETE", `${V}/profiles/${VOICE_SEED.profiles.spanish}`))).status).toBe(403);
  });
});

describe("voice settings", () => {
  beforeEach(() => signInAs("superadmin"));

  it("serves the seeded settings", async () => {
    const s = await call<VoicePlatformSettings>("GET", `${V}/settings`);
    expect(s).toMatchObject({ defaultProviderId: EL, fallbackVoiceId: VOICE_SEED.voices.aria, cache: { usedMb: 137 } });
    expect(s.pronunciation.length).toBeGreaterThan(0);
    expect(s.policies.allowedLanguages).toEqual([]);
  });

  it("validates and saves changes", async () => {
    const s = await call<VoicePlatformSettings>("PUT", `${V}/settings`, {
      defaultLanguage: "en-GB",
      streaming: { latencyOptimization: 4, chunkMs: 200 },
      policies: { blockedWords: ["Foo", "foo", "bar"], allowedLanguages: ["en-GB", "hi-IN"], maxCallMinutes: 45 },
    });
    expect(s).toMatchObject({ defaultLanguage: "en-GB", streaming: { latencyOptimization: 4, chunkMs: 200, outputFormat: "mp3_44100_128" } });
    expect(s.policies).toMatchObject({ blockedWords: ["foo", "bar"], maxCallMinutes: 45 });
    expect((await failure(call("PUT", `${V}/settings`, { defaultProviderId: "vpr_nope" }))).details).toHaveProperty("defaultProviderId");
    expect((await failure(call("PUT", `${V}/settings`, { fallbackVoiceId: "vv_nope" }))).details).toHaveProperty("fallbackVoiceId");
    expect((await failure(call("PUT", `${V}/settings`, { streaming: { latencyOptimization: 7 } }))).status).toBe(400);
    expect((await failure(call("PUT", `${V}/settings`, { policies: { allowedLanguages: ["xx"] } }))).status).toBe(400);
    expect((await failure(call("PUT", `${V}/settings`, { defaultLanguage: "fr-FR" }))).details).toHaveProperty("defaultLanguage"); // not allowed
    expect((await failure(call("PUT", `${V}/settings`, { policies: { aiDisclosure: true, disclosureMessage: "" } }))).status).toBe(400);
  });

  it("clears the cache", async () => {
    expect((await call<VoicePlatformSettings>("POST", `${V}/settings/cache/clear`)).cache.usedMb).toBe(0);
  });
});
