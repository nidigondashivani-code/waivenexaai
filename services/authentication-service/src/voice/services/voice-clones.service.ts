import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { CacheService } from '../../common/cache/cache.service.js';
import { ilike } from '../../common/http/pagination.js';
import { AuditService } from '../../foundation/audit/audit.service.js';
import { USER_SUMMARY_SELECT } from '../../foundation/shared/user-summary.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { CloneListQueryDto, CreateCloneDto, RetryCloneDto, UpdateCloneDto, UploadedSample } from '../dto/clone.dto.js';
import { toVoiceHttpException, voiceError } from '../exceptions/voice-http.exception.js';
import { asVoiceProviderError } from '../exceptions/voice-provider.error.js';
import type { ProviderAccount } from '../interfaces/voice-provider.interface.js';
import { cloneView, keyFromDb, toUsers, upper, type CloneRow, type CloneSample, type ProviderRow } from '../utils/views.js';
import { VoiceLibraryService } from './voice-library.service.js';
import { VoiceProviderManager } from './voice-provider-manager.service.js';
import type { Caller } from './voice-speech.service.js';

const MODULE = 'voice';
export const CLONE_LIMITS = {
  maxFiles: 25,
  maxFileBytes: 10 * 1024 * 1024,
  maxTotalBytes: 50 * 1024 * 1024,
  minSeconds: 30,
  recommendedSeconds: 60,
  idealMinSeconds: 60,
  idealMaxSeconds: 180,
  maxRecordingSeconds: 300,
};
const STAGES = ['Uploading samples', 'Analyzing audio', 'Creating voice', 'Ready'];
const AUDIO_TYPES = /^(audio\/|video\/webm$|video\/mp4$|application\/octet-stream$)/;
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|oga|opus|webm|flac|mp4|weba)$/i;
const ACCOUNT_TTL_SECONDS = 300;

const snapshot = (c: CloneRow) => ({ name: c.name, description: c.description, status: c.status, providerVoiceId: c.providerVoiceId, visibility: c.visibility, sharedUserIds: c.sharedUserIds, samples: (c.samples as unknown[]).length });

/**
 * Voice cloning through the organization's cloning provider (ElevenLabs instant voice cloning).
 * Consent is mandatory and recorded. Sample audio is forwarded to the provider and not retained:
 * only sample metadata is stored. A ready clone is also a library voice, usable in profiles and
 * agents. Account limits (plan without cloning, restricted keys, voice slots) are reported as
 * VOICE_FEATURE_UNAVAILABLE / VOICE_PERMISSION_DENIED instead of generic failures.
 */
@Injectable()
export class VoiceClonesService {
  private readonly logger = new Logger('VoiceClones');

  constructor(
    private readonly prisma: PrismaService,
    private readonly manager: VoiceProviderManager,
    private readonly library: VoiceLibraryService,
    private readonly cache: CacheService,
    private readonly audit: AuditService,
  ) {}

  /** The provider clones are made with: the default one if it can clone, else any enabled one that can. */
  private async cloningProvider(organizationId: string): Promise<ProviderRow | null> {
    const rows = (await this.manager.ensureProviders(organizationId)).filter((r) => r.enabled && r.capabilities.includes('cloning') && this.manager.isAvailable(r.key));
    return rows.find((r) => r.isDefault) ?? rows[0] ?? null;
  }

  /** Account features (cached), or null when unknown (restricted key, provider down). */
  private async account(row: ProviderRow): Promise<ProviderAccount | null> {
    if (!this.manager.hasCredentials(row)) return null;
    return this.cache.wrap(`voice:account:${row.id}:${row.apiKeyLast4 ?? 'env'}`, ACCOUNT_TTL_SECONDS, async () => {
      const r = await (await this.manager.adapter(row)).testConnection();
      return r.ok ? r.account : null;
    });
  }

