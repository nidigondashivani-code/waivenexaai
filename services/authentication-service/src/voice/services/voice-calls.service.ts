import { z } from 'zod';
import { VoiceOptionsService } from './voice-options.service.js';
import { AuditService } from '../../foundation/audit/audit.service.js';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ilike, pageArgs, paginated, sortArgs } from '../../common/http/pagination.js';
import type { CallQueryDto } from '../dto/call-query.dto.js';
import { voiceError } from '../exceptions/voice-http.exception.js';
import { keyFromDb } from '../utils/views.js';

const relations = {
  agent: { select: { id: true, name: true } },
  session: { select: { id: true } },
  recordings: { select: { id: true }, orderBy: { createdAt: 'desc' }, take: 1 },
} satisfies Prisma.VoiceCallInclude;
type Call = Prisma.VoiceCallGetPayload<{ include: typeof relations }>;

function view(c: Call) {
  return {
    id: c.id, direction: c.direction.toLowerCase(), status: c.status, agentId: c.agentId, agent: c.agent,
    from: c.fromNumber, to: c.toNumber, customer: { name: c.customerName, phone: c.customerPhone },
    queuedAt: c.queuedAt, startedAt: c.startedAt, endedAt: c.endedAt, scheduledAt: c.scheduledAt,
    durationSec: c.durationSec, waitSec: c.waitSec, outcome: c.outcome, transferredTo: c.transferredTo,
    attempts: c.attempts, recordingId: c.recordings[0]?.id ?? null, conversationId: c.session?.id ?? null,
    sentiment: c.sentiment?.toLowerCase() ?? null, language: c.language, providerKey: keyFromDb(c.providerKey),
    cost: Number(c.cost), createdAt: c.createdAt,
  };
}

@Injectable()
export class VoiceCallsService {
  constructor(private readonly db: PrismaService, private readonly settings: VoiceOptionsService, private readonly audit: AuditService) {}

  private async provider(organizationId: string) {
    const row = await this.db.voiceProvider.findFirst({ where: { organizationId, enabled: true },
      orderBy: { isDefault: 'desc' }, select: { key: true } });
    return row?.key ?? 'ELEVENLABS';
  }

  private record(organizationId: string, entityId: string, action: 'CREATE' | 'UPDATE', status: string) {
    return this.audit.record(action, { module: 'voice', organizationId, entityType: 'VoiceCall', entityId, after: { status, simulated: true } });
  }

  // The UI uses simulated telephony. No provider or carrier request is issued.
  async outbound(organizationId: string, raw: unknown) {
    const parsed = z.strictObject({ agentId: z.uuid(), customerName: z.string().trim().min(2).max(80),
      to: z.string().trim().regex(/^[+][0-9][0-9 ().-]{6,18}[0-9]$/), scheduledAt: z.iso.datetime({ offset: true }).nullish() }).safeParse(raw);
    if (!parsed.success) throw voiceError(400, 'VALIDATION_FAILED', 'Check the number, name, agent and scheduled time.');
    const { agentId, customerName, to } = parsed.data;
    const scheduledAt = parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null;
    if (scheduledAt && (scheduledAt.getTime() < Date.now() - 60000 || scheduledAt.getTime() > Date.now() + 30 * 86400000))
      throw voiceError(400, 'INVALID_SCHEDULE', 'Schedule within the next 30 days.');
    const a = await this.db.voiceAgent.findFirst({ where: { organizationId, id: agentId }, select: { languages: true, deployment: true } });
    if (!a) throw voiceError(404, 'AGENT_NOT_FOUND', 'Agent not found.');
    const phone = (a.deployment as { phoneNumber?: string } | null)?.phoneNumber;
    const row = await this.db.voiceCall.create({ data: {
      organizationId, agentId, customerName, customerPhone: to, toNumber: to, fromNumber: phone ?? 'Simulation',
      direction: 'OUTBOUND', providerKey: await this.provider(organizationId), metadata: { simulated: true },
      scheduledAt, status: scheduledAt ? 'SCHEDULED' : 'IN_PROGRESS', startedAt: scheduledAt ? null : new Date(),
      language: (a.languages as { primary?: string } | null)?.primary ?? 'en-US',
    }, include: relations });
    await this.record(organizationId, row.id, 'CREATE', row.status);
    return view(row);
  }

