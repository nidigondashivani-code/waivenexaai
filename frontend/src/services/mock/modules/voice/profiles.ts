/**
 * Mock Voice Platform: voice profiles (`/organizations/:orgId/voice/profiles…`): reusable voice +
 * tuned settings + pronunciation rules that agents use. One profile per organization is the default.
 */
import { VOICE_LANGUAGES } from "@/features/voice-platform/shared/models/constants";
import { DEFAULT_VOICE_SETTINGS, type PronunciationRule, type VoiceProfile, type VoiceSettings } from "@/features/voice-platform/shared/models/types";
import { badRequest, conflict, daysAgo, notFound, nowIso, paginate, qs, uid } from "@/services/mock/http";
import type { MockModule, OrgContext, Router } from "@/services/mock/router";
import { logActivity, logAudit } from "@/services/mock/core/logs";
import { DEMO_ORG_ID, SEED_USERS } from "@/services/mock/core/seed";
import type { MockDb } from "@/services/mock/core/tables";
import { userSummary } from "@/services/mock/core/views";
import { accessView, assertCanManage, assertOwnerOnly, canManage, canView, sectorFor } from "@/services/mock/core/sector";
import data from "@/services/mock/data/voice/profiles.json";
import { defaultProvider, voiceRef } from "./shared";
import { ofOrg, voiceTables, type VoiceProfileRow } from "./tables";

const MODULE = "Voice Studio";

/* --------------------------------------------------------------- validation */

type Errors = Record<string, string[]>;

const RANGES: Record<Exclude<keyof VoiceSettings, "emotion" | "speakerBoost">, [number, number]> = {
  pitch: [-12, 12],
  speed: [0.5, 2],
  stability: [0, 1],
  similarity: [0, 1],
  style: [0, 1],
  volume: [0, 1],
  pauseMs: [0, 2000],
};

/** Full settings from a (partial) input; range errors are collected under `settings.<field>`. */
export function validateSettings(input: unknown, base: VoiceSettings, errors: Errors): VoiceSettings {
  const s = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out: VoiceSettings = { ...base };
  for (const [key, [min, max]] of Object.entries(RANGES) as [keyof typeof RANGES, [number, number]][]) {
    if (s[key] === undefined) continue;
    const n = Number(s[key]);
    if (!Number.isFinite(n) || n < min || n > max) errors[`settings.${key}`] = [`${key} must be between ${min} and ${max}.`];
    else out[key] = key === "pauseMs" ? Math.round(n) : n;
  }
  if (s.emotion !== undefined) {
    const e = String(s.emotion ?? "").trim();
    if (!e || e.length > 40) errors["settings.emotion"] = ["Choose an emotion."];
    else out.emotion = e;
  }
  if (s.speakerBoost !== undefined) out.speakerBoost = !!s.speakerBoost;
  return out;
}

/** Pronunciation rules (profile or global dictionary). */
export function validateRules(input: unknown, field: string, errors: Errors, max = 200): PronunciationRule[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) {
    errors[field] = ["Pronunciation rules must be a list."];
    return [];
  }
  if (input.length > max) errors[field] = [`Use at most ${max} pronunciation rules.`];
  const seen = new Set<string>();
  return input.slice(0, max).map((raw, i) => {
    const r = (raw ?? {}) as Record<string, unknown>;
    const term = String(r.term ?? "").trim();
    const replacement = String(r.replacement ?? "").trim();
    const type = r.type === "phoneme" ? "phoneme" : "alias";
    const caseSensitive = !!r.caseSensitive;
    if (!term || term.length > 80) errors[`${field}.${i}.term`] = ["Enter the word or phrase (up to 80 characters)."];
    if (!replacement || replacement.length > 200) errors[`${field}.${i}.replacement`] = ["Enter how to say it (up to 200 characters)."];
    const dedupe = caseSensitive ? term : term.toLowerCase();
    if (term && seen.has(dedupe)) errors[`${field}.${i}.term`] = [`"${term}" has more than one rule.`];
    seen.add(dedupe);
    return {
      id: typeof r.id === "string" && r.id ? r.id : uid("pr"),
      term,
      replacement,
      type,
      alphabet: type === "phoneme" ? (r.alphabet === "cmu" ? "cmu" : "ipa") : null,
      caseSensitive,
    };
  });
}

