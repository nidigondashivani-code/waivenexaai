import { Injectable } from '@nestjs/common';
import type { EmailVerificationToken, User } from '#database/generated/prisma/client.js';
import { PrismaService } from '#database/prisma.service.js';

/** Email verification OTPs (only their hashes are stored). */
@Injectable()
export class EmailVerificationRepository {
  constructor(private readonly prisma: PrismaService) {}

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
  async replace(userId: string, codeHash: string, expiresAt: Date): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.emailVerificationToken.deleteMany({ where: { userId, consumedAt: null } }),
      this.prisma.emailVerificationToken.create({ data: { userId, codeHash, expiresAt } }),
    ]);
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
  async consumeAndVerify(tokenId: string, userId: string, now: Date): Promise<User> {
    const [, verified] = await this.prisma.$transaction([
      this.prisma.emailVerificationToken.update({ where: { id: tokenId }, data: { consumedAt: now } }),
      this.prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: now } }),
    ]);
    return verified;
  }
}
