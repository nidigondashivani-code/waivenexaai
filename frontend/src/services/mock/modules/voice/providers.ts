/**
 * Mock Voice Platform: providers (`/organizations/:orgId/voice/providers…`). Registers providers
 * from the catalog, stores API keys (masked in every response, redacted in logs), tests and
 * health-checks them through the voice gateway and syncs their voices into the library.
 */
import { PROVIDER_DEFINITIONS, getProviderDefinition } from "@/features/voice-platform/providers/services/catalog";
import { OUTPUT_FORMATS, STT_MODELS } from "@/features/voice-platform/providers/manager/models/constants";
import type {
  ConnectionTestResult,
  ProviderApiKeyResult,
  ProviderCatalogEntry,
  ProviderHealth,
  ProviderSyncResult,
  ProviderUsage,
  UpdateProviderInput,
  VoiceProviderConfig,
  VoiceProviderKey,
} from "@/features/voice-platform/shared/models/types";
import { badRequest, conflict, MockHttpError, nowIso, uid } from "@/services/mock/http";
import type { MockModule, OrgContext, Router } from "@/services/mock/router";
import { logActivity, logAudit } from "@/services/mock/core/logs";
import { DEMO_ORG_ID } from "@/services/mock/core/seed";
import type { MockDb } from "@/services/mock/core/tables";
import { VOICE_SEED } from "./ids";
import { gatewayError, gatewayFor, maskKey, newProviderRow, orgProviders, platformSettings, requireProvider } from "./shared";
import { ofOrg, voiceTables, type VoiceProviderRow, type VoiceRow } from "./tables";

const MODULE = "Voice Platform";

/* -------------------------------------------------------------------- views */

const monthStart = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString();
};

export function providerUsage(db: MockDb, organizationId: string, key: VoiceProviderKey): ProviderUsage {
  const since = monthStart();
  const rows = voiceTables.usage(db).filter((u) => u.organizationId === organizationId && u.providerKey === key && u.at >= since);
  const sum = (f: (u: (typeof rows)[number]) => number) => rows.reduce((a, u) => a + f(u), 0);
  // Rows may be roll-ups: weight by the requests each one stands for.
  const requests = sum((u) => u.requests ?? 1);
  const failed = sum((u) => (u.success ? 0 : (u.requests ?? 1)));
  return {
    requestsThisMonth: requests,
    charactersThisMonth: sum((u) => u.characters),
    audioSecondsThisMonth: Math.round(sum((u) => u.audioSec)),
    costThisMonth: Math.round(sum((u) => u.cost) * 100) / 100,
    errorRate: requests ? Math.round((failed / requests) * 10_000) / 10_000 : 0,
  };
}

export function providerView(db: MockDb, p: VoiceProviderRow): VoiceProviderConfig {
  const { apiKey, organizationId, ...rest } = p;
  return {
    ...rest,
    apiKeyMasked: maskKey(apiKey),
    usage: providerUsage(db, organizationId, p.key),
    voiceCount: voiceTables.voices(db).filter((v) => v.providerId === p.id).length,
  };
}

function catalog(db: MockDb, organizationId: string): ProviderCatalogEntry[] {
  const registered = new Set(orgProviders(db, organizationId).map((p) => p.key));
  return PROVIDER_DEFINITIONS.map((d) => ({
    key: d.key,
    name: d.name,
    description: d.description,
    capabilities: [...d.capabilities],
    available: d.available,
    docsUrl: d.docsUrl,
    defaultBaseUrl: d.defaultBaseUrl,
    defaultModel: d.defaultModel,
    models: d.models.map((m) => ({ ...m })),
    registered: registered.has(d.key),
  }));
}

/** Audit snapshot without the secret (logAudit redacts `apiKey` anyway). */
const auditRow = (p: VoiceProviderRow) => ({
  id: p.id,
  key: p.key,
  status: p.status,
  mode: p.mode,
  enabled: p.enabled,
  isDefault: p.isDefault,
  apiKeyMasked: maskKey(p.apiKey),
  baseUrl: p.baseUrl,
  region: p.region,
  model: p.model,
  streamingModel: p.streamingModel,
  sttModel: p.sttModel,
  outputFormat: p.outputFormat,
  timeoutMs: p.timeoutMs,
  costPer1kChars: p.costPer1kChars,
  costPerSttMinute: p.costPerSttMinute,
});

