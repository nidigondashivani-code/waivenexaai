import { BadRequestException, HttpException, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { EmailVerificationToken, User } from '#prisma/generated/prisma/client.js';
import { PrismaService } from '#prisma/prisma.service.js';

/** Email verification OTPs (only their hashes are stored). */
@Injectable()
export class EmailVerificationRepository implements OnModuleInit, OnModuleDestroy {
  constructor(private readonly prisma: PrismaService) {}

  private timer?: NodeJS.Timeout;
  onModuleInit() {
    // Only registrations explicitly marked by this flow can expire. Leave legacy and invited users intact.
    this.timer = setInterval(() => {
      void this.prisma.user.deleteMany({ where: {
        pendingUntil: { lt: new Date() }, emailVerifiedAt: null,
        memberships: { none: {} },
      }}).catch(() => Logger.warn('Pending signup cleanup failed', 'EmailVerification'));
    }, 15 * 60_000);
    this.timer.unref();
  }
  onModuleDestroy() { clearInterval(this.timer); }

  latestForUser(userId: string): Promise<EmailVerificationToken | null> {
    return this.prisma.emailVerificationToken.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } });
  }

  latestUnconsumed(userId: string): Promise<EmailVerificationToken | null> {
    return this.prisma.emailVerificationToken.findFirst({
      where: { userId, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Replaces any outstanding code with a new one, in one transaction. */
  async replace(userId: string, email: string, id: string, codeHash: string, expiresAt: Date, cooldownSeconds: number) {
    await this.prisma.$transaction(async tx => {
      // Serialize concurrent resends and verification on the same user row.
      const lock = await tx.user.updateMany({ where: { id: userId, email, emailVerifiedAt: null }, data: { email } });
      if (lock.count !== 1) throw new BadRequestException('Registration is no longer pending.');
      const latest = await tx.emailVerificationToken.findFirst({where: {userId}, orderBy: {createdAt:'desc'}});
      if (latest && cooldownSeconds > 0 && Date.now() - latest.createdAt.getTime() < cooldownSeconds * 1000)
        throw new HttpException({code:'OTP_RESEND_COOLDOWN', message:'Wait before requesting another code.'},429);
      await tx.emailVerificationToken.deleteMany({where:{userId, consumedAt:null}});
      await tx.emailVerificationToken.create({data:{id, userId, codeHash, expiresAt}});
    });
  }

  revoke(id: string) {
    return this.prisma.emailVerificationToken.deleteMany({where:{id, consumedAt:null}});
  }

  /** Counts one attempt unless the limit is reached; returns how many rows were updated (0 or 1). */
  async countAttempt(tokenId: string, maxAttempts: number): Promise<number> {
    const counted = await this.prisma.emailVerificationToken.updateMany({
      where: { id: tokenId, consumedAt: null, attempts: { lt: maxAttempts } },
      data: { attempts: { increment: 1 } },
    });
    return counted.count;
  }

  /** Consumes the token and marks the user's email verified, in one transaction. */
  async consumeAndVerify(tokenId: string, user: User): Promise<User> {
    return this.prisma.$transaction(async tx => {
      const now = new Date();
      const invalid = () => new BadRequestException({code: 'OTP_INVALID', message: 'Code expired or already used.'});
      const updated = await tx.user.updateMany({
        where: {id: user.id, email: user.email, emailVerifiedAt: null},
        data: {emailVerifiedAt: now, pendingUntil: null, pendingOrganization: null},
      });
      if (!updated.count || (user.pendingUntil && user.pendingUntil <= now)) throw invalid();
      const claim = await tx.emailVerificationToken.updateMany({
        where: {id: tokenId, userId: user.id, consumedAt: null, expiresAt: {gt: new Date()}},
        data: {consumedAt: now},
      });
      if (!claim.count) throw invalid();
      // The organization itself is created by the existing onboarding wizard once the person is signed in.
      return tx.user.findUniqueOrThrow({where: {id:user.id}});
    });
  }
}
