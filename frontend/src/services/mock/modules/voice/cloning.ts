/**
 * Mock Voice Platform: voice cloning (`/organizations/:orgId/voice/cloning…`).
 *
 * A clone is created from audio samples (multipart upload). When the organization's default provider
 * is live, the samples go to the provider through the voice gateway and the clone is READY at once.
 * Otherwise (demo mode) processing is simulated: while PROCESSING, reads derive the stage and progress
 * from the time elapsed since processing started (~25 s) and, when done, persist READY with a quality
 * score and add the cloned voice to the library. That read-time transition stands in for the voice
 * service's background job. Audio bytes are never stored (only sample metadata) nor logged.
 */
import {
  CLONE_LIMITS,
  CLONE_PROCESSING_MS,
  CLONE_STAGES,
  cloneQuality,
  isSupportedAudio,
  processingAt,
} from "@/features/voice-platform/cloning/models/constants";
import type { CloneSample, VoiceAge, VoiceClone, VoiceGender } from "@/features/voice-platform/shared/models/types";
import { badRequest, conflict, daysAgo, forbidden, notFound, nowIso, paginate, qs, uid } from "@/services/mock/http";
import type { MockModule, OrgContext, Router } from "@/services/mock/router";
import { logAudit } from "@/services/mock/core/logs";
import { DEMO_ORG_ID } from "@/services/mock/core/seed";
import { table, type MockDb } from "@/services/mock/core/tables";
import { userSummary } from "@/services/mock/core/views";
import { accessView, canManage, canView, sectorFor, seesEverySector } from "@/services/mock/core/sector";
import { assertActiveMembers, emit, optionalText, requiredText } from "../users/policy";
import { defaultProvider, gatewayError, gatewayFor, isLive, platformSettings, recordVoiceUsage } from "./shared";
import { voiceTables, type VoiceCloneRow, type VoiceRow } from "./tables";
import { VOICE_SEED } from "./ids";
import data from "@/services/mock/data/voice/clones.json";

const MODULE = "Voice Studio";
const MB = 1024 * 1024;

/** Attributes requested for the cloned voice (applied to its library entry). */
interface CloneHints {
  language: string | null;
  gender: VoiceGender | null;
  accent: string | null;
}

/** voice_clones row plus the job bookkeeping the API doesn't expose. */
interface CloneRow extends VoiceCloneRow {
  /** When (re)processing started; progress is measured from here. */
  processingStartedAt?: string | null;
  hints?: CloneHints;
  removeBackgroundNoise?: boolean;
}

const clones = (db: MockDb) => table<CloneRow>(db, "voiceClones");
/** Library voice id of a clone: deterministic, so a replayed transition never duplicates it. */
const libraryVoiceId = (cloneId: string) => `vv_${cloneId}`;

/* ------------------------------------------------------------------ views */

export function cloneView(db: MockDb, row: CloneRow): VoiceClone {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    providerId: row.providerId,
    providerKey: row.providerKey,
    providerVoiceId: row.providerVoiceId,
    voiceId: row.voiceId,
    type: row.type,
    status: row.status,
    progress: row.progress,
    stage: row.stage,
    samples: row.samples.map((s) => ({ ...s })),
    detectedLanguage: row.detectedLanguage,
    qualityScore: row.qualityScore,
    qualityNotes: [...row.qualityNotes],
    consent: {
      confirmed: row.consent.confirmed,
      speakerName: row.consent.speakerName,
      confirmedBy: userSummary(db, row.consent.confirmedById),
      confirmedAt: row.consent.confirmedAt,
    },
    permissions: { visibility: row.permissions.visibility, userIds: [...row.permissions.userIds] },
    error: row.error,
    createdBy: userSummary(db, row.createdById),
    createdAt: row.createdAt,
    readyAt: row.readyAt,
  };
}

const auditRow = (row: CloneRow) => ({
  id: row.id,
  name: row.name,
  description: row.description,
  type: row.type,
  status: row.status,
  providerKey: row.providerKey,
  voiceId: row.voiceId,
  samples: row.samples.length,
  visibility: row.permissions.visibility,
  userIds: row.permissions.userIds,
  consentSpeaker: row.consent.speakerName,
});

/* ------------------------------------------------------------ processing */

const totalSeconds = (samples: CloneSample[]) => samples.reduce((s, x) => s + x.durationSec, 0);

