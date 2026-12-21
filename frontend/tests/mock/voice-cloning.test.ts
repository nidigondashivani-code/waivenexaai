import { DEMO_PASSWORD } from "@/services/auth/demo-accounts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Paginated } from "@/shared/models/types";
import type { VoiceChangerPreset, VoiceClone } from "@/features/voice-platform/shared/models/types";
import { CLONE_PROCESSING_MS } from "@/features/voice-platform/cloning/models/constants";
import { signIn } from "@/services/mock/auth";
import { getDb } from "@/services/mock/db";
import { DEMO_ORG_ID } from "@/services/mock/core/seed";
import { defaultProvider, platformSettings, setGatewayOptions } from "@/services/mock/modules/voice/shared";
import { voiceTables, type VoiceProfileRow } from "@/services/mock/modules/voice/tables";
import { call, failure, ORG, signInAs } from "./helpers";

const CLONES = `${ORG}/voice/cloning`;
const PRESETS = `${ORG}/voice/changer/presets`;

const wav = (name = "a.wav", size = 1000, type = "audio/wav") => new File([new Uint8Array(size)], name, { type });

function cloneForm(fields: Record<string, string> = {}, files: File[] = [wav()]) {
  const fd = new FormData();
  for (const f of files) fd.append("files", f, f.name);
  const all: Record<string, string> = {
    name: "Test voice",
    description: "A test clone",
    type: "instant",
    speakerName: "Test Speaker",
    consent: "true",
    visibility: "organization",
    userIds: "[]",
    durations: JSON.stringify(files.map(() => 45)),
    ...fields,
  };
  for (const [k, v] of Object.entries(all)) fd.append(k, v);
  return fd;
}

const list = (q = "") => call<Paginated<VoiceClone>>("GET", `${CLONES}?pageSize=100${q}`);

