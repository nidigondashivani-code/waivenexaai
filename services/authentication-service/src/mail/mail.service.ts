import { Injectable, Logger } from '@nestjs/common';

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

/**
 * Mail transport abstraction. Inject `MailService`; swap the provider in MailModule
 * (e.g. SES/Resend/SMTP implementation) without touching callers.
 */
export abstract class MailService {
  abstract sendVerificationOtp(mail: VerificationOtpMail): Promise<void>;
  abstract sendPasswordReset(mail: PasswordResetMail): Promise<void>;
}

/** Development implementation: prints emails to the console. Never use in production. */
@Injectable()
export class ConsoleMailService extends MailService {
  private readonly logger = new Logger('DevMail');

  async sendVerificationOtp({ to, name, code, expiresInMinutes }: VerificationOtpMail): Promise<void> {
    this.logger.log(
      `\n──── EMAIL → ${to} ────\nSubject: Your WaveNexa verification code\n\n` +
        `Hi ${name},\nYour verification code is: ${code}\nIt expires in ${expiresInMinutes} minutes.\n` +
        `──────────────────────────────`,
    );
  }

  async sendPasswordReset({ to, name, resetUrl, expiresInMinutes }: PasswordResetMail): Promise<void> {
    this.logger.log(
      `\n──── EMAIL → ${to} ────\nSubject: Reset your WaveNexa password\n\n` +
        `Hi ${name},\nReset your password: ${resetUrl}\nThis link expires in ${expiresInMinutes} minutes ` +
        `and can be used once.\n──────────────────────────────`,
    );
  }
}