/** Adds (or refreshes) the clone's library voice. */
function upsertLibraryVoice(db: MockDb, row: CloneRow, synced: boolean): VoiceRow {
  const voices = voiceTables.voices(db);
  const id = row.voiceId ?? libraryVoiceId(row.id);
  const language = row.detectedLanguage ?? row.hints?.language ?? "en-US";
  const existing = voices.find((v) => v.id === id);
  const voice: VoiceRow = {
    id,
    organizationId: row.organizationId,
    providerId: row.providerId,
    providerKey: row.providerKey,
    providerVoiceId: row.providerVoiceId ?? `demo_clone_${row.id.replace(/^vcl_/, "")}`,
    name: row.name,
    description: row.description || `Cloned voice of ${row.consent.speakerName || row.name}.`,
    language,
    languages: [language],
    gender: row.hints?.gender ?? "neutral",
    age: "middle_aged" as VoiceAge,
    accent: row.hints?.accent ?? "Neutral",
    emotions: ["neutral"],
    speakingStyle: "Conversational",
    category: "cloned",
    cloneStatus: "ready",
    quality: row.type === "professional" ? "studio" : "high",
    tags: ["cloned", row.type],
    previewText: "Hi, this is my cloned voice. How does it sound?",
    previewUrl: null,
    synced,
    usageCount: existing?.usageCount ?? 0,
    createdAt: existing?.createdAt ?? row.readyAt ?? nowIso(),
    favoritedBy: existing?.favoritedBy ?? [],
  };
  if (existing) Object.assign(existing, voice);
  else voices.push(voice);
  row.voiceId = id;
  row.providerVoiceId = voice.providerVoiceId;
  return existing ?? voice;
}

/** Marks a clone READY: quality, detected language, library voice. */
function finish(db: MockDb, row: CloneRow, readyAt: string, synced: boolean) {
  const { score, notes } = cloneQuality(totalSeconds(row.samples), row.samples.length, row.type);
  row.status = "READY";
  row.progress = 100;
  row.stage = "Ready";
  row.readyAt = readyAt;
  row.error = null;
  row.qualityScore = score;
  row.qualityNotes = row.removeBackgroundNoise ? [...notes, "Background noise was removed from the samples."] : notes;
  row.detectedLanguage = row.hints?.language ?? platformSettings(db, row.organizationId).defaultLanguage ?? "en-US";
  row.processingStartedAt = null;
  upsertLibraryVoice(db, row, synced);
}

/** Derives a PROCESSING clone's stage from elapsed time; persists READY / FAILED when done. */
function advance(db: MockDb, row: CloneRow, now = Date.now()) {
  if (row.status !== "PROCESSING") return;
  const started = Date.parse(row.processingStartedAt ?? row.createdAt);
  const { stageIndex, progress, done } = processingAt(now - started);
  if (!done) {
    row.progress = progress;
    row.stage = CLONE_STAGES[stageIndex]!;
    return;
  }
  const finishedAt = new Date(started + CLONE_PROCESSING_MS).toISOString();
  const total = totalSeconds(row.samples);
  if (total < CLONE_LIMITS.minSeconds) {
    row.status = "FAILED";
    row.progress = 100;
    row.stage = "Quality check";
    row.processingStartedAt = null;
    row.qualityScore = Math.round(Math.max(5, total * 3));
    row.qualityNotes = ["Add more audio: under 30 seconds of speech gives a rough likeness."];
    row.error = `Not enough speech: the samples contain about ${Math.round(total)} seconds of audio. Add at least ${CLONE_LIMITS.minSeconds} seconds (ideally 1–3 minutes) and retry.`;
    return;
  }
  finish(db, row, finishedAt, false);
}

/* ---------------------------------------------------------------- access */

/** Private → its creator and listed people; team → its department; organization → everyone. Owners see all. */
function canSee(ctx: OrgContext, row: CloneRow) {
  if (seesEverySector(ctx)) return true;
  const me = ctx.user.id;
  const { visibility, userIds } = row.permissions;
  return row.createdById === me || userIds.includes(me) || visibility === "organization" || (visibility === "team" && canView(ctx, row));
}

