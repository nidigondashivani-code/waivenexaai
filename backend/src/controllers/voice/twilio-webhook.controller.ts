import type { Request, Response } from 'express';
import { TwilioChannelService } from '#app/services/voice/twilio-channel.service.js';

function requestOrigin(req: Request): string {
  const proto = req.get('x-forwarded-proto') || req.protocol || 'https';
  const host = req.get('x-forwarded-host') || req.get('host') || 'waivenexaai.onrender.com';
  return `${proto}://${host}`;
}

export class TwilioWebhookController {
  constructor(private readonly twilio: TwilioChannelService) {}

  messaging = async (req: Request, res: Response): Promise<void> => {
    const agentId = typeof req.params.agentId === 'string' ? req.params.agentId : undefined;
    const twiml = await this.twilio.handleIncomingMessage(agentId, (req.body ?? {}) as Record<string, string>);
    res.status(200).type('text/xml').send(twiml);
  };

  voice = async (req: Request, res: Response): Promise<void> => {
    const agentId = typeof req.params.agentId === 'string' ? req.params.agentId : undefined;
    const twiml = await this.twilio.handleVoiceWebhook(
      agentId,
      (req.body ?? {}) as Record<string, string>,
      requestOrigin(req),
    );
    res.status(200).type('text/xml').send(twiml);
  };

  voiceStatus = async (req: Request, res: Response): Promise<void> => {
    await this.twilio.handleVoiceStatus((req.body ?? {}) as Record<string, string>);
    res.status(204).end();
  };
}
