import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { Prisma } from '../../../generated/prisma/client.js';
import { ilike, pageArgs } from '../../../common/http/pagination.js';
import { USER_SUMMARY_SELECT } from '../../shared/entities/user-summary.js';
import type { ListTeamsQueryDto } from '../dto/team.dto.js';

const LIST_INCLUDE = {
  manager: { select: USER_SUMMARY_SELECT },
  department: { select: { id: true, name: true } },
  _count: { select: { members: true } },
} satisfies Prisma.TeamInclude;

export type TeamRow = Prisma.TeamGetPayload<{ include: typeof LIST_INCLUDE }>;

/** Data access for teams. Every query is scoped by organizationId (the tenant boundary). */
@Injectable()
export class TeamsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findPage(organizationId: string, q: ListTeamsQueryDto): Promise<[TeamRow[], number]> {
    const where: Prisma.TeamWhereInput = {
      organizationId,
      ...(q.search ? { OR: [{ name: ilike(q.search) }, { description: ilike(q.search) }] } : {}),
      ...(q.departmentId ? { departmentId: q.departmentId === 'none' ? null : q.departmentId } : {}),
      ...(q.userId ? { members: { some: { userId: q.userId } } } : {}),
    };
    const field = q.sort ?? 'name';
    const order = q.sort ? q.order : 'asc';
    return Promise.all([
      this.prisma.team.findMany({ where, include: LIST_INCLUDE, orderBy: { [field]: order }, ...pageArgs(q) }),
      this.prisma.team.count({ where }),
    ]);
  }

  findById(organizationId: string, id: string): Promise<TeamRow | null> {
    return this.prisma.team.findFirst({ where: { id, organizationId }, include: LIST_INCLUDE });
  }

  /** Team members with their organization membership (role, status, job title). */
  async members(organizationId: string, teamId: string) {
    const rows = await this.prisma.teamMember.findMany({
      where: { teamId },
      include: { user: { select: USER_SUMMARY_SELECT } },
      orderBy: { createdAt: 'asc' },
    });
    const memberships = await this.prisma.membership.findMany({
      where: { organizationId, userId: { in: rows.map((r) => r.userId) } },
      select: { id: true, userId: true, role: true, status: true, jobTitle: true },
    });
    const byUser = new Map(memberships.map((m) => [m.userId, m]));
    return rows.map((r) => ({ ...r, membership: byUser.get(r.userId) ?? null }));
  }

  memberIds(teamId: string): Promise<string[]> {
    return this.prisma.teamMember.findMany({ where: { teamId }, select: { userId: true } }).then((rows) => rows.map((r) => r.userId));
  }

  departmentExists(organizationId: string, departmentId: string): Promise<boolean> {
    return this.prisma.department.count({ where: { id: departmentId, organizationId } }).then((n) => n > 0);
  }

  create(organizationId: string, data: { name: string; description: string | null; departmentId: string | null; managerUserId: string | null }) {
    return this.prisma.team.create({ data: { organizationId, ...data }, include: LIST_INCLUDE });
  }

  update(id: string, data: Prisma.TeamUncheckedUpdateInput) {
    return this.prisma.team.update({ where: { id }, data, include: LIST_INCLUDE });
  }

  delete(id: string) {
    return this.prisma.team.delete({ where: { id } });
  }

  /** Replaces the team's member list in one transaction. */
  async setMembers(teamId: string, userIds: string[], addedById: string | null): Promise<void> {
    const current = new Set(await this.memberIds(teamId));
    const toAdd = userIds.filter((id) => !current.has(id));
    await this.prisma.$transaction([
      this.prisma.teamMember.deleteMany({ where: { teamId, userId: { notIn: userIds } } }),
      ...(toAdd.length ? [this.prisma.teamMember.createMany({ data: toAdd.map((userId) => ({ teamId, userId, addedById })) })] : []),
    ]);
  }

  /** Adds members without removing existing ones. */
  async addMembers(teamId: string, userIds: string[], addedById: string | null): Promise<void> {
    const current = new Set(await this.memberIds(teamId));
    const toAdd = [...new Set(userIds)].filter((id) => !current.has(id));
    if (toAdd.length === 0) return;
    await this.prisma.teamMember.createMany({ data: toAdd.map((userId) => ({ teamId, userId, addedById })) });
  }

  removeMember(teamId: string, userId: string) {
    return this.prisma.teamMember.deleteMany({ where: { teamId, userId } });
  }
}