export function throwIfErrors(errors: Errors) {
  const first = Object.values(errors)[0];
  if (first) throw badRequest(first[0]!, "VALIDATION_FAILED", errors);
}

/* -------------------------------------------------------------------- views */

export function profileView(db: MockDb, p: VoiceProfileRow): VoiceProfile {
  const { organizationId, createdById, ...rest } = p;
  const voice = voiceTables.voices(db).find((v) => v.id === p.voiceId && v.organizationId === organizationId);
  const provider = voice ? voiceTables.providers(db).find((x) => x.id === voice.providerId) : defaultProvider(db, organizationId);
  return {
    ...rest,
    settings: { ...p.settings },
    pronunciation: p.pronunciation.map((r) => ({ ...r })),
    providerId: voice?.providerId ?? provider?.id ?? "",
    providerKey: voice?.providerKey ?? provider?.key ?? "elevenlabs",
    voice: voice ? voiceRef(voice) : null,
    usedByAgents: voiceTables.agents(db).filter((a) => a.organizationId === organizationId && a.voiceProfileId === p.id).length,
    createdBy: userSummary(db, createdById),
  };
}

const auditRow = (p: VoiceProfileRow) => ({ id: p.id, name: p.name, voiceId: p.voiceId, language: p.language, accent: p.accent, settings: p.settings, pronunciation: p.pronunciation.length, isDefault: p.isDefault });

function requireProfile(ctx: OrgContext, id: string) {
  const p = voiceTables.profiles(ctx.db).find((x) => x.id === id && x.organizationId === ctx.organizationId);
  if (!p || !canView(ctx, p)) throw notFound("Voice profile", "PROFILE_NOT_FOUND");
  return p;
}

function managedProfile(ctx: OrgContext, id: string) {
  const p = requireProfile(ctx, id);
  assertCanManage(ctx, p, "voice profile");
  return p;
}

const viewFor = (ctx: OrgContext, p: VoiceProfileRow): VoiceProfile => ({ ...profileView(ctx.db, p), ...accessView(ctx, p) });

const orgProfiles = (ctx: OrgContext) => ofOrg(voiceTables.profiles(ctx.db), ctx.organizationId);

function assertNameFree(ctx: OrgContext, name: string, exceptId?: string) {
  const lower = name.toLowerCase();
  if (orgProfiles(ctx).some((p) => p.id !== exceptId && p.name.toLowerCase() === lower)) throw conflict(`A voice profile named "${name}" already exists.`, "PROFILE_EXISTS");
}

/** Validates a create (all required fields) or update (only given fields) body. */
function parse(ctx: OrgContext, body: Record<string, unknown>, current?: VoiceProfileRow) {
  const errors: Errors = {};
  const out: Partial<VoiceProfileRow> = {};
  const creating = !current;
  if (creating || body.name !== undefined) {
    const name = String(body.name ?? "").trim();
    if (name.length < 2 || name.length > 80) errors.name = ["Name must be 2–80 characters."];
    else out.name = name;
  }
  if (body.description !== undefined) {
    const d = String(body.description ?? "").trim();
    if (d.length > 500) errors.description = ["Use 500 characters or fewer."];
    else out.description = d;
  } else if (creating) out.description = "";
  if (creating || body.voiceId !== undefined) {
    const id = String(body.voiceId ?? "");
    const voice = voiceTables.voices(ctx.db).find((v) => v.id === id && v.organizationId === ctx.organizationId);
    if (!voice) errors.voiceId = [id ? "That voice doesn't exist in your library." : "Choose a voice."];
    else {
      out.voiceId = voice.id;
      if (creating && body.accent === undefined) out.accent = voice.accent;
      if (creating && body.language === undefined) out.language = voice.language;
    }
  }
  if (body.language !== undefined || (creating && !out.language)) {
    const lang = String(body.language ?? "");
    if (!(VOICE_LANGUAGES as readonly string[]).includes(lang)) errors.language = ["Choose a supported language."];
    else out.language = lang;
  }
  if (body.accent !== undefined) {
    const a = String(body.accent ?? "").trim();
    if (a.length > 40) errors.accent = ["Use 40 characters or fewer."];
    else out.accent = a;
  }
  if (creating || body.settings !== undefined) out.settings = validateSettings(body.settings, current?.settings ?? DEFAULT_VOICE_SETTINGS, errors);
  if (creating || body.pronunciation !== undefined) out.pronunciation = validateRules(body.pronunciation, "pronunciation", errors, 100);
  throwIfErrors(errors);
  return out;
}