function makeLive(fetchImpl: typeof fetch) {
  const p = defaultProvider(getDb(), DEMO_ORG_ID)!;
  p.mode = "live";
  p.status = "CONNECTED";
  p.apiKey = "sk_test_1234567890";
  p.enabled = true;
  if (!p.capabilities.includes("cloning")) p.capabilities.push("cloning");
  setGatewayOptions({ fetch: fetchImpl });
  return p;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

afterEach(() => {
  setGatewayOptions({});
  vi.useRealTimers();
});

describe("mock voice cloning", () => {
  beforeEach(() => signInAs("superadmin"));

  it("seeds ready, processing and failed clones with a library voice for the ready one", async () => {
    const page = await list();
    const byId = Object.fromEntries(page.items.map((c) => [c.id, c]));
    expect(page.total).toBe(3);
    expect(byId.vcl_founder).toMatchObject({ status: "READY", qualityScore: 92, voiceId: "vv_clone_founder", detectedLanguage: "en-IN" });
    expect(byId.vcl_founder!.consent.confirmedBy?.id).toBe("usr_aarav");
    expect(byId.vcl_support_lead!.status).toBe("PROCESSING");
    expect(byId.vcl_promo_draft).toMatchObject({ status: "FAILED" });
    expect(byId.vcl_promo_draft!.error).toBeTruthy();
    const voice = voiceTables.voices(getDb()).find((v) => v.id === "vv_clone_founder");
    expect(voice).toMatchObject({ category: "cloned", cloneStatus: "ready", synced: false, providerVoiceId: "demo_clone_founder" });
    expect((await list("&status=FAILED")).items.map((c) => c.id)).toEqual(["vcl_promo_draft"]);
    expect((await list("&search=support")).items.map((c) => c.id)).toEqual(["vcl_support_lead"]);
  });

  it("reports capabilities (demo mode, consent policy)", async () => {
    const caps = await call<{ mode: string; requireConsent: boolean }>("GET", `${CLONES}/capabilities`);
    expect(caps).toMatchObject({ mode: "demo", requireConsent: true });
  });

  it("validates new clones", async () => {
    expect((await failure(call("POST", CLONES, cloneForm({}, [])))).code).toBe("SAMPLES_REQUIRED");
    expect((await failure(call("POST", CLONES, cloneForm({}, [new File(["x"], "notes.txt", { type: "text/plain" })])))).code).toBe("UNSUPPORTED_AUDIO_TYPE");
    expect((await failure(call("POST", CLONES, cloneForm({}, [wav("big.wav", 11 * 1024 * 1024)])))).code).toBe("FILE_TOO_LARGE");
    expect((await failure(call("POST", CLONES, cloneForm({}, [wav("a.wav", 9 * 1024 * 1024), wav("b.wav", 9 * 1024 * 1024), wav("c.wav", 9 * 1024 * 1024)])))).code).toBe("SAMPLES_TOO_LARGE");
    expect((await failure(call("POST", CLONES, cloneForm({ consent: "false" })))).code).toBe("CONSENT_REQUIRED");
    expect((await failure(call("POST", CLONES, cloneForm({ name: "Aditya — Founder voice" })))).code).toBe("CLONE_EXISTS");
    expect((await failure(call("POST", CLONES, cloneForm({ visibility: "everyone" })))).code).toBe("VALIDATION_FAILED");
    // Consent isn't required when the policy is off.
    platformSettings(getDb(), DEMO_ORG_ID).policies.requireCloneConsent = false;
    const c = await call<VoiceClone>("POST", CLONES, cloneForm({ consent: "false", name: "No consent needed" }));
    expect(c.consent.confirmed).toBe(false);
  });

  it("simulates processing and creates the library voice when ready", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-01T10:00:00Z"));
    const files = [wav("one.wav"), wav("recording-1.webm", 2000, "audio/webm;codecs=opus")];
    const created = await call<VoiceClone>(
      "POST",
      CLONES,
      cloneForm({ name: "Narrator", language: "en-GB", gender: "female", accent: "British", durations: JSON.stringify([50, 40]), visibility: "private" }, files),
    );
    expect(created).toMatchObject({ status: "PROCESSING", voiceId: null, stage: "Uploading samples" });
    expect(created.samples.map((s) => s.source)).toEqual(["upload", "recording"]);
    expect(created.samples.map((s) => s.durationSec)).toEqual([50, 40]);

    vi.setSystemTime(new Date(Date.parse("2026-06-01T10:00:00Z") + 12_000));
    const mid = await call<VoiceClone>("GET", `${CLONES}/${created.id}`);
    expect(mid.status).toBe("PROCESSING");
    expect(mid.progress).toBeGreaterThan(30);
    expect(mid.stage).toBe("Training voice model");

    vi.setSystemTime(new Date(Date.parse("2026-06-01T10:00:00Z") + CLONE_PROCESSING_MS + 1000));
    const done = (await list()).items.find((c) => c.id === created.id)!;
    expect(done).toMatchObject({ status: "READY", progress: 100, detectedLanguage: "en-GB" });
    expect(done.qualityScore).toBeGreaterThanOrEqual(86);
    expect(done.readyAt).toBeTruthy();
    const voice = voiceTables.voices(getDb()).find((v) => v.id === done.voiceId)!;
    expect(voice).toMatchObject({ category: "cloned", gender: "female", accent: "British", language: "en-GB", synced: false });
    // Reading again doesn't duplicate the voice.
    await list();
    expect(voiceTables.voices(getDb()).filter((v) => v.id === done.voiceId)).toHaveLength(1);
  });

  it("scores short samples lower and fails when there is too little audio", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const t0 = Date.parse("2026-06-01T10:00:00Z");
    vi.setSystemTime(t0);
    const short = await call<VoiceClone>("POST", CLONES, cloneForm({ name: "Short", durations: "[20]" }));
    const tiny = await call<VoiceClone>("POST", CLONES, cloneForm({ name: "Tiny", durations: "[4]" }));
    vi.setSystemTime(t0 + CLONE_PROCESSING_MS + 1);
    const s = await call<VoiceClone>("GET", `${CLONES}/${short.id}`);
    expect(s.status).toBe("READY");
    expect(s.qualityScore!).toBeLessThan(70);
    expect(s.qualityNotes.join(" ")).toMatch(/Add more audio/);
    const t = await call<VoiceClone>("GET", `${CLONES}/${tiny.id}`);
    expect(t.status).toBe("FAILED");
    // Retry with more audio.
    const fd = new FormData();
    fd.append("files", wav("more.wav"), "more.wav");
    fd.append("durations", "[60]");
    const retried = await call<VoiceClone>("POST", `${CLONES}/${tiny.id}/retry`, fd);
    expect(retried).toMatchObject({ status: "PROCESSING", error: null });
    expect(retried.samples).toHaveLength(2);
    vi.setSystemTime(t0 + 2 * CLONE_PROCESSING_MS + 10);
    expect((await call<VoiceClone>("GET", `${CLONES}/${tiny.id}`)).status).toBe("READY");
    expect((await failure(call("POST", `${CLONES}/${tiny.id}/retry`, {}))).code).toBe("CLONE_NOT_FAILED");
  });

  it("clones on a live provider through the gateway", async () => {
    const calls: { url: string; method: string }[] = [];
    makeLive(async (input, init) => {
      const url = String(input);
      calls.push({ url, method: init?.method ?? "GET" });
      if (url.endsWith("/clones") && init?.method === "POST") return json({ providerVoiceId: "el_voice_123", requiresVerification: false });
      if (url.includes("/clones/") && init?.method === "DELETE") return json({ code: "VOICE_NOT_FOUND", message: "gone" }, 404);
      return json({}, 404);
    });
    const c = await call<VoiceClone>("POST", CLONES, cloneForm({ name: "Live clone" }));
    expect(c).toMatchObject({ status: "READY", providerVoiceId: "el_voice_123", progress: 100 });
    expect(calls[0]).toMatchObject({ method: "POST" });
    expect(calls[0]!.url).toContain("/voice/gateway/elevenlabs/clones");
    const voice = voiceTables.voices(getDb()).find((v) => v.id === c.voiceId)!;
    expect(voice).toMatchObject({ synced: true, providerVoiceId: "el_voice_123" });
    expect(voiceTables.usage(getDb()).some((u) => u.kind === "clone" && u.success && u.mode === "provider")).toBe(true);
    const caps = await call<{ mode: string }>("GET", `${CLONES}/capabilities`);
    expect(caps.mode).toBe("live");

    // Provider says the voice is already gone: still deleted locally.
    await call("DELETE", `${CLONES}/${c.id}`);
    expect(calls.some((x) => x.method === "DELETE" && x.url.endsWith("/clones/el_voice_123"))).toBe(true);
    expect(voiceTables.voices(getDb()).some((v) => v.id === c.voiceId)).toBe(false);
  });

  it("maps gateway failures and stores nothing", async () => {
    makeLive(async () => json({ code: "QUOTA_EXCEEDED", message: "Out of credits" }, 429));
    const err = await failure(call("POST", CLONES, cloneForm({ name: "Will fail" })));
    expect(err.status).toBe(429);
    expect(err.code).toBe("QUOTA_EXCEEDED");
    expect((await list()).items.some((c) => c.name === "Will fail")).toBe(false);
  });

  it("deletes the clone with its library voice, unless a profile uses it", async () => {
    const db = getDb();
    voiceTables.profiles(db).push({ id: "vpf_test", organizationId: DEMO_ORG_ID, name: "Founder profile", voiceId: "vv_clone_founder" } as VoiceProfileRow);
    expect((await failure(call("DELETE", `${CLONES}/vcl_founder`))).code).toBe("CLONE_IN_USE");
    voiceTables.profiles(db).splice(voiceTables.profiles(db).findIndex((p) => p.id === "vpf_test"), 1);
    await call("DELETE", `${CLONES}/vcl_founder`);
    expect(voiceTables.voices(db).some((v) => v.id === "vv_clone_founder")).toBe(false);
    expect((await failure(call("GET", `${CLONES}/vcl_founder`))).status).toBe(404);
    expect(db.audit.some((a) => a.entityType === "VoiceClone" && a.action === "DELETE")).toBe(true);
  });

  it("renames and changes permissions", async () => {
    const c = await call<VoiceClone>("PATCH", `${CLONES}/vcl_founder`, { name: "Aditya — Keynote", permissions: { visibility: "private", userIds: ["usr_rohan"] } });
    expect(c).toMatchObject({ name: "Aditya — Keynote", permissions: { visibility: "private", userIds: ["usr_rohan"] } });
    expect(voiceTables.voices(getDb()).find((v) => v.id === "vv_clone_founder")!.name).toBe("Aditya — Keynote");
    expect((await failure(call("PATCH", `${CLONES}/vcl_founder`, { permissions: { userIds: ["usr_nobody"] } }))).code).toBe("MEMBER_NOT_FOUND");
  });

  it("lists only clones the caller may see", async () => {
    await call("PATCH", `${CLONES}/vcl_founder`, { permissions: { visibility: "private", userIds: ["usr_rohan"] } });
    // Manager: voice:clone but not voice:manage.
    signIn("manager@waivenexa.ai", DEMO_PASSWORD!, true);
    const ids = (await list()).items.map((c) => c.id).sort();
    expect(ids).toEqual(["vcl_founder", "vcl_support_lead"]); // promo draft is private to its creator
    expect((await failure(call("GET", `${CLONES}/vcl_promo_draft`))).status).toBe(404);
    // Shared with them, but only the creator or a manager of the platform may change it.
    expect((await failure(call("PATCH", `${CLONES}/vcl_founder`, { name: "Mine now" }))).code).toBe("CLONE_NOT_OWNER");
    const own = await call<VoiceClone>("POST", CLONES, cloneForm({ name: "Rohan's voice", visibility: "private" }));
    signIn("superadmin@waivenexa.ai", DEMO_PASSWORD!, true);
    expect((await list()).items.some((c) => c.id === own.id)).toBe(true); // voice:manage sees everything
  });

  it("lets employees clone for their sector and leaves other people's clones alone", async () => {
    signInAs("employee");
    expect((await list()).total).toBeGreaterThan(0);
    expect(await call<VoiceClone>("POST", CLONES, cloneForm({ name: "Mine" }))).toMatchObject({ canEdit: true, department: { id: "dep_cs" } });
    expect((await failure(call("DELETE", `${CLONES}/vcl_founder`))).status).toBe(403);
  });
});

