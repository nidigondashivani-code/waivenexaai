import { PrismaService } from '#app/prisma/prisma.service.js';
import type { DbClient } from '#app/prisma/unit-of-work.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import type { MembershipRole } from '#app/prisma/generated/prisma/enums.js';

/** Data access for organizations and the caller's memberships in them. */
export class OrganizationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findBySlug(slug: string) {
    return this.prisma.organization.findUnique({ where: { slug } });
  }

  findById(id: string) {
    return this.prisma.organization.findUnique({ where: { id } });
  }

  create(data: Prisma.OrganizationUncheckedCreateInput, db: DbClient = this.prisma) {
    return db.organization.create({ data });
  }

  addMember(userId: string, organizationId: string, role: MembershipRole, db: DbClient = this.prisma) {
    return db.membership.create({ data: { userId, organizationId, role } });
  }

  activeMembershipsWithOrganization(userId: string) {
    return this.prisma.membership.findMany({
      where: { userId, status: 'ACTIVE' },
      include: { organization: true },
      orderBy: { createdAt: 'asc' },
    });
  }
}