function log(ctx: OrgContext, p: VoiceProviderRow, action: string, text: string, audit?: { action: "CREATE" | "UPDATE" | "DELETE"; before?: Record<string, unknown> | null }) {
  logActivity(ctx, { category: "ORGANIZATION", action: `voice.provider.${action}`, description: text, target: { type: "voice_provider", id: p.id }, metadata: { provider: p.key } });
  if (audit) logAudit(ctx, { module: MODULE, action: audit.action, entityType: "VoiceProvider", entityId: p.id, oldValue: audit.before ?? null, newValue: audit.action === "DELETE" ? null : auditRow(p) });
}

/* --------------------------------------------------------------- validation */

const DEMO_HEALTH = (): ProviderHealth => ({ status: "unknown", message: "Demo mode: add an API key to use live voices.", latencyMs: null, checkedAt: nowIso(), quota: null });

/** Status for an enabled provider from its credentials. */
const statusOf = (p: VoiceProviderRow): VoiceProviderRow["status"] => (!p.enabled ? "DISABLED" : !p.apiKey ? "DEMO" : p.mode === "live" ? "CONNECTED" : "ERROR");

function validateUpdate(p: VoiceProviderRow, body: Record<string, unknown>): UpdateProviderInput {
  const def = getProviderDefinition(p.key)!;
  const errors: Record<string, string[]> = {};
  const out: UpdateProviderInput = {};
  const err = (field: string, msg: string) => (errors[field] = [msg]);
  const modelIds = def.models.map((m) => m.id);

  if (body.baseUrl !== undefined) {
    const raw = String(body.baseUrl ?? "").trim();
    if (!raw) out.baseUrl = def.defaultBaseUrl;
    else {
      try {
        const url = new URL(raw);
        if (url.protocol !== "https:") err("baseUrl", "The base URL must use https.");
        else out.baseUrl = url.origin;
      } catch {
        err("baseUrl", "Enter a valid URL, e.g. https://api.elevenlabs.io");
      }
    }
  }
  if (body.region !== undefined) {
    const r = body.region === null ? "" : String(body.region).trim();
    if (r.length > 40) err("region", "Use 40 characters or fewer.");
    else out.region = r || null;
  }
  for (const field of ["model", "streamingModel"] as const) {
    if (body[field] === undefined) continue;
    const v = String(body[field] ?? "");
    if (modelIds.length && !modelIds.includes(v)) err(field, `Unknown ${def.name} model "${v}".`);
    else out[field] = v;
  }
  if (body.sttModel !== undefined) {
    const v = String(body.sttModel ?? "");
    const known = (STT_MODELS[p.key] ?? []).map((m) => m.id);
    if (known.length && !known.includes(v)) err("sttModel", `Unknown ${def.name} speech-to-text model "${v}".`);
    else out.sttModel = v;
  }
  if (body.outputFormat !== undefined) {
    const v = String(body.outputFormat ?? "");
    if (!OUTPUT_FORMATS.some((f) => f.value === v)) err("outputFormat", `Unsupported output format "${v}".`);
    else out.outputFormat = v;
  }
  if (body.timeoutMs !== undefined) {
    const n = Number(body.timeoutMs);
    if (!Number.isFinite(n) || n < 1000 || n > 120_000) err("timeoutMs", "Timeout must be between 1,000 and 120,000 ms.");
    else out.timeoutMs = Math.round(n);
  }
  for (const field of ["costPer1kChars", "costPerSttMinute"] as const) {
    if (body[field] === undefined) continue;
    const n = Number(body[field]);
    if (!Number.isFinite(n) || n < 0 || n > 1000) err(field, "Cost must be a number of 0 or more.");
    else out[field] = Math.round(n * 10_000) / 10_000;
  }
  const first = Object.values(errors)[0];
  if (first) throw badRequest(first[0]!, "VALIDATION_FAILED", errors);
  return out;
}

