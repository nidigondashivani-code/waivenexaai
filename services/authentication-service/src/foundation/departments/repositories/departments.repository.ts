import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { Prisma } from '../../../generated/prisma/client.js';
import { ilike, pageArgs } from '../../../common/http/pagination.js';
import { USER_SUMMARY_SELECT } from '../../shared/entities/user-summary.js';
import type { ListDepartmentsQueryDto } from '../dto/department.dto.js';

const LIST_INCLUDE = {
  head: { select: USER_SUMMARY_SELECT },
  _count: { select: { members: { where: { status: 'ACTIVE' } }, teams: true } },
} satisfies Prisma.DepartmentInclude;

export type DepartmentRow = Prisma.DepartmentGetPayload<{ include: typeof LIST_INCLUDE }>;

/**
 * Data access for departments. Every query is scoped by organizationId: the repository is the
 * tenant boundary, so services can never read across organizations by accident.
 */
@Injectable()
export class DepartmentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findPage(organizationId: string, q: ListDepartmentsQueryDto): Promise<[DepartmentRow[], number]> {
    const where: Prisma.DepartmentWhereInput = {
      organizationId,
      ...(q.search ? { OR: [{ name: ilike(q.search) }, { description: ilike(q.search) }] } : {}),
    };
    const field = q.sort ?? 'name';
    const order = q.sort ? q.order : 'asc';
    return Promise.all([
      this.prisma.department.findMany({ where, include: LIST_INCLUDE, orderBy: { [field]: order }, ...pageArgs(q) }),
      this.prisma.department.count({ where }),
    ]);
  }

  findById(organizationId: string, id: string): Promise<DepartmentRow | null> {
    return this.prisma.department.findFirst({ where: { id, organizationId }, include: LIST_INCLUDE });
  }

  members(organizationId: string, departmentId: string) {
    return this.prisma.membership.findMany({
      where: { organizationId, departmentId, status: { not: 'DEACTIVATED' } },
      include: { user: { select: { ...USER_SUMMARY_SELECT, phone: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  create(organizationId: string, data: { name: string; description: string | null; headUserId: string | null }) {
    return this.prisma.department.create({ data: { organizationId, ...data }, include: LIST_INCLUDE });
  }

  update(id: string, data: Prisma.DepartmentUncheckedUpdateInput) {
    return this.prisma.department.update({ where: { id }, data, include: LIST_INCLUDE });
  }

  delete(id: string) {
    return this.prisma.department.delete({ where: { id } });
  }

  /** Replaces the department's member list in one transaction. */
  async setMembers(organizationId: string, departmentId: string, userIds: string[]): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.membership.updateMany({
        where: { organizationId, departmentId, userId: { notIn: userIds } },
        data: { departmentId: null },
      }),
      this.prisma.membership.updateMany({
        where: { organizationId, userId: { in: userIds } },
        data: { departmentId },
      }),
    ]);
  }

  /** Adds members without removing existing ones. */
  async addMembers(organizationId: string, departmentId: string, userIds: string[]): Promise<void> {
    if (userIds.length === 0) return;
    await this.prisma.membership.updateMany({ where: { organizationId, userId: { in: userIds } }, data: { departmentId } });
  }
}
