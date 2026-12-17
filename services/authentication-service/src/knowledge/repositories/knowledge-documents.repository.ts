import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { DbClient } from '../../prisma/unit-of-work.js';
import type { Scope } from '../interfaces/knowledge.interfaces.js';
import { documentFilter } from './knowledge-access.filters.js';

/** Version fields shown in lists (never the text, lease or chunks). */
export const VERSION_SUMMARY = { id: true, revision: true, status: true, error: true, actorId: true, createdAt: true, bytes: true } as const;

export interface FaqContent { question: string; answer: string; category: string }

/** Documents with their revisions (versions), FAQ entries and chunks. */
@Injectable()
export class KnowledgeDocumentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Visible documents ordered by id, after the cursor, each with its FAQ and latest version summary. */
  findPage(scope: Scope, after: Prisma.StringFilter | undefined, take: number, kind?: string) {
    return this.prisma.knowledgeDocument.findMany({
      where: { ...documentFilter(scope), id: after, ...(kind === 'faq' ? { kind: 'faq' } : {}) },
      orderBy: { id: 'asc' }, take, include: { faq: true, versions: { orderBy: { revision: 'desc' }, take: 1, select: VERSION_SUMMARY } },
    });
  }

  findVisible(scope: Scope, documentId: string) {
    return this.prisma.knowledgeDocument.findFirst({ where: { ...documentFilter(scope), id: documentId }, include: { faq: true } });
  }

  /** Which of the given ids are documents the caller can see. */
  findVisibleIds(scope: Scope, ids: string[]) {
    return this.prisma.knowledgeDocument.findMany({ where: { ...documentFilter(scope), id: { in: ids } }, select: { id: true } });
  }

  create(data: Prisma.KnowledgeDocumentUncheckedCreateInput, db: DbClient = this.prisma) {
    return db.knowledgeDocument.create({ data });
  }

  update(documentId: string, data: Prisma.KnowledgeDocumentUncheckedUpdateInput, db: DbClient = this.prisma) {
    return db.knowledgeDocument.update({ where: { id: documentId }, data });
  }

  delete(documentId: string, db: DbClient = this.prisma) {
    return db.knowledgeDocument.delete({ where: { id: documentId } });
  }

  /** One revision with up to 51 chunks after the given ordinal (one extra to detect a next page). */
  findVersionWithChunks(documentId: string, revision: number, afterChunk?: number) {
    return this.prisma.knowledgeDocumentVersion.findUnique({
      where: { documentId_revision: { documentId, revision } },
      include: { chunks: { where: { ordinal: { gt: afterChunk ?? -1 } }, orderBy: { ordinal: 'asc' }, take: 51 } },
    });
  }

  /** The latest 100 revisions, summarized. */
  listVersions(documentId: string) {
    return this.prisma.knowledgeDocumentVersion.findMany({ where: { documentId }, orderBy: { revision: 'desc' }, take: 100, select: VERSION_SUMMARY });
  }

  findVersion(documentId: string, revision: number, db: DbClient = this.prisma) {
    return db.knowledgeDocumentVersion.findUnique({ where: { documentId_revision: { documentId, revision } } });
  }

  createVersion(data: Prisma.KnowledgeDocumentVersionUncheckedCreateInput, db: DbClient = this.prisma) {
    return db.knowledgeDocumentVersion.create({ data });
  }

  /** Queues a failed or indexed revision again; resolves to whether it was queued. */
  async requeueVersion(versionId: string, db: DbClient = this.prisma): Promise<boolean> {
    const retries = await db.knowledgeDocumentVersion.updateMany({
      where: { id: versionId, status: { in: ['FAILED', 'INDEXED'] } },
      data: { status: 'QUEUED', runAfter: new Date(), error: null },
    });
    return retries.count > 0;
  }

  upsertFaq(documentId: string, faq: FaqContent, versionId: string, db: DbClient = this.prisma) {
    return db.knowledgeFaq.upsert({
      where: { documentId }, update: { ...faq, versionId },
      create: { ...faq, versionId, documentId },
    });
  }

  updateFaq(documentId: string, faq: FaqContent, versionId: string, db: DbClient = this.prisma) {
    return db.knowledgeFaq.update({ where: { documentId }, data: { ...faq, versionId } });
  }

  /** Document and revision figures for the knowledge dashboard, over what the caller can see. */
  dashboardStats(scope: Scope) {
    const where = documentFilter(scope);
    const indexed = { document: where, status: 'INDEXED' as const };
    return Promise.all([
      this.prisma.knowledgeDocumentVersion.groupBy({ by: ['status'], where: { document: where }, _count: true }),
      this.prisma.knowledgeDocument.findMany({ where, orderBy: { createdAt: 'desc' }, take: 8, select: { id: true, title: true, createdAt: true } }),
      this.prisma.knowledgeDocument.groupBy({ by: ['language'], where, _count: true, orderBy: { _count: { language: 'desc' } }, take: 20 }),
      this.prisma.knowledgeDocumentVersion.aggregate({ where: { document: where }, _sum: { bytes: true } }),
      this.prisma.knowledgeDocumentVersion.findMany({ where: { document: where, status: { in: ['QUEUED', 'PROCESSING', 'FAILED'] } },
        orderBy: { createdAt: 'desc' }, take: 12, select: { ...VERSION_SUMMARY, document: { select: { id: true, title: true } } } }),
      this.prisma.knowledgeDocument.count({ where: { ...where, versions: { some: indexed } } }),
    ]);
  }
}
