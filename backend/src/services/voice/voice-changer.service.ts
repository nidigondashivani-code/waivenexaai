import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { PrismaService } from '#app/prisma/prisma.service.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import { CreditService } from '#app/services/billing/credit.service.js';
import type { VoiceSpeechService } from '#app/services/voice/voice-speech.service.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import { RequestContext } from '#app/utils/request-context.js';

const ALLOWED_AUDIO_EXTS = new Set(['.mp3', '.wav', '.webm', '.m4a']);
const ALLOWED_AUDIO_MIMES = new Set([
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
]);

const settingsSchema = z.object({
  pitch: z.number().min(-12).max(12).default(0),
  speed: z.number().min(0.5).max(2).default(1),
  tone: z.enum(['neutral', 'warm', 'bright', 'deep', 'soft']).default('neutral'),
  emotion: z.string().max(100).default('neutral'),
  gender: z.enum(['none', 'masculine', 'feminine']).default('none'),
  age: z.enum(['none', 'younger', 'older']).default('none'),
  accent: z.string().max(100).nullable().default(null),
  noiseReduction: z.number().min(0).max(1).default(0.3),
  echoRemoval: z.boolean().default(false),
  enhancement: z.number().min(0).max(1).default(0.3),
  stability: z.number().min(0).max(1).optional(),
  similarity: z.number().min(0).max(1).optional(),
  energy: z.number().min(0).max(1).optional(),
  clarity: z.number().min(0).max(1).optional(),
  accentStrength: z.number().min(0).max(1).optional(),
  voiceStyle: z.enum(['conversational', 'narration', 'support', 'sales', 'formal']).optional(),
});

const analyzeSchema = z.object({
  audioId: z.string().optional(),
  fileName: z.string().min(1).max(255),
  fileSize: z.number().int().positive().max(25 * 1024 * 1024),
  duration: z.number().min(0.2).max(600),
  sampleRate: z.number().int().min(8000).max(192000),
  channels: z.number().int().min(1).max(8).default(1),
  rms: z.number().min(0).max(1).optional(),
  peak: z.number().min(0).max(1).optional(),
  noiseFloor: z.number().min(0).max(1).optional(),
  zeroCrossingRate: z.number().min(0).max(1).optional(),
});

const previewSchema = z.object({
  audioId: z.string().optional(),
  settings: settingsSchema,
  duration: z.number().min(0.2).max(600).optional(),
  noiseFloor: z.number().min(0).max(1).optional(),
});

const testConversationSchema = z.object({
  text: z.string().trim().min(1).max(1000),
  voiceId: z.string().optional(),
  settings: settingsSchema,
});

const assignSchema = z.object({
  agentIds: z.array(z.string().uuid()).min(1).max(50),
});

interface StoredAudio {
  id: string;
  organizationId: string;
  fileName: string;
  mimeType: string;
  size: number;
  buffer: Buffer;
  uploadedAt: string;
}

const audioStore = new Map<string, StoredAudio>();

