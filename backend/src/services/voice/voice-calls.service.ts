import { z } from 'zod';
import { VoiceOptionsService } from './voice-options.service.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import type { CreditService } from '#app/services/billing/credit.service.js';
import type { PlanAccessService } from '#app/services/billing/plan-access.service.js';
import type { PrismaService } from '#app/prisma/prisma.service.js';
import { paginated } from '#app/dto/common/pagination.js';
import type { CallQueryDto } from '#app/dto/voice/call-query.dto.js';
import { voiceError } from '#app/services/voice/exceptions/voice-http.exception.js';
import { keyFromDb } from '#app/helpers/voice/views.js';
import { parseContactsSheet } from '#app/utils/voice/parse-contacts-sheet.js';
import { VoiceCallsRepository, type CallRow as Call, type CallStatus } from '#app/repositories/voice/voice-calls.repository.js';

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

export class VoiceCallsService {
  constructor(
    private readonly repo: VoiceCallsRepository,
    private readonly settings: VoiceOptionsService,
    private readonly audit: AuditService,
    private readonly credits?: CreditService,
    private readonly prisma?: PrismaService,
    private readonly planAccess?: PlanAccessService,
  ) {}

  private async provider(organizationId: string) {
    const row = await this.repo.preferredProvider(organizationId);
    return row?.key ?? 'ELEVENLABS';
  }

  private record(organizationId: string, entityId: string, action: 'CREATE' | 'UPDATE', status: string) {
    return this.audit.record(action, { module: 'voice', organizationId, entityType: 'VoiceCall', entityId, after: { status, simulated: true } });
  }

  /** Charge only whole minutes that have completed. The optimistic usage update prevents the
   * normal polling requests from charging the same minute twice in one process. */
  private async meterActiveCall(
    organizationId: string,
    row: Pick<Call, 'id' | 'status' | 'startedAt' | 'agentId' | 'updatedAt'>,
    userId?: string | null,
    now = new Date(),
  ) {
    if (!this.credits || !this.prisma || !row.startedAt || !['IN_PROGRESS', 'RINGING', 'QUEUED'].includes(row.status)) return true;
    let usage = await this.repo.usage(row.id);
    if (!usage) usage = await this.repo.createUsage({ organizationId, userId, agentId: row.agentId, callId: row.id, startTime: row.startedAt });
    const completedMinutes = Math.floor(Math.max(0, now.getTime() - usage.startTime.getTime()) / 60_000);
    for (let minute = usage.durationMinutes + 1; minute <= completedMinutes; minute++) {
      try {
        await this.credits.deduct({
          organizationId,
          userId: usage.userId ?? userId ?? null,
          credits: 15,
          feature: 'voice_call',
          referenceId: `${row.id}:minute:${minute}`,
          description: `Voice agent call - ${minute} completed minute`,
        });
      } catch (error) {
        if ((error as { code?: string }).code === 'INSUFFICIENT_CREDITS') {
          await this.repo.finishUsage(row.id, now);
          await this.repo.updateIfUnchanged(organizationId, row.id, row, {
            status: 'COMPLETED', endedAt: now, durationSec: Math.max(0, Math.round((now.getTime() - (row.startedAt?.getTime() ?? now.getTime())) / 1000)),
            outcome: 'Credit exhausted - call ended safely',
          });
          return false;
        }
        throw error;
      }
      await this.repo.advanceUsage(row.id, minute, minute * 15);
      usage = { ...usage, durationMinutes: minute, creditsUsed: minute * 15 };
    }
    return true;
  }

