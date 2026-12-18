/**
 * Mock Voice Platform: voice changer presets (`/organizations/:orgId/voice/changer/presets…`).
 * A preset is a saved VoiceChangerSettings (plus an optional target voice for the provider's
 * speech-to-speech). Exactly one preset per organization is the default once any exist.
 */
import { CHANGER_AGES, CHANGER_GENDERS, CHANGER_LIMITS, CHANGER_TONES, DEFAULT_CHANGER_SETTINGS, PRESET_DESCRIPTION_MAX, PRESET_NAME_MAX } from "@/features/voice-platform/voice-changer/models/constants";
import type { VoiceChangerPreset, VoiceChangerSettings } from "@/features/voice-platform/shared/models/types";
import { badRequest, conflict, daysAgo, notFound, nowIso, paginate, qs, uid } from "@/services/mock/http";
import type { MockModule, OrgContext, Router } from "@/services/mock/router";
import { logAudit } from "@/services/mock/core/logs";
import { DEMO_ORG_ID, SEED_USERS } from "@/services/mock/core/seed";
import type { MockDb } from "@/services/mock/core/tables";
import { userSummary } from "@/services/mock/core/views";
import { emit, optionalText, requiredText } from "../users/policy";
import { requireVoice } from "./shared";
import { voiceTables, type VoiceChangerPresetRow } from "./tables";
import data from "@/services/mock/data/voice/changer-presets.json";

const MODULE = "Voice Platform";

export function presetView(db: MockDb, row: VoiceChangerPresetRow): VoiceChangerPreset {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    settings: { ...row.settings },
    targetVoiceId: row.targetVoiceId,
    isDefault: row.isDefault,
    createdBy: userSummary(db, row.createdById),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

const orgPresets = (ctx: OrgContext) => voiceTables.presets(ctx.db).filter((p) => p.organizationId === ctx.organizationId);

function requirePreset(ctx: OrgContext, id: string) {
  const p = orgPresets(ctx).find((x) => x.id === id);
  if (!p) throw notFound("Voice changer preset", "PRESET_NOT_FOUND");
  return p;
}

function assertNameFree(ctx: OrgContext, name: string, exceptId?: string) {
  const lower = name.toLowerCase();
  if (orgPresets(ctx).some((p) => p.id !== exceptId && p.name.toLowerCase() === lower)) throw conflict(`A preset named "${name}" already exists`, "PRESET_EXISTS");
}

const invalid = (field: string, message: string) => badRequest(message, "VALIDATION_FAILED", { field: `settings.${field}` });

function rangeValue(v: unknown, field: keyof typeof CHANGER_LIMITS): number {
  const { min, max } = CHANGER_LIMITS[field];
  const n = typeof v === "number" ? v : Number.NaN;
  if (!Number.isFinite(n) || n < min || n > max) throw invalid(field, `${field} must be between ${min} and ${max}`);
  return Math.round(n * 100) / 100;
}

function oneOf<T extends string>(v: unknown, field: string, options: { value: T }[]): T {
  if (!options.some((o) => o.value === v)) throw invalid(field, `${field} must be one of ${options.map((o) => o.value).join(", ")}`);
  return v as T;
}

/** Validates settings, merged over `base` (partial updates keep the other values). */
export function parseChangerSettings(input: unknown, base: VoiceChangerSettings = DEFAULT_CHANGER_SETTINGS): VoiceChangerSettings {
  if (input === undefined) return { ...base };
  if (!input || typeof input !== "object" || Array.isArray(input)) throw badRequest("settings must be an object", "VALIDATION_FAILED", { field: "settings" });
  const s = { ...base, ...(input as Partial<VoiceChangerSettings>) };
  const emotion = typeof s.emotion === "string" ? s.emotion.trim() : "";
  if (!emotion || emotion.length > 40) throw invalid("emotion", "Choose an emotion");
  if (s.accent !== null && (typeof s.accent !== "string" || s.accent.trim().length > 40)) throw invalid("accent", "accent must be a short label or null");
  if (typeof s.echoRemoval !== "boolean") throw invalid("echoRemoval", "echoRemoval must be true or false");
  return {
    pitch: rangeValue(s.pitch, "pitch"),
    speed: rangeValue(s.speed, "speed"),
    tone: oneOf(s.tone, "tone", CHANGER_TONES),
    emotion,
    gender: oneOf(s.gender, "gender", CHANGER_GENDERS),
    age: oneOf(s.age, "age", CHANGER_AGES),
    accent: s.accent === null || !s.accent.trim() ? null : s.accent.trim(),
    noiseReduction: rangeValue(s.noiseReduction, "noiseReduction"),
    echoRemoval: s.echoRemoval,
    enhancement: rangeValue(s.enhancement, "enhancement"),
  };
}

function parseTarget(ctx: OrgContext, v: unknown): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  if (typeof v !== "string") throw badRequest("targetVoiceId must be a voice id", "VALIDATION_FAILED", { field: "targetVoiceId" });
  return requireVoice(ctx.db, ctx.organizationId, v).id;
}

