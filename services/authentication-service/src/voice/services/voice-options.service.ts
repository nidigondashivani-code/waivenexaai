import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../../foundation/audit/audit.service.js';
import { voiceError } from '../exceptions/voice-http.exception.js';
import { VoiceLibraryService } from './voice-library.service.js';

const id = z.uuid().nullable();
const text = z.string().max(2000);
const bool = z.boolean();
const time = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);
const settings = z.strictObject({
  defaultProviderId: id, fallbackProviderId: id, fallbackVoiceId: id, defaultLanguage: text.min(2),
  recording: z.strictObject({ enabled: bool, announce: bool, retentionDays: z.int().min(1).max(3650), redactPii: bool, format: z.enum(['mp3','wav']) }),
  streaming: z.strictObject({ enabled: bool, latencyOptimization: z.int().min(0).max(4), outputFormat: text.min(1), chunkMs: z.int().min(1).max(5000) }),
  cache: z.strictObject({ enabled: bool, ttlHours: z.int().min(1).max(720), maxSizeMb: z.int().positive(), usedMb: z.number().optional() }),
  pronunciation: z.array(z.strictObject({ id: text, term: text.min(1), replacement: text.min(1), type: z.enum(['alias','phoneme']), alphabet: z.enum(['ipa','cmu']).nullable(), caseSensitive: bool })).max(500),
  policies: z.strictObject({ requireCloneConsent: bool, aiDisclosure: bool, disclosureMessage: text, profanityFilter: bool,
    blockedWords: z.array(text).max(500), maxCallMinutes: z.int().min(1).max(240), allowedLanguages: z.array(text).max(200) }),
  updatedAt: text.optional(),
});
const callEngine = z.strictObject({
  routing: z.array(z.strictObject({ id: text, name: text, condition: text, agentId: id, priority: z.int(), enabled: bool })).max(200),
  defaultAgentId: id, afterHours: z.enum(['voicemail','ai','forward']), forwardNumber: text.nullable(),
  businessHours: z.strictObject({
    timezone: text.refine(zone => { try { new Intl.DateTimeFormat('en', { timeZone: zone }); return true; } catch { return false; } }),
    days: z.array(z.strictObject({ day: z.int().min(0).max(6), open: time, close: time, closed: bool })).length(7)
      .refine(days => new Set(days.map(d => d.day)).size === 7),
  }),
  fallback: z.strictObject({ agentId: id, message: text, humanNumber: text.nullable() }),
  retry: z.strictObject({ enabled: bool, maxAttempts: z.int().nonnegative().max(10), intervalMinutes: z.int().nonnegative(), onStatuses: z.array(text).max(10) }),
  voicemail: z.strictObject({ enabled: bool, greeting: text, transcribe: bool, notifyEmail: z.email().nullable() }),
  recording: z.strictObject({ enabled: bool, announce: bool }),
  queue: z.strictObject({ maxWaitSec: z.int().nonnegative(), holdMessage: text, maxSize: z.int().positive() }),
});

export const defaultRecording = { enabled: true, announce: true, retentionDays: 90, redactPii: true, format: 'mp3' };

@Injectable()
export class VoiceOptionsService {
  constructor(private readonly db: PrismaService, private readonly library: VoiceLibraryService, private readonly audit: AuditService) {}

  private async current(organizationId: string) {
    const where = { organizationId };
    const [saved, provider] = await Promise.all([
      this.db.voiceSettings.findUnique({ where }),
      this.db.voiceProvider.findFirst({ where: { organizationId, isDefault: true }, select: { id: true } }),
    ]);
    const defaults = {
      defaultLanguage: 'en-US', fallbackProviderId: null, fallbackVoiceId: null,
      recording: defaultRecording, streaming: { enabled: true, latencyOptimization: 2, outputFormat: 'mp3_44100_128', chunkMs: 250 },
      cache: { enabled: true, ttlHours: 24, maxSizeMb: 512, usedMb: 0 }, pronunciation: [],
      policies: { requireCloneConsent: true, aiDisclosure: true, disclosureMessage: 'This call is handled by an AI assistant and may be recorded for quality.',
        profanityFilter: true, blockedWords: [], maxCallMinutes: 30, allowedLanguages: [] },
    };
    const { organizationId: _, callEngine: engine, ...values } = saved ?? { organizationId, callEngine: null };
    return {
      options: { ...defaults, ...values, defaultProviderId: provider?.id ?? null, updatedAt: saved?.updatedAt ?? new Date() },
      engine, defaults,
    };
  }

