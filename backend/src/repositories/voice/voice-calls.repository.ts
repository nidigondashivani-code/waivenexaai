import { reserveTrialVoice } from '#app/services/billing/subscription-guard.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import { ilike, pageArgs, sortArgs } from '#app/dto/common/pagination.js';
import { PrismaService } from '#app/prisma/prisma.service.js';
import type { CallQueryDto } from '#app/dto/voice/call-query.dto.js';

const CALL_RELATIONS = {
  agent: { select: { id: true, name: true } },
  session: { select: { id: true } },
  recordings: { select: { id: true }, orderBy: { createdAt: 'desc' }, take: 1 },
} satisfies Prisma.VoiceCallInclude;

export type CallRow = Prisma.VoiceCallGetPayload<{ include: typeof CALL_RELATIONS }>;
export type CallStatus = CallRow['status'];
export type NewCall = Omit<Prisma.VoiceCallUncheckedCreateInput, 'organizationId'>;

/** Data access for voice calls (simulated telephony). Every query is scoped by organizationId. */
export class VoiceCallsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Key of the organization's preferred enabled provider (the default first). */
  preferredProvider(organizationId: string) {
    return this.prisma.voiceProvider.findFirst({ where: { organizationId, enabled: true },
      orderBy: { isDefault: 'desc' }, select: { key: true } });
  }

  findAgent(organizationId: string, id: string) {
    return this.prisma.voiceAgent.findFirst({ where: { organizationId, id }, select: { languages: true, deployment: true } });
  }

  /** Published agents among the candidates (any published agent when there are none), by name. */
  publishedAgents(organizationId: string, candidates: string[]) {
    return this.prisma.voiceAgent.findMany({ where: { organizationId, status: 'PUBLISHED',
      ...(candidates.length && { id: { in: candidates } }) }, select: { id: true, name: true }, orderBy: { name: 'asc' },
      take: candidates.length || 1 });
  }

  create(organizationId: string, data: NewCall): Promise<CallRow> {
    return this.prisma.$transaction(async tx => {
      const simulated = (data.metadata as { simulated?: boolean } | null)?.simulated === true;
      await reserveTrialVoice(tx, organizationId, 'call', simulated);
      return tx.voiceCall.create({ data: { ...data, organizationId }, include: CALL_RELATIONS });
    });
  }

  findRaw(organizationId: string, id: string) {
    return this.prisma.voiceCall.findFirst({ where: { organizationId, id } });
  }

  find(organizationId: string, id: string): Promise<CallRow | null> {
    return this.prisma.voiceCall.findFirst({ where: { organizationId, id }, include: CALL_RELATIONS });
  }

  /** Optimistic update: applies only if the call has not changed since `updatedAt` / `status` were read. */
  updateIfUnchanged(organizationId: string, id: string, seen: { updatedAt: Date; status: CallStatus }, data: Prisma.VoiceCallUpdateManyMutationInput) {
    return this.prisma.voiceCall.updateMany({ where: { organizationId, id, updatedAt: seen.updatedAt, status: seen.status }, data });
  }

  page(organizationId: string, q: CallQueryDto): Promise<[CallRow[], number]> {
    const where: Prisma.VoiceCallWhereInput = { organizationId };
    if (q.status) where.status = { in: q.status };
    if (q.direction) where.direction = { in: q.direction };
    if (q.sentiment) where.sentiment = { in: q.sentiment };
    if (q.agentId) where.agentId = q.agentId;
    if (q.search) {
      const match = ilike(q.search);
      where.OR = [{ customerName: match }, { customerPhone: match }, { fromNumber: match }, { toNumber: match }, { agent: { name: match } }];
    }
    if (q.from || q.to) where.createdAt = {
      ...(q.from && { gte: new Date(q.from) }),
      ...(q.to && { lt: new Date(Date.parse(q.to) + 86400000) }),
    };
    return Promise.all([
      this.prisma.voiceCall.findMany({ where, include: CALL_RELATIONS, ...pageArgs(q),
        orderBy: [sortArgs(q, ['createdAt', 'startedAt', 'durationSec', 'waitSec', 'cost', 'status'] as const, 'createdAt'), { id: 'desc' }],
      }),
      this.prisma.voiceCall.count({ where }),
    ]);
  }

  /** Up to 100 calls in one status; scheduled calls soonest first, others newest first. */
  byStatus(organizationId: string, status: CallStatus): Promise<CallRow[]> {
    return this.prisma.voiceCall.findMany({
      where: { organizationId, status }, include: CALL_RELATIONS, take: 100,
      orderBy: status === 'SCHEDULED' ? { scheduledAt: 'asc' } : { createdAt: 'desc' },
    });
  }

  recent(organizationId: string): Promise<CallRow[]> {
    return this.prisma.voiceCall.findMany({ where: { organizationId, status: { notIn: ['SCHEDULED','RINGING','QUEUED'] } },
      include: CALL_RELATIONS, orderBy: { createdAt: 'desc' }, take: 8 });
  }
}