const viewFor = (ctx: OrgContext, row: CloneRow): VoiceClone => ({ ...cloneView(ctx.db, row), ...accessView(ctx, row), canEdit: mayChange(ctx, row) });
/** A department's clones are changed by its people; a private one only by its creator or an owner. */
const mayChange = (ctx: OrgContext, row: CloneRow) => row.createdById === ctx.user.id || seesEverySector(ctx) || (row.permissions.visibility !== "private" && canManage(ctx, row));

/** Changing or deleting a clone: its creator or a voice:manage holder. */
function assertOwner(ctx: OrgContext, row: CloneRow) {
  if (!mayChange(ctx, row)) {
    throw forbidden("Only the person who created this clone or a voice platform manager can change it.", "CLONE_NOT_OWNER");
  }
}

function requireClone(ctx: OrgContext, id: string): CloneRow {
  const row = clones(ctx.db).find((c) => c.id === id && c.organizationId === ctx.organizationId);
  if (!row || !canSee(ctx, row)) throw notFound("Voice clone", "CLONE_NOT_FOUND");
  return row;
}

/* ------------------------------------------------------------ validation */

const VISIBILITIES = ["private", "team", "organization"] as const;
type Visibility = (typeof VISIBILITIES)[number];
const GENDERS: VoiceGender[] = ["male", "female", "neutral"];

function parseJson<T>(value: unknown, field: string, fallback: T): T {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string") return value as T;
  try {
    return JSON.parse(value) as T;
  } catch {
    throw badRequest(`${field} must be valid JSON`, "VALIDATION_FAILED", { field });
  }
}

function parseVisibility(value: unknown): Visibility | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (!VISIBILITIES.includes(value as Visibility)) throw badRequest("Visibility must be private, team or organization", "VALIDATION_FAILED", { field: "visibility" });
  return value as Visibility;
}

function parseUserIds(ctx: OrgContext, value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  const ids = parseJson<unknown>(value, "userIds", []);
  if (!Array.isArray(ids) || ids.some((x) => typeof x !== "string")) throw badRequest("userIds must be a list of ids", "VALIDATION_FAILED", { field: "userIds" });
  const unique = [...new Set(ids as string[])];
  if (unique.length > 200) throw badRequest("Share with at most 200 people", "VALIDATION_FAILED", { field: "userIds" });
  assertActiveMembers(ctx, unique);
  return unique;
}

function assertNameFree(ctx: OrgContext, name: string, exceptId?: string) {
  const lower = name.toLowerCase();
  if (clones(ctx.db).some((c) => c.organizationId === ctx.organizationId && c.id !== exceptId && c.name.toLowerCase() === lower)) {
    throw conflict(`A cloned voice named "${name}" already exists`, "CLONE_EXISTS");
  }
}

const asBool = (v: unknown) => v === true || v === "true" || v === "1" || v === "on";

/** Validates the uploaded samples and turns them into sample metadata (bytes are not kept). */
function parseSamples(ctx: OrgContext, body: Record<string, unknown>): CloneSample[] {
  const files = ctx.files;
  if (!files.length) throw badRequest("Add at least one audio sample.", "SAMPLES_REQUIRED", { field: "files" });
  if (files.length > CLONE_LIMITS.maxFiles) throw badRequest(`Use at most ${CLONE_LIMITS.maxFiles} samples.`, "TOO_MANY_SAMPLES", { field: "files" });
  for (const f of files) {
    if (!isSupportedAudio(f.name, f.type)) throw badRequest(`"${f.name}" isn't a supported audio file. Use MP3, WAV, M4A, WebM or OGG.`, "UNSUPPORTED_AUDIO_TYPE", { field: "files", file: f.name });
    if (f.size > CLONE_LIMITS.maxFileBytes) throw badRequest(`"${f.name}" is larger than ${CLONE_LIMITS.maxFileBytes / MB} MB.`, "FILE_TOO_LARGE", { field: "files", file: f.name });
  }
  const total = files.reduce((s, f) => s + f.size, 0);
  if (total > CLONE_LIMITS.maxTotalBytes) throw badRequest(`Samples may total at most ${CLONE_LIMITS.maxTotalBytes / MB} MB.`, "SAMPLES_TOO_LARGE", { field: "files" });
  const durations = parseJson<unknown>(body.durations, "durations", []);
  const sources = parseJson<unknown>(body.sources, "sources", []);
  return files.map((f, i) => {
    const measured = Array.isArray(durations) ? Number(durations[i]) : NaN;
    // Unknown duration: estimate from size (~16 kB per second of compressed speech).
    const durationSec = Number.isFinite(measured) && measured > 0 ? Math.round(Math.min(measured, 3600) * 10) / 10 : Math.round((f.size / 16_000) * 10) / 10;
    const src = Array.isArray(sources) ? sources[i] : undefined;
    const source: CloneSample["source"] = src === "recording" || src === "upload" ? src : /^recording/i.test(f.name) ? "recording" : "upload";
    return { id: uid("vcs"), name: f.name.slice(0, 120), durationSec, sizeBytes: f.size, source };
  });
}