describe("mock voice changer presets", () => {
  beforeEach(() => signInAs("admin"));

  const settings = { pitch: 3, speed: 1.2, tone: "bright", emotion: "cheerful", gender: "feminine", age: "younger", accent: null, noiseReduction: 0.5, echoRemoval: true, enhancement: 0.7 };

  it("seeds presets with one default", async () => {
    const page = await call<Paginated<VoiceChangerPreset>>("GET", PRESETS);
    expect(page.total).toBe(6);
    expect(page.items.filter((p) => p.isDefault)).toHaveLength(1);
    expect(page.items[0]!.isDefault).toBe(true);
  });

  it("creates, validates, updates, duplicates, sets default and deletes", async () => {
    const p = await call<VoiceChangerPreset>("POST", PRESETS, { name: "Podcast host", description: "Bright", settings });
    expect(p).toMatchObject({ name: "Podcast host", isDefault: false, settings });
    expect((await failure(call("POST", PRESETS, { name: "Podcast host", settings }))).code).toBe("PRESET_EXISTS");
    expect((await failure(call("POST", PRESETS, { name: "Bad pitch", settings: { ...settings, pitch: 13 } }))).code).toBe("VALIDATION_FAILED");
    expect((await failure(call("POST", PRESETS, { name: "Bad speed", settings: { ...settings, speed: 0.2 } }))).code).toBe("VALIDATION_FAILED");
    expect((await failure(call("POST", PRESETS, { name: "Bad tone", settings: { ...settings, tone: "metallic" } }))).code).toBe("VALIDATION_FAILED");
    expect((await failure(call("POST", PRESETS, { name: "Bad noise", settings: { ...settings, noiseReduction: 2 } }))).code).toBe("VALIDATION_FAILED");
    expect((await failure(call("POST", PRESETS, { name: "Bad voice", settings, targetVoiceId: "vv_missing" }))).status).toBe(404);

    const u = await call<VoiceChangerPreset>("PATCH", `${PRESETS}/${p.id}`, { settings: { pitch: -2 } });
    expect(u.settings).toMatchObject({ pitch: -2, tone: "bright" });

    const copy = await call<VoiceChangerPreset>("POST", `${PRESETS}/${p.id}/duplicate`);
    expect(copy).toMatchObject({ name: "Podcast host (copy)", isDefault: false });
    expect((await call<VoiceChangerPreset>("POST", `${PRESETS}/${p.id}/duplicate`)).name).toBe("Podcast host (copy 2)");

    await call("POST", `${PRESETS}/${copy.id}/default`);
    let all = (await call<Paginated<VoiceChangerPreset>>("GET", `${PRESETS}?pageSize=100`)).items;
    expect(all.filter((x) => x.isDefault).map((x) => x.id)).toEqual([copy.id]);

    await call("DELETE", `${PRESETS}/${copy.id}`);
    all = (await call<Paginated<VoiceChangerPreset>>("GET", `${PRESETS}?pageSize=100`)).items;
    expect(all.some((x) => x.id === copy.id)).toBe(false);
    expect(all.filter((x) => x.isDefault)).toHaveLength(1);
  });

  it("lets employees save and delete presets", async () => {
    signInAs("employee");
    const p = await call<VoiceChangerPreset>("POST", PRESETS, { name: "Mine", settings });
    await call("DELETE", `${PRESETS}/${p.id}`);
  });
});