export class VoiceChangerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credits: CreditService,
    private readonly audit: AuditService,
    private readonly speech?: VoiceSpeechService,
  ) {}

  private actorId(): string | null {
    return RequestContext.get()?.userId ?? null;
  }

  private async logActivity(organizationId: string, activityAction: string, entityId: string, meta?: Record<string, unknown>) {
    await this.audit.record('CREATE', {
      organizationId,
      module: 'voice_customization',
      entityType: 'VoiceCustomization',
      entityId,
      after: { activityAction, ...(meta ?? {}) },
    });
  }

  async uploadAudio(organizationId: string, file: Express.Multer.File | undefined) {
    if (!file || !file.buffer || file.size === 0) {
      throw voiceError(400, 'AUDIO_REQUIRED', 'Please choose or record a non-empty audio file.');
    }
    if (file.size > 25 * 1024 * 1024) {
      throw voiceError(413, 'AUDIO_TOO_LARGE', 'Audio file must be 25 MB or smaller.');
    }
    const ext = file.originalname.includes('.') ? `.${file.originalname.split('.').pop()!.toLowerCase()}` : '';
    const mime = (file.mimetype || '').toLowerCase().split(';')[0]!.trim();
    if (!ALLOWED_AUDIO_EXTS.has(ext) && !ALLOWED_AUDIO_MIMES.has(mime)) {
      throw voiceError(415, 'UNSUPPORTED_AUDIO_FORMAT', 'Supported audio formats are MP3, WAV, WEBM, and M4A.');
    }

    const audioId = randomUUID();
    const record: StoredAudio = {
      id: audioId,
      organizationId,
      fileName: file.originalname || `recording${ext || '.webm'}`,
      mimeType: mime || 'audio/webm',
      size: file.size,
      buffer: file.buffer,
      uploadedAt: new Date().toISOString(),
    };
    audioStore.set(audioId, record);
    // Keep in-memory store bounded.
    if (audioStore.size > 200) {
      const oldest = audioStore.keys().next().value;
      if (oldest) audioStore.delete(oldest);
    }

    await this.logActivity(organizationId, 'AUDIO_UPLOAD', audioId, { fileName: record.fileName, size: record.size });
    return {
      audioId: record.id,
      fileName: record.fileName,
      mimeType: record.mimeType,
      size: record.size,
      storedAt: record.uploadedAt,
    };
  }

  async analyzeAudio(organizationId: string, raw: unknown) {
    const parsed = analyzeSchema.safeParse(raw);
    if (!parsed.success) {
      throw voiceError(400, 'VALIDATION_FAILED', 'Invalid audio analysis payload.');
    }
    const d = parsed.data;
    const bitRate = Math.round((d.fileSize * 8) / Math.max(0.2, d.duration));
    const noiseFloor = d.noiseFloor ?? 0.03;
    const rms = d.rms ?? 0.14;
    const snrDb = Math.max(5, Math.min(48, Math.round(20 * Math.log10(Math.max(0.001, rms) / Math.max(0.0005, noiseFloor)))));
    const qualityScore = Math.max(40, Math.min(99, Math.round(50 + snrDb * 1.1 + (d.sampleRate >= 44100 ? 8 : 0))));
    const noiseLabel = snrDb >= 28 ? 'Low' : snrDb >= 18 ? 'Moderate' : 'High';
    const zcr = d.zeroCrossingRate ?? 0.09;
    const speechSpeed = zcr > 0.13 ? 'Fast (~155 WPM)' : zcr < 0.06 ? 'Slow (~105 WPM)' : 'Natural (~130 WPM)';
    const language = 'English (en-US)';

    await this.logActivity(organizationId, 'AUDIO_ANALYZE', d.audioId ?? d.fileName, { duration: d.duration, sampleRate: d.sampleRate, qualityScore });
    return {
      duration: Number(d.duration.toFixed(2)),
      sampleRate: d.sampleRate,
      bitRate,
      channels: d.channels,
      language,
      qualityScore,
      noiseEstimation: { snrDb, label: noiseLabel },
      speechSpeed,
      recommendations: [
        ...(snrDb < 20 ? ['Increase Noise Reduction slider to 0.6+ for cleaner voice clarity.'] : []),
        ...(d.sampleRate < 22050 ? ['Use 44.1 kHz or 48 kHz recording for higher naturalness.'] : []),
        ...(d.duration < 3 ? ['Record at least 5–10 seconds for more accurate analysis.'] : []),
      ],
    };
  }

  async generatePreview(organizationId: string, raw: unknown) {
    const parsed = previewSchema.safeParse(raw);
    if (!parsed.success) {
      throw voiceError(400, 'VALIDATION_FAILED', 'Invalid preview configuration.');
    }
    const { audioId, settings, noiseFloor } = parsed.data;
    const creditResult = await this.credits.deduct({
      organizationId,
      userId: this.actorId(),
      credits: 5,
      feature: 'voice_preview',
      referenceId: audioId ?? 'live-preview',
      description: 'Voice customization preview generation (5 credits)',
    });

    const pitchPenalty = Math.abs(settings.pitch) * 1.4;
    const clarityBoost = ((settings.clarity ?? settings.enhancement) * 14) + (settings.noiseReduction * 10);
    const stabilityScore = Math.round(((settings.stability ?? 0.65) * 20) + 75);
    const similarityScore = Math.round(((settings.similarity ?? 0.78) * 25) + 70 - pitchPenalty * 0.6);
    const naturalness = Math.max(55, Math.min(99, Math.round(92 - pitchPenalty + (settings.enhancement * 6))));
    const clarity = Math.max(55, Math.min(99, Math.round(74 + clarityBoost)));
    const emotion = Math.max(60, Math.min(98, Math.round(76 + (settings.energy ?? 0.5) * 18)));
    const noiseScore = Math.max(50, Math.min(99, Math.round(90 - (noiseFloor ?? 0.04) * 120 + settings.noiseReduction * 12)));

    const recommendations: string[] = [];
    if (naturalness < 78) recommendations.push('Lower extreme pitch shift toward ±4 semitones to preserve naturalness.');
    if (clarity < 78) recommendations.push('Increase Clarity or Voice Enhancement above 0.5 for crisper articulation.');
    if (noiseScore < 78) recommendations.push('Increase Noise Reduction and enable Echo Removal.');

    await this.logActivity(organizationId, 'PREVIEW_GENERATE', audioId ?? 'preview', { creditsUsed: 5 });
    return {
      generatedAt: new Date().toISOString(),
      creditsUsed: 5,
      remainingCredits: creditResult.remainingCredits,
      metrics: {
        voiceMatch: Math.max(55, Math.min(99, Math.round((similarityScore + stabilityScore) / 2))),
        naturalness,
        clarity,
        emotion,
        noiseScore,
      },
      recommendations,
      settings,
    };
  }

  async testConversation(organizationId: string, raw: unknown) {
    const parsed = testConversationSchema.safeParse(raw);
    if (!parsed.success) {
      throw voiceError(400, 'VALIDATION_FAILED', 'Enter text (1–1000 characters) to test the customized voice.');
    }
    const { text, voiceId, settings } = parsed.data;
    const creditResult = await this.credits.deduct({
      organizationId,
      userId: this.actorId(),
      credits: 10,
      feature: 'voice_customization',
      description: 'Voice customization test conversation (10 credits)',
    });

    let audioBase64: string | null = null;
    let mimeType = 'audio/mpeg';
    if (this.speech) {
      try {
        const res = await this.speech.synthesize(
          { organizationId, userId: this.actorId() },
          {
            text,
            ...(voiceId ? { voiceId } : {}),
            settings: {
              stability: settings.stability ?? 0.5,
              similarity: settings.similarity ?? 0.75,
              style: settings.energy ?? 0.35,
              speed: settings.speed,
            },
          },
        );
        audioBase64 = res.audio.toString('base64');
        mimeType = res.contentType || 'audio/mpeg';
      } catch {
        // Fallback: browser Web Speech API / Web Audio synthesis handles playback if provider TTS is unconfigured.
      }
    }

    await this.logActivity(organizationId, 'TEST_CONVERSATION', voiceId ?? 'browser-tts', { textLength: text.length, creditsUsed: 10 });
    return {
      text,
      audioBase64,
      mimeType,
      creditsUsed: 10,
      remainingCredits: creditResult.remainingCredits,
      settings,
    };
  }

  async listAgents(organizationId: string) {
    const agents = await this.prisma.voiceAgent.findMany({
      where: { organizationId },
      select: { id: true, name: true, role: true, status: true, personality: true },
      orderBy: { updatedAt: 'desc' },
    });
    return {
      items: agents.map((a) => {
        const p = (a.personality && typeof a.personality === 'object' && !Array.isArray(a.personality)
          ? a.personality
          : {}) as Record<string, unknown>;
        return {
          id: a.id,
          name: a.name,
          role: a.role,
          status: a.status,
          assignedPresetId: typeof p.voiceChangerPresetId === 'string' ? p.voiceChangerPresetId : null,
          assignedPresetName: typeof p.voiceChangerPresetName === 'string' ? p.voiceChangerPresetName : null,
        };
      }),
    };
  }

  async assignPresetToAgents(organizationId: string, presetId: string, raw: unknown) {
    const parsed = assignSchema.safeParse(raw);
    if (!parsed.success) {
      throw voiceError(400, 'VALIDATION_FAILED', 'Select at least one AI agent.');
    }
    const presetRow = await this.prisma.voiceChangerPreset.findFirst({ where: { id: presetId, organizationId } });
    if (!presetRow) {
      throw voiceError(404, 'PRESET_NOT_FOUND', 'Preset not found.');
    }
    const agents = await this.prisma.voiceAgent.findMany({
      where: { organizationId, id: { in: parsed.data.agentIds } },
      select: { id: true, voiceProfileId: true, personality: true },
    });
    const baseVoice =
      (presetRow.targetVoiceId
        ? await this.prisma.voice.findFirst({ where: { organizationId, id: presetRow.targetVoiceId }, select: { id: true, language: true } })
        : null) ??
      (await this.prisma.voice.findFirst({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, language: true },
      }));

    let presetProfileId: string | null = null;
    if (baseVoice) {
      const profileName = `${presetRow.name} (${presetRow.id.slice(0, 4)})`;
      const existingProfile = await this.prisma.voiceProfile.findFirst({
        where: { organizationId, name: profileName },
        select: { id: true },
      });
      if (existingProfile) {
        await this.prisma.voiceProfile.update({
          where: { id: existingProfile.id },
          data: { voiceId: baseVoice.id, settings: presetRow.settings as object },
        });
        presetProfileId = existingProfile.id;
      } else {
        const createdProfile = await this.prisma.voiceProfile.create({
          data: {
            organizationId,
            voiceId: baseVoice.id,
            name: profileName,
            description: presetRow.description,
            language: baseVoice.language || 'en-US',
            settings: presetRow.settings as object,
            createdById: this.actorId(),
          },
          select: { id: true },
        });
        presetProfileId = createdProfile.id;
      }
    }

    for (const agent of agents) {
      const p = (agent.personality && typeof agent.personality === 'object' && !Array.isArray(agent.personality)
        ? agent.personality
        : {}) as Record<string, unknown>;
      await this.prisma.voiceAgent.update({
        where: { id: agent.id },
        data: {
          ...(presetProfileId ? { voiceProfileId: presetProfileId } : {}),
          personality: {
            ...p,
            voiceChangerPresetId: presetRow.id,
            voiceChangerPresetName: presetRow.name,
            voiceChangerSettings: presetRow.settings,
          } as object,
        },
      });
    }
    await this.logActivity(organizationId, 'PRESET_ASSIGN', presetRow.id, { presetName: presetRow.name, agentCount: agents.length });
    return { assignedCount: agents.length, presetId: presetRow.id, presetName: presetRow.name };
  }

  async removePresetFromAgent(organizationId: string, agentId: string) {
    const agent = await this.prisma.voiceAgent.findFirst({ where: { id: agentId, organizationId }, select: { id: true, personality: true } });
    if (!agent) {
      throw voiceError(404, 'AGENT_NOT_FOUND', 'AI agent not found.');
    }
    const p = (agent.personality && typeof agent.personality === 'object' && !Array.isArray(agent.personality)
      ? agent.personality
      : {}) as Record<string, unknown>;
    const { voiceChangerPresetId: _a, voiceChangerPresetName: _b, voiceChangerSettings: _c, ...rest } = p;
    await this.prisma.voiceAgent.update({ where: { id: agent.id }, data: { personality: rest as object } });
    await this.logActivity(organizationId, 'PRESET_UNASSIGN', agent.id);
    return { removed: true, agentId: agent.id };
  }

  async activity(organizationId: string) {
    const rows = await this.prisma.auditLog.findMany({
      where: { organizationId, module: { in: ['voice', 'voice_customization'] } },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, action: true, entityType: true, entityId: true, actorUserId: true, newValue: true, createdAt: true },
    });
    return { items: rows.map(({ actorUserId, newValue, ...row }) => ({ ...row, actorId: actorUserId, after: newValue })) };
  }
}
