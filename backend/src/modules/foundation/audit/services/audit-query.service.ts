import { Injectable, NotFoundException } from '@nestjs/common';
import { paginated } from '#common/controllers/http/pagination.js';
import type { UserSummary } from '#shared/models/entities/user-summary.js';
import { MemberDirectoryService } from '#shared/services/member-directory.service.js';
import { AuditRepository, type AuditRow } from '../models/repositories/audit.repository.js';
import type { AuditFilterDto } from '../models/dto/audit.dto.js';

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
  constructor(
    private readonly repo: AuditRepository,
    private readonly members: MemberDirectoryService,
  ) {}

  async list(organizationId: string, q: AuditFilterDto) {
    const [rows, total] = await this.repo.findPage(organizationId, q);
    const actors = await this.members.loadActors(rows.map((r) => r.actorUserId));
    return paginated(rows.map((r) => toAuditView(r, actors)), total, q);
  }

  /** Full record: old and new values (changed fields only; secrets were redacted at write time). */
  async get(organizationId: string, id: string) {
    const row = await this.repo.findById(organizationId, id);
    if (!row) throw new NotFoundException({ message: 'Audit record not found', code: 'AUDIT_NOT_FOUND' });
    const actors = await this.members.loadActors([row.actorUserId]);
    return {
      ...toAuditView(row, actors),
      userAgent: row.userAgent ?? null,
      oldValue: (row.oldValue ?? null) as Record<string, unknown> | null,
      newValue: (row.newValue ?? null) as Record<string, unknown> | null,
    };
  }

  async exportRows(organizationId: string, q: AuditFilterDto) {
    const rows = await this.repo.findForExport(organizationId, q);
    const actors = await this.members.loadActors(rows.map((r) => r.actorUserId));
    return rows.map((r) => ({ ...toAuditView(r, actors), oldValue: r.oldValue ?? null, newValue: r.newValue ?? null }));
  }

  /** Modules and entity types that actually occur in this organization's trail (filter options). */
  async facets(organizationId: string) {
    const groups = await this.repo.moduleEntityPairs(organizationId);
    const modules = [...new Set(groups.map((g) => g.module))].sort();
    const entityTypes = [...new Set(groups.map((g) => g.entityType))].sort();
    return {
      modules,
      entityTypes,
      actions: ['CREATE', 'UPDATE', 'DELETE'] as const,
    };
  }
}
