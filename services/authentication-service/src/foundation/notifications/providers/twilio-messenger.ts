import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../../../config/app-config.service.js';

const TWILIO_API = 'https://api.twilio.com/2010-04-01';
const TIMEOUT_MS = 10_000;

export type MessagingChannel = 'sms' | 'whatsapp';

/**
 * Sends SMS and WhatsApp messages through the Twilio REST API (no SDK: one form-encoded POST).
 * A channel is available only when TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and its sender
 * (TWILIO_SMS_FROM / TWILIO_WHATSAPP_FROM) are configured.
 */
@Injectable()
export class TwilioMessenger {
  constructor(private readonly config: AppConfigService) {}

  private sender(channel: MessagingChannel): string | undefined {
    return channel === 'sms' ? this.config.get('TWILIO_SMS_FROM') : this.config.get('TWILIO_WHATSAPP_FROM');
  }

  isConfigured(channel: MessagingChannel): boolean {
    return !!(this.config.get('TWILIO_ACCOUNT_SID') && this.config.get('TWILIO_AUTH_TOKEN') && this.sender(channel));
  }

  /** Throws with Twilio's error message when the message is rejected. */
  async send(channel: MessagingChannel, to: string, body: string): Promise<void> {
    const sid = this.config.get('TWILIO_ACCOUNT_SID');
    const token = this.config.get('TWILIO_AUTH_TOKEN');
    const from = this.sender(channel);
    if (!sid || !token || !from) throw new Error(`${channel} is not configured`);
    const form = new URLSearchParams({ To: channel === 'whatsapp' ? `whatsapp:${to}` : to, Body: body.slice(0, 1500) });
    if (channel === 'sms' && from.startsWith('MG')) form.set('MessagingServiceSid', from);
    else form.set('From', channel === 'whatsapp' ? `whatsapp:${from}` : from);
    const res = await fetch(`${TWILIO_API}/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as { message?: string } | null;
      throw new Error(payload?.message ?? `Twilio responded with HTTP ${res.status}`);
    }
  }
}
