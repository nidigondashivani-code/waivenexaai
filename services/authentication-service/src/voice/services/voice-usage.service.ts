import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { VoiceProviderKey } from '../interfaces/voice-provider.interface.js';
import { estimateCost, estimateDurationSec, sha256 } from '../utils/audio.js';
import { generationView, keyFromDb, type GenerationRow, type ProviderRow, type ProviderUsage } from '../utils/views.js';
import { VoiceAudioStorage } from './voice-audio-storage.service.js';

export type GenerationKind = 'TTS' | 'STREAM' | 'PREVIEW' | 'TEST';
export type GenerationStatus = 'SUCCEEDED' | 'FAILED' | 'CANCELLED';

export interface GenerationInput {
  organizationId: string;
  userId: string | null;
  agentId?: string | null;
  profileId?: string | null;
  provider: ProviderRow;
  voice: { id: string | null; providerVoiceId: string; name: string };
  kind: GenerationKind;
  status: GenerationStatus;
  errorCode?: string | null;
  model: string;
  outputFormat: string;
  contentType: string;
  /** Characters billed by the provider (0 for hosted previews and failures) */
  characters: number;
  sizeBytes: number;
  latencyMs: number;
  totalMs: number;
  streamed?: boolean;
  retries?: number;
  text: string;
  providerRequestId?: string | null;
  /** Audio to retain when VOICE_AUDIO_STORAGE allows */
  audio?: Buffer | null;
}

const RANGES = { '24h': 1, '7d': 7, '30d': 30, '90d': 90 } as const;
export type UsageRange = keyof typeof RANGES;

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const monthStart = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
};

/**
 * Metering for every synthesis: one voice_generations row (who, which agent/provider/voice, duration,
 * characters, size, timings, estimated cost, optional stored audio) plus a voice_analytics event for
 * the existing dashboards. Recording never fails the request it describes.
 */
