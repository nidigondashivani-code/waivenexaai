import { PrismaService } from '#app/prisma/prisma.service.js';

/** Organization directory lookups the knowledge module needs: memberships, teams and departments. */
export class KnowledgeDirectoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Ids of the user's teams in the organization. */
  async teamIds(organizationId: string, userId: string): Promise<string[]> {
    const rows = await this.prisma.teamMember.findMany({ where: { userId, team: { organizationId } }, select: { teamId: true } });
    return rows.map((r) => r.teamId);
  }

  async departmentExists(organizationId: string, departmentId: string): Promise<boolean> {
    return !!await this.prisma.department.count({ where: { id: departmentId, organizationId } });
  }

  async teamExists(organizationId: string, teamId: string): Promise<boolean> {
    return !!await this.prisma.team.count({ where: { id: teamId, organizationId } });
  }

  async isActiveMember(organizationId: string, userId: string): Promise<boolean> {
    return !!await this.prisma.membership.count({ where: { userId, organizationId, status: 'ACTIVE' } });
  }
}
