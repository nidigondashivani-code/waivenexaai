import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { DbClient } from '../../prisma/unit-of-work.js';

export interface AuditEntry {
  organizationId: string;
  actorId: string | null;
  resourceId: string;
  action: string;
}

@Injectable()
export class KnowledgeAuditRepository {
  constructor(private readonly prisma: PrismaService) {}

  record(entry: AuditEntry, db: DbClient = this.prisma) {
    return db.knowledgeAuditEvent.create({ data: entry });
  }

  /** The latest 100 events for one resource. */
  findForResource(organizationId: string, resourceId: string) {
    return this.prisma.knowledgeAuditEvent.findMany({ where: { organizationId, resourceId }, orderBy: { createdAt: 'desc' }, take: 100 });
  }
}