/** Light format check: returns a warning for unusual keys, throws for unusable ones. */
function checkKey(p: VoiceProviderRow, raw: unknown): { apiKey: string; warning: string | null } {
  const apiKey = typeof raw === "string" ? raw.trim() : "";
  if (!apiKey) throw badRequest("Enter the API key.", "API_KEY_REQUIRED", { apiKey: ["Required"] });
  if (apiKey.length < 20 || apiKey.length > 200) throw badRequest("That doesn't look like an API key (expected 20–200 characters).", "API_KEY_INVALID", { apiKey: ["Invalid length"] });
  if (/\s/.test(apiKey)) throw badRequest("API keys can't contain spaces.", "API_KEY_INVALID", { apiKey: ["Contains spaces"] });
  const hint = getProviderDefinition(p.key)?.apiKeyHint;
  const warning = hint && !apiKey.startsWith(hint) ? `${p.name} keys usually start with "${hint}". We saved it anyway; check the connection result.` : null;
  return { apiKey, warning };
}

/* ------------------------------------------------------------ gateway calls */

async function runTest(p: VoiceProviderRow): Promise<ConnectionTestResult> {
  const checkedAt = nowIso();
  if (!p.apiKey) return { ok: false, message: "No API key configured — the provider runs in demo mode.", latencyMs: null, account: null, checkedAt };
  try {
    const r = await gatewayFor(p).test();
    return { ok: !!r.ok, message: r.message, latencyMs: r.latencyMs ?? null, account: r.account ?? null, checkedAt };
  } catch (e) {
    const err = gatewayError(e);
    return { ok: false, message: err.message, latencyMs: null, account: null, checkedAt };
  }
}

/** Applies a connection test to the row: live + healthy, or error (the key is kept for a retry). */
function applyTest(p: VoiceProviderRow, r: ConnectionTestResult) {
  if (!p.apiKey) return;
  if (r.ok) {
    p.mode = "live";
    const quota =
      r.account?.characterLimit != null ? { used: r.account.charactersUsed ?? 0, limit: r.account.characterLimit, unit: "characters", resetsAt: null } : (p.health.quota ?? null);
    p.health = { status: "healthy", message: r.message || "Connected", latencyMs: r.latencyMs, checkedAt: r.checkedAt, quota };
  } else {
    p.mode = "demo";
    p.health = { status: "down", message: r.message, latencyMs: r.latencyMs, checkedAt: r.checkedAt, quota: p.health.quota ?? null };
  }
  p.status = statusOf(p);
  p.updatedAt = nowIso();
}

async function storeKey(ctx: OrgContext, p: VoiceProviderRow, raw: unknown): Promise<ProviderApiKeyResult> {
  const { apiKey, warning } = checkKey(p, raw);
  const before = auditRow(p);
  const rotated = !!p.apiKey;
  p.apiKey = apiKey;
  p.apiKeyUpdatedAt = nowIso();
  const test = await runTest(p);
  applyTest(p, test);
  log(ctx, p, rotated ? "key_rotated" : "key_added", `${rotated ? "rotated" : "added"} the ${p.name} API key${test.ok ? "" : " (connection test failed)"}`, { action: "UPDATE", before });
  return { provider: providerView(ctx.db, p), test, warning };
}

/* -------------------------------------------------------------------- sync */

async function syncVoices(ctx: OrgContext, p: VoiceProviderRow): Promise<ProviderSyncResult> {
  let remote;
  try {
    remote = await gatewayFor(p).voices();
  } catch (e) {
    throw gatewayError(e);
  }
  const all = voiceTables.voices(ctx.db);
  const now = nowIso();
  let added = 0;
  let updated = 0;
  const seen = new Set<string>();
  for (const rv of remote) {
    if (!rv?.providerVoiceId) continue;
    seen.add(rv.providerVoiceId);
    const attrs = {
      name: rv.name || "Untitled voice",
      description: rv.description ?? "",
      language: rv.language || "en-US",
      languages: rv.languages?.length ? [...rv.languages] : [rv.language || "en-US"],
      gender: rv.gender ?? "neutral",
      age: rv.age ?? "middle_aged",
      accent: rv.accent || "Neutral",
      emotions: [...(rv.emotions ?? [])],
      speakingStyle: rv.speakingStyle || "Conversational",
      category: rv.category ?? "premade",
      quality: rv.quality ?? "high",
      tags: [...(rv.tags ?? [])],
      previewUrl: rv.previewUrl ?? null,
    } satisfies Partial<VoiceRow>;
    const existing = all.find((v) => v.providerId === p.id && v.providerVoiceId === rv.providerVoiceId);
    if (existing) {
      Object.assign(existing, attrs, { synced: true });
      updated++;
    } else {
      all.push({
        id: uid("vv"),
        organizationId: ctx.organizationId,
        providerId: p.id,
        providerKey: p.key,
        providerVoiceId: rv.providerVoiceId,
        ...attrs,
        cloneStatus: attrs.category === "cloned" ? "ready" : "none",
        previewText: `Hi, I'm ${attrs.name}. This is how I sound.`,
        favoritedBy: [],
        synced: true,
        usageCount: 0,
        createdAt: now,
      });
      added++;
    }
  }
  // Synced voices the provider no longer has are removed (demo voices stay).
  const stale = all.filter((v) => v.providerId === p.id && v.synced && !seen.has(v.providerVoiceId)).map((v) => v.id);
  ctx.db.voices = all.filter((v) => !stale.includes(v.id));
  p.lastSyncedAt = now;
  p.updatedAt = now;
  const total = voiceTables.voices(ctx.db).filter((v) => v.providerId === p.id && v.synced).length;
  log(ctx, p, "synced", `synced ${total} voices from ${p.name}`);
  return { provider: providerView(ctx.db, p), added, updated, removed: stale.length, total };
}

