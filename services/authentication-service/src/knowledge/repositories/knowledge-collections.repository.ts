import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { DbClient } from '../../prisma/unit-of-work.js';
import type { Scope } from '../interfaces/knowledge.interfaces.js';
import { baseFilter, collectionFilter } from './knowledge-access.filters.js';

@Injectable()
export class KnowledgeCollectionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Visible collections in visible, unarchived bases, ordered by id, after the cursor. */
  findPage(scope: Scope, after: Prisma.StringFilter | undefined, take: number) {
    return this.prisma.knowledgeCollection.findMany({
      where: { base: baseFilter(scope), ...collectionFilter(scope), id: after }, orderBy: { id: 'asc' }, take,
    });
  }

  findVisible(scope: Scope, collectionId: string, baseId?: string) {
    return this.prisma.knowledgeCollection.findFirst({
      where: { ...collectionFilter(scope), id: collectionId, baseId, base: baseFilter(scope) },
    });
  }

  /** Which of the given ids are collections the caller can see. */
  findVisibleIds(scope: Scope, ids: string[]) {
    return this.prisma.knowledgeCollection.findMany({
      where: { ...collectionFilter(scope), base: baseFilter(scope), id: { in: ids } }, select: { id: true },
    });
  }

  create(data: Prisma.KnowledgeCollectionUncheckedCreateInput, db: DbClient = this.prisma) {
    return db.knowledgeCollection.create({ data });
  }

  update(collectionId: string, data: Prisma.KnowledgeCollectionUncheckedUpdateInput, db: DbClient = this.prisma) {
    return db.knowledgeCollection.update({ where: { id: collectionId }, data });
  }

  delete(collectionId: string, db: DbClient = this.prisma) {
    return db.knowledgeCollection.delete({ where: { id: collectionId } });
  }
}
