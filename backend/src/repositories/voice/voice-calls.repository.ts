import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import { ilike, pageArgs, sortArgs } from '#app/dto/common/pagination.js';
import { PrismaService } from '#app/prisma/prisma.service.js';
import { manageableWhere, ofManagedAgent } from '#app/utils/sector-scope.js';
import type { CallQueryDto } from '#app/dto/voice/call-query.dto.js';

const CALL_RELATIONS = {
  agent: { select: { id: true, name: true } },
  session: { select: { id: true } },
  recordings: { select: { id: true }, orderBy: { createdAt: 'desc' }, take: 1 },
} satisfies Prisma.VoiceCallInclude;

export type CallRow = Prisma.VoiceCallGetPayload<{ include: typeof CALL_RELATIONS }>;
export type CallStatus = CallRow['status'];
export type NewCall = Omit<Prisma.VoiceCallUncheckedCreateInput, 'organizationId'>;

/**
 * Data access for voice calls (simulated telephony). Every query is scoped by organizationId and by
 * sector: people only see and place calls of the agents they manage.
 */
export class VoiceCallsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Key of the organization's preferred enabled provider (the default first). */
  preferredProvider(organizationId: string) {
    return this.prisma.voiceProvider.findFirst({ where: { organizationId, enabled: true },
      orderBy: { isDefault: 'desc' }, select: { key: true } });
  }

  findAgent(organizationId: string, id: string) {
    return this.prisma.voiceAgent.findFirst({ where: { organizationId, id, ...manageableWhere() }, select: { languages: true, deployment: true, enabled: true } });
  }

  /** Published agents among the candidates (any published agent when there are none), by name. */
  publishedAgents(organizationId: string, candidates: string[]) {
    return this.prisma.voiceAgent.findMany({ where: { organizationId, status: 'PUBLISHED', ...manageableWhere(),
      ...(candidates.length && { id: { in: candidates } }) }, select: { id: true, name: true }, orderBy: { name: 'asc' },
      take: candidates.length || 1 });
  }

  create(organizationId: string, data: NewCall): Promise<CallRow> {
    return this.prisma.voiceCall.create({ data: { organizationId, ...data }, include: CALL_RELATIONS });
  }

  findRaw(organizationId: string, id: string) {
    return this.prisma.voiceCall.findFirst({ where: { organizationId, id, ...ofManagedAgent() } });
  }

  find(organizationId: string, id: string): Promise<CallRow | null> {
    return this.prisma.voiceCall.findFirst({ where: { organizationId, id, ...ofManagedAgent() }, include: CALL_RELATIONS });
  }

  /** Optimistic update: applies only if the call has not changed since `updatedAt` / `status` were read. */
  updateIfUnchanged(organizationId: string, id: string, seen: { updatedAt: Date; status: CallStatus }, data: Prisma.VoiceCallUpdateManyMutationInput) {
    return this.prisma.voiceCall.updateMany({ where: { organizationId, id, updatedAt: seen.updatedAt, status: seen.status }, data });
  }

  page(organizationId: string, q: CallQueryDto): Promise<[CallRow[], number]> {
    const where: Prisma.VoiceCallWhereInput = { organizationId, AND: [ofManagedAgent()] };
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
      where: { organizationId, status, ...ofManagedAgent() }, include: CALL_RELATIONS, take: 100,
      orderBy: status === 'SCHEDULED' ? { scheduledAt: 'asc' } : { createdAt: 'desc' },
    });
  }

  recent(organizationId: string): Promise<CallRow[]> {
    return this.prisma.voiceCall.findMany({ where: { organizationId, status: { notIn: ['SCHEDULED','RINGING','QUEUED'] }, ...ofManagedAgent() },
      include: CALL_RELATIONS, orderBy: { createdAt: 'desc' }, take: 8 });
  }

  /** Credit metering state for an active call. Kept separate from the call row so each completed
   * minute can be charged idempotently as the live board is polled. */
  usage(callId: string) {
    return this.prisma.voiceCallUsage.findFirst({ where: { callId }, orderBy: { createdAt: 'desc' } });
  }

  createUsage(data: {
    organizationId: string;
    userId?: string | null;
    agentId?: string | null;
    callId: string;
    startTime: Date;
  }) {
    return this.prisma.voiceCallUsage.create({ data });
  }

  advanceUsage(callId: string, minutes: number, credits: number, endedAt?: Date) {
    return this.prisma.voiceCallUsage.updateMany({
      where: { callId, durationMinutes: { lt: minutes } },
      data: { durationMinutes: minutes, creditsUsed: { increment: credits }, ...(endedAt ? { endTime: endedAt } : {}) },
    });
  }

  finishUsage(callId: string, endedAt: Date) {
    return this.prisma.voiceCallUsage.updateMany({ where: { callId, endTime: null }, data: { endTime: endedAt } });
  }
}
