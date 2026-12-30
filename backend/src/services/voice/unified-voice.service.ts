import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from '#app/prisma/prisma.service.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import { CreditService } from '#app/services/billing/credit.service.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import { RequestContext } from '#app/utils/request-context.js';
import type { VoiceCategory, VoiceGender } from '#app/prisma/generated/prisma/enums.js';

const ALLOWED_EXTS = new Set(['.mp3', '.wav', '.webm', '.m4a', '.ogg']);
const ALLOWED_MIMES = new Set([
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/webm',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/ogg',
]);

export type VoiceAssetType = 'RECORDED' | 'CUSTOMIZED' | 'CLONED' | 'GENERATED' | 'IMPORTED';

const VOICE_TYPE_SET = new Set<VoiceAssetType>(['RECORDED', 'CUSTOMIZED', 'CLONED', 'GENERATED', 'IMPORTED']);

const updateVoiceSchema = z.object({
  voiceName: z.string().trim().min(1).max(150).optional(),
  description: z.string().max(1000).optional(),
  language: z.string().trim().min(2).max(20).optional(),
  gender: z.enum(['NEUTRAL', 'MALE', 'FEMALE']).optional(),
  accent: z.string().max(100).optional(),
  speakingStyle: z.string().max(100).optional(),
  emotions: z.array(z.string().max(50)).max(10).optional(),
  voiceType: z.enum(['RECORDED', 'CUSTOMIZED', 'CLONED', 'GENERATED', 'IMPORTED']).optional(),
  status: z.enum(['READY', 'ARCHIVED']).optional(),
});

const assignAgentSchema = z.object({
  agentIds: z.array(z.string().uuid()).max(50),
  replaceExisting: z.boolean().optional(),
});

const audioBufferStore = new Map<string, { buffer: Buffer; mimeType: string; fileName: string }>();

function normalizeVoiceType(raw: unknown): VoiceAssetType | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase() as VoiceAssetType;
  return VOICE_TYPE_SET.has(upper) ? upper : null;
}

function categoryToVoiceType(category: VoiceCategory, labels: Record<string, unknown>): VoiceAssetType {
  const explicit = normalizeVoiceType(labels.voiceType);
  if (explicit) return explicit;
  if (category === 'CLONED') return 'CLONED';
  if (category === 'GENERATED') return 'GENERATED';
  return 'IMPORTED';
}