/* ------------------------------------------------------------------- routes */

const MANAGE = { permission: "voice:manage" };
const READ = { permission: "voice:read" };
const provider = (ctx: OrgContext) => requireProvider(ctx.db, ctx.organizationId, ctx.params.id!);

function routes(r: Router) {
  r.org.get(
    "voice/providers",
    (ctx) => {
      const items = orgProviders(ctx.db, ctx.organizationId)
        .slice()
        .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.createdAt.localeCompare(b.createdAt))
        .map((p) => providerView(ctx.db, p));
      return { items, catalog: catalog(ctx.db, ctx.organizationId) };
    },
    READ,
  );

  r.org.post(
    "voice/providers",
    async (ctx): Promise<VoiceProviderConfig> => {
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const key = String(body.key ?? "");
      const def = getProviderDefinition(key);
      if (!def) throw badRequest(`Unknown voice provider "${key}".`, "UNKNOWN_PROVIDER", { key: ["Unknown provider"] });
      if (!def.available) throw new MockHttpError(501, "PROVIDER_NOT_AVAILABLE", `${def.name} is coming soon: its adapter isn't available yet.`);
      const rows = orgProviders(ctx.db, ctx.organizationId);
      if (rows.some((p) => p.key === def.key)) throw conflict(`${def.name} is already registered.`, "PROVIDER_EXISTS");
      const p = newProviderRow(ctx.organizationId, def.key);
      Object.assign(p, validateUpdate(p, { baseUrl: body.baseUrl, region: body.region, model: body.model }));
      if (!rows.some((x) => x.enabled)) p.isDefault = true;
      voiceTables.providers(ctx.db).push(p);
      log(ctx, p, "registered", `registered voice provider "${p.name}"`, { action: "CREATE" });
      if (body.apiKey) await storeKey(ctx, p, body.apiKey);
      return providerView(ctx.db, p);
    },
    MANAGE,
  );

  r.org.get("voice/providers/:id", (ctx) => providerView(ctx.db, provider(ctx)), READ);

  r.org.patch(
    "voice/providers/:id",
    (ctx) => {
      const p = provider(ctx);
      const patch = validateUpdate(p, (ctx.body ?? {}) as Record<string, unknown>);
      const before = auditRow(p);
      Object.assign(p, patch);
      p.updatedAt = nowIso();
      log(ctx, p, "updated", `updated the ${p.name} configuration`, { action: "UPDATE", before });
      return providerView(ctx.db, p);
    },
    MANAGE,
  );

  r.org.put("voice/providers/:id/api-key", (ctx) => storeKey(ctx, provider(ctx), ctx.body?.apiKey), MANAGE);

  r.org.delete(
    "voice/providers/:id/api-key",
    (ctx) => {
      const p = provider(ctx);
      const before = auditRow(p);
      p.apiKey = null;
      p.apiKeyUpdatedAt = nowIso();
      p.mode = "demo";
      p.status = statusOf(p);
      p.health = DEMO_HEALTH();
      p.updatedAt = nowIso();
      log(ctx, p, "key_removed", `removed the ${p.name} API key (back to demo mode)`, { action: "UPDATE", before });
      return providerView(ctx.db, p);
    },
    MANAGE,
  );

  r.org.post(
    "voice/providers/:id/test",
    async (ctx) => {
      const p = provider(ctx);
      const result = await runTest(p);
      applyTest(p, result);
      return result;
    },
    MANAGE,
  );

  r.org.post(
    "voice/providers/:id/health",
    async (ctx): Promise<ProviderHealth> => {
      const p = provider(ctx);
      if (!p.apiKey) p.health = { ...DEMO_HEALTH(), message: "Demo mode" };
      else {
        const checkedAt = nowIso();
        try {
          const h = await gatewayFor(p).health();
          p.health = { status: h.status, message: h.message, latencyMs: h.latencyMs ?? null, checkedAt, quota: h.quota ?? p.health.quota ?? null };
        } catch (e) {
          p.health = { status: "down", message: gatewayError(e).message, latencyMs: null, checkedAt, quota: p.health.quota ?? null };
        }
      }
      p.updatedAt = nowIso();
      return p.health;
    },
    MANAGE,
  );

  r.org.post(
    "voice/providers/:id/enable",
    (ctx) => {
      const p = provider(ctx);
      const before = auditRow(p);
      p.enabled = true;
      p.status = statusOf(p);
      p.updatedAt = nowIso();
      log(ctx, p, "enabled", `enabled voice provider "${p.name}"`, { action: "UPDATE", before });
      return providerView(ctx.db, p);
    },
    MANAGE,
  );

  r.org.post(
    "voice/providers/:id/disable",
    (ctx) => {
      const p = provider(ctx);
      const before = auditRow(p);
      // Allowed even for the last enabled provider: speech then falls back to simulated voices.
      p.enabled = false;
      p.status = "DISABLED";
      p.updatedAt = nowIso();
      log(ctx, p, "disabled", `disabled voice provider "${p.name}"`, { action: "UPDATE", before });
      return providerView(ctx.db, p);
    },
    MANAGE,
  );

  r.org.post(
    "voice/providers/:id/default",
    (ctx) => {
      const p = provider(ctx);
      if (!p.enabled) throw badRequest(`Enable ${p.name} before making it the default.`, "PROVIDER_DISABLED");
      const before = auditRow(p);
      for (const x of orgProviders(ctx.db, ctx.organizationId)) x.isDefault = x.id === p.id;
      platformSettings(ctx.db, ctx.organizationId).defaultProviderId = p.id;
      p.updatedAt = nowIso();
      log(ctx, p, "default", `made "${p.name}" the default voice provider`, { action: "UPDATE", before });
      return providerView(ctx.db, p);
    },
    MANAGE,
  );

  r.org.post(
    "voice/providers/:id/sync",
    (ctx) => {
      const p = provider(ctx);
      if (!p.enabled) throw badRequest(`Enable ${p.name} to sync its voices.`, "PROVIDER_DISABLED");
      if (!p.apiKey || p.mode !== "live")
        throw badRequest(`${p.name} is in demo mode. Add a working API key to sync its real voices; until then the library shows demo voices.`, "PROVIDER_DEMO_MODE");
      return syncVoices(ctx, p);
    },
    MANAGE,
  );

  r.org.delete(
    "voice/providers/:id",
    (ctx) => {
      const p = provider(ctx);
      const rows = orgProviders(ctx.db, ctx.organizationId);
      if (p.isDefault || rows.length <= 1) throw conflict(`${p.name} is the default provider. Make another provider the default first.`, "PROVIDER_IN_USE");
      const before = auditRow(p);
      ctx.db.voiceProviders = voiceTables.providers(ctx.db).filter((x) => x.id !== p.id);
      ctx.db.voices = voiceTables.voices(ctx.db).filter((v) => v.providerId !== p.id);
      const s = platformSettings(ctx.db, ctx.organizationId);
      if (s.fallbackProviderId === p.id) s.fallbackProviderId = null;
      if (s.defaultProviderId === p.id) s.defaultProviderId = rows.find((x) => x.isDefault)?.id ?? null;
      log(ctx, p, "removed", `removed voice provider "${p.name}"`, { action: "DELETE", before });
      return { success: true };
    },
    MANAGE,
  );
}

function seed(db: MockDb) {
  const rows = voiceTables.providers(db);
  if (ofOrg(rows, DEMO_ORG_ID).length) return;
  rows.push({ ...newProviderRow(DEMO_ORG_ID, "elevenlabs", VOICE_SEED.provider.elevenlabs), isDefault: true });
}

const mockModule: MockModule = { name: "voice-providers", seed, routes };

export { mockModule as module };
