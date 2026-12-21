import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import { ilike, pageArgs, sortArgs } from '#app/dto/common/pagination.js';
import { PrismaService } from '#app/prisma/prisma.service.js';
import { ofManagedAgent } from '#app/utils/sector-scope.js';
import { visibleRecording } from './voice-access.filters.js';
import type { ConversationQueryDto, HistoryQueryDto } from '#app/dto/voice/call-query.dto.js';

const agent = { select: { id: true, name: true } };
const SESSION_HEADER = {
  id: true, callId: true, agent, customerName: true, customerPhone: true, channel: true, status: true,
  startedAt: true, endedAt: true, durationSec: true, language: true, sentiment: true, sentimentScore: true,
  intents: true, entities: true, summary: true, avgResponseMs: true, escalated: true, escalationReason: true,
  _count: { select: { transcripts: true } },
} satisfies Prisma.VoiceSessionSelect;

export type SessionHeaderRow = Prisma.VoiceSessionGetPayload<{ select: typeof SESSION_HEADER }>;

/** Date bounds for `startedAt` / `createdAt` filters. */
export interface DateBounds { gte?: Date; lt?: Date }

/**
 * Data access for conversation history: voice sessions with their transcripts, and call recordings.
 * Every query is scoped by organizationId and limited to the agents the caller manages.
 */
export class VoiceHistoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  sessionPage(organizationId: string, q: ConversationQueryDto, startedAt: DateBounds): Promise<[SessionHeaderRow[], number]> {
    const where: Prisma.VoiceSessionWhereInput = { organizationId, startedAt, AND: [ofManagedAgent()] };
    if (q.agentId) where.agentId = q.agentId;
    if (q.channel) where.channel = q.channel;
    if (q.escalated) where.escalated = q.escalated === 'true';
    if (q.status) where.status = { in: q.status };
    if (q.sentiment) where.sentiment = { in: q.sentiment };
    if (q.search) {
      const term = ilike(q.search);
      where.OR = [{ customerName: term }, { customerPhone: term }, { agent: { name: term } }, { summary: term }];
    }
    const sort = q.sort === 'sentiment' ? 'sentimentScore' : q.sort;
    return Promise.all([
      this.prisma.voiceSession.findMany({ where, ...pageArgs(q), select: SESSION_HEADER,
        orderBy: [sortArgs({ ...q, sort }, ['startedAt','sentimentScore','durationSec','avgResponseMs'] as const, 'startedAt'), { id: 'desc' }],
      }),
      this.prisma.voiceSession.count({ where }),
    ]);
  }

  /** One session with its ordered transcript turns and recordings. */
  findSession(organizationId: string, id: string) {
    return this.prisma.voiceSession.findFirst({
      where: { organizationId, id, ...ofManagedAgent() },
      select: { ...SESSION_HEADER, decisions: true, sentimentTimeline: true,
        transcripts: { orderBy: { sequence: 'asc' }, select: { id: true, speaker: true, text: true, atMs: true,
          durationMs: true, sentiment: true, intent: true, latencyMs: true } },
        recordings: { where: { organizationId }, select: { id: true, redacted: true }, orderBy: { createdAt: 'desc' } },
      },
    });
  }

  findRecordingSession(organizationId: string, id: string) {
    return this.prisma.voiceRecording.findFirst({ where: { id, organizationId, ...visibleRecording() }, select: { sessionId: true } });
  }

  recordingPage(organizationId: string, q: HistoryQueryDto, createdAt: DateBounds) {
    const and: Prisma.VoiceRecordingWhereInput[] = [visibleRecording()];
    const where: Prisma.VoiceRecordingWhereInput = { organizationId, createdAt, AND: and };
    if (q.agentId) where.OR = [{ session: { agentId: q.agentId } }, { call: { agentId: q.agentId } }];
    if (q.search) {
      const term = ilike(q.search);
      const filter = { OR: [{ customerName: term }, { customerPhone: term }, { agent: { name: term } }] };
      and.push({ OR: [{ session: filter }, { call: filter }] });
    }
    const party = { agent, customerName: true, customerPhone: true };
    return Promise.all([
      this.prisma.voiceRecording.findMany({ where, ...pageArgs(q),
        orderBy: [sortArgs(q, ['createdAt','sizeBytes','durationSec'] as const, 'createdAt'), { id: 'desc' }],
        include: { call: { select: party }, session: { select: { ...party, _count: { select: { transcripts: true } } } } },
      }),
      this.prisma.voiceRecording.count({ where }),
    ]);
  }

  recordingTotals(organizationId: string) {
    return this.prisma.voiceRecording.aggregate({ where: { organizationId, ...visibleRecording() }, _count: true, _sum: { sizeBytes: true, durationSec: true } });
  }

  /** Deletes a recording that has no stored audio file attached. */
  deleteUnstoredRecording(organizationId: string, id: string) {
    return this.prisma.voiceRecording.deleteMany({ where: { id, organizationId, storedFileId: null, ...visibleRecording() } });
  }

  countRecording(organizationId: string, id: string) {
    return this.prisma.voiceRecording.count({ where: { id, organizationId, ...visibleRecording() } });
  }
}
