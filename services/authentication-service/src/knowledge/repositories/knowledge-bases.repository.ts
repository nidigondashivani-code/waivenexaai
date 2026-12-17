import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { DbClient } from '../../prisma/unit-of-work.js';
import type { Scope } from '../interfaces/knowledge.interfaces.js';
import { baseFilter } from './knowledge-access.filters.js';

@Injectable()
export class KnowledgeBasesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Visible bases (archived included) ordered by id, after the cursor. */
  findPage(scope: Scope, after: Prisma.StringFilter | undefined, take: number) {
    return this.prisma.knowledgeBase.findMany({ where: { ...baseFilter(scope, true), id: after }, orderBy: { id: 'asc' }, take });
  }

  findVisible(scope: Scope, baseId: string, archived = false) {
    return this.prisma.knowledgeBase.findFirst({ where: { ...baseFilter(scope, archived), id: baseId } });
  }

  countVisible(scope: Scope) {
    return this.prisma.knowledgeBase.count({ where: baseFilter(scope) });
  }

  create(data: Prisma.KnowledgeBaseUncheckedCreateInput, db: DbClient = this.prisma) {
    return db.knowledgeBase.create({ data });
  }

  update(baseId: string, data: Prisma.KnowledgeBaseUncheckedUpdateInput, db: DbClient = this.prisma) {
    return db.knowledgeBase.update({ where: { id: baseId }, data });
  }

  delete(baseId: string, db: DbClient = this.prisma) {
    return db.knowledgeBase.delete({ where: { id: baseId } });
  }
}
