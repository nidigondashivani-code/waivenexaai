import { PrismaService } from '#app/prisma/prisma.service.js';

/** Data access for an organization's credit wallet. */
export class CreditsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Creates the wallet on first use; an existing wallet is left as it is. */
  ensureWallet(organizationId: string, allocatedCredits: number) {
    return this.prisma.creditWallet.upsert({
      where: { organizationId },
      create: { organizationId, allocatedCredits },
      update: {},
    });
  }
}
