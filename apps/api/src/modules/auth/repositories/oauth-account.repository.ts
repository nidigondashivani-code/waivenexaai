import { Injectable } from '@nestjs/common';
import type { OAuthProvider } from '#database/generated/prisma/enums.js';
import { PrismaService } from '#database/prisma.service.js';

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

  link(data: { userId: string; provider: OAuthProvider; providerAccountId: string; email: string | null }) {
    return this.prisma.oAuthAccount.create({ data });
  }
}
