import { PrismaService } from '#app/prisma/prisma.service.js';
import { AppConfigService } from '#app/config/app-config.service.js';
import { Logger } from '#app/logs/logger.js';
import { VoiceAgentBrainService } from './voice-agent-brain.service.js';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function stripChannelPrefix(phone: string | undefined): string {
  return (phone ?? '').replace(/^whatsapp:/i, '').trim();
}

export class TwilioChannelService {
  private readonly logger = new Logger('TwilioChannel');

  constructor(
    private readonly prisma: PrismaService,
    private readonly brain: VoiceAgentBrainService,
    private readonly config: AppConfigService,
  ) {}

  private async resolveAgent(agentId?: string) {
    if (agentId) {
      const exact = await this.prisma.voiceAgent.findFirst({
        where: { id: agentId, enabled: true },
        select: { id: true, organizationId: true, name: true, personality: true, languages: true },
      });
      if (exact) return exact;
    }
    return this.prisma.voiceAgent.findFirst({
      where: { enabled: true, status: { in: ['PUBLISHED', 'TESTING', 'DRAFT'] } },
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
      select: { id: true, organizationId: true, name: true, personality: true, languages: true },
    });
  }

  /**
   * Handles two-way incoming SMS and WhatsApp messages from Twilio (`POST /webhooks/twilio/messaging`).
   * Returns TwiML `<Response><Message>...</Message></Response>`.
   */
  async handleIncomingMessage(agentId: string | undefined, body: Record<string, string>): Promise<string> {
    const rawFrom = body.From ?? '';
    const isWhatsApp = /^whatsapp:/i.test(rawFrom) || /^whatsapp:/i.test(body.To ?? '');
    const channel = isWhatsApp ? 'whatsapp' : 'sms';
    const customerPhone = stripChannelPrefix(rawFrom) || 'unknown';
    const customerName = (body.ProfileName ?? '').trim() || customerPhone;
    const text = (body.Body ?? '').trim();

    if (!text) {
      return '<Response></Response>';
    }

    const agent = await this.resolveAgent(agentId);
    if (!agent) {
      return '<Response><Message>No active AI agent is available right now.</Message></Response>';
    }

    try {
      const recentCutoff = new Date(Date.now() - 2 * 60 * 60 * 1000);
      const existingSession = await this.prisma.voiceSession.findFirst({
        where: {
          organizationId: agent.organizationId,
          agentId: agent.id,
          channel,
          customerPhone,
          startedAt: { gte: recentCutoff },
        },
        orderBy: { createdAt: 'desc' },
        include: { transcripts: { orderBy: { sequence: 'asc' }, take: 12 } },
      });

      const history = (existingSession?.transcripts ?? []).map((t) => ({
        role: (t.speaker === 'CUSTOMER' ? 'user' : 'assistant') as 'user' | 'assistant',
        content: t.text,
      }));

      const result = await this.brain.respond(
        { organizationId: agent.organizationId, userId: null },
        agent.id,
        {
          message: text,
          history,
          speak: false,
          ...(existingSession ? { sessionId: existingSession.id } : {}),
        },
      );

      if (result.sessionId) {
        await this.prisma.voiceSession.update({
          where: { id: result.sessionId },
          data: { channel, customerPhone, customerName },
        });
      }

      return `<Response><Message>${escapeXml(result.reply)}</Message></Response>`;
    } catch (e) {
      this.logger.error(`Twilio ${channel} reply failed: ${(e as Error).message}`);
      return '<Response><Message>Sorry, I could not process your message right now. Please try again shortly.</Message></Response>';
    }
  }