function parseHints(body: Record<string, unknown>): CloneHints {
  const language = optionalText(body.language, "language", 16) ?? null;
  if (language && !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(language)) throw badRequest("Use a language code such as en-US", "VALIDATION_FAILED", { field: "language" });
  const g = optionalText(body.gender, "gender", 16) ?? null;
  if (g && !GENDERS.includes(g as VoiceGender)) throw badRequest("Gender must be male, female or neutral", "VALIDATION_FAILED", { field: "gender" });
  const accent = optionalText(body.accent, "accent", 40) ?? null;
  return { language, gender: (g as VoiceGender | null) ?? null, accent };
}

/** Sends the samples to a live provider; the clone is READY when it answers. */
async function cloneOnProvider(ctx: OrgContext, row: CloneRow, files: File[]) {
  const provider = voiceTables.providers(ctx.db).find((p) => p.id === row.providerId)!;
  const started = Date.now();
  const labels: Record<string, string> = {};
  if (row.hints?.language) labels.language = row.hints.language;
  if (row.hints?.gender) labels.gender = row.hints.gender;
  if (row.hints?.accent) labels.accent = row.hints.accent;
  try {
    const result = await gatewayFor(provider).createClone({
      name: row.name,
      description: row.description || undefined,
      files: files.map((f) => ({ name: f.name, data: f })),
      labels: Object.keys(labels).length ? labels : undefined,
      removeBackgroundNoise: !!row.removeBackgroundNoise,
    });
    recordVoiceUsage(ctx.db, { organizationId: ctx.organizationId, providerKey: provider.key, kind: "clone", characters: 0, audioSec: Math.round(totalSeconds(row.samples)), latencyMs: Date.now() - started, success: true, errorCode: null, mode: "provider", agentId: null });
    row.providerVoiceId = result.providerVoiceId;
    finish(ctx.db, row, nowIso(), true);
    if (result.requiresVerification) row.qualityNotes.push("The provider asks the speaker to verify this voice before it can be shared.");
  } catch (e) {
    const err = gatewayError(e);
    recordVoiceUsage(ctx.db, { organizationId: ctx.organizationId, providerKey: provider.key, kind: "clone", characters: 0, audioSec: 0, latencyMs: Date.now() - started, success: false, errorCode: err.code, mode: "provider", agentId: null });
    throw err;
  }
}

/* ---------------------------------------------------------------- routes */

