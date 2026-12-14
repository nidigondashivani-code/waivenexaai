import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppConfigService } from '../config/app-config.service.js';
import { MailService } from '../mail/mail.service.js';
import { generateOpaqueToken, hashPassword, sha256 } from '../common/security/crypto.js';
import { checkPasswordPolicy } from '../common/password/password-policy.js';
import { SessionService } from './session.service.js';
import { AccountPolicyService } from './account-policy.service.js';

export const FORGOT_PASSWORD_MESSAGE =
  'If an account exists for that email, a password reset link has been sent.';

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly mail: MailService,
    private readonly sessions: SessionService,
    @Optional() private readonly accountPolicy?: AccountPolicyService,
  ) {}

  /** Always resolves with the same message so callers cannot enumerate accounts. */
  async request(email: string): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) return { message: FORGOT_PASSWORD_MESSAGE };

    const ttlMinutes = this.config.get('PASSWORD_RESET_TTL_MINUTES');
    const raw = generateOpaqueToken();
    const now = new Date();
    await this.prisma.$transaction([
      // Only the newest link is valid.
      this.prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: sha256(raw),
          expiresAt: new Date(now.getTime() + ttlMinutes * 60_000),
        },
      }),
    ]);

    const resetUrl = `${this.config.frontendUrl}/reset-password?token=${encodeURIComponent(raw)}`;
    try {
      await this.mail.sendPasswordReset({ to: user.email, name: user.name, resetUrl, expiresInMinutes: ttlMinutes });
    } catch (err) {
      this.logger.error(`Failed to send reset email: ${(err as Error).message}`);
    }
    return { message: FORGOT_PASSWORD_MESSAGE };
  }

  /** Consumes the single-use token, sets the new password and revokes every session. */
  async reset(rawToken: string, newPassword: string): Promise<{ message: string }> {
    const token = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(rawToken) } });
    if (!token || token.usedAt) {
      throw new BadRequestException({ message: 'Reset link is invalid or has already been used', code: 'RESET_TOKEN_INVALID' });
    }
    if (token.expiresAt <= new Date()) {
      throw new BadRequestException({ message: 'Reset link has expired', code: 'RESET_TOKEN_EXPIRED' });
    }
    const user = await this.prisma.user.findUnique({ where: { id: token.userId } });
    if (!user) throw new BadRequestException({ message: 'Reset link is invalid', code: 'RESET_TOKEN_INVALID' });

    // Platform policy plus the strictest policy of the person's organizations.
    const errors = this.accountPolicy
      ? await this.accountPolicy.passwordErrors(newPassword, { id: user.id, email: user.email })
      : checkPasswordPolicy(newPassword, { email: user.email }).errors;
    if (errors.length) {
      throw new BadRequestException({ message: errors, code: 'WEAK_PASSWORD' });
    }

    const now = new Date();
    const claimed = await this.prisma.passwordResetToken.updateMany({
      where: { id: token.id, usedAt: null },
      data: { usedAt: now },
    });
    if (claimed.count !== 1) {
      throw new BadRequestException({ message: 'Reset link has already been used', code: 'RESET_TOKEN_INVALID' });
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(newPassword),
        passwordChangedAt: now,
        // Receiving the email proves ownership of the address.
        emailVerifiedAt: user.emailVerifiedAt ?? now,
      },
    });
    await this.sessions.revokeAll(user.id, 'PASSWORD_RESET');
    return { message: 'Your password has been reset. Please sign in again.' };
  }
}