  /**
   * Handles live two-way Twilio Voice calls (`POST /webhooks/twilio/voice`).
   * Uses `<Gather input="speech">` so callers can speak naturally in real time.
   */
  async handleVoiceWebhook(
    agentId: string | undefined,
    body: Record<string, string>,
    actionBaseUrl: string,
  ): Promise<string> {
    const callSid = (body.CallSid ?? '').trim();
    const customerPhone = stripChannelPrefix(body.From) || 'Caller';
    const toNumber = stripChannelPrefix(body.To) || this.config.get('TWILIO_SMS_FROM') || 'Twilio';
    const customerName = (body.CallerName ?? '').trim() || customerPhone;
    const speech = (body.SpeechResult ?? '').trim();

    const agent = await this.resolveAgent(agentId);
    if (!agent) {
      return '<Response><Say>Sorry, no active voice agent is available right now.</Say><Hangup/></Response>';
    }

    const actionUrl = `${actionBaseUrl}/api/v1/webhooks/twilio/voice/${agent.id}`;
    const languages = (agent.languages ?? {}) as { primary?: string };
    const language = languages.primary ?? 'en-US';
    const personality = (agent.personality ?? {}) as { greeting?: string };

    try {
      let existingCall = callSid
        ? await this.prisma.voiceCall.findFirst({
            where: {
              organizationId: agent.organizationId,
              metadata: { path: ['twilioCallSid'], equals: callSid },
            },
          })
        : null;

      if (!existingCall) {
        existingCall = await this.prisma.voiceCall.create({
          data: {
            organizationId: agent.organizationId,
            agentId: agent.id,
            customerName,
            customerPhone,
            toNumber,
            fromNumber: customerPhone,
            direction: 'INBOUND',
            status: 'IN_PROGRESS',
            providerKey: 'WAIVENEXA',
            language,
            startedAt: new Date(),
            metadata: { simulated: false, twilioCallSid: callSid || null },
          },
        });
      }

      const meta = (existingCall.metadata ?? {}) as { promptFocus?: string; business?: string };

      if (!speech) {
        const clientIntro = existingCall.customerName ? `Hello ${existingCall.customerName}, ` : 'Hello! ';
        const defaultGreeting = meta.promptFocus
          ? `${clientIntro}this is ${agent.name}. I am calling to check in on ${meta.business ? `your business (${meta.business})` : 'your business updates'} and see if you need any help from our organization.`
          : personality.greeting?.trim() || `Hello! This is ${agent.name}. How can I help you today?`;
        return `<Response><Gather input="speech" action="${escapeXml(actionUrl)}" method="POST" speechTimeout="auto" language="${escapeXml(language)}"><Say>${escapeXml(defaultGreeting)}</Say></Gather><Say>I did not catch that. Goodbye.</Say><Hangup/></Response>`;
      }

      const existingSession = await this.prisma.voiceSession.findFirst({
        where: {
          organizationId: agent.organizationId,
          agentId: agent.id,
          OR: [
            ...(existingCall ? [{ callId: existingCall.id }] : []),
            { channel: 'phone', customerPhone },
          ],
        },
        orderBy: { createdAt: 'desc' },
        include: { transcripts: { orderBy: { sequence: 'asc' }, take: 12 } },
      });

      const history = (existingSession?.transcripts ?? []).map((t) => ({
        role: (t.speaker === 'CUSTOMER' ? 'user' : 'assistant') as 'user' | 'assistant',
        content: t.text,
      }));
      if (meta.promptFocus && history.length === 0) {
        history.push({
          role: 'assistant',
          content: `Call objective: ${meta.promptFocus}${meta.business ? ` (Client business: ${meta.business})` : ''}`,
        });
      }

      const result = await this.brain.respond(
        { organizationId: agent.organizationId, userId: null },
        agent.id,
        {
          message: speech,
          history,
          speak: false,
          ...(existingSession ? { sessionId: existingSession.id } : {}),
        },
      );

      if (result.sessionId) {
        await this.prisma.voiceSession.update({
          where: { id: result.sessionId },
          data: {
            channel: 'phone',
            customerPhone,
            customerName,
            ...(existingCall && !existingSession?.callId ? { callId: existingCall.id } : {}),
          },
        });
      }

      if (result.handoff) {
        return `<Response><Say>${escapeXml(result.reply)}</Say><Hangup/></Response>`;
      }

      return `<Response><Gather input="speech" action="${escapeXml(actionUrl)}" method="POST" speechTimeout="auto" language="${escapeXml(language)}"><Say>${escapeXml(result.reply)}</Say></Gather><Say>Are you still there? Feel free to speak whenever you are ready.</Say></Response>`;
    } catch (e) {
      this.logger.error(`Twilio voice webhook failed: ${(e as Error).message}`);
      return '<Response><Say>Sorry, I ran into a temporary issue. Please call back shortly.</Say><Hangup/></Response>';
    }
  }

  /** Handles Twilio Voice status callbacks (completed, duration, recording URL). */
  async handleVoiceStatus(body: Record<string, string>): Promise<void> {
    const callSid = (body.CallSid ?? '').trim();
    if (!callSid) return;
    const call = await this.prisma.voiceCall.findFirst({
      where: { metadata: { path: ['twilioCallSid'], equals: callSid } },
    });
    if (!call) return;

    const twilioStatus = (body.CallStatus ?? '').toLowerCase();
    const durationSec = Number.parseInt(body.CallDuration ?? '0', 10) || 0;
    const mapped =
      twilioStatus === 'completed'
        ? 'COMPLETED'
        : twilioStatus === 'busy' || twilioStatus === 'no-answer'
          ? 'MISSED'
          : twilioStatus === 'failed' || twilioStatus === 'canceled'
            ? 'FAILED'
            : undefined;

    if (mapped) {
      await this.prisma.voiceCall.update({
        where: { id: call.id },
        data: {
          status: mapped,
          endedAt: new Date(),
          ...(durationSec > 0 ? { durationSec } : {}),
        },
      });
    }
  }
}
