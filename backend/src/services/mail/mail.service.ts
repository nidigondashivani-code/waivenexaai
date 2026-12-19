import { Logger } from '#app/logs/logger.js';
import { ServiceUnavailableException } from '#app/utils/http-exceptions.js';
import nodemailer, { type Transporter } from 'nodemailer';
import { AppConfigService } from '#app/config/app-config.service.js';
import { verificationOtpEmail } from '#app/services/mail/templates/verification-otp.js';

export interface VerificationOtpMail {
  to: string;
  name: string;
  code: string;
  expiresInMinutes: number;
}

export interface PasswordResetMail {
  to: string;
  name: string;
  resetUrl: string;
  expiresInMinutes: number;
}

/** Any other transactional email (invitations, notifications, billing, security alerts). */
export interface GenericMail {
  to: string;
  subject: string;
  /** Plain-text body (always sent). */
  text: string;
  html?: string;
  /** Machine-readable kind for logs and tests, e.g. 'invitation', 'notification'. */
  kind: string;
  /** Primary call-to-action link, when there is one (tests read tokens from it). */
  actionUrl?: string;
}

/**
 * Mail transport abstraction. Depend on `MailService`; swap the implementation in container/index.ts
 * (e.g. SES/Resend/SMTP implementation) without touching callers.
 */
export abstract class MailService {
  abstract sendVerificationOtp(mail: VerificationOtpMail): Promise<void>;
  abstract sendPasswordReset(mail: PasswordResetMail): Promise<void>;
  abstract send(mail: GenericMail): Promise<void>;
}

/**
 * SMTP delivery through Nodemailer. Configured only from backend environment variables (SMTP_HOST,
 * SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS, SMTP_FROM). A send counts only once the server has
 * accepted the recipient; any failure surfaces as 503 MAIL_UNAVAILABLE so the caller can let the person
 * retry. Neither message contents (codes, links) nor credentials are ever logged.
 */
export class SmtpMailService extends MailService {
  private readonly logger = new Logger('Mail');
  private transport?: { key: string; transporter: Transporter };

  constructor(private readonly config: AppConfigService) {
    super();
  }

  private transporter(): { transporter: Transporter; from: string } {
    const env = (key: string) => this.config.optional(key);
    const host = env('SMTP_HOST'), from = env('SMTP_FROM'), user = env('SMTP_USER'), pass = env('SMTP_PASS');
    const port = Number(env('SMTP_PORT') ?? 587);
    if (!host || !from || !user || !pass || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('SMTP is not configured');
    }
    // 465 = implicit TLS; anything else must upgrade with STARTTLS (never plaintext credentials).
    const secure = (env('SMTP_SECURE') ?? String(port === 465)).toLowerCase() === 'true';
    const key = [host, port, secure, user, pass].join('\u0000');
    if (this.transport?.key !== key) {
      this.transport = {
        key,
        transporter: nodemailer.createTransport({
          host, port, secure, requireTLS: !secure, auth: { user, pass },
          pool: true, maxConnections: 3,
          connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
          disableFileAccess: true, disableUrlAccess: true,
        }),
      };
    }
    return { transporter: this.transport.transporter, from };
  }

  private async deliver(kind: string, to: string, subject: string, text: string, html?: string): Promise<void> {
    try {
      const { transporter, from } = this.transporter();
      const result = await transporter.sendMail({ from, to, subject, text, html });
      if (!result.accepted?.length || result.rejected?.length) throw new Error('Recipient rejected');
    } catch (err) {
      // The reason only (e.g. "SMTP is not configured", "Invalid login"), never the message or address.
      this.logger.warn(`Could not send ${kind} email: ${(err as Error).message.split('\n')[0]}`);
      throw new ServiceUnavailableException({ code: 'MAIL_UNAVAILABLE', message: 'Email could not be sent. Please try again.' });
    }
  }

  async sendVerificationOtp({ to, code, expiresInMinutes }: VerificationOtpMail): Promise<void> {
    const logoUrl = new URL('/gavox-icon.png', this.config.frontendUrl).href;
    const { subject, text, html } = verificationOtpEmail({ code, expiresInMinutes, logoUrl });
    await this.deliver('verification', to, subject, text, html);
  }

  sendPasswordReset({ to, resetUrl, expiresInMinutes }: PasswordResetMail): Promise<void> {
    const text = `Reset your GAVOX AI password with this link (valid for ${expiresInMinutes} minutes, single use):\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`;
    return this.deliver('password reset', to, 'Reset your GAVOX AI password', text);
  }

  send({ to, subject, text, html, kind, actionUrl }: GenericMail): Promise<void> {
    // Some callers pass the link only as actionUrl: make sure the plain-text body carries it.
    const body = actionUrl && !text.includes(actionUrl) ? `${text}\n\n${actionUrl}` : text;
    return this.deliver(kind, to, subject, body, html);
  }
}