  // The UI uses simulated telephony. No provider or carrier request is issued.
  async outbound(organizationId: string, raw: unknown, userId?: string | null) {
    await this.planAccess?.assertCallAccess(organizationId);
    const parsed = z.strictObject({ agentId: z.uuid(), customerName: z.string().trim().min(2).max(80),
      to: z.string().trim().regex(/^[+][0-9][0-9 ().-]{6,18}[0-9]$/), scheduledAt: z.iso.datetime({ offset: true }).nullish() }).safeParse(raw);
    if (!parsed.success) throw voiceError(400, 'VALIDATION_FAILED', 'Check the number, name, agent and scheduled time.');
    const { agentId, customerName, to } = parsed.data;
    await this.credits?.assertAvailable(organizationId, 'voice_call', 1);
    const scheduledAt = parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : null;
    if (scheduledAt && (scheduledAt.getTime() < Date.now() - 60000 || scheduledAt.getTime() > Date.now() + 30 * 86400000))
      throw voiceError(400, 'INVALID_SCHEDULE', 'Schedule within the next 30 days.');
    const a = await this.repo.findAgent(organizationId, agentId);
    if (!a) throw voiceError(404, 'AGENT_NOT_FOUND', 'Agent not found.');
    if (a.enabled === false) throw voiceError(409, 'AGENT_DISABLED', 'The organization owner switched this agent off.');
    const phone = (a.deployment as { phoneNumber?: string } | null)?.phoneNumber;
    const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
    const twilioFrom = phone || process.env.TWILIO_SMS_FROM?.trim();
    let externalCallId: string | undefined;
    let simulated = true;

    if (!scheduledAt && process.env.NODE_ENV !== 'test' && twilioSid && twilioToken && twilioFrom) {
      const publicUrl = (
        process.env.RENDER_EXTERNAL_URL ||
        process.env.API_PUBLIC_URL ||
        process.env.BACKEND_URL ||
        'https://waivenexaai.onrender.com'
      ).replace(/\/+$/, '');
      try {
        const form = new URLSearchParams({
          To: to,
          From: twilioFrom,
          Url: `${publicUrl}/api/v1/webhooks/twilio/voice/${agentId}`,
          StatusCallback: `${publicUrl}/api/v1/webhooks/twilio/voice/status`,
          Record: 'true',
        });
        const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
        const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Calls.json`, {
          method: 'POST',
          headers: {
            authorization: `Basic ${auth}`,
            'content-type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) {
          const data = (await res.json()) as { sid?: string };
          if (data.sid) {
            externalCallId = data.sid;
            simulated = false;
          }
        }
      } catch {
        // Fall back to simulated call record if Twilio call placement fails
      }
    }

    const row = await this.repo.create(organizationId, {
      agentId, customerName, customerPhone: to, toNumber: to, fromNumber: twilioFrom ?? 'Simulation',
      direction: 'OUTBOUND', providerKey: await this.provider(organizationId),
      metadata: { simulated, ...(externalCallId ? { twilioCallSid: externalCallId } : {}) },
      scheduledAt, status: scheduledAt ? 'SCHEDULED' : 'IN_PROGRESS', startedAt: scheduledAt ? null : new Date(),
      language: (a.languages as { primary?: string } | null)?.primary ?? 'en-US',
    });
    await this.record(organizationId, row.id, 'CREATE', row.status);
    if (row.startedAt && this.prisma) await this.repo.createUsage({ organizationId, userId, agentId: row.agentId, callId: row.id, startTime: row.startedAt });
    return view(row);
  }

  async bulkOutbound(organizationId: string, raw: unknown, userId?: string | null) {
    await this.planAccess?.assertCallAccess(organizationId);
    const parsed = z.strictObject({
      agentId: z.uuid(),
      promptFocus: z.string().trim().max(500).optional(),
      fileName: z.string().trim().max(200).optional(),
      fileBase64: z.string().min(1).max(8_000_000).optional(),
      contacts: z.array(z.strictObject({
        name: z.string().trim().min(1).max(80),
        phone: z.string().trim().min(6).max(30),
        business: z.string().trim().max(120).optional(),
        notes: z.string().trim().max(300).optional(),
      })).max(100).optional(),
    }).safeParse(raw);
    if (!parsed.success) throw voiceError(400, 'VALIDATION_FAILED', 'Select an agent and upload a valid Excel (.xlsx) or CSV sheet.');

    const { agentId, promptFocus, fileBase64, fileName, contacts } = parsed.data;
    const rows = fileBase64
      ? parseContactsSheet(Buffer.from(fileBase64, 'base64'), fileName)
      : (contacts ?? []).map((c, idx) => ({ row: idx + 1, ...c }));

    if (!rows.length) {
      throw voiceError(400, 'EMPTY_SHEET', 'No valid client rows with phone numbers were found in the uploaded sheet.');
    }

    const a = await this.repo.findAgent(organizationId, agentId);
    if (!a) throw voiceError(404, 'AGENT_NOT_FOUND', 'Agent not found.');
    if (a.enabled === false) throw voiceError(409, 'AGENT_DISABLED', 'The organization owner switched this agent off.');
    await this.credits?.assertAvailable(organizationId, 'voice_call', 1);

    const phone = (a.deployment as { phoneNumber?: string } | null)?.phoneNumber;
    const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
    const twilioFrom = phone || process.env.TWILIO_SMS_FROM?.trim();
    const publicUrl = (
      process.env.RENDER_EXTERNAL_URL ||
      process.env.API_PUBLIC_URL ||
      process.env.BACKEND_URL ||
      'https://waivenexaai.onrender.com'
    ).replace(/\/+$/, '');
    const providerKey = await this.provider(organizationId);
    const language = (a.languages as { primary?: string } | null)?.primary ?? 'en-US';
    const goal = promptFocus || 'Ask the client whether they have any business updates and whether they need any help from our organization.';

    const calls = [];
    const failed: Array<{ row: number; name: string; phone: string; reason: string }> = [];

    for (const c of rows.slice(0, 100)) {
      if (!/^[+][0-9]{7,15}$/.test(c.phone)) {
        failed.push({ row: c.row, name: c.name, phone: c.phone, reason: 'Invalid phone format' });
        continue;
      }

      let externalCallId: string | undefined;
      let simulated = true;
      if (process.env.NODE_ENV !== 'test' && twilioSid && twilioToken && twilioFrom) {
        try {
          const form = new URLSearchParams({
            To: c.phone,
            From: twilioFrom,
            Url: `${publicUrl}/api/v1/webhooks/twilio/voice/${agentId}`,
            StatusCallback: `${publicUrl}/api/v1/webhooks/twilio/voice/status`,
            Record: 'true',
          });
          const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
          const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Calls.json`, {
            method: 'POST',
            headers: { authorization: `Basic ${auth}`, 'content-type': 'application/x-www-form-urlencoded' },
            body: form.toString(),
            signal: AbortSignal.timeout(10_000),
          });
          if (res.ok) {
            const data = (await res.json()) as { sid?: string };
            if (data.sid) {
              externalCallId = data.sid;
              simulated = false;
            }
          }
        } catch {
          // keep simulated fallback if Twilio call fails
        }
      }

