import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

/** Organization directory lookups the knowledge module needs: memberships, teams and departments. */
@Injectable()
export class KnowledgeDirectoryRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The user's membership (for its department) and the ids of their teams in the organization. */
  membershipAndTeams(organizationId: string, userId: string) {
    return Promise.all([
      this.prisma.membership.findUnique({ where: { userId_organizationId: { userId, organizationId } } }),
      this.prisma.teamMember.findMany({ where: { userId, team: { organizationId } }, select: { teamId: true } }),
    ]);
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
