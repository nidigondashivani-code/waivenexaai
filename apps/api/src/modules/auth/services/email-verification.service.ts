import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { AppConfigService } from '#config/app-config.service.js';
import { MailService } from '#shared/services/mail/mail.service.js';
import { generateOtp, hmacSha256, safeEqualHex } from '#common/services/security/crypto.js';
import type { User } from '#prisma/generated/prisma/client.js';
import { EmailVerificationRepository } from '../models/repositories/email-verification.repository.js';
import { UserAccountRepository } from '../models/repositories/user-account.repository.js';

export interface OtpIssued {
  expiresInSeconds: number;
  resendAvailableInSeconds: number;
}

@Injectable()
export class EmailVerificationService {
  constructor(
    private readonly tokens: EmailVerificationRepository,
    private readonly users: UserAccountRepository,
    private readonly config: AppConfigService,
    private readonly mail: MailService,
  ) {}

  private hash(userId: string, code: string): string {
    return hmacSha256(this.config.get('TOKEN_HASH_SECRET'), `${userId}:${code}`);
  }

  get cooldownSeconds(): number {
    return this.config.get('OTP_RESEND_COOLDOWN_SECONDS');
  }

  get ttlSeconds(): number {
    return this.config.get('OTP_TTL_MINUTES') * 60;
  }

  /** Creates a fresh OTP (replacing any outstanding one) and emails it. Enforces resend cooldown. */
  async issue(user: Pick<User, 'id' | 'email' | 'name'>, opts: { enforceCooldown?: boolean } = {}): Promise<OtpIssued> {
    const now = Date.now();
    if (opts.enforceCooldown !== false) {
      const latest = await this.tokens.latestForUser(user.id);
      if (latest) {
        const elapsed = (now - latest.createdAt.getTime()) / 1000;
        if (elapsed < this.cooldownSeconds) {
          const retryAfterSeconds = Math.ceil(this.cooldownSeconds - elapsed);
          throw new HttpException(
            {
              message: `Please wait ${retryAfterSeconds}s before requesting another code`,
              code: 'OTP_RESEND_COOLDOWN',
              details: { retryAfterSeconds },
            },
            HttpStatus.TOO_MANY_REQUESTS,
          );
        }
      }
    }

    const code = generateOtp();
    await this.tokens.replace(user.id, this.hash(user.id, code), new Date(now + this.ttlSeconds * 1000));
    await this.mail.sendVerificationOtp({
      to: user.email,
      name: user.name,
      code,
      expiresInMinutes: this.config.get('OTP_TTL_MINUTES'),
    });
    return { expiresInSeconds: this.ttlSeconds, resendAvailableInSeconds: this.cooldownSeconds };
  }

  /**
   * Verifies a code for the user. Attempts are counted atomically *before* comparing,
   * so parallel guesses cannot exceed OTP_MAX_ATTEMPTS. Returns the verified user.
   */
  async verify(email: string, code: string): Promise<User> {
    const user = await this.users.findByEmail(email);
    if (!user) throw otpError('Invalid or expired code', 'OTP_INVALID');
    if (user.emailVerifiedAt) {
      throw new BadRequestException({ message: 'Email is already verified', code: 'EMAIL_ALREADY_VERIFIED' });
    }

    const token = await this.tokens.latestUnconsumed(user.id);
    if (!token) throw otpError('No active code. Request a new one.', 'OTP_NOT_FOUND');
    if (token.expiresAt <= new Date()) throw otpError('Code has expired. Request a new one.', 'OTP_EXPIRED');

    const maxAttempts = this.config.get('OTP_MAX_ATTEMPTS');
    const counted = await this.tokens.countAttempt(token.id, maxAttempts);
    if (counted !== 1) throw attemptsExceeded();

    if (!safeEqualHex(this.hash(user.id, code), token.codeHash)) {
      const remainingAttempts = Math.max(0, maxAttempts - (token.attempts + 1));
      if (remainingAttempts === 0) throw attemptsExceeded();
      throw otpError('Incorrect code', 'OTP_INVALID', { remainingAttempts });
    }

    const now = new Date();
    return this.tokens.consumeAndVerify(token.id, user.id, now);
  }
}

function otpError(message: string, code: string, details?: Record<string, unknown>) {
  return new BadRequestException({ message, code, ...(details ? { details } : {}) });
}
function attemptsExceeded() {
  return new HttpException(
    { message: 'Too many incorrect attempts. Request a new code.', code: 'OTP_ATTEMPTS_EXCEEDED' },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}