function routes(r: Router) {
  /** Whether cloning is live or simulated, and the rules the create wizard shows. */
  r.org.get(
    "/voice/cloning/capabilities",
    (ctx) => {
      const provider = defaultProvider(ctx.db, ctx.organizationId);
      const live = !!provider && isLive(provider) && provider.capabilities.includes("cloning");
      return {
        mode: live ? "live" : "demo",
        providerKey: provider?.key ?? null,
        providerName: provider?.name ?? null,
        requireConsent: platformSettings(ctx.db, ctx.organizationId).policies.requireCloneConsent,
        limits: { ...CLONE_LIMITS },
        stages: [...CLONE_STAGES],
        processingMs: CLONE_PROCESSING_MS,
      };
    },
    { permission: "voice:read" },
  );

  r.org.get(
    "/voice/cloning",
    (ctx) => {
      const status = qs.str(ctx.query, "status");
      const search = qs.str(ctx.query, "search")?.toLowerCase();
      const now = Date.now();
      const rows = clones(ctx.db).filter((c) => c.organizationId === ctx.organizationId && canSee(ctx, c));
      for (const row of rows) advance(ctx.db, row, now);
      const items = rows
        .filter((c) => !status || c.status === status)
        .filter((c) => !search || c.name.toLowerCase().includes(search) || c.description.toLowerCase().includes(search) || c.consent.speakerName.toLowerCase().includes(search))
        .map((c) => viewFor(ctx, c));
      return paginate(items, ctx.query, {
        sorters: { createdAt: (c) => c.createdAt, name: (c) => c.name.toLowerCase(), qualityScore: (c) => c.qualityScore ?? -1, status: (c) => c.status },
        defaultSort: "createdAt",
        defaultOrder: "desc",
      });
    },
    { permission: "voice:read" },
  );

  r.org.get(
    "/voice/cloning/:cloneId",
    (ctx) => {
      const row = requireClone(ctx, ctx.params.cloneId!);
      advance(ctx.db, row);
      return viewFor(ctx, row);
    },
    { permission: "voice:read" },
  );

  r.org.post(
    "/voice/cloning",
    async (ctx) => {
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const name = requiredText(body.name, "name", 2, 80, "name");
      const description = optionalText(body.description, "description", 500) ?? "";
      const type = (body.type ?? "instant") as VoiceClone["type"];
      if (type !== "instant" && type !== "professional") throw badRequest("Type must be instant or professional", "VALIDATION_FAILED", { field: "type" });
      const visibility = parseVisibility(body.visibility) ?? "private";
      const userIds = parseUserIds(ctx, body.userIds) ?? [];
      const hints = parseHints(body);
      const consent = asBool(body.consent);
      const speakerName = optionalText(body.speakerName, "speakerName", 80) ?? "";
      if (platformSettings(ctx.db, ctx.organizationId).policies.requireCloneConsent) {
        if (!consent) throw badRequest("Confirm that the speaker has consented to having their voice cloned.", "CONSENT_REQUIRED", { field: "consent" });
        if (!speakerName) throw badRequest("Enter the speaker's name for the consent record.", "VALIDATION_FAILED", { field: "speakerName" });
      }
      assertNameFree(ctx, name);
      const samples = parseSamples(ctx, body);
      const departmentId = sectorFor(ctx, body.departmentId);

      const provider = defaultProvider(ctx.db, ctx.organizationId);
      if (!provider) throw badRequest("Add a voice provider before cloning voices.", "PROVIDER_REQUIRED");
      const live = isLive(provider);
      if (live && !provider.capabilities.includes("cloning")) throw badRequest(`${provider.name} doesn't support voice cloning.`, "CAPABILITY_UNSUPPORTED");

      const now = nowIso();
      const row: CloneRow = {
        id: uid("vcl"),
        organizationId: ctx.organizationId,
        name,
        description,
        providerId: provider.id,
        providerKey: provider.key,
        providerVoiceId: null,
        voiceId: null,
        type,
        status: "PROCESSING",
        progress: 1,
        stage: CLONE_STAGES[0],
        samples,
        detectedLanguage: null,
        qualityScore: null,
        qualityNotes: [],
        consent: { confirmed: consent, speakerName: speakerName || name, confirmedById: consent ? ctx.user.id : null, confirmedAt: consent ? now : null },
        permissions: { visibility, userIds },
        departmentId,
        enabled: true,
        error: null,
        createdById: ctx.user.id,
        createdAt: now,
        readyAt: null,
        processingStartedAt: now,
        hints,
        removeBackgroundNoise: asBool(body.removeBackgroundNoise),
      };
      // Live: the provider must accept the samples before anything is stored.
      if (live) await cloneOnProvider(ctx, row, ctx.files);
      clones(ctx.db).unshift(row);

      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "VoiceClone", entityId: row.id, newValue: auditRow(row) });
      emit(ctx, "USER", "voice.clone.created", `started cloning the voice "${row.name}"`, { type: "voice_clone", id: row.id }, { samples: samples.length, mode: live ? "provider" : "simulated" });
      return viewFor(ctx, row);
    },
    { permission: "voice:clone" },
  );

  r.org.patch(
    "/voice/cloning/:cloneId",
    (ctx) => {
      const row = requireClone(ctx, ctx.params.cloneId!);
      assertOwner(ctx, row);
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const before = auditRow(row);
      const perms = (body.permissions ?? {}) as Record<string, unknown>;
      const name = body.name !== undefined ? requiredText(body.name, "name", 2, 80, "name") : undefined;
      const description = optionalText(body.description, "description", 500);
      const visibility = parseVisibility(perms.visibility ?? body.visibility);
      const userIds = parseUserIds(ctx, perms.userIds ?? body.userIds);
      if (name !== undefined && name.toLowerCase() !== row.name.toLowerCase()) assertNameFree(ctx, name, row.id);
      if (name !== undefined) row.name = name;
      if (description !== undefined) row.description = description ?? "";
      if (visibility) row.permissions.visibility = visibility;
      if (userIds) row.permissions.userIds = userIds;
      // Keep the library entry in step.
      const voice = row.voiceId ? voiceTables.voices(ctx.db).find((v) => v.id === row.voiceId) : undefined;
      if (voice) {
        voice.name = row.name;
        if (row.description) voice.description = row.description;
      }
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "VoiceClone", entityId: row.id, oldValue: before, newValue: auditRow(row) });
      emit(ctx, "USER", "voice.clone.updated", `updated the cloned voice "${row.name}"`, { type: "voice_clone", id: row.id });
      advance(ctx.db, row);
      return viewFor(ctx, row);
    },
    { permission: "voice:clone" },
  );

  r.org.post(
    "/voice/cloning/:cloneId/retry",
    async (ctx) => {
      const row = requireClone(ctx, ctx.params.cloneId!);
      assertOwner(ctx, row);
      if (row.status !== "FAILED") throw conflict("Only failed clones can be retried.", "CLONE_NOT_FAILED");
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      // Optional extra samples (multipart): appended to the existing ones.
      if (ctx.files.length) {
        const added = parseSamples(ctx, body);
        const bytes = [...row.samples, ...added].reduce((s, x) => s + x.sizeBytes, 0);
        if (bytes > CLONE_LIMITS.maxTotalBytes) throw badRequest(`Samples may total at most ${CLONE_LIMITS.maxTotalBytes / MB} MB.`, "SAMPLES_TOO_LARGE", { field: "files" });
        row.samples = [...row.samples, ...added];
      }
      const provider = voiceTables.providers(ctx.db).find((p) => p.id === row.providerId);
      const live = !!provider && isLive(provider);
      // The provider needs the audio itself, which isn't stored: new samples are required.
      if (live && !ctx.files.length) throw badRequest("Upload the samples again to retry on the live provider.", "SAMPLES_REQUIRED", { field: "files" });
      const now = nowIso();
      row.status = "PROCESSING";
      row.progress = 1;
      row.stage = CLONE_STAGES[0];
      row.error = null;
      row.qualityScore = null;
      row.qualityNotes = [];
      row.readyAt = null;
      row.processingStartedAt = now;
      if (live) {
        try {
          await cloneOnProvider(ctx, row, ctx.files);
        } catch (e) {
          row.status = "FAILED";
          row.error = (e as Error).message;
          throw e;
        }
      }
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "VoiceClone", entityId: row.id, oldValue: { id: row.id, status: "FAILED" }, newValue: { id: row.id, status: row.status, samples: row.samples.length } });
      emit(ctx, "USER", "voice.clone.retried", `retried cloning the voice "${row.name}"`, { type: "voice_clone", id: row.id });
      return viewFor(ctx, row);
    },
    { permission: "voice:clone" },
  );

  r.org.delete(
    "/voice/cloning/:cloneId",
    async (ctx) => {
      const row = requireClone(ctx, ctx.params.cloneId!);
      assertOwner(ctx, row);
      const voices = voiceTables.voices(ctx.db);
      const voice = row.voiceId ? voices.find((v) => v.id === row.voiceId) : undefined;
      if (row.voiceId) {
        const profile = voiceTables.profiles(ctx.db).find((p) => p.organizationId === ctx.organizationId && p.voiceId === row.voiceId);
        if (profile) throw conflict(`The voice profile "${profile.name}" uses this voice. Choose another voice for it first.`, "CLONE_IN_USE");
      }
      const provider = voiceTables.providers(ctx.db).find((p) => p.id === row.providerId);
      if (provider && isLive(provider) && voice?.synced && row.providerVoiceId) {
        try {
          await gatewayFor(provider).deleteClone(row.providerVoiceId);
        } catch (e) {
          const err = gatewayError(e);
          // Already gone on the provider: still remove it here.
          if (err.code !== "VOICE_NOT_FOUND" && err.status !== 404) throw err;
        }
      }
      if (voice) voices.splice(voices.indexOf(voice), 1);
      const all = clones(ctx.db);
      all.splice(all.indexOf(row), 1);
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "VoiceClone", entityId: row.id, oldValue: auditRow(row) });
      emit(ctx, "USER", "voice.clone.deleted", `deleted the cloned voice "${row.name}"`, { type: "voice_clone", id: row.id });
      return { success: true };
    },
    { permission: "voice:clone" },
  );
}

