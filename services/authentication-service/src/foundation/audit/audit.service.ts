import { Injectable, Logger } from '@nestjs/common';
import { RequestContext } from '../../common/context/request-context.js';
import { parseUserAgent } from '../../common/http/user-agent.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { diff } from './audit-diff.js';

export type AuditActionName = 'CREATE' | 'UPDATE' | 'DELETE';

export interface AuditInput {
  /** Foundation module, e.g. "users" */
  module: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  /** Defaults to the organization resolved for the current request */
  organizationId?: string | null;
}

/**
 * Records every data change made through Foundation services: who (user / API key), what
 * (entity + changed fields with old and new values), when, and from where (IP, browser, request id).
 *
 * Services call `created` / `updated` / `deleted` right after the write. Secrets are redacted.
 * A failed audit write is logged loudly but never rolls back the user's change.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');

  constructor(private readonly prisma: PrismaService) {}

  created<T extends { id: string }>(module: string, entityType: string, after: T, organizationId?: string | null) {
    return this.record('CREATE', { module, entityType, entityId: after.id, after, organizationId });
  }

  updated<B extends object, A extends { id: string }>(module: string, entityType: string, before: B, after: A, organizationId?: string | null) {
    return this.record('UPDATE', { module, entityType, entityId: after.id, before, after, organizationId });
  }

  deleted<T extends { id: string }>(module: string, entityType: string, before: T, organizationId?: string | null) {
    return this.record('DELETE', { module, entityType, entityId: before.id, before, organizationId });
  }

  async record(action: AuditActionName, input: AuditInput): Promise<void> {
    const d = diff(action === 'CREATE' ? null : input.before, action === 'DELETE' ? null : input.after);
    if (!d) return; // UPDATE without changes
    const ctx = RequestContext.get();
    try {
      await this.prisma.auditLog.create({
        data: {
          organizationId: input.organizationId !== undefined ? input.organizationId : (ctx?.organizationId ?? null),
          actorUserId: ctx?.userId ?? null,
          actorApiKeyId: ctx?.apiKeyId ?? null,
          actorLabel: ctx?.userEmail ?? (ctx?.apiKeyId ? 'API key' : 'System'),
          module: input.module,
          action,
          entityType: input.entityType,
          entityId: input.entityId,
          oldValue: (d.oldValue ?? undefined) as never,
          newValue: (d.newValue ?? undefined) as never,
          changedFields: d.changedFields,
          ip: ctx?.ip ?? null,
          userAgent: ctx?.userAgent ?? null,
          browser: parseUserAgent(ctx?.userAgent).label,
          requestId: ctx?.requestId ?? null,
        },
      });
    } catch (err) {
      this.logger.error(`Failed to write audit log for ${input.entityType}:${input.entityId}: ${(err as Error).message}`);
    }
  }
}