  async inbound(organizationId: string, raw: unknown) {
    const parsed = z.strictObject({ from: z.string().max(40).optional(), language: z.string().max(32).default('en-US'),
      intent: z.string().max(100).optional(), customerName: z.string().max(80).optional(), vip: z.boolean().optional() }).safeParse(raw);
    if (!parsed.success) throw voiceError(400, 'VALIDATION_FAILED', 'Invalid inbound simulation.');
    const { from = 'Simulation', language, intent, vip, customerName = 'Caller' } = parsed.data;
    const cfg = await this.settings.config(organizationId);
    const decision: string[] = ['Simulated inbound call'];
    const routes = [...cfg.routing].filter(rule => rule.enabled).sort((a,b) => a.priority - b.priority);
    const matches = routes.filter(rule => {
      const condition = rule.condition.trim().toLowerCase();
      return (condition === 'vip' && vip) || condition === 'number:' + from.toLowerCase() ||
        condition === 'language:' + language.toLowerCase() || (intent && condition === 'intent:' + intent.toLowerCase());
    });
    const candidates = [...matches.map(r => r.agentId), cfg.defaultAgentId, cfg.fallback.agentId].filter((id): id is string => !!id);
    const agents = await this.db.voiceAgent.findMany({ where: { organizationId, status: 'PUBLISHED',
      ...(candidates.length && { id: { in: candidates } }) }, select: { id: true, name: true }, orderBy: { name: 'asc' },
      take: candidates.length || 1 });
    const now = new Date();
    const { timezone, days } = cfg.businessHours;
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'short' }).format(now);
    const hours = days.find(d => d.day === ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(weekday));
    const open = hours && !hours.closed && clock >= hours.open && clock < hours.close;
    const selected = candidates.length ? candidates.map(id => agents.find(a => a.id === id)).find(Boolean) : agents[0];
    const agent = open || cfg.afterHours === 'ai' ? selected : undefined;
    const forward = !open && cfg.afterHours === 'forward' ? cfg.forwardNumber : null;
    const kind = agent ? 'agent' : forward ? 'human' : cfg.voicemail.enabled ? 'voicemail' : 'rejected';
    const label = agent?.name ?? forward ?? (kind === 'voicemail' ? 'Voicemail' : 'Unavailable');
    decision.push(open ? 'Business hours' : 'After hours', label);
    const row = await this.db.voiceCall.create({ data: {
      organizationId, direction: 'INBOUND', fromNumber: from, customerPhone: from, customerName, language,
      toNumber: 'Simulation', agentId: agent?.id, startedAt: now, endedAt: agent ? null : now,
      metadata: { simulated: true, intent: intent ?? null }, transferredTo: forward, providerKey: await this.provider(organizationId),
      status: agent ? 'IN_PROGRESS' : forward ? 'TRANSFERRED' : cfg.voicemail.enabled ? 'VOICEMAIL' : 'MISSED',
    }, include: relations });
    await this.record(organizationId, row.id, 'CREATE', row.status);
    return { call: view(row), decision, routedTo: { kind, agentId: agent?.id ?? null, label } };
  }

  async transition(organizationId: string, id: string, action: 'end' | 'transfer' | 'retry', raw?: unknown) {
    const row = await this.db.voiceCall.findFirst({ where: { organizationId, id } });
    if (!row) throw voiceError(404, 'VOICE_CALL_NOT_FOUND', 'Call not found.');
    if (row.carrierCallId || !(row.metadata as { simulated?: boolean } | null)?.simulated)
      throw voiceError(409, 'NOT_SIMULATED', 'This call is not a simulation.');
    const active = ['IN_PROGRESS','RINGING','QUEUED'].includes(row.status);
    const retry = action === 'retry';
    const canChange = retry ? ['MISSED','FAILED'].includes(row.status) : active || (action === 'end' && row.status === 'SCHEDULED');
    if (!canChange) throw voiceError(409, 'INVALID_CALL_STATE', 'Call status has changed.');
    const target = z.strictObject({ target: z.string().trim().min(2).max(120) }).safeParse(raw);
    if (action === 'transfer' && !target.success) throw voiceError(400, 'VALIDATION_FAILED', 'Choose a transfer target.');
    const now = new Date();
    const result = await this.db.voiceCall.updateMany({ where: { organizationId, id, updatedAt: row.updatedAt, status: row.status },
      data: retry ? { status: 'IN_PROGRESS', startedAt: now, endedAt: null, durationSec: 0, attempts: { increment: 1 } } :
        { status: action === 'transfer' ? 'TRANSFERRED' : active ? 'COMPLETED' : 'MISSED',
          endedAt: now, transferredTo: target.data?.target ?? null,
          durationSec: row.startedAt ? Math.max(0, Math.round((now.getTime() - row.startedAt.getTime()) / 1000)) : 0 },
    });
    if (!result.count) throw voiceError(409, 'INVALID_CALL_STATE', 'Call status has changed.');
    const detail = await this.detail(organizationId, id);
    await this.record(organizationId, id, 'UPDATE', detail.status);
    return detail;
  }

  async list(organizationId: string, q: CallQueryDto) {
    const where: Prisma.VoiceCallWhereInput = { organizationId };
    if (q.status) where.status = { in: q.status };
    if (q.direction) where.direction = { in: q.direction };
    if (q.sentiment) where.sentiment = { in: q.sentiment };
    if (q.agentId) where.agentId = q.agentId;
    if (q.search) {
      const match = ilike(q.search);
      where.OR = [{ customerName: match }, { customerPhone: match }, { fromNumber: match }, { toNumber: match }, { agent: { name: match } }];
    }
    if (q.from && q.to && q.from > q.to) throw voiceError(400, 'VALIDATION_FAILED', 'Invalid date range.');
    if (q.from || q.to) where.createdAt = {
      ...(q.from && { gte: new Date(q.from) }),
      ...(q.to && { lt: new Date(Date.parse(q.to) + 86400000) }),
    };
    const [rows, total] = await Promise.all([
      this.db.voiceCall.findMany({ where, include: relations, ...pageArgs(q),
        orderBy: [sortArgs(q, ['createdAt', 'startedAt', 'durationSec', 'waitSec', 'cost', 'status'] as const, 'createdAt'), { id: 'desc' }],
      }),
      this.db.voiceCall.count({ where }),
    ]);
    return paginated(rows.map(view), total, q);
  }

  async live(organizationId: string) {
    const load = async (status: Call['status']) => (await this.db.voiceCall.findMany({
      where: { organizationId, status }, include: relations, take: 100,
      orderBy: status === 'SCHEDULED' ? { scheduledAt: 'asc' } : { createdAt: 'desc' },
    })).map(view);
    const [ringing, inProgress, queued, scheduled] = await Promise.all([
      load('RINGING'), load('IN_PROGRESS'), load('QUEUED'), load('SCHEDULED'),
    ]);
    return { ringing, inProgress, queued, scheduled, serverTime: new Date(), telephony: 'simulated' };
  }

  async recent(organizationId: string) {
    const rows = await this.db.voiceCall.findMany({ where: { organizationId, status: { notIn: ['SCHEDULED','RINGING','QUEUED'] } },
      include: relations, orderBy: { createdAt: 'desc' }, take: 8 });
    return rows.map(view);
  }

  async detail(organizationId: string, id: string) {
    const c = await this.db.voiceCall.findFirst({ where: { organizationId, id }, include: relations });
    if (!c) throw voiceError(404, 'VOICE_CALL_NOT_FOUND', 'Call not found.');
    const meta = c.metadata && typeof c.metadata === 'object' && !Array.isArray(c.metadata) ? c.metadata : {};
    const timeline = [
      { kind: 'scheduled', label: 'Scheduled', at: c.scheduledAt, detail: null },
      { kind: 'queued', label: 'Queued', at: c.queuedAt, detail: null },
      { kind: 'answered', label: 'Answered', at: c.startedAt, detail: null },
      { kind: 'ended', label: 'Ended', at: c.endedAt, detail: c.outcome },
    ].filter(event => event.at);
    return { ...view(c), timeline, intent: typeof meta.intent === 'string' ? meta.intent : null, escalated: meta.escalated === true };
  }
}
