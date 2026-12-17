import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

/** Membership lookups used by the request guards. */
@Injectable()
export class MembershipRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByUserAndOrganization(userId: string, organizationId: string) {
    return this.prisma.membership.findUnique({ where: { userId_organizationId: { userId, organizationId } } });
  }
}
