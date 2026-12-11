import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { ilike, pageArgs, paginated, sortArgs } from '../../common/http/pagination.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { UserSummary } from '../shared/user-summary.js';
import { loadActors } from '../activity/actors.js';
import { EXPORT_LIMIT, dateRange } from '../activity/log-filters.js';
import { AUDIT_SORT, type AuditFilterDto } from './dto/audit.dto.js';

type AuditRow = Prisma.AuditLogGetPayload<object>;

export function toAuditView(row: AuditRow, actors: Map<string, UserSummary>) {
  return {
    id: row.id,
    module: row.module,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    changedFields: row.changedFields,
    actor: {
      type: row.actorUserId ? ('user' as const) : row.actorApiKeyId ? ('api_key' as const) : ('system' as const),
      user: row.actorUserId ? (actors.get(row.actorUserId) ?? null) : null,
      apiKeyId: row.actorApiKeyId ?? null,
      label: row.actorLabel ?? null,
    },
    ip: row.ip ?? null,
    browser: row.browser ?? null,
    requestId: row.requestId ?? null,
    createdAt: row.createdAt,
  };
}
export type AuditView = ReturnType<typeof toAuditView>;

/** Read side of the audit trail (the writer is AuditService, provided by FoundationCoreModule). */
@Injectable()
export class AuditQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string, q: AuditFilterDto) {
    const where = this.where(organizationId, q);
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({ where, orderBy: [sortArgs(q, AUDIT_SORT, 'createdAt'), { id: 'desc' }], ...pageArgs(q) }),
      this.prisma.auditLog.count({ where }),
    ]);
    const actors = await loadActors(this.prisma, rows.map((r) => r.actorUserId));
    return paginated(rows.map((r) => toAuditView(r, actors)), total, q);
  }

  /** Full record: old and new values (changed fields only; secrets were redacted at write time). */
  async get(organizationId: string, id: string) {
    const row = await this.prisma.auditLog.findFirst({ where: { id, organizationId } });
    if (!row) throw new NotFoundException({ message: 'Audit record not found', code: 'AUDIT_NOT_FOUND' });
    const actors = await loadActors(this.prisma, [row.actorUserId]);
    return {
      ...toAuditView(row, actors),
      userAgent: row.userAgent ?? null,
      oldValue: (row.oldValue ?? null) as Record<string, unknown> | null,
      newValue: (row.newValue ?? null) as Record<string, unknown> | null,
    };
  }

  async exportRows(organizationId: string, q: AuditFilterDto) {
    const rows = await this.prisma.auditLog.findMany({
      where: this.where(organizationId, q),
      orderBy: [sortArgs(q, AUDIT_SORT, 'createdAt'), { id: 'desc' }],
      take: EXPORT_LIMIT,
    });
    const actors = await loadActors(this.prisma, rows.map((r) => r.actorUserId));
    return rows.map((r) => ({ ...toAuditView(r, actors), oldValue: r.oldValue ?? null, newValue: r.newValue ?? null }));
  }

  /** Modules and entity types that actually occur in this organization's trail (filter options). */
  async facets(organizationId: string) {
    const groups = await this.prisma.auditLog.groupBy({ by: ['module', 'entityType'], where: { organizationId }, _count: { _all: true } });
    const modules = [...new Set(groups.map((g) => g.module))].sort();
    const entityTypes = [...new Set(groups.map((g) => g.entityType))].sort();
    return {
      modules,
      entityTypes,
      actions: ['CREATE', 'UPDATE', 'DELETE'] as const,
    };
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