  async capabilities(organizationId: string) {
    const row = await this.cloningProvider(organizationId);
    const live = !!row && this.manager.isLive(row);
    const account = live ? await this.account(row!).catch(() => null) : null;
    const instant = account?.features.instantCloning ?? null;
    const professional = account?.features.professionalCloning ?? null;
    return {
      mode: live ? ('live' as const) : ('demo' as const),
      providerKey: row ? keyFromDb(row.key) : null,
      providerName: row?.name ?? null,
      requireConsent: true,
      // null = the provider did not say (restricted key): creation will tell.
      features: { instant: live ? (instant ?? null) : false, professional: live ? (professional === true ? 'provider_console' : false) : false },
      account: account ? { tier: account.tier, voiceLimit: account.voiceLimit } : null,
      reason: !row
        ? 'No enabled voice provider supports cloning.'
        : !live
          ? `Add a ${row.name} API key to clone voices.`
          : instant === false
            ? `Instant voice cloning is not included in this ${row.name} plan${account?.tier ? ` (${account.tier})` : ''}.`
            : null,
      limits: CLONE_LIMITS,
      stages: STAGES,
      processingMs: 0,
    };
  }

  /* ------------------------------------------------------------------ reads */

  private visibleWhere(organizationId: string, userId: string | null): Prisma.VoiceCloneWhereInput {
    // Private clones: their creator and the users they are shared with (API keys see everything).
    return userId
      ? { organizationId, OR: [{ visibility: { not: 'PRIVATE' } }, { createdById: userId }, { sharedUserIds: { has: userId } }] }
      : { organizationId };
  }

