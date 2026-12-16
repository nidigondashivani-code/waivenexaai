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

  /** Monthly totals in one grouped query for the entire provider directory. */
  async providerUsage(providerIds: string[]) {
    const groups = await this.prisma.voiceGeneration.groupBy({
      by: ['providerId', 'status'],
      where: { providerId: { in: providerIds }, createdAt: { gte: monthStart() } },
      _sum: { characters: true, durationSec: true, cost: true },
      _count: { _all: true },
    });
    const result = new Map<string, ProviderUsage>();
    for (const id of providerIds) {
      let requests = 0, failed = 0, characters = 0, seconds = 0, cost = 0;
      for (const row of groups) {
        if (row.providerId !== id) continue;
        requests += row._count._all;
        if (row.status === 'FAILED') failed += row._count._all;
        characters += row._sum.characters ?? 0;
        seconds += row._sum.durationSec ?? 0;
        cost += Number(row._sum.cost ?? 0);
      }
      result.set(id, { requestsThisMonth: requests, charactersThisMonth: characters, audioSecondsThisMonth: Math.round(seconds),
        costThisMonth: round(cost), errorRate: requests ? round(failed / requests, 4) : 0 });
    }
    return result;
  }

  /** Voice usage analytics over a range: totals, success/failure rates, cost, timings, by provider / voice / kind / day. */
  async summary(organizationId: string, range: UsageRange = '30d', filter: { agentId?: string; providerId?: string } = {}) {
    const to = new Date();
    const from = new Date(to.getTime() - RANGES[range] * 86_400_000);
    const empty = () => ({ requests: 0, failures: 0, characters: 0, audioSeconds: 0, estimatedCost: 0 });
    type Stats = ReturnType<typeof empty>;
    const providers = new Map<string, Stats>();
    const voices = new Map<string, Stats>();
    const names = new Map<string, string>();
    const kinds = new Map<string, Stats>();
    const days = new Map<string, Stats>();
    const ok = empty();
    let requests = 0, failed = 0, cancelled = 0, streams = 0;
    let streamingMs = 0, generationMs = 0, latency = 0;
    // Read newest first so concurrent inserts do not extend the scan. Break timestamp ties by id.
    const batch = 2000;
    let cursor: { createdAt: Date; id: string } | undefined;
    const load = (after?: { createdAt: Date; id: string }) => this.prisma.voiceGeneration.findMany({
      where: {
        organizationId, createdAt: { gte: from },
        ...(filter.agentId && { agentId: filter.agentId }), ...(filter.providerId && { providerId: filter.providerId }),
        ...(after && { OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }] }),
      },
      select: {
        id: true, providerKey: true, voiceId: true, voiceName: true, providerVoiceId: true, kind: true,
        status: true, characters: true, durationSec: true, cost: true, latencyMs: true, totalMs: true,
        streamed: true, createdAt: true,
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: batch,
    });
    function bucket(groups: Map<string, Stats>, key: string) {
      let value = groups.get(key);
      if (!value) { value = empty(); groups.set(key, value); }
      return value;
    }
    for (;;) {
      const rows = await load(cursor);
      for (const r of rows) {
        requests++;
        const voice = r.voiceId ?? r.providerVoiceId;
        if (!names.has(voice)) names.set(voice, r.voiceName);
        const targets = [bucket(providers, keyFromDb(r.providerKey)), bucket(voices, voice),
          bucket(kinds, r.kind.toLowerCase()), bucket(days, r.createdAt.toISOString().slice(0, 10))];
        if (r.status === 'SUCCEEDED') {
          targets.push(ok);
          latency += r.latencyMs;
          if (r.streamed) { streams++; streamingMs += r.totalMs; }
          else generationMs += r.totalMs;
        } else if (r.status === 'FAILED') failed++;
        else cancelled++;
        const cost = Number(r.cost);
        for (const target of targets) {
          target.requests++;
          if (r.status === 'FAILED') target.failures++;
          target.characters += r.characters;
          target.audioSeconds += r.durationSec;
          target.estimatedCost += cost;
        }
      }
      if (rows.length < batch) break;
      const last = rows[rows.length - 1]!;
      cursor = { createdAt: last.createdAt, id: last.id };
    }
    const stats = (x: Stats) => ({ ...x, audioSeconds: round(x.audioSeconds), estimatedCost: round(x.estimatedCost, 4) });
    const avg = (total: number, n: number) => n ? Math.round(total / n) : 0;
    return {
      range, from: from.toISOString(), to: to.toISOString(),
      totals: {
        requests, succeeded: ok.requests, failed, cancelled,
        successRate: requests ? round(ok.requests / requests, 4) : 0, failureRate: requests ? round(failed / requests, 4) : 0,
        characters: ok.characters, audioSeconds: round(ok.audioSeconds), estimatedCost: round(ok.estimatedCost, 4),
        avgLatencyMs: avg(latency, ok.requests), avgGenerationMs: avg(generationMs, ok.requests - streams),
        streams, streamingMs, avgStreamingMs: avg(streamingMs, streams),
      },
      byProvider: [...providers].map(([key, x]) => ({ providerKey: key as VoiceProviderKey, ...stats(x) })),
      byVoice: [...voices].sort((a, b) => b[1].requests - a[1].requests).slice(0, 20)
        .map(([voiceId, x]) => ({ voiceId, voiceName: names.get(voiceId)!, ...stats(x) })),
      byKind: [...kinds].map(([kind, x]) => ({ kind, ...stats(x) })),
      daily: [...days].reverse().map(([date, x]) => ({ date, ...stats(x) })),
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
      this.prisma.voiceGeneration.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
      this.prisma.voiceGeneration.count({ where }),
    ]);
    return { items: items.map(generationView), total, page: q.page, pageSize: q.pageSize, pageCount: Math.max(1, Math.ceil(total / q.pageSize)) };
  }

  async find(organizationId: string, id: string) {
    return this.prisma.voiceGeneration.findFirst({ where: { id, organizationId } });
  }
}
