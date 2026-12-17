import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { DbClient } from '../../prisma/unit-of-work.js';
import type { KnowledgeSettingsValues } from '../interfaces/knowledge.interfaces.js';

@Injectable()
export class KnowledgeSettingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The organization's saved settings, or null when it uses the defaults. */
  find(organizationId: string) {
    return this.prisma.knowledgeSettings.findUnique({ where: { organizationId } });
  }

  upsert(organizationId: string, data: KnowledgeSettingsValues, db: DbClient = this.prisma) {
    return db.knowledgeSettings.upsert({ where: { organizationId }, update: data, create: { ...data, organizationId } });
  }
}