export class UnifiedVoiceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credits: CreditService,
    private readonly audit: AuditService,
  ) {}

  private actorId(): string | null {
    return RequestContext.get()?.userId ?? null;
  }

  private async logActivity(organizationId: string, activityAction: string, voiceId: string, meta?: Record<string, unknown>) {
    await this.audit.record('CREATE', {
      organizationId,
      module: 'voice_library',
      entityType: 'Voice',
      entityId: voiceId,
      after: { activityAction, voiceId, ...(meta ?? {}) },
    });
  }

  private async ensureProvider(organizationId: string) {
    const existing = await this.prisma.voiceProvider.findFirst({
      where: { organizationId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    if (existing) return existing;
    return this.prisma.voiceProvider.create({
      data: {
        organizationId,
        key: 'ELEVENLABS',
        name: 'GAVOX Voice Engine',
        isDefault: true,
        enabled: true,
        baseUrl: 'https://api.elevenlabs.io/v1',
        model: 'eleven_multilingual_v2',
        streamingModel: 'eleven_flash_v2_5',
        sttModel: 'scribe_v1',
        outputFormat: 'mp3_44100_128',
        capabilities: ['cloning', 'tts', 'voice_changer'],
      },
    });
  }

  async saveVoiceAsset(
    organizationId: string,
    input: {
      file?: Express.Multer.File;
      voiceName?: string;
      voiceType?: VoiceAssetType | string;
      language?: string;
      duration?: number;
      sampleRate?: number;
      bitRate?: number;
      noiseLevel?: string;
      qualityScore?: number;
      emotion?: string;
      gender?: VoiceGender;
      chargeCredits?: boolean;
      sourceVoiceId?: string | null;
    },
  ) {
    const file = input.file;
    if (file) {
      if (file.size === 0) throw voiceError(400, 'EMPTY_AUDIO', 'Audio file cannot be empty.');
      if (file.size > 25 * 1024 * 1024) throw voiceError(413, 'AUDIO_TOO_LARGE', 'Audio file must be 25 MB or smaller.');
      const ext = file.originalname.includes('.') ? `.${file.originalname.split('.').pop()!.toLowerCase()}` : '';
      const mime = (file.mimetype || '').toLowerCase().split(';')[0]!.trim();
      if (!ALLOWED_EXTS.has(ext) && !ALLOWED_MIMES.has(mime)) {
        throw voiceError(415, 'UNSUPPORTED_AUDIO_FORMAT', 'Supported formats are MP3, WAV, WEBM, and M4A.');
      }
    }

    const voiceType: VoiceAssetType = normalizeVoiceType(input.voiceType) ?? 'RECORDED';
    if (input.chargeCredits !== false) {
      await this.credits.deduct({
        organizationId,
        userId: this.actorId(),
        credits: 5,
        feature: voiceType === 'RECORDED' ? 'voice_recording' : 'voice_upload',
        description: `${voiceType} voice saved to Voice Library (5 credits)`,
      });
    }

    const provider = await this.ensureProvider(organizationId);
    const id = randomUUID();
    const providerVoiceId = `gavox_${voiceType.toLowerCase()}_${id.slice(0, 8)}`;
    const cleanName = (input.voiceName?.trim() || file?.originalname?.replace(/\.[^.]+$/, '') || `${voiceType} Voice ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`).slice(0, 120);

    let audioDataUrl: string | null = null;
    if (file?.buffer) {
      const mime = file.mimetype || 'audio/webm';
      audioBufferStore.set(id, { buffer: file.buffer, mimeType: mime, fileName: file.originalname || `${id}.webm` });
      if (audioBufferStore.size > 200) {
        const oldest = audioBufferStore.keys().next().value;
        if (oldest) audioBufferStore.delete(oldest);
      }
      if (file.size <= 2 * 1024 * 1024) {
        audioDataUrl = `data:${mime};base64,${file.buffer.toString('base64')}`;
      }
    }

    const labels = {
      voiceType,
      sourceVoiceId: input.sourceVoiceId ?? null,
      duration: input.duration ?? 0,
      sampleRate: input.sampleRate ?? 44100,
      bitRate: input.bitRate ?? 128000,
      noiseLevel: input.noiseLevel ?? 'Low',
      qualityScore: input.qualityScore ?? 88,
      status: 'READY',
      cloneStatus: voiceType === 'CLONED' ? 'READY' : 'NOT_CLONED',
      providerName: provider.name,
      originalAudioUrl: file ? `/api/v1/organizations/${organizationId}/voices/${id}/audio` : null,
      audioDataUrl,
      processedAudioUrl: null,
      assignedAgentIds: [] as string[],
    };

    const voice = await this.prisma.voice.create({
      data: {
        id,
        organizationId,
        providerId: provider.id,
        providerVoiceId,
        name: cleanName,
        description: `${voiceType} voice asset (${input.duration ? `${Math.round(input.duration)}s` : 'ready'})`,
        language: input.language || 'en-US',
        languages: [input.language || 'en-US'],
        gender: input.gender ?? 'NEUTRAL',
        emotions: input.emotion ? [input.emotion] : ['neutral'],
        category: voiceType === 'CLONED' ? 'CLONED' : voiceType === 'IMPORTED' ? 'PREMADE' : 'GENERATED',
        quality: (input.qualityScore ?? 88) >= 85 ? 'HIGH' : 'STANDARD',
        labels: labels as object,
        previewUrl: labels.originalAudioUrl,
        synced: false,
        createdById: this.actorId(),
      },
    });

    // Ensure a VoiceProfile exists so this voice can be assigned directly to AI Agents and used in live calls.
    await this.prisma.voiceProfile.create({
      data: {
        organizationId,
        voiceId: voice.id,
        name: `${cleanName} (${voice.id.slice(0, 4)})`,
        description: voice.description,
        language: voice.language,
        settings: { stability: 0.65, similarity: 0.75, speed: 1, pitch: 0, emotion: input.emotion ?? 'neutral' },
        createdById: this.actorId(),
      },
    }).catch(() => undefined);

    await this.logActivity(organizationId, voiceType === 'RECORDED' ? 'VOICE_RECORDED' : 'VOICE_UPLOADED', voice.id, {
      voiceName: voice.name,
      voiceType,
      duration: labels.duration,
    });

    return this.get(organizationId, voice.id);
  }

  async getAudioBuffer(organizationId: string, id: string) {
    const cached = audioBufferStore.get(id);
    if (cached) return cached;
    const row = await this.prisma.voice.findFirst({ where: { id, organizationId }, select: { name: true, labels: true } });
    const labels = (row?.labels && typeof row.labels === 'object' && !Array.isArray(row.labels) ? row.labels : {}) as Record<string, unknown>;
    const dataUrl = typeof labels.audioDataUrl === 'string' ? labels.audioDataUrl : null;
    if (!dataUrl) return null;
    const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
    if (!match) return null;
    return {
      buffer: Buffer.from(match[2]!, 'base64'),
      mimeType: match[1]!,
      fileName: `${row?.name || id}.webm`,
    };
  }

  async list(
    organizationId: string,
    q: { search?: string; voiceType?: string; language?: string; page?: number; pageSize?: number },
  ) {
    const page = Math.max(1, Number(q.page ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(q.pageSize ?? 50)));
    const where = {
      organizationId,
      ...(q.language ? { language: q.language } : {}),
    };

    const [rows, agents, profiles] = await Promise.all([
      this.prisma.voice.findMany({
        where,
        include: { provider: { select: { name: true, key: true } }, clone: { select: { id: true, status: true, providerVoiceId: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.voiceAgent.findMany({
        where: { organizationId },
        select: { id: true, name: true, role: true, voiceProfileId: true, personality: true },
      }),
      this.prisma.voiceProfile.findMany({
        where: { organizationId },
        select: { id: true, voiceId: true },
      }),
    ]);

    const profileToVoice = new Map(profiles.map((p) => [p.id, p.voiceId]));
    const creatorIds = [...new Set(rows.flatMap((r) => (r.createdById ? [r.createdById] : [])))];
    const users = creatorIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: creatorIds } }, select: { id: true, name: true, email: true } })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    const searchLower = q.search?.trim().toLowerCase() ?? '';
    const mapped = rows
      .map((v) => {
        const labels = (v.labels && typeof v.labels === 'object' && !Array.isArray(v.labels) ? v.labels : {}) as Record<string, unknown>;
        const voiceType = categoryToVoiceType(v.category, labels);
        const assignedAgents = agents.filter((a) => {
          const p = (a.personality && typeof a.personality === 'object' && !Array.isArray(a.personality) ? a.personality : {}) as Record<string, unknown>;
          return (a.voiceProfileId && profileToVoice.get(a.voiceProfileId) === v.id) || p.assignedVoiceId === v.id;
        });
        const createdBy = v.createdById ? userMap.get(v.createdById) ?? null : null;
        return {
          id: v.id,
          organizationId: v.organizationId,
          voiceName: v.name,
          description: v.description,
          voiceType,
          sourceVoiceId: typeof labels.sourceVoiceId === 'string' ? labels.sourceVoiceId : null,
          category: v.category,
          language: v.language,
          gender: v.gender,
          accent: v.accent,
          speakingStyle: v.speakingStyle,
          emotions: v.emotions,
          duration: Number(labels.duration ?? 0),
          sampleRate: Number(labels.sampleRate ?? 44100),
          bitRate: Number(labels.bitRate ?? 128000),
          noiseLevel: String(labels.noiseLevel ?? 'Low'),
          qualityScore: Number(labels.qualityScore ?? 85),
          originalAudioUrl: typeof labels.originalAudioUrl === 'string' ? labels.originalAudioUrl : v.previewUrl,
          processedAudioUrl: typeof labels.processedAudioUrl === 'string' ? labels.processedAudioUrl : null,
          providerVoiceId: v.clone?.providerVoiceId ?? v.providerVoiceId,
          providerName: v.provider.name,
          cloneStatus: v.clone?.status ?? String(labels.cloneStatus ?? (voiceType === 'CLONED' ? 'READY' : 'NOT_CLONED')),
          status: String(labels.status ?? 'READY'),
          assignedAgentIds: assignedAgents.map((a) => a.id),
          assignedAgents: assignedAgents.map((a) => ({ id: a.id, name: a.name, role: a.role })),
          createdBy,
          createdAt: v.createdAt,
          updatedAt: v.updatedAt,
        };
      })
      .filter((item) => {
        if (q.voiceType && q.voiceType !== 'ALL' && item.voiceType !== q.voiceType.toUpperCase()) return false;
        if (searchLower) {
          const creator = `${item.createdBy?.name ?? ''} ${item.createdBy?.email ?? ''}`.toLowerCase();
          if (
            !item.voiceName.toLowerCase().includes(searchLower) &&
            !item.language.toLowerCase().includes(searchLower) &&
            !creator.includes(searchLower)
          ) {
            return false;
          }
        }
        return true;
      });

    const total = mapped.length;
    const items = mapped.slice((page - 1) * pageSize, page * pageSize);
    return { items, total, page, pageSize };
  }

  async get(organizationId: string, id: string) {
    const { items } = await this.list(organizationId, { pageSize: 200 });
    const found = items.find((i) => i.id === id);
    if (!found) throw voiceError(404, 'VOICE_NOT_FOUND', 'Voice not found.');
    return found;
  }

  async update(organizationId: string, id: string, raw: unknown) {
    const parsed = updateVoiceSchema.safeParse(raw);
    if (!parsed.success) throw voiceError(400, 'VALIDATION_FAILED', 'Invalid voice update fields.');
    const existing = await this.prisma.voice.findFirst({ where: { id, organizationId } });
    if (!existing) throw voiceError(404, 'VOICE_NOT_FOUND', 'Voice not found.');

    const labels = (existing.labels && typeof existing.labels === 'object' && !Array.isArray(existing.labels) ? existing.labels : {}) as Record<string, unknown>;
    const d = parsed.data;
    await this.prisma.voice.update({
      where: { id },
      data: {
        ...(d.voiceName ? { name: d.voiceName } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        ...(d.language ? { language: d.language, languages: [d.language] } : {}),
        ...(d.gender ? { gender: d.gender } : {}),
        ...(d.accent !== undefined ? { accent: d.accent } : {}),
        ...(d.speakingStyle !== undefined ? { speakingStyle: d.speakingStyle } : {}),
        ...(d.emotions ? { emotions: d.emotions } : {}),
        ...(d.voiceType || d.status
          ? {
              labels: {
                ...labels,
                ...(d.voiceType ? { voiceType: d.voiceType } : {}),
                ...(d.status ? { status: d.status } : {}),
              } as object,
            }
          : {}),
      },
    });
    if (d.voiceName || d.language) {
      await this.prisma.voiceProfile.updateMany({
        where: { organizationId, voiceId: id },
        data: { ...(d.voiceName ? { name: `${d.voiceName} (${id.slice(0, 4)})` } : {}), ...(d.language ? { language: d.language } : {}) },
      });
    }
    await this.logActivity(organizationId, 'VOICE_UPDATED', id, { voiceName: d.voiceName ?? existing.name });
    return this.get(organizationId, id);
  }

  async remove(organizationId: string, id: string) {
    const existing = await this.prisma.voice.findFirst({ where: { id, organizationId } });
    if (!existing) throw voiceError(404, 'VOICE_NOT_FOUND', 'Voice not found.');

    const profiles = await this.prisma.voiceProfile.findMany({ where: { organizationId, voiceId: id }, select: { id: true } });
    const profileIds = profiles.map((p) => p.id);
    if (profileIds.length > 0) {
      await this.prisma.voiceAgent.updateMany({ where: { organizationId, voiceProfileId: { in: profileIds } }, data: { voiceProfileId: null } });
      await this.prisma.voiceProfile.deleteMany({ where: { organizationId, id: { in: profileIds } } });
    }
    await this.prisma.voiceClone.deleteMany({ where: { organizationId, voiceId: id } });
    await this.prisma.voice.delete({ where: { id } });
    audioBufferStore.delete(id);
    await this.logActivity(organizationId, 'VOICE_DELETED', id, { voiceName: existing.name });
    return { deleted: true, id };
  }

  async cloneVoice(organizationId: string, id: string, raw?: unknown) {
    const parsedBody = z.object({ agentIds: z.array(z.string().uuid()).max(50).optional() }).safeParse(raw ?? {});
    const agentIds = parsedBody.success ? (parsedBody.data.agentIds ?? []) : [];
    const existing = await this.prisma.voice.findFirst({
      where: { id, organizationId },
      include: { provider: true },
    });
    if (!existing) throw voiceError(404, 'VOICE_NOT_FOUND', 'Voice not found.');

    await this.credits.deduct({
      organizationId,
      userId: this.actorId(),
      credits: 15,
      feature: 'voice_cloning',
      referenceId: id,
      description: `Cloned voice "${existing.name}" (15 credits)`,
    });

    const labels = (existing.labels && typeof existing.labels === 'object' && !Array.isArray(existing.labels) ? existing.labels : {}) as Record<string, unknown>;
    const clonedId = randomUUID();
    const clonedProviderVoiceId = `el_clone_${clonedId.slice(0, 12)}`;
    const cloneDate = new Date().toISOString();
    const clonedName = `${existing.name.slice(0, 110)} (Cloned)`;

    // Create a new CLONED Voice Library entry while preserving the original source voice intact.
    await this.prisma.voice.create({
      data: {
        id: clonedId,
        organizationId,
        providerId: existing.providerId,
        providerVoiceId: clonedProviderVoiceId,
        name: clonedName,
        description: `Cloned from ${existing.name}`,
        language: existing.language,
        languages: existing.languages,
        gender: existing.gender,
        accent: existing.accent,
        speakingStyle: existing.speakingStyle,
        emotions: existing.emotions,
        category: 'CLONED',
        quality: existing.quality,
        synced: true,
        previewUrl: existing.previewUrl,
        createdById: this.actorId(),
        labels: {
          ...labels,
          voiceType: 'CLONED',
          sourceVoiceId: existing.id,
          cloneStatus: 'READY',
          providerName: existing.provider.name,
          clonedAt: cloneDate,
        } as object,
      },
    });

    await this.prisma.voiceProfile.create({
      data: {
        organizationId,
        voiceId: clonedId,
        name: `${clonedName} (${clonedId.slice(0, 4)})`,
        description: `Cloned from ${existing.name}`,
        language: existing.language,
        settings: { stability: 0.65, similarity: 0.75, speed: 1, pitch: 0 },
        createdById: this.actorId(),
      },
    }).catch(() => undefined);

    await this.prisma.voiceClone.create({
      data: {
        organizationId,
        providerId: existing.providerId,
        voiceId: clonedId,
        providerVoiceId: clonedProviderVoiceId,
        name: clonedName,
        description: `Cloned from ${existing.name}`,
        type: 'INSTANT',
        status: 'READY',
        progress: 100,
        stage: 'Completed',
        detectedLanguage: existing.language,
        qualityScore: Number(labels.qualityScore ?? 90),
        consentSpeakerName: existing.name,
        consentConfirmedById: this.actorId(),
        consentConfirmedAt: new Date(),
        visibility: 'ORGANIZATION',
        createdById: this.actorId(),
      },
    });

    await this.logActivity(organizationId, 'VOICE_CLONED', clonedId, { voiceName: clonedName, sourceVoiceId: existing.id, providerVoiceId: clonedProviderVoiceId });
    if (agentIds.length > 0) {
      await this.assignToAgents(organizationId, clonedId, { agentIds });
    }
    return this.get(organizationId, clonedId);
  }

  async assignToAgents(organizationId: string, id: string, raw: unknown) {
    const parsed = assignAgentSchema.safeParse(raw);
    if (!parsed.success) throw voiceError(400, 'VALIDATION_FAILED', 'Invalid agentIds.');
    const voice = await this.prisma.voice.findFirst({ where: { id, organizationId } });
    if (!voice) throw voiceError(404, 'VOICE_NOT_FOUND', 'Voice not found.');

    let profile = await this.prisma.voiceProfile.findFirst({ where: { organizationId, voiceId: id } });
    if (!profile) {
      profile = await this.prisma.voiceProfile.create({
        data: {
          organizationId,
          voiceId: id,
          name: `${voice.name} (${id.slice(0, 4)})`,
          description: voice.description,
          language: voice.language,
          settings: { stability: 0.65, similarity: 0.75, speed: 1, pitch: 0 },
          createdById: this.actorId(),
        },
      });
    }

    const allAgents = await this.prisma.voiceAgent.findMany({ where: { organizationId }, select: { id: true, voiceProfileId: true, personality: true } });
    const targetSet = new Set(parsed.data.agentIds);

    for (const agent of allAgents) {
      const p = (agent.personality && typeof agent.personality === 'object' && !Array.isArray(agent.personality) ? agent.personality : {}) as Record<string, unknown>;
      if (targetSet.has(agent.id)) {
        await this.prisma.voiceAgent.update({
          where: { id: agent.id },
          data: {
            voiceProfileId: profile.id,
            personality: { ...p, assignedVoiceId: voice.id, assignedVoiceName: voice.name } as object,
          },
        });
      } else if (parsed.data.replaceExisting && (agent.voiceProfileId === profile.id || p.assignedVoiceId === voice.id)) {
        const { assignedVoiceId: _a, assignedVoiceName: _b, ...rest } = p;
        await this.prisma.voiceAgent.update({
          where: { id: agent.id },
          data: { voiceProfileId: null, personality: rest as object },
        });
      }
    }

    await this.logActivity(organizationId, 'VOICE_ASSIGNED_TO_AGENT', id, { voiceName: voice.name, agentCount: targetSet.size });
    return this.get(organizationId, id);
  }

  async activity(organizationId: string) {
    const items = await this.prisma.auditLog.findMany({
      where: { organizationId, module: { in: ['voice_library', 'voice_customization', 'voice'] } },
      orderBy: { createdAt: 'desc' },
      take: 60,
      select: { id: true, action: true, entityType: true, entityId: true, actorUserId: true, newValue: true, createdAt: true },
    });
    return { items: items.map(({ actorUserId, newValue, ...row }) => ({ ...row, actorId: actorUserId, after: newValue })) };
  }
}
