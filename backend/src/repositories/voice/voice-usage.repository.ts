import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import { PrismaService } from '#app/prisma/prisma.service.js';
import { visibleGeneration } from './voice-access.filters.js';

const SUMMARY_SELECT = {
  id: true, providerKey: true, voiceId: true, voiceName: true, providerVoiceId: true, kind: true,
  status: true, characters: true, durationSec: true, cost: true, latencyMs: true, totalMs: true,
  streamed: true, createdAt: true,
} satisfies Prisma.VoiceGenerationSelect;

export type GenerationSummaryRow = Prisma.VoiceGenerationGetPayload<{ select: typeof SUMMARY_SELECT }>;
type Generation = Prisma.VoiceGenerationGetPayload<object>;
export type GenerationFilter = { agentId?: string; voiceId?: string; kind?: Generation['kind']; status?: Generation['status'] };
export type GenerationCursor = { createdAt: Date; id: string };

/** Data access for voice metering: voice_generations rows and voice_analytics events. */
export class VoiceUsageRepository {
  constructor(private readonly prisma: PrismaService) {}

  createGeneration(data: Prisma.VoiceGenerationUncheckedCreateInput) {
    return this.prisma.voiceGeneration.create({ data });
  }

  createAnalyticsEvent(data: Prisma.VoiceAnalyticsUncheckedCreateInput) {
    return this.prisma.voiceAnalytics.create({ data });
  }

  incrementVoiceUsage(voiceId: string) {
    return this.prisma.voice.update({ where: { id: voiceId }, data: { usageCount: { increment: 1 } } });
  }

  /** Generation totals per provider and status since `since`. */
  providerTotals(providerIds: string[], since: Date) {
    return this.prisma.voiceGeneration.groupBy({
      by: ['providerId', 'status'],
      where: { providerId: { in: providerIds }, createdAt: { gte: since } },
      _sum: { characters: true, durationSec: true, cost: true },
      _count: { _all: true },
    });
  }

  /**
   * One batch of generations since `from`, newest first, strictly before `after` when given.
   * Ties on createdAt are broken by id so keyset pagination never skips or repeats a row.
   */
  summaryBatch(organizationId: string, from: Date, filter: { agentId?: string; providerId?: string }, take: number, after?: GenerationCursor): Promise<GenerationSummaryRow[]> {
    return this.prisma.voiceGeneration.findMany({
      where: {
        organizationId, createdAt: { gte: from }, AND: [visibleGeneration()],
        ...(filter.agentId && { agentId: filter.agentId }), ...(filter.providerId && { providerId: filter.providerId }),
        ...(after && { OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }] }),
      },
      select: SUMMARY_SELECT,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take,
    });
  }

  page(organizationId: string, filter: GenerationFilter, skip: number, take: number) {
    const where = {
      organizationId,
      ...visibleGeneration(),
      ...(filter.agentId ? { agentId: filter.agentId } : {}),
      ...(filter.voiceId ? { voiceId: filter.voiceId } : {}),
      ...(filter.kind ? { kind: filter.kind } : {}),
      ...(filter.status ? { status: filter.status } : {}),
    };
    return Promise.all([
      this.prisma.voiceGeneration.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip, take }),
      this.prisma.voiceGeneration.count({ where }),
    ]);
  }

  find(organizationId: string, id: string) {
    return this.prisma.voiceGeneration.findFirst({ where: { id, organizationId, ...visibleGeneration() } });
  }
}
