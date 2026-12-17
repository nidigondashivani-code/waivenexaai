import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { Prisma } from '../../../generated/prisma/client.js';
import type { Role as SystemRole } from '../../../common/rbac/rbac.js';
import { ilike, pageArgs } from '../../../common/http/pagination.js';
import { USER_SUMMARY_SELECT } from '../../shared/entities/user-summary.js';
import type { RoleMembersQueryDto } from '../dto/role.dto.js';

const ROLE_INCLUDE = {
  _count: { select: { assignments: true } },
} satisfies Prisma.RoleInclude;

export type RoleRow = Prisma.RoleGetPayload<{ include: typeof ROLE_INCLUDE }>;

const userSearch = (search?: string): Prisma.UserWhereInput | undefined =>
  search ? { OR: [{ name: ilike(search) }, { email: ilike(search) }] } : undefined;

/** Data access for custom roles and their assignments, scoped by organizationId. */
@Injectable()
export class RolesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(organizationId: string): Promise<RoleRow[]> {
    return this.prisma.role.findMany({ where: { organizationId }, include: ROLE_INCLUDE, orderBy: { name: 'asc' } });
  }

  findById(organizationId: string, id: string): Promise<RoleRow | null> {
    return this.prisma.role.findFirst({ where: { id, organizationId }, include: ROLE_INCLUDE });
  }

  keys(organizationId: string): Promise<string[]> {
    return this.prisma.role.findMany({ where: { organizationId }, select: { key: true } }).then((rows) => rows.map((r) => r.key));
  }

  create(organizationId: string, data: { key: string; name: string; description: string | null; color?: string; permissions: string[]; createdById: string | null }) {
    return this.prisma.role.create({ data: { organizationId, ...data }, include: ROLE_INCLUDE });
  }

  update(id: string, data: Prisma.RoleUncheckedUpdateInput) {
    return this.prisma.role.update({ where: { id }, data, include: ROLE_INCLUDE });
  }

  delete(id: string) {
    return this.prisma.role.delete({ where: { id } });
  }

  /** Active + invited members per base role. */
  async systemRoleCounts(organizationId: string): Promise<Map<string, number>> {
    const rows = await this.prisma.membership.groupBy({
      by: ['role'],
      where: { organizationId, status: { not: 'DEACTIVATED' } },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.role as string, (r._count as { _all: number })._all]));
  }

  async customRoleMembers(organizationId: string, roleId: string, q: RoleMembersQueryDto) {
    const where: Prisma.UserRoleWhereInput = { organizationId, roleId, ...(q.search ? { user: userSearch(q.search) } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.userRole.findMany({ where, include: { user: { select: USER_SUMMARY_SELECT } }, orderBy: { createdAt: 'asc' }, ...pageArgs(q) }),
      this.prisma.userRole.count({ where }),
    ]);
    const memberships = await this.membershipsOf(organizationId, rows.map((r) => r.userId));
    return { rows: rows.map((r) => ({ user: r.user, assignedAt: r.createdAt, membership: memberships.get(r.userId) ?? null })), total };
  }

  async systemRoleMembers(organizationId: string, role: SystemRole, q: RoleMembersQueryDto) {
    const where: Prisma.MembershipWhereInput = {
      organizationId,
      role,
      status: { not: 'DEACTIVATED' },
      ...(q.search ? { user: userSearch(q.search) } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.membership.findMany({ where, include: { user: { select: USER_SUMMARY_SELECT } }, orderBy: { createdAt: 'asc' }, ...pageArgs(q) }),
      this.prisma.membership.count({ where }),
    ]);
    return {
      rows: rows.map((m) => ({ user: m.user, assignedAt: m.joinedAt ?? m.createdAt, membership: { id: m.id, role: m.role, status: m.status, jobTitle: m.jobTitle } })),
      total,
    };
  }

  async membershipsOf(organizationId: string, userIds: string[]) {
    const rows = await this.prisma.membership.findMany({
      where: { organizationId, userId: { in: userIds } },
      select: { id: true, userId: true, role: true, status: true, jobTitle: true },
    });
    return new Map(rows.map((m) => [m.userId, m]));
  }

  assignedUserIds(roleId: string, userIds: string[]): Promise<string[]> {
    return this.prisma.userRole.findMany({ where: { roleId, userId: { in: userIds } }, select: { userId: true } }).then((r) => r.map((x) => x.userId));
  }

  assign(organizationId: string, roleId: string, userIds: string[], assignedById: string | null) {
    return this.prisma.userRole.createMany({ data: userIds.map((userId) => ({ organizationId, roleId, userId, assignedById })) });
  }

  userEmails(userIds: string[]) {
    return this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true } });
  }

  findAssignment(organizationId: string, roleId: string, userId: string) {
    return this.prisma.userRole.findFirst({ where: { organizationId, roleId, userId }, include: { user: { select: USER_SUMMARY_SELECT } } });
  }

  deleteAssignment(id: string) {
    return this.prisma.userRole.delete({ where: { id } });
  }
}