  async get(organizationId: string) {
    return (await this.current(organizationId)).options;
  }

  async config(organizationId: string) {
    const { engine } = await this.current(organizationId);
    const existing = callEngine.safeParse(engine);
    if (existing.success) return existing.data;
    const org = await this.db.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } });
    return {
      routing: [], defaultAgentId: null,
      businessHours: { timezone: org.timezone, days: Array.from({ length: 7 }, (_, day) =>
        ({ day, open: day === 6 ? '10:00' : '09:00', close: day === 6 ? '14:00' : '18:00', closed: day === 0 })) },
      afterHours: 'voicemail', forwardNumber: null,
      fallback: { agentId: null, message: 'All our assistants are busy right now. Please hold, or leave a message after the tone.', humanNumber: null },
      retry: { enabled: true, maxAttempts: 3, intervalMinutes: 15, onStatuses: ['MISSED', 'FAILED'] },
      voicemail: { enabled: true, greeting: 'Thanks for calling. Please leave a message.', transcribe: true, notifyEmail: null },
      recording: { enabled: true, announce: true },
      queue: { maxWaitSec: 120, holdMessage: 'Thanks for holding.', maxSize: 20 },
    };
  }

  async save(organizationId: string, raw: unknown, engine: boolean) {
    const parsed = (engine ? callEngine : settings).safeParse(raw);
    if (!parsed.success) throw voiceError(400, 'VALIDATION_FAILED', 'Invalid voice settings.',
      Object.fromEntries(parsed.error.issues.map(i => [i.path.join('.'), [i.message]])));
    const { defaults } = await this.current(organizationId);
    const data = parsed.data;
    await this.db.$transaction(async tx => {
      const where = { organizationId };
      if ('routing' in data) {
        const ids = [...new Set([data.defaultAgentId, data.fallback.agentId, ...data.routing.map(r => r.agentId)].filter((x): x is string => !!x))];
        if (ids.length && await tx.voiceAgent.count({ where: { organizationId, id: { in: ids } } }) !== ids.length)
          throw voiceError(400, 'INVALID_AGENT', 'Unknown agent in this organization.');
        await tx.voiceSettings.upsert({ where, update: { callEngine: data }, create: { ...defaults, organizationId, callEngine: data } });
      } else {
        const { updatedAt: _, ...options } = data;
        const { defaultProviderId, fallbackProviderId, fallbackVoiceId } = options;
        const ids = [...new Set([defaultProviderId, fallbackProviderId].filter((x): x is string => !!x))];
        if (ids.length && await tx.voiceProvider.count({ where: { organizationId, id: { in: ids }, enabled: true } }) !== ids.length)
          throw voiceError(400, 'INVALID_PROVIDER', 'Choose enabled providers from this organization.');
        if (fallbackVoiceId && !await tx.voice.count({ where: { organizationId, id: fallbackVoiceId, ...(fallbackProviderId && { providerId: fallbackProviderId }) } }))
          throw voiceError(400, 'INVALID_VOICE', 'Unknown fallback voice.');
        if (defaultProviderId) {
          await tx.voiceProvider.updateMany({ where, data: { isDefault: false } });
          await tx.voiceProvider.update({ where: { organizationId, id: defaultProviderId }, data: { isDefault: true } });
        }
        const update = { ...options, cache: { ...options.cache, usedMb: 0 } };
        await tx.voiceSettings.upsert({ where, update, create: { ...update, organizationId, callEngine: {} } });
      }
    });
    await this.audit.record('UPDATE', { organizationId, module: 'voice', entityType: 'VoiceSettings', entityId: organizationId });
    return engine ? this.config(organizationId) : this.get(organizationId);
  }

  async clear(organizationId: string) {
    const providers = await this.db.voiceProvider.findMany({ where: { organizationId }, select: { id: true } });
    await Promise.all(providers.map(p => this.library.invalidate(p.id)));
    await this.db.voiceProvider.updateMany({ where: { organizationId }, data: { lastSyncedAt: null } });
    return this.get(organizationId);
  }
}