/** Makes `row` the only default of its organization. */
function makeDefault(ctx: OrgContext, row: VoiceChangerPresetRow) {
  for (const p of orgPresets(ctx)) p.isDefault = p.id === row.id;
}

const auditRow = (p: VoiceChangerPresetRow) => ({ id: p.id, name: p.name, description: p.description, settings: p.settings, targetVoiceId: p.targetVoiceId, isDefault: p.isDefault });

function copyName(ctx: OrgContext, name: string) {
  const taken = new Set(orgPresets(ctx).map((p) => p.name.toLowerCase()));
  const base = `${name} (copy)`.slice(0, PRESET_NAME_MAX);
  if (!taken.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) {
    const n = `${name} (copy ${i})`.slice(0, PRESET_NAME_MAX);
    if (!taken.has(n.toLowerCase())) return n;
  }
}

function routes(r: Router) {
  r.org.get(
    "/voice/changer/presets",
    (ctx) => {
      const search = qs.str(ctx.query, "search")?.toLowerCase();
      const rows = orgPresets(ctx)
        .filter((p) => !search || p.name.toLowerCase().includes(search) || p.description.toLowerCase().includes(search))
        .map((p) => presetView(ctx.db, p));
      // Default first, then by name.
      const query = qs.str(ctx.query, "sort") ? ctx.query : { ...ctx.query, sort: "default" };
      return paginate(rows, query, {
        sorters: { default: (p) => `${p.isDefault ? 0 : 1}${p.name.toLowerCase()}`, name: (p) => p.name.toLowerCase(), updatedAt: (p) => p.updatedAt, createdAt: (p) => p.createdAt },
        defaultSort: "default",
        maxPageSize: 200,
      });
    },
    { permission: "voice:read" },
  );

  r.org.get("/voice/changer/presets/:presetId", (ctx) => presetView(ctx.db, requirePreset(ctx, ctx.params.presetId!)), { permission: "voice:read" });

  r.org.post(
    "/voice/changer/presets",
    (ctx) => {
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const name = requiredText(body.name, "name", 2, PRESET_NAME_MAX, "name");
      const description = optionalText(body.description, "description", PRESET_DESCRIPTION_MAX) ?? "";
      const settings = parseChangerSettings(body.settings);
      const targetVoiceId = parseTarget(ctx, body.targetVoiceId) ?? null;
      assertNameFree(ctx, name);
      const now = nowIso();
      const row: VoiceChangerPresetRow = {
        id: uid("vcp"),
        organizationId: ctx.organizationId,
        name,
        description,
        settings,
        targetVoiceId,
        isDefault: false,
        createdById: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      };
      voiceTables.presets(ctx.db).push(row);
      if (body.isDefault === true || orgPresets(ctx).length === 1) makeDefault(ctx, row);
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "VoiceChangerPreset", entityId: row.id, newValue: auditRow(row) });
      emit(ctx, "USER", "voice.changer_preset.created", `created the voice changer preset "${row.name}"`, { type: "voice_changer_preset", id: row.id });
      return presetView(ctx.db, row);
    },
    { permission: "voice:create" },
  );

  r.org.patch(
    "/voice/changer/presets/:presetId",
    (ctx) => {
      const row = requirePreset(ctx, ctx.params.presetId!);
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const before = auditRow(row);
      const name = body.name !== undefined ? requiredText(body.name, "name", 2, PRESET_NAME_MAX, "name") : undefined;
      const description = optionalText(body.description, "description", PRESET_DESCRIPTION_MAX);
      const settings = body.settings !== undefined ? parseChangerSettings(body.settings, row.settings) : undefined;
      const targetVoiceId = parseTarget(ctx, body.targetVoiceId);
      if (name !== undefined && name.toLowerCase() !== row.name.toLowerCase()) assertNameFree(ctx, name, row.id);
      if (name !== undefined) row.name = name;
      if (description !== undefined) row.description = description ?? "";
      if (settings) row.settings = settings;
      if (targetVoiceId !== undefined) row.targetVoiceId = targetVoiceId;
      if (body.isDefault === true) makeDefault(ctx, row);
      row.updatedAt = nowIso();
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "VoiceChangerPreset", entityId: row.id, oldValue: before, newValue: auditRow(row) });
      emit(ctx, "USER", "voice.changer_preset.updated", `updated the voice changer preset "${row.name}"`, { type: "voice_changer_preset", id: row.id });
      return presetView(ctx.db, row);
    },
    { permission: "voice:create" },
  );

  r.org.post(
    "/voice/changer/presets/:presetId/duplicate",
    (ctx) => {
      const src = requirePreset(ctx, ctx.params.presetId!);
      const now = nowIso();
      const row: VoiceChangerPresetRow = {
        ...src,
        id: uid("vcp"),
        name: copyName(ctx, src.name),
        settings: { ...src.settings },
        isDefault: false,
        createdById: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      };
      const all = voiceTables.presets(ctx.db);
      all.splice(all.indexOf(src) + 1, 0, row);
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "VoiceChangerPreset", entityId: row.id, newValue: auditRow(row) });
      emit(ctx, "USER", "voice.changer_preset.created", `duplicated the voice changer preset "${src.name}"`, { type: "voice_changer_preset", id: row.id });
      return presetView(ctx.db, row);
    },
    { permission: "voice:create" },
  );

  r.org.post(
    "/voice/changer/presets/:presetId/default",
    (ctx) => {
      const row = requirePreset(ctx, ctx.params.presetId!);
      const previous = orgPresets(ctx).find((p) => p.isDefault);
      makeDefault(ctx, row);
      row.updatedAt = nowIso();
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "VoiceChangerPreset", entityId: row.id, oldValue: { id: row.id, isDefault: previous?.id === row.id }, newValue: { id: row.id, isDefault: true } });
      emit(ctx, "USER", "voice.changer_preset.default", `made "${row.name}" the default voice changer preset`, { type: "voice_changer_preset", id: row.id });
      return presetView(ctx.db, row);
    },
    { permission: "voice:create" },
  );

  r.org.delete(
    "/voice/changer/presets/:presetId",
    (ctx) => {
      const row = requirePreset(ctx, ctx.params.presetId!);
      const all = voiceTables.presets(ctx.db);
      all.splice(all.indexOf(row), 1);
      // Keep a default while presets remain.
      if (row.isDefault) {
        const next = orgPresets(ctx)[0];
        if (next) next.isDefault = true;
      }
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "VoiceChangerPreset", entityId: row.id, oldValue: auditRow(row) });
      emit(ctx, "USER", "voice.changer_preset.deleted", `deleted the voice changer preset "${row.name}"`, { type: "voice_changer_preset", id: row.id });
      return { success: true };
    },
    { permission: "voice:delete" },
  );
}

function seed(db: MockDb) {
  const rows = voiceTables.presets(db);
  if (rows.some((p) => p.organizationId === DEMO_ORG_ID)) return;
  data.presets.forEach((p, i) => {
    const at = daysAgo(30 - i * 4, i);
    rows.push({
      id: p.id,
      organizationId: DEMO_ORG_ID,
      name: p.name,
      description: p.description,
      settings: p.settings as VoiceChangerSettings,
      targetVoiceId: null,
      isDefault: p.isDefault,
      createdById: i % 2 ? SEED_USERS.admin : SEED_USERS.superAdmin,
      createdAt: at,
      updatedAt: at,
    });
  });
}

const mockModule: MockModule = { name: "voice-changer", seed, routes };

export { mockModule as module };
