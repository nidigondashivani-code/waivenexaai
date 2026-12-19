import { PrismaService } from '#app/prisma/prisma.service.js';

/** Membership lookups used by the authorization middleware. */
export class MembershipRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByUserAndOrganization(userId: string, organizationId: string) {
    return this.prisma.membership.findUnique({ where: { userId_organizationId: { userId, organizationId } } });
  }
}
