import { Injectable } from '@nestjs/common';
import type { Prisma } from '#prisma/generated/prisma/client.js';
import { ilike, pageArgs, sortArgs } from '#common/controllers/http/pagination.js';
import { PrismaService } from '#prisma/prisma.service.js';
import { EXPORT_LIMIT, dateRange } from '#modules/foundation/activity/services/utils/log-filters.js';
import { AUDIT_SORT, type AuditFilterDto } from '../dto/audit.dto.js';

export type AuditRow = Prisma.AuditLogGetPayload<object>;
export type AuditLogCreateData = Prisma.AuditLogUncheckedCreateInput;

/** Data access for the audit trail: the writer (AuditService) and the read side (AuditQueryService). */
@Injectable()
export class AuditRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: AuditLogCreateData): Promise<void> {
    await this.prisma.auditLog.create({ data });
  }

  findPage(organizationId: string, q: AuditFilterDto): Promise<[AuditRow[], number]> {
    const where = this.where(organizationId, q);
    return Promise.all([
      this.prisma.auditLog.findMany({ where, orderBy: [sortArgs(q, AUDIT_SORT, 'createdAt'), { id: 'desc' }], ...pageArgs(q) }),
      this.prisma.auditLog.count({ where }),
    ]);
  }

  findById(organizationId: string, id: string): Promise<AuditRow | null> {
    return this.prisma.auditLog.findFirst({ where: { id, organizationId } });
  }

  /** Rows for CSV export (same filters as the list, capped). */
  findForExport(organizationId: string, q: AuditFilterDto): Promise<AuditRow[]> {
    return this.prisma.auditLog.findMany({
      where: this.where(organizationId, q),
      orderBy: [sortArgs(q, AUDIT_SORT, 'createdAt'), { id: 'desc' }],
      take: EXPORT_LIMIT,
    });
  }

  /** Distinct (module, entityType) pairs present in the organization's trail. */
  moduleEntityPairs(organizationId: string) {
    return this.prisma.auditLog.groupBy({ by: ['module', 'entityType'], where: { organizationId }, _count: { _all: true } });
  }

  private where(organizationId: string, q: AuditFilterDto): Prisma.AuditLogWhereInput {
    const range = dateRange(q.from, q.to);
    return {
      organizationId,
      ...(q.module ? { module: q.module } : {}),
      ...(q.entityType ? { entityType: q.entityType } : {}),
      ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.action ? { action: q.action } : {}),
      ...(q.actorUserId ? { actorUserId: q.actorUserId } : {}),
      ...(range ? { createdAt: range } : {}),
      ...(q.search
        ? {
            OR: [
              { entityType: ilike(q.search) },
              { entityId: { contains: q.search } },
              { module: ilike(q.search) },
              { actorLabel: ilike(q.search) },
              { changedFields: { has: q.search } },
              { requestId: { contains: q.search } },
            ],
          }
        : {}),
    };
  }
}