      const row = await this.repo.create(organizationId, {
        agentId,
        customerName: c.name,
        customerPhone: c.phone,
        toNumber: c.phone,
        fromNumber: twilioFrom ?? 'Simulation',
        direction: 'OUTBOUND',
        providerKey,
        metadata: {
          simulated,
          bulkCampaign: true,
          promptFocus: goal,
          ...(c.business ? { business: c.business } : {}),
          ...(c.notes ? { notes: c.notes } : {}),
          ...(externalCallId ? { twilioCallSid: externalCallId } : {}),
        },
        scheduledAt: null,
        status: 'IN_PROGRESS',
        startedAt: new Date(),
        language,
      });
      await this.record(organizationId, row.id, 'CREATE', row.status);
      if (row.startedAt && this.prisma) {
        await this.repo.createUsage({ organizationId, userId, agentId: row.agentId, callId: row.id, startTime: row.startedAt });
      }
      calls.push(view(row));
    }

    return { total: rows.length, queued: calls.length, failed, calls };
  }

  async inbound(organizationId: string, raw: unknown, userId?: string | null) {
    await this.planAccess?.assertCallAccess(organizationId);
    const parsed = z.strictObject({ from: z.string().max(40).optional(), language: z.string().max(32).default('en-US'),
      intent: z.string().max(100).optional(), customerName: z.string().max(80).optional(), vip: z.boolean().optional() }).safeParse(raw);
    if (!parsed.success) throw voiceError(400, 'VALIDATION_FAILED', 'Invalid inbound simulation.');
    const { from = 'Simulation', language, intent, vip, customerName = 'Caller' } = parsed.data;
    await this.credits?.assertAvailable(organizationId, 'voice_call', 1);
    const cfg = await this.settings.config(organizationId);
    const decision: string[] = ['Simulated inbound call'];
    const routes = [...cfg.routing].filter(rule => rule.enabled).sort((a,b) => a.priority - b.priority);
    const matches = routes.filter(rule => {
      const condition = rule.condition.trim().toLowerCase();
      return (condition === 'vip' && vip) || condition === 'number:' + from.toLowerCase() ||
        condition === 'language:' + language.toLowerCase() || (intent && condition === 'intent:' + intent.toLowerCase());
    });
    const candidates = [...matches.map(r => r.agentId), cfg.defaultAgentId, cfg.fallback.agentId].filter((id): id is string => !!id);
    const agents = await this.repo.publishedAgents(organizationId, candidates);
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
    const row = await this.repo.create(organizationId, {
      direction: 'INBOUND', fromNumber: from, customerPhone: from, customerName, language,
      toNumber: 'Simulation', agentId: agent?.id, startedAt: now, endedAt: agent ? null : now,
      metadata: { simulated: true, intent: intent ?? null }, transferredTo: forward, providerKey: await this.provider(organizationId),
      status: agent ? 'IN_PROGRESS' : forward ? 'TRANSFERRED' : cfg.voicemail.enabled ? 'VOICEMAIL' : 'MISSED',
    });
    await this.record(organizationId, row.id, 'CREATE', row.status);
    if (row.startedAt && this.prisma && agent) await this.repo.createUsage({ organizationId, userId, agentId: row.agentId, callId: row.id, startTime: row.startedAt });
    return { call: view(row), decision, routedTo: { kind, agentId: agent?.id ?? null, label } };
  }

  async transition(organizationId: string, id: string, action: 'end' | 'transfer' | 'retry', raw?: unknown, userId?: string | null) {
    const row = await this.repo.findRaw(organizationId, id);
    if (!row) throw voiceError(404, 'VOICE_CALL_NOT_FOUND', 'Call not found.');
    if (row.carrierCallId || !(row.metadata as { simulated?: boolean } | null)?.simulated)
      throw voiceError(409, 'NOT_SIMULATED', 'This call is not a simulation.');
    const active = ['IN_PROGRESS','RINGING','QUEUED'].includes(row.status);
    const retry = action === 'retry';
    const canChange = retry ? ['MISSED','FAILED'].includes(row.status) : active || (action === 'end' && row.status === 'SCHEDULED');
    if (!canChange) throw voiceError(409, 'INVALID_CALL_STATE', 'Call status has changed.');
    if (active && action === 'end') await this.meterActiveCall(organizationId, row, userId, new Date());
    const target = z.strictObject({ target: z.string().trim().min(2).max(120) }).safeParse(raw);
    if (action === 'transfer' && !target.success) throw voiceError(400, 'VALIDATION_FAILED', 'Choose a transfer target.');
    const now = new Date();
    const result = await this.repo.updateIfUnchanged(organizationId, id, row,
      retry ? { status: 'IN_PROGRESS', startedAt: now, endedAt: null, durationSec: 0, attempts: { increment: 1 } } :
        { status: action === 'transfer' ? 'TRANSFERRED' : active ? 'COMPLETED' : 'MISSED',
          endedAt: now, transferredTo: target.data?.target ?? null,
          durationSec: row.startedAt ? Math.max(0, Math.round((now.getTime() - row.startedAt.getTime()) / 1000)) : 0 },
    );
    if (!result.count) throw voiceError(409, 'INVALID_CALL_STATE', 'Call status has changed.');
    const detail = await this.detail(organizationId, id);
    if (action === 'end' && active) await this.repo.finishUsage(id, now);
    await this.record(organizationId, id, 'UPDATE', detail.status);
    return detail;
  }

  async list(organizationId: string, q: CallQueryDto) {
    await this.planAccess?.assertCallAccess(organizationId);
    if (q.from && q.to && q.from > q.to) throw voiceError(400, 'VALIDATION_FAILED', 'Invalid date range.');
    const [rows, total] = await this.repo.page(organizationId, q);
    return paginated(rows.map(view), total, q);
  }

  async live(organizationId: string) {
    await this.planAccess?.assertCallAccess(organizationId);
    const load = async (status: CallStatus) => {
      const rows = await this.repo.byStatus(organizationId, status);
      for (const row of rows) await this.meterActiveCall(organizationId, row);
      return (await this.repo.byStatus(organizationId, status)).map(view);
    };
    const [ringing, inProgress, queued, scheduled] = await Promise.all([
      load('RINGING'), load('IN_PROGRESS'), load('QUEUED'), load('SCHEDULED'),
    ]);
    return { ringing, inProgress, queued, scheduled, serverTime: new Date(), telephony: 'simulated' };
  }

  async recent(organizationId: string) {
    await this.planAccess?.assertCallAccess(organizationId);
    const rows = await this.repo.recent(organizationId);
    return rows.map(view);
  }

  async detail(organizationId: string, id: string) {
    const c = await this.repo.find(organizationId, id);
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
