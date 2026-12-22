import { paginated } from '#app/dto/common/pagination.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import type { ConversationQueryDto, HistoryQueryDto } from '#app/dto/voice/call-query.dto.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import { VoiceHistoryRepository, type DateBounds, type SessionHeaderRow } from '#app/repositories/voice/voice-history.repository.js';
import { VoiceOptionsService } from './voice-options.service.js';
import type { PlanAccessService } from '#app/services/billing/plan-access.service.js';

function summary(row: SessionHeaderRow) {
  const { customerName, customerPhone, sentiment, sentimentScore, _count, ...fields } = row;
  return { ...fields, customer: { name: customerName, phone: customerPhone },
    sentiment: { overall: sentiment.toLowerCase(), score: sentimentScore }, turnCount: _count.transcripts };
}

function range(q: HistoryQueryDto): DateBounds {
  if (q.from && q.to && q.from > q.to) throw voiceError(400, 'VALIDATION_FAILED', 'Invalid date range.');
  return {
    ...(q.from && { gte: new Date(q.from) }),
    ...(q.to && { lt: new Date(Date.parse(q.to) + 86400000) }),
  };
}

const redact = (value: string) => value.replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, '[email]').replace(/\+?\d[\d\s-]{6,}\d/g, '[number]');

export class VoiceHistoryService {
  constructor(
    private readonly repo: VoiceHistoryRepository,
    private readonly settings: VoiceOptionsService,
    private readonly audit: AuditService,
    private readonly planAccess?: PlanAccessService,
  ) {}

  async sessions(organizationId: string, q: ConversationQueryDto) {
    await this.planAccess?.assertCallAccess(organizationId);
    const [rows, total] = await this.repo.sessionPage(organizationId, q, range(q));
    return paginated(rows.map(summary), total, q);
  }

  async session(organizationId: string, id: string) {
    await this.planAccess?.assertCallAccess(organizationId);
    const result = await this.repo.findSession(organizationId, id);
    if (!result) throw voiceError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    const { recordings, transcripts, decisions, sentimentTimeline, ...row } = result;
    const masked = recordings.some(r => r.redacted);
    const turns = transcripts.map(t => ({ ...t, text: masked ? redact(t.text) : t.text,
      speaker: t.speaker.toLowerCase(), sentiment: t.sentiment?.toLowerCase() ?? null }));
    return { ...summary(row), turns, decisions, sentimentTimeline, recordingId: recordings[0]?.id ?? null };
  }

  async transcript(organizationId: string, id: string, recording: boolean) {
    const sessionId = recording
      ? (await this.repo.findRecordingSession(organizationId, id))?.sessionId
      : id;
    if (!sessionId) throw voiceError(404, 'TRANSCRIPT_NOT_FOUND', 'Transcript not found.');
    const { turns } = await this.session(organizationId, sessionId);
    return turns.map(t => '[' + Math.floor(t.atMs / 60000) + ':' + String(Math.floor(t.atMs / 1000) % 60).padStart(2, '0') + '] ' + t.speaker + ': ' + t.text).join('\n');
  }

  async recordings(organizationId: string, q: HistoryQueryDto) {
    await this.planAccess?.assertCallAccess(organizationId);
    const [rows, total] = await this.repo.recordingPage(organizationId, q, range(q));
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
    await this.planAccess?.assertCallAccess(organizationId);
    const [totals, options] = await Promise.all([
      this.repo.recordingTotals(organizationId),
      this.settings.get(organizationId),
    ]);
    const recording = options.recording as Record<string, unknown>;
    return { count: totals._count, bytes: totals._sum.sizeBytes ?? 0, minutes: Math.round((totals._sum.durationSec ?? 0) / 60),
      retentionDays: recording.retentionDays, redactPii: recording.redactPii, recordingEnabled: recording.enabled, format: recording.format };
  }

  async remove(organizationId: string, id: string) {
    const result = await this.repo.deleteUnstoredRecording(organizationId, id);
    if (!result.count) {
      if (await this.repo.countRecording(organizationId, id))
        throw voiceError(409, 'STORED_RECORDING', 'Remove the linked audio through storage first.');
      throw voiceError(404, 'RECORDING_NOT_FOUND', 'Recording not found.');
    }
    await this.audit.record('DELETE', { organizationId, module: 'voice', entityType: 'VoiceRecording', entityId: id });
    return { success: true };
  }
}
