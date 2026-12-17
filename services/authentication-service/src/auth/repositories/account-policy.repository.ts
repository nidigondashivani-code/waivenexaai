import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

/** Organization security settings that apply to a person through their active memberships. */
@Injectable()
export class AccountPolicyRepository {
  constructor(private readonly prisma: PrismaService) {}

  async activeOrganizationIds(userId: string): Promise<string[]> {
    const memberships = await this.prisma.membership.findMany({
      where: { userId, status: 'ACTIVE' },
      select: { organizationId: true },
    });
    return memberships.map((m) => m.organizationId);
  }

  securitySettings(organizationIds: string[]) {
    return this.prisma.securitySettings.findMany({ where: { organizationId: { in: organizationIds } } });
  }

  organizationNames(ids: string[]) {
    return this.prisma.organization.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  }
}
