import { BadRequestException } from '#app/utils/http-exceptions.js';
import { Logger } from '#app/logs/logger.js';
import { AppConfigService } from '#app/config/app-config.service.js';
import { MailService } from '#app/services/mail/mail.service.js';
import { generateOpaqueToken, sha256 } from '#app/utils/crypto.js';
import { hashPassword } from '#app/utils/password/password-hash.js';
import { checkPasswordPolicy } from '#app/utils/password/password-policy.js';
import { SessionService } from './session.service.js';
import { AccountPolicyService } from './account-policy.service.js';
import { PasswordResetRepository } from '#app/repositories/auth/password-reset.repository.js';
import { UserAccountRepository } from '#app/repositories/auth/user-account.repository.js';

export const FORGOT_PASSWORD_MESSAGE =
  'Request received. If you have an account, check your inbox and spam folder for a reset link.';

export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly tokens: PasswordResetRepository,
    private readonly users: UserAccountRepository,
    private readonly config: AppConfigService,
    private readonly mail: MailService,
    private readonly sessions: SessionService,
    private readonly accountPolicy?: AccountPolicyService,
  ) {}

  /** Always resolves with the same message so callers cannot enumerate accounts. */
  async request(email: string): Promise<{ message: string }> {
    // Check transport availability before account lookup to avoid disclosing membership.
    await this.mail.verify?.();
    const user = await this.users.findByEmail(email);
    if (!user) {
      if (process.env.WAVENEXA_EMBEDDED === '1') this.logger.debug('Recovery skipped: no local account.');
      return { message: FORGOT_PASSWORD_MESSAGE };
    }

    const ttlMinutes = this.config.get('PASSWORD_RESET_TTL_MINUTES');
    const raw = generateOpaqueToken();
    const now = new Date();
    // Only the newest link is valid.
    await this.tokens.replace(user.id, sha256(raw), new Date(now.getTime() + ttlMinutes * 60_000), now);

    const resetUrl = `${this.config.frontendUrl}/reset-password?token=${encodeURIComponent(raw)}`;
    try {
      await this.mail.sendPasswordReset({ to: user.email, name: user.name, resetUrl, expiresInMinutes: ttlMinutes });
    } catch {
      const failed = await this.tokens.findByHash(sha256(raw));
      if (failed) await this.tokens.claim(failed.id, new Date());
      this.logger.warn('Reset mail submission failed. Link invalidated.');
    }
    return { message: FORGOT_PASSWORD_MESSAGE };
  }

  /** Consumes the single-use token, sets the new password and revokes every session. */
  async reset(rawToken: string, newPassword: string): Promise<{ message: string }> {
    const token = await this.tokens.findByHash(sha256(rawToken));
    if (!token || token.usedAt) {
      throw new BadRequestException({ message: 'Reset link is invalid or has already been used', code: 'RESET_TOKEN_INVALID' });
    }
    if (token.expiresAt <= new Date()) {
      throw new BadRequestException({ message: 'Reset link has expired', code: 'RESET_TOKEN_EXPIRED' });
    }
    const user = await this.users.findById(token.userId);
    if (!user) throw new BadRequestException({ message: 'Reset link is invalid', code: 'RESET_TOKEN_INVALID' });

    // Platform policy plus the strictest policy of the person's organizations.
    const errors = this.accountPolicy
      ? await this.accountPolicy.passwordErrors(newPassword, { id: user.id, email: user.email })
      : checkPasswordPolicy(newPassword, { email: user.email }).errors;
    if (errors.length) {
      throw new BadRequestException({ message: errors, code: 'WEAK_PASSWORD' });
    }

    const now = new Date();
    const claimed = await this.tokens.claim(token.id, now);
    if (claimed !== 1) {
      throw new BadRequestException({ message: 'Reset link has already been used', code: 'RESET_TOKEN_INVALID' });
    }

    await this.users.update(user.id, {
      passwordHash: await hashPassword(newPassword),
      passwordChangedAt: now,
      // Receiving the email proves ownership of the address.
      emailVerifiedAt: user.emailVerifiedAt ?? now,
    });
    await this.sessions.revokeAll(user.id, 'PASSWORD_RESET');
    return { message: 'Your password has been reset. Please sign in again.' };
  }
}
