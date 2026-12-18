import { Injectable } from '@nestjs/common';
import type { OAuthProvider } from '#prisma/generated/prisma/enums.js';
import { PrismaService } from '#prisma/prisma.service.js';

/** Links between users and their OAuth provider accounts. */
@Injectable()
export class OAuthAccountRepository {
  constructor(private readonly prisma: PrismaService) {}

  findLinkedWithUser(provider: OAuthProvider, providerAccountId: string) {
    return this.prisma.oAuthAccount.findUnique({
      where: { provider_providerAccountId: { provider, providerAccountId } },
      include: { user: true },
    });
  }

  /**
   * New account from a provider sign-in, with its link, in one transaction. An address the provider did
   * not verify stays pending (and expires) until the person proves it with an email code.
   */
  createLinked(data: { provider: OAuthProvider; providerAccountId: string; email: string; name: string; avatarUrl: string | null; verified: boolean }) {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: data.email,
          name: data.name,
          avatarUrl: data.avatarUrl,
          emailVerifiedAt: data.verified ? new Date() : null,
          pendingUntil: data.verified ? null : new Date(Date.now() + 60 * 60_000),
        },
      });
      await tx.oAuthAccount.create({
        data: { userId: user.id, provider: data.provider, providerAccountId: data.providerAccountId, email: data.email },
      });
      return user;
    });
  }

  link(data: { userId: string; provider: OAuthProvider; providerAccountId: string; email: string | null }) {
    return this.prisma.oAuthAccount.create({ data });
  }
}
