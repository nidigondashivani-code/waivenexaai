import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import { ilike, pageArgs, sortArgs } from '../../../common/http/pagination.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { USER_SUMMARY_SELECT, type UserSummary } from '../../shared/entities/user-summary.js';
import { FILE_SORT, type ListFilesQueryDto } from '../dto/storage.dto.js';

/** Data access for stored files. Scoped by organization; soft-deleted rows are invisible. */
@Injectable()
export class StorageRepository {
  constructor(private readonly prisma: PrismaService) {}

  findPage(organizationId: string, q: ListFilesQueryDto) {
    const where: Prisma.StoredFileWhereInput = {
      organizationId,
      deletedAt: null,
      ...(q.category ? { category: q.category } : {}),
      ...(q.workspaceId ? { workspaceId: q.workspaceId } : {}),
      ...(q.search ? { name: ilike(q.search) } : {}),
    };
    const orderBy = q.sort ? sortArgs(q, FILE_SORT, 'createdAt') : { createdAt: 'desc' as const };
    return Promise.all([
      this.prisma.storedFile.findMany({ where, orderBy, ...pageArgs(q) }),
      this.prisma.storedFile.count({ where }),
    ]);
  }

  findById(organizationId: string, id: string) {
    return this.prisma.storedFile.findFirst({ where: { id, organizationId, deletedAt: null } });
  }

  create(data: Prisma.StoredFileUncheckedCreateInput) {
    return this.prisma.storedFile.create({ data });
  }

  softDelete(id: string) {
    return this.prisma.storedFile.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  async usedBytes(organizationId: string): Promise<number> {
    const agg = await this.prisma.storedFile.aggregate({ where: { organizationId, deletedAt: null }, _sum: { size: true } });
    return agg._sum.size ?? 0;
  }

  byCategory(organizationId: string) {
    return this.prisma.storedFile.groupBy({
      by: ['category'],
      where: { organizationId, deletedAt: null },
      _sum: { size: true },
      _count: { _all: true },
    });
  }

  async planKey(organizationId: string): Promise<string | null> {
    const sub = await this.prisma.subscription.findUnique({ where: { organizationId }, select: { planKey: true } });
    return sub?.planKey ?? null;
  }

  workspaceExists(organizationId: string, workspaceId: string) {
    return this.prisma.workspace.count({ where: { id: workspaceId, organizationId } }).then((n) => n > 0);
  }

  /** Uploaders by id (StoredFile has no user relation). */
  async users(ids: (string | null)[]): Promise<Map<string, UserSummary>> {
    const unique = [...new Set(ids.filter((id): id is string => !!id))];
    if (!unique.length) return new Map();
    const rows = await this.prisma.user.findMany({ where: { id: { in: unique } }, select: USER_SUMMARY_SELECT });
    return new Map(rows.map((u) => [u.id, { id: u.id, name: u.name, email: u.email, avatarUrl: u.avatarUrl ?? null }]));
  }
}
