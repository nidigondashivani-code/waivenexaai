import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { ilike, paginated, pageArgs, sortArgs } from '../../common/http/pagination.js';
import { AuditService } from '../../foundation/audit/audit.service.js';
import type { ConversationQueryDto, HistoryQueryDto } from '../dto/call-query.dto.js';
import { voiceError } from '../exceptions/voice-http.exception.js';
import { VoiceOptionsService } from './voice-options.service.js';

const agent = { select: { id: true, name: true } };
const header = {
  id: true, callId: true, agent, customerName: true, customerPhone: true, channel: true, status: true,
  startedAt: true, endedAt: true, durationSec: true, language: true, sentiment: true, sentimentScore: true,
  intents: true, entities: true, summary: true, avgResponseMs: true, escalated: true, escalationReason: true,
  _count: { select: { transcripts: true } },
} satisfies Prisma.VoiceSessionSelect;

function summary(row: Prisma.VoiceSessionGetPayload<{ select: typeof header }>) {
  const { customerName, customerPhone, sentiment, sentimentScore, _count, ...fields } = row;
  return { ...fields, customer: { name: customerName, phone: customerPhone },
    sentiment: { overall: sentiment.toLowerCase(), score: sentimentScore }, turnCount: _count.transcripts };
}

function range(q: HistoryQueryDto) {
  if (q.from && q.to && q.from > q.to) throw voiceError(400, 'VALIDATION_FAILED', 'Invalid date range.');
  return {
    ...(q.from && { gte: new Date(q.from) }),
    ...(q.to && { lt: new Date(Date.parse(q.to) + 86400000) }),
  };
}

const redact = (value: string) => value.replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, '[email]').replace(/\+?\d[\d\s-]{6,}\d/g, '[number]');

@Injectable()
export class VoiceHistoryService {
  constructor(private readonly db: PrismaService, private readonly settings: VoiceOptionsService, private readonly audit: AuditService) {}

  async sessions(organizationId: string, q: ConversationQueryDto) {
    const where: Prisma.VoiceSessionWhereInput = { organizationId, startedAt: range(q) };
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
    const [rows, total] = await Promise.all([
      this.db.voiceSession.findMany({ where, ...pageArgs(q), select: header,
        orderBy: [sortArgs({ ...q, sort }, ['startedAt','sentimentScore','durationSec','avgResponseMs'] as const, 'startedAt'), { id: 'desc' }],
      }),
      this.db.voiceSession.count({ where }),
    ]);
    return paginated(rows.map(summary), total, q);
  }

  async session(organizationId: string, id: string) {
    const result = await this.db.voiceSession.findFirst({
      where: { organizationId, id },
      select: { ...header, decisions: true, sentimentTimeline: true,
        transcripts: { orderBy: { sequence: 'asc' }, select: { id: true, speaker: true, text: true, atMs: true,
          durationMs: true, sentiment: true, intent: true, latencyMs: true } },
        recordings: { where: { organizationId }, select: { id: true, redacted: true }, orderBy: { createdAt: 'desc' } },
      },
    });
    if (!result) throw voiceError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    const { recordings, transcripts, decisions, sentimentTimeline, ...row } = result;
    const masked = recordings.some(r => r.redacted);
    const turns = transcripts.map(t => ({ ...t, text: masked ? redact(t.text) : t.text,
      speaker: t.speaker.toLowerCase(), sentiment: t.sentiment?.toLowerCase() ?? null }));
    return { ...summary(row), turns, decisions, sentimentTimeline, recordingId: recordings[0]?.id ?? null };
  }

  async transcript(organizationId: string, id: string, recording: boolean) {
    const sessionId = recording
      ? (await this.db.voiceRecording.findFirst({ where: { id, organizationId }, select: { sessionId: true } }))?.sessionId
      : id;
    if (!sessionId) throw voiceError(404, 'TRANSCRIPT_NOT_FOUND', 'Transcript not found.');
    const { turns } = await this.session(organizationId, sessionId);
    return turns.map(t => '[' + Math.floor(t.atMs / 60000) + ':' + String(Math.floor(t.atMs / 1000) % 60).padStart(2, '0') + '] ' + t.speaker + ': ' + t.text).join('\n');
  }

  async recordings(organizationId: string, q: HistoryQueryDto) {
    const where: Prisma.VoiceRecordingWhereInput = { organizationId, createdAt: range(q) };
    if (q.agentId) where.OR = [{ session: { agentId: q.agentId } }, { call: { agentId: q.agentId } }];
    if (q.search) {
      const term = ilike(q.search);
      const filter = { OR: [{ customerName: term }, { customerPhone: term }, { agent: { name: term } }] };
      where.AND = [{ OR: [{ session: filter }, { call: filter }] }];
    }
    const party = { agent, customerName: true, customerPhone: true };
    const [rows, total] = await Promise.all([
      this.db.voiceRecording.findMany({ where, ...pageArgs(q),
        orderBy: [sortArgs(q, ['createdAt','sizeBytes','durationSec'] as const, 'createdAt'), { id: 'desc' }],
        include: { call: { select: party }, session: { select: { ...party, _count: { select: { transcripts: true } } } } },
      }),
      this.db.voiceRecording.count({ where }),
    ]);
    return paginated(rows.map(r => {
      const person = r.session ?? r.call;
      return {
        id: r.id, conversationId: r.sessionId, callId: r.callId, agent: person?.agent ?? null,
        customer: { name: person?.customerName ?? '', phone: r.redacted ? null : person?.customerPhone ?? null },
        durationSec: r.durationSec, sizeBytes: r.sizeBytes, format: r.format, channels: r.channels,
        transcriptAvailable: !!r.session?._count.transcripts, redacted: r.redacted, createdAt: r.createdAt, retentionUntil: r.retentionUntil,
      };
    }), total, q);
  }

  async totals(organizationId: string) {
    const [totals, options] = await Promise.all([
      this.db.voiceRecording.aggregate({ where: { organizationId }, _count: true, _sum: { sizeBytes: true, durationSec: true } }),
      this.settings.get(organizationId),
    ]);
    const recording = options.recording as Record<string, unknown>;
    return { count: totals._count, bytes: totals._sum.sizeBytes ?? 0, minutes: Math.round((totals._sum.durationSec ?? 0) / 60),
      retentionDays: recording.retentionDays, redactPii: recording.redactPii, recordingEnabled: recording.enabled, format: recording.format };
  }

  async remove(organizationId: string, id: string) {
    const result = await this.db.voiceRecording.deleteMany({ where: { id, organizationId, storedFileId: null } });
    if (!result.count) {
      if (await this.db.voiceRecording.count({ where: { id, organizationId } }))
        throw voiceError(409, 'STORED_RECORDING', 'Remove the linked audio through storage first.');
      throw voiceError(404, 'RECORDING_NOT_FOUND', 'Recording not found.');
    }
    await this.audit.record('DELETE', { organizationId, module: 'voice', entityType: 'VoiceRecording', entityId: id });
    return { success: true };
  }
}