  private async views(rows: CloneRow[]) {
    const ids = [...new Set(rows.flatMap((c) => [c.createdById, c.consentConfirmedById]).filter((x): x is string => !!x))];
    const users = toUsers(ids.length ? await this.prisma.user.findMany({ where: { id: { in: ids } }, select: USER_SUMMARY_SELECT }) : []);
    const providers = new Map((await this.prisma.voiceProvider.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.providerId))] } }, select: { id: true, key: true } })).map((p) => [p.id, keyFromDb(p.key)]));
    return rows.map((c) => cloneView(c, providers.get(c.providerId) ?? 'elevenlabs', users));
  }

  async list(caller: Caller, q: CloneListQueryDto) {
    const where: Prisma.VoiceCloneWhereInput = {
      AND: [
        this.visibleWhere(caller.organizationId, caller.userId),
        ...(q.status ? [{ status: upper<CloneRow['status']>(q.status) }] : []),
        ...(q.search ? [{ OR: [{ name: ilike(q.search) }, { description: ilike(q.search) }, { consentSpeakerName: ilike(q.search) }] }] : []),
      ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.voiceClone.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.voiceClone.count({ where }),
    ]);
    return { items: await this.views(rows), total, page: q.page, pageSize: q.pageSize, pageCount: Math.max(1, Math.ceil(total / q.pageSize)) };
  }

  private async findRow(caller: Caller, id: string): Promise<CloneRow> {
    const row = await this.prisma.voiceClone.findFirst({ where: { AND: [{ id }, this.visibleWhere(caller.organizationId, caller.userId)] } });
    if (!row) throw voiceError(404, 'VOICE_CLONE_NOT_FOUND', 'Cloned voice not found.');
    return row;
  }

  async get(caller: Caller, id: string) {
    return (await this.views([await this.findRow(caller, id)]))[0]!;
  }

  /* ----------------------------------------------------------------- create */

  private checkSamples(files: UploadedSample[] | undefined, meta: { durations?: (number | null)[]; sources?: ('upload' | 'recording')[] }): CloneSample[] {
    if (!files?.length) throw voiceError(400, 'VOICE_CLONE_SAMPLES_REQUIRED', 'Add at least one audio sample.');
    if (files.length > CLONE_LIMITS.maxFiles) throw voiceError(400, 'VOICE_CLONE_TOO_MANY_SAMPLES', `Use at most ${CLONE_LIMITS.maxFiles} samples.`);
    let total = 0;
    for (const f of files) {
      if (!AUDIO_TYPES.test(f.mimetype) || (f.mimetype === 'application/octet-stream' && !AUDIO_EXT.test(f.originalname))) {
        throw voiceError(415, 'VOICE_CLONE_SAMPLE_TYPE', `"${f.originalname}" is not an audio file.`);
      }
      if (f.size > CLONE_LIMITS.maxFileBytes) throw voiceError(413, 'VOICE_CLONE_SAMPLE_TOO_LARGE', `"${f.originalname}" is larger than ${CLONE_LIMITS.maxFileBytes / 1024 / 1024} MB.`);
      total += f.size;
    }
    if (total > CLONE_LIMITS.maxTotalBytes) throw voiceError(413, 'VOICE_CLONE_SAMPLES_TOO_LARGE', `Samples are limited to ${CLONE_LIMITS.maxTotalBytes / 1024 / 1024} MB in total.`);
    return files.map((f, i) => ({
      id: randomUUID(),
      name: f.originalname.slice(0, 200) || `sample-${i + 1}`,
      durationSec: typeof meta.durations?.[i] === 'number' && meta.durations[i]! > 0 ? Math.round(meta.durations[i]! * 10) / 10 : 0,
      sizeBytes: f.size,
      source: meta.sources?.[i] === 'recording' ? 'recording' : 'upload',
    }));
  }

  private qualityOf(samples: CloneSample[]) {
    const seconds = samples.reduce((a, s) => a + s.durationSec, 0);
    const notes: string[] = [];
    if (!seconds) return { score: null, notes: ['Sample length unknown: aim for 1–3 minutes of clear speech.'] };
    if (seconds < CLONE_LIMITS.minSeconds) notes.push(`Only ${Math.round(seconds)} s of audio: add more for a closer match (1–3 minutes is ideal).`);
    else if (seconds < CLONE_LIMITS.idealMinSeconds) notes.push('Usable, but 1–3 minutes of audio gives a closer match.');
    if (seconds > CLONE_LIMITS.idealMaxSeconds * 2) notes.push('More than 6 minutes rarely improves an instant clone.');
    const score = Math.round(Math.min(100, Math.max(20, (Math.min(seconds, CLONE_LIMITS.idealMaxSeconds) / CLONE_LIMITS.idealMaxSeconds) * 100)));
    return { score, notes };
  }

  async create(caller: Caller, dto: CreateCloneDto, files: UploadedSample[] | undefined) {
    if (!dto.consent) throw voiceError(400, 'VOICE_CLONE_CONSENT_REQUIRED', 'Confirm that the speaker consented to having their voice cloned.');
    if (dto.type === 'professional') {
      throw voiceError(501, 'VOICE_FEATURE_UNAVAILABLE', 'Professional voice cloning needs identity verification and hours of audio: create it in the provider console, then sync the library. Instant cloning is available here.');
    }
    const row = await this.cloningProvider(caller.organizationId);
    if (!row) throw voiceError(501, 'VOICE_FEATURE_UNAVAILABLE', 'No enabled voice provider supports cloning.');
    if (!this.manager.hasCredentials(row)) throw voiceError(424, 'VOICE_PROVIDER_NOT_CONFIGURED', `Add a ${row.name} API key to clone voices.`);
    const samples = this.checkSamples(files, dto);
    const quality = this.qualityOf(samples);
    const clone = await this.prisma.voiceClone.create({
      data: {
        organizationId: caller.organizationId,
        providerId: row.id,
        name: dto.name.trim(),
        description: dto.description?.trim() ?? '',
        type: 'INSTANT',
        status: 'PROCESSING',
        progress: 10,
        stage: STAGES[0]!,
        samples: samples as unknown as Prisma.InputJsonValue,
        detectedLanguage: dto.language ?? null,
        qualityScore: quality.score,
        qualityNotes: quality.notes,
        consentSpeakerName: dto.speakerName.trim(),
        consentConfirmedById: caller.userId,
        consentConfirmedAt: new Date(),
        visibility: upper<CloneRow['visibility']>(dto.visibility ?? 'private'),
        sharedUserIds: dto.userIds ?? [],
        createdById: caller.userId,
      },
    });
    await this.audit.record('CREATE', { module: MODULE, entityType: 'VoiceClone', entityId: clone.id, after: { ...snapshot(clone), consentSpeakerName: clone.consentSpeakerName }, organizationId: caller.organizationId });
    const done = await this.runClone(row, clone, files!, { language: dto.language, gender: dto.gender, accent: dto.accent, removeBackgroundNoise: dto.removeBackgroundNoise });
    return (await this.views([done]))[0]!;
  }

  /** Sends the samples to the provider and finishes the clone (READY, or FAILED with the reason, then throws). */
  private async runClone(row: ProviderRow, clone: CloneRow, files: UploadedSample[], extra: { language?: string; gender?: string; accent?: string; removeBackgroundNoise?: boolean }): Promise<CloneRow> {
    const labels: Record<string, string> = {};
    if (extra.language) labels.language = extra.language.split('-')[0]!;
    if (extra.gender) labels.gender = extra.gender;
    if (extra.accent) labels.accent = extra.accent;
    try {
      await this.prisma.voiceClone.update({ where: { id: clone.id }, data: { progress: 40, stage: STAGES[1]! } });
      const { value: created } = await this.manager.execute(row, 'clone.create', (p) =>
        p.createVoiceClone({
          name: clone.name,
          description: clone.description || undefined,
          labels,
          removeBackgroundNoise: extra.removeBackgroundNoise,
          files: files.map((f) => ({ name: f.originalname || 'sample.webm', data: new Blob([new Uint8Array(f.buffer)], { type: f.mimetype }) })),
        }),
      // Creating a voice is not idempotent: never retry it automatically.
      { retry: false });
      await this.prisma.voiceClone.update({ where: { id: clone.id }, data: { progress: 80, stage: STAGES[2]!, providerVoiceId: created.providerVoiceId } });
      const { value: rv } = await this.manager.execute(row, 'voices.get', (p) => p.getVoice(created.providerVoiceId));
      const voice = await this.library.upsertProviderVoice(row, { ...rv, category: 'cloned' }, { createdById: clone.createdById });
      await this.library.invalidate(row.id);
      const done = await this.prisma.voiceClone.update({
        where: { id: clone.id },
        data: created.requiresVerification
          ? { status: 'PROCESSING', progress: 90, stage: `Awaiting verification at ${row.name}`, voiceId: voice.id, error: null }
          : { status: 'READY', progress: 100, stage: STAGES[3]!, voiceId: voice.id, readyAt: new Date(), error: null },
      });
      this.logger.log(`clone ${clone.id} ${done.status.toLowerCase()} at ${keyFromDb(row.key)} as ${created.providerVoiceId}`);
      return done;
    } catch (e) {
      const err = asVoiceProviderError(e);
      const message =
        err.code === 'FEATURE_UNAVAILABLE'
          ? `${row.name}: ${err.message} Instant voice cloning may need a paid plan or a free voice slot.`
          : err.code === 'PERMISSION_DENIED'
            ? `${row.name} API key lacks the voices write permission: ${err.message}`
            : err.message;
      await this.prisma.voiceClone.update({ where: { id: clone.id }, data: { status: 'FAILED', progress: 100, stage: 'Failed', error: message } });
      this.logger.warn(`clone ${clone.id} failed: ${err.code}`);
      throw toVoiceHttpException(Object.assign(err, { message }));
    }
  }

  async retry(caller: Caller, id: string, dto: RetryCloneDto, files: UploadedSample[] | undefined) {
    const clone = await this.findRow(caller, id);
    if (clone.status !== 'FAILED') throw voiceError(409, 'VOICE_CLONE_NOT_FAILED', 'Only failed clones can be retried.');
    if (!files?.length) throw voiceError(400, 'VOICE_CLONE_SAMPLES_REQUIRED', 'Samples are not kept after cloning: upload them again to retry.');
    const row = await this.manager.findRow(caller.organizationId, clone.providerId);
    const samples = this.checkSamples(files, dto);
    const quality = this.qualityOf(samples);
    const reset = await this.prisma.voiceClone.update({
      where: { id: clone.id },
      data: { status: 'PROCESSING', progress: 10, stage: STAGES[0]!, error: null, samples: samples as unknown as Prisma.InputJsonValue, qualityScore: quality.score, qualityNotes: quality.notes },
    });
    const done = await this.runClone(row, reset, files, { language: clone.detectedLanguage ?? undefined });
    return (await this.views([done]))[0]!;
  }

  /* --------------------------------------------------------------- update */

  async update(caller: Caller, id: string, dto: UpdateCloneDto) {
    const before = await this.findRow(caller, id);
    if (before.createdById && caller.userId && before.createdById !== caller.userId && before.visibility === 'PRIVATE') {
      throw voiceError(403, 'VOICE_CLONE_NOT_OWNER', 'Only the creator can change a private clone.');
    }
    const name = dto.name?.trim();
    const description = dto.description?.trim();
    if ((name !== undefined || description !== undefined) && before.providerVoiceId) {
      const row = await this.manager.findRow(caller.organizationId, before.providerId);
      if (this.manager.hasCredentials(row)) {
        try {
          await this.manager.execute(row, 'clone.update', (p) => p.updateVoiceClone(before.providerVoiceId!, { name, description }));
        } catch (e) {
          throw toVoiceHttpException(e);
        }
      }
    }
    const after = await this.prisma.voiceClone.update({
      where: { id: before.id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(dto.permissions ? { visibility: upper<CloneRow['visibility']>(dto.permissions.visibility), sharedUserIds: dto.permissions.userIds } : {}),
      },
    });
    if (after.voiceId && (name !== undefined || description !== undefined)) {
      await this.prisma.voice.update({ where: { id: after.voiceId }, data: { ...(name !== undefined ? { name } : {}), ...(description !== undefined ? { description } : {}) } }).catch(() => undefined);
    }
    await this.audit.record('UPDATE', { module: MODULE, entityType: 'VoiceClone', entityId: after.id, before: snapshot(before), after: snapshot(after), organizationId: caller.organizationId });
    return (await this.views([after]))[0]!;
  }

  /* --------------------------------------------------------------- delete */

  async remove(caller: Caller, id: string) {
    const clone = await this.findRow(caller, id);
    if (clone.voiceId) {
      const profiles = await this.prisma.voiceProfile.count({ where: { voiceId: clone.voiceId } });
      if (profiles) throw voiceError(409, 'VOICE_CLONE_IN_USE', `${profiles} voice profile${profiles === 1 ? ' uses' : 's use'} this voice. Change ${profiles === 1 ? 'it' : 'them'} first.`);
    }
    if (clone.providerVoiceId) {
      const row = await this.manager.findRow(caller.organizationId, clone.providerId);
      if (this.manager.hasCredentials(row)) {
        try {
          await this.manager.execute(row, 'clone.delete', (p) => p.deleteVoiceClone(clone.providerVoiceId!));
        } catch (e) {
          throw toVoiceHttpException(e);
        }
        await this.library.invalidate(row.id);
      }
    }
    await this.prisma.voiceClone.delete({ where: { id: clone.id } });
    if (clone.voiceId) await this.prisma.voice.delete({ where: { id: clone.voiceId } }).catch(() => undefined);
    await this.audit.record('DELETE', { module: MODULE, entityType: 'VoiceClone', entityId: clone.id, before: snapshot(clone), organizationId: caller.organizationId });
    return { success: true };
  }

  /** Library voice of a ready clone (for previews). */
  async voiceOf(caller: Caller, id: string): Promise<string> {
    const clone = await this.findRow(caller, id);
    if (clone.status !== 'READY' || !clone.voiceId) throw voiceError(409, 'VOICE_CLONE_NOT_READY', 'The clone is not ready yet.');
    return clone.voiceId;
  }
}
