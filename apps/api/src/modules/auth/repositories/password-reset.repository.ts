import { Injectable } from '@nestjs/common';
import type { PasswordResetToken } from '#database/generated/prisma/client.js';
import { PrismaService } from '#database/prisma.service.js';

/** Single-use password reset links (only their hashes are stored). */
@Injectable()
export class PasswordResetRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Invalidates the user's outstanding links and stores a new one, in one transaction. */
  async replace(userId: string, tokenHash: string, expiresAt: Date, now: Date): Promise<void> {
    await this.prisma.$transaction([
      // Only the newest link is valid.
      this.prisma.passwordResetToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.passwordResetToken.create({ data: { userId, tokenHash, expiresAt } }),
    ]);
  }

  findByHash(tokenHash: string): Promise<PasswordResetToken | null> {
    return this.prisma.passwordResetToken.findUnique({ where: { tokenHash } });
  }

  /** Atomically marks the token used; returns how many rows were claimed (0 or 1). */
  async claim(id: string, usedAt: Date): Promise<number> {
    const claimed = await this.prisma.passwordResetToken.updateMany({ where: { id, usedAt: null }, data: { usedAt } });
    return claimed.count;
  }
}
