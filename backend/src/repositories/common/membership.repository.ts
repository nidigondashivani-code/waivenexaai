import { PrismaService } from '#app/prisma/prisma.service.js';

/** Membership lookups used by the authorization middleware. */
export class MembershipRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByUserAndOrganization(userId: string, organizationId: string) {
    return this.prisma.membership.findUnique({ where: { userId_organizationId: { userId, organizationId } } });
  }

  /** "ACTIVE" | "SUSPENDED" (null when the organization does not exist). */
  async organizationStatus(organizationId: string): Promise<string | null> {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { status: true } });
    return org?.status ?? null;
  }

  /** Departments a person works for through their teams. */
  async teamDepartmentIds(userId: string, organizationId: string): Promise<string[]> {
    const rows = await this.prisma.teamMember.findMany({
      where: { userId, team: { organizationId, departmentId: { not: null } } },
      select: { team: { select: { departmentId: true } } },
    });
    return rows.map((r) => r.team.departmentId).filter((id): id is string => !!id);
  }
}