/* ------------------------------------------------------------------ seed */

type SeedClone = (typeof data.clones)[number] & {
  createdDaysAgo?: number;
  createdSecondsAgo?: number;
  readyMinutesAfter?: number;
  qualityScore?: number;
  qualityNotes?: string[];
  detectedLanguage?: string;
  error?: string;
  hints?: { language: string; gender: string; accent: string };
  voice?: { id: string; providerVoiceId: string; gender: string; age: string; accent: string; speakingStyle: string; emotions: string[]; usageCount: number };
};

function seed(db: MockDb) {
  const rows = clones(db);
  if (rows.some((c) => c.organizationId === DEMO_ORG_ID)) return;
  const providerId = voiceTables.providers(db).find((p) => p.organizationId === DEMO_ORG_ID && p.key === "elevenlabs")?.id ?? VOICE_SEED.provider.elevenlabs;
  for (const s of data.clones as SeedClone[]) {
    const createdAt = s.createdSecondsAgo !== undefined ? new Date(Date.now() - s.createdSecondsAgo * 1000).toISOString() : daysAgo(s.createdDaysAgo ?? 1, 3);
    const samples: CloneSample[] = s.samples.map((x, i) => ({ id: `${s.id}_s${i + 1}`, name: x.name, durationSec: x.durationSec, sizeBytes: x.sizeBytes, source: x.source as CloneSample["source"] }));
    const ready = s.status === "READY";
    const row: CloneRow = {
      id: s.id,
      organizationId: DEMO_ORG_ID,
      name: s.name,
      description: s.description,
      providerId,
      providerKey: "elevenlabs",
      providerVoiceId: s.voice?.providerVoiceId ?? null,
      voiceId: s.voice?.id ?? null,
      type: s.type as VoiceClone["type"],
      status: s.status as VoiceClone["status"],
      progress: s.status === "PROCESSING" ? 1 : 100,
      stage: ready ? "Ready" : s.status === "FAILED" ? "Quality check" : CLONE_STAGES[0],
      samples,
      detectedLanguage: s.detectedLanguage ?? null,
      qualityScore: s.qualityScore ?? null,
      qualityNotes: s.qualityNotes ?? [],
      consent: { confirmed: true, speakerName: s.speakerName, confirmedById: s.createdBy, confirmedAt: createdAt },
      permissions: { visibility: s.visibility as Visibility, userIds: s.userIds },
      error: s.error ?? null,
      createdById: s.createdBy,
      createdAt,
      readyAt: ready ? new Date(Date.parse(createdAt) + (s.readyMinutesAfter ?? 30) * 60_000).toISOString() : null,
      processingStartedAt: s.status === "PROCESSING" ? createdAt : null,
      hints: s.hints ? { language: s.hints.language, gender: s.hints.gender as VoiceGender, accent: s.hints.accent } : undefined,
    };
    rows.push(row);
    if (ready && s.voice) {
      const voices = voiceTables.voices(db);
      if (!voices.some((v) => v.id === s.voice!.id)) {
        voices.push({
          id: s.voice.id,
          organizationId: DEMO_ORG_ID,
          providerId,
          providerKey: "elevenlabs",
          providerVoiceId: s.voice.providerVoiceId,
          name: s.name,
          description: s.description,
          language: s.detectedLanguage ?? "en-US",
          languages: [s.detectedLanguage ?? "en-US"],
          gender: s.voice.gender as VoiceGender,
          age: s.voice.age as VoiceAge,
          accent: s.voice.accent,
          emotions: s.voice.emotions,
          speakingStyle: s.voice.speakingStyle,
          category: "cloned",
          cloneStatus: "ready",
          quality: s.type === "professional" ? "studio" : "high",
          tags: ["cloned", s.type],
          previewText: "Welcome to GAVOX AI. Let me show you what we've built this quarter.",
          previewUrl: null,
          favoritedBy: [],
          synced: false,
          usageCount: s.voice.usageCount,
          createdAt: row.readyAt!,
        });
      }
    }
  }
}

const mockModule: MockModule = { name: "voice-cloning", seed, routes };

export { mockModule as module };