@Injectable()
export class VoiceUsageService {
  private readonly logger = new Logger('VoiceUsage');

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: VoiceAudioStorage,
  ) {}

  async record(input: GenerationInput): Promise<GenerationRow | null> {
    const ok = input.status === 'SUCCEEDED';
    const characters = ok ? input.characters : 0;
    const cost = estimateCost(characters, Number(input.provider.costPer1kChars ?? 0));
    const durationSec = estimateDurationSec(input.sizeBytes, input.outputFormat);
    const id = randomUUID();
    const storageKey = ok && input.audio?.length && this.storage.enabled
      ? await this.storage.put(VoiceAudioStorage.keyFor(input.organizationId, id, input.contentType), input.audio)
      : null;
    this.logger.log(
      `${input.kind.toLowerCase()} ${keyFromDb(input.provider.key)} org=${input.organizationId} voice=${input.voice.providerVoiceId} ` +
        `${input.status.toLowerCase()}${input.errorCode ? ` ${input.errorCode}` : ''} chars=${characters} bytes=${input.sizeBytes} ` +
        `audio=${durationSec}s latency=${input.latencyMs}ms total=${input.totalMs}ms retries=${input.retries ?? 0} cost=$${cost}`,
    );
    try {
      const row = await this.prisma.voiceGeneration.create({
        data: {
          id,
          organizationId: input.organizationId,
          userId: input.userId,
          agentId: input.agentId ?? null,
          providerId: input.provider.id,
          providerKey: input.provider.key,
          voiceId: input.voice.id,
          providerVoiceId: input.voice.providerVoiceId,
          voiceName: input.voice.name,
          profileId: input.profileId ?? null,
          kind: input.kind,
          status: input.status,
          errorCode: input.errorCode ?? null,
          model: input.model,
          outputFormat: input.outputFormat,
          contentType: input.contentType,
          characters,
          durationSec,
          sizeBytes: input.sizeBytes,
          latencyMs: Math.round(input.latencyMs),
          totalMs: Math.round(input.totalMs),
          streamed: !!input.streamed,
          retries: input.retries ?? 0,
          cost,
          textSha256: input.text ? sha256(input.text) : '',
          storage: storageKey ? this.storage.mode : 'none',
          storageKey,
          providerRequestId: input.providerRequestId ?? null,
        },
      });
      await this.prisma.voiceAnalytics.create({
        data: {
          organizationId: input.organizationId,
          providerId: input.provider.id,
          agentId: input.agentId ?? null,
          kind: input.kind === 'STREAM' ? 'STREAM' : input.kind,
          granularity: 'EVENT',
          periodStart: new Date(),
          requests: 1,
          characters,
          audioSeconds: durationSec,
          latencyMsAvg: Math.round(input.latencyMs),
          latencyMsP95: Math.round(input.latencyMs),
          errors: ok ? 0 : 1,
          errorCode: input.errorCode ?? null,
          cost,
        },
      });
      if (ok && input.voice.id) {
        await this.prisma.voice.update({ where: { id: input.voice.id }, data: { usageCount: { increment: 1 } } }).catch(() => undefined);
      }
      return row;
    } catch (e) {
      this.logger.error(`Could not record voice usage: ${(e as Error).message}`);
      return null;
    }
  }

  /** This month's usage of one provider (the provider card). */
  async providerUsage(providerId: string): Promise<ProviderUsage> {
    const where = { providerId, createdAt: { gte: monthStart() } };
    const [all, failed] = await Promise.all([
      this.prisma.voiceGeneration.aggregate({ where, _sum: { characters: true, durationSec: true, cost: true }, _count: true }),
      this.prisma.voiceGeneration.count({ where: { ...where, status: 'FAILED' } }),
    ]);
    const requests = typeof all._count === 'number' ? all._count : 0;
    return {
      requestsThisMonth: requests,
      charactersThisMonth: Number(all._sum?.characters ?? 0),
      audioSecondsThisMonth: Math.round(Number(all._sum?.durationSec ?? 0)),
      costThisMonth: round(Number(all._sum?.cost ?? 0)),
      errorRate: requests ? round(failed / requests, 4) : 0,
    };
  }

  /** Voice usage analytics over a range: totals, success/failure rates, cost, timings, by provider / voice / kind / day. */
  async summary(organizationId: string, range: UsageRange = '30d', filter: { agentId?: string; providerId?: string } = {}) {
    const to = new Date();
    const from = new Date(to.getTime() - RANGES[range] * 86_400_000);
    const rows = await this.prisma.voiceGeneration.findMany({
      where: { organizationId, createdAt: { gte: from }, ...(filter.agentId ? { agentId: filter.agentId } : {}), ...(filter.providerId ? { providerId: filter.providerId } : {}) },
      select: {
        providerKey: true, voiceId: true, voiceName: true, providerVoiceId: true, kind: true, status: true, characters: true,
        durationSec: true, cost: true, latencyMs: true, totalMs: true, streamed: true, createdAt: true,
      },
      orderBy: { createdAt: 'asc' },
      take: 100_000,
    });
    const requests = rows.length;
    const ok = rows.filter((r) => r.status === 'SUCCEEDED');
    const failed = rows.filter((r) => r.status === 'FAILED').length;
    const cancelled = rows.filter((r) => r.status === 'CANCELLED').length;
    const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);
    const avg = <T>(xs: T[], f: (x: T) => number) => (xs.length ? Math.round(sum(xs, f) / xs.length) : 0);
    const streams = ok.filter((r) => r.streamed);
    const generations = ok.filter((r) => !r.streamed);

    const group = <K extends string>(key: (r: (typeof rows)[number]) => K) => {
      const m = new Map<K, typeof rows>();
      for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
      return m;
    };
    const stats = (xs: typeof rows) => ({
      requests: xs.length,
      failures: xs.filter((r) => r.status === 'FAILED').length,
      characters: sum(xs, (r) => r.characters),
      audioSeconds: round(sum(xs, (r) => r.durationSec)),
      estimatedCost: round(sum(xs, (r) => Number(r.cost)), 4),
    });

    return {
      range,
      from: from.toISOString(),
      to: to.toISOString(),
      totals: {
        requests,
        succeeded: ok.length,
        failed,
        cancelled,
        successRate: requests ? round(ok.length / requests, 4) : 0,
        failureRate: requests ? round(failed / requests, 4) : 0,
        characters: sum(ok, (r) => r.characters),
        audioSeconds: round(sum(ok, (r) => r.durationSec)),
        estimatedCost: round(sum(ok, (r) => Number(r.cost)), 4),
        avgLatencyMs: avg(ok, (r) => r.latencyMs),
        avgGenerationMs: avg(generations, (r) => r.totalMs),
        streams: streams.length,
        streamingMs: sum(streams, (r) => r.totalMs),
        avgStreamingMs: avg(streams, (r) => r.totalMs),
      },
      byProvider: [...group((r) => keyFromDb(r.providerKey) as VoiceProviderKey)].map(([providerKey, xs]) => ({ providerKey, ...stats(xs) })),
      byVoice: [...group((r) => (r.voiceId ?? r.providerVoiceId) as string)]
        .map(([voiceId, xs]) => ({ voiceId, voiceName: xs[xs.length - 1]!.voiceName, ...stats(xs) }))
        .sort((a, b) => b.requests - a.requests)
        .slice(0, 20),
      byKind: [...group((r) => r.kind.toLowerCase())].map(([kind, xs]) => ({ kind, ...stats(xs) })),
      daily: [...group((r) => new Date(r.createdAt).toISOString().slice(0, 10))].map(([date, xs]) => ({ date, ...stats(xs) })),
    };
  }

  async list(organizationId: string, q: { page: number; pageSize: number; agentId?: string; voiceId?: string; kind?: string; status?: string }) {
    const where = {
      organizationId,
      ...(q.agentId ? { agentId: q.agentId } : {}),
      ...(q.voiceId ? { voiceId: q.voiceId } : {}),
      ...(q.kind ? { kind: q.kind.toUpperCase() as GenerationKind } : {}),
      ...(q.status ? { status: q.status.toUpperCase() as GenerationStatus } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.voiceGeneration.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.voiceGeneration.count({ where }),
    ]);
    return { items: items.map(generationView), total, page: q.page, pageSize: q.pageSize, pageCount: Math.max(1, Math.ceil(total / q.pageSize)) };
  }

  async find(organizationId: string, id: string) {
    return this.prisma.voiceGeneration.findFirst({ where: { id, organizationId } });
  }
}