function makeDefault(ctx: OrgContext, p: VoiceProfileRow) {
  for (const x of orgProfiles(ctx)) x.isDefault = x.id === p.id;
}

function log(ctx: OrgContext, p: VoiceProfileRow, action: string, text: string, audit: "CREATE" | "UPDATE" | "DELETE", before?: Record<string, unknown>) {
  logActivity(ctx, { category: "ORGANIZATION", action: `voice.profile.${action}`, description: text, target: { type: "voice_profile", id: p.id } });
  logAudit(ctx, { module: MODULE, action: audit, entityType: "VoiceProfile", entityId: p.id, oldValue: before ?? null, newValue: audit === "DELETE" ? null : auditRow(p) });
}

/* ------------------------------------------------------------------- routes */

function routes(r: Router) {
  r.org.get(
    "voice/profiles",
    (ctx) => {
      const search = qs.str(ctx.query, "search")?.trim().toLowerCase();
      const voiceIds = qs.list(ctx.query, "voiceId");
      const languages = qs.list(ctx.query, "language");
      const departmentId = qs.str(ctx.query, "departmentId");
      const rows = orgProfiles(ctx)
        .filter((p) => canView(ctx, p))
        .map((p) => viewFor(ctx, p))
        .filter(
          (p) =>
            (!departmentId || p.departmentId === departmentId) &&
            (!search || [p.name, p.description, p.voice?.name ?? "", p.accent].some((s) => s.toLowerCase().includes(search))) &&
            (!voiceIds.length || voiceIds.includes(p.voiceId)) &&
            (!languages.length || languages.includes(p.language)),
        );
      const query = qs.str(ctx.query, "sort") ? ctx.query : { ...ctx.query, sort: "name", order: "asc" };
      return paginate(rows, query, {
        sorters: { name: (p) => p.name.toLowerCase(), createdAt: (p) => p.createdAt, updatedAt: (p) => p.updatedAt, usedByAgents: (p) => p.usedByAgents },
        defaultSort: "name",
        maxPageSize: 200,
      });
    },
    { permission: "voice:read" },
  );

  r.org.get("voice/profiles/:id", (ctx) => viewFor(ctx, requireProfile(ctx, ctx.params.id!)), { permission: "voice:read" });

  r.org.post(
    "voice/profiles",
    (ctx) => {
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const fields = parse(ctx, body);
      assertNameFree(ctx, fields.name!);
      if (body.isDefault) assertOwnerOnly(ctx, "choose the default voice profile");
      const departmentId = sectorFor(ctx, body.departmentId);
      const now = nowIso();
      const p: VoiceProfileRow = {
        id: uid("vpf"),
        organizationId: ctx.organizationId,
        name: fields.name!,
        description: fields.description ?? "",
        voiceId: fields.voiceId!,
        language: fields.language!,
        accent: fields.accent ?? "",
        settings: fields.settings!,
        pronunciation: fields.pronunciation ?? [],
        isDefault: false,
        departmentId,
        enabled: true,
        createdById: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      };
      voiceTables.profiles(ctx.db).push(p);
      if (body.isDefault || orgProfiles(ctx).length === 1) makeDefault(ctx, p);
      log(ctx, p, "created", `created voice profile "${p.name}"`, "CREATE");
      return viewFor(ctx, p);
    },
    { permission: "voice:create" },
  );

  r.org.patch(
    "voice/profiles/:id",
    (ctx) => {
      const p = managedProfile(ctx, ctx.params.id!);
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const fields = parse(ctx, body, p);
      if (fields.name && fields.name.toLowerCase() !== p.name.toLowerCase()) assertNameFree(ctx, fields.name, p.id);
      if (body.isDefault === true) assertOwnerOnly(ctx, "choose the default voice profile");
      const before = auditRow(p);
      if (body.departmentId !== undefined && (body.departmentId || null) !== (p.departmentId ?? null)) p.departmentId = sectorFor(ctx, body.departmentId);
      Object.assign(p, fields, { updatedAt: nowIso() });
      if (body.isDefault === true) makeDefault(ctx, p);
      log(ctx, p, "updated", `updated voice profile "${p.name}"`, "UPDATE", before);
      return viewFor(ctx, p);
    },
    { permission: "voice:create" },
  );

  r.org.post(
    "voice/profiles/:id/duplicate",
    (ctx) => {
      const src = requireProfile(ctx, ctx.params.id!);
      const names = new Set(orgProfiles(ctx).map((p) => p.name.toLowerCase()));
      let name = `${src.name} (copy)`;
      for (let i = 2; names.has(name.toLowerCase()); i++) name = `${src.name} (copy ${i})`;
      const now = nowIso();
      const p: VoiceProfileRow = {
        ...structuredClone(src),
        id: uid("vpf"),
        name: name.slice(0, 80),
        isDefault: false,
        enabled: true,
        departmentId: canManage(ctx, src) ? src.departmentId : sectorFor(ctx, null),
        pronunciation: src.pronunciation.map((r) => ({ ...r, id: uid("pr") })),
        createdById: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      };
      voiceTables.profiles(ctx.db).push(p);
      log(ctx, p, "duplicated", `duplicated voice profile "${src.name}"`, "CREATE");
      return viewFor(ctx, p);
    },
    { permission: "voice:create" },
  );

  r.org.post(
    "voice/profiles/:id/default",
    (ctx) => {
      const p = managedProfile(ctx, ctx.params.id!);
      assertOwnerOnly(ctx, "choose the default voice profile");
      const before = auditRow(p);
      makeDefault(ctx, p);
      p.updatedAt = nowIso();
      log(ctx, p, "default", `made "${p.name}" the default voice profile`, "UPDATE", before);
      return viewFor(ctx, p);
    },
    { permission: "voice:create" },
  );

  r.org.delete(
    "voice/profiles/:id",
    (ctx) => {
      const p = managedProfile(ctx, ctx.params.id!);
      const agents = voiceTables.agents(ctx.db).filter((a) => a.organizationId === ctx.organizationId && a.voiceProfileId === p.id);
      if (agents.length) {
        const names = agents.slice(0, 3).map((a) => a.name).join(", ");
        throw conflict(`"${p.name}" is used by ${agents.length} agent${agents.length === 1 ? "" : "s"} (${names}${agents.length > 3 ? "…" : ""}). Assign them another profile first.`, "PROFILE_IN_USE");
      }
      const before = auditRow(p);
      ctx.db.voiceProfiles = voiceTables.profiles(ctx.db).filter((x) => x.id !== p.id);
      if (p.isDefault) {
        const next = orgProfiles(ctx).sort((a, b) => a.name.localeCompare(b.name))[0];
        if (next) next.isDefault = true;
      }
      log(ctx, p, "deleted", `deleted voice profile "${p.name}"`, "DELETE", before);
      return { success: true };
    },
    { permission: "voice:delete" },
  );
}

/* --------------------------------------------------------------------- seed */

interface SeedProfile {
  id: string;
  name: string;
  description: string;
  voiceId: string;
  language: string;
  accent: string;
  isDefault: boolean;
  createdBy: keyof typeof SEED_USERS;
  days: number;
  settings: VoiceSettings;
  pronunciation: PronunciationRule[];
}

function seed(db: MockDb) {
  const rows = voiceTables.profiles(db);
  if (ofOrg(rows, DEMO_ORG_ID).length) return;
  for (const s of (data as { profiles: SeedProfile[] }).profiles) {
    rows.push({
      id: s.id,
      organizationId: DEMO_ORG_ID,
      name: s.name,
      description: s.description,
      voiceId: s.voiceId,
      language: s.language,
      accent: s.accent,
      settings: { ...DEFAULT_VOICE_SETTINGS, ...s.settings },
      pronunciation: s.pronunciation,
      isDefault: s.isDefault,
      createdById: SEED_USERS[s.createdBy],
      createdAt: daysAgo(s.days),
      updatedAt: daysAgo(Math.max(1, Math.floor(s.days / 3))),
    });
  }
}

const mockModule: MockModule = { name: "voice-profiles", seed, routes };

export { mockModule as module };
