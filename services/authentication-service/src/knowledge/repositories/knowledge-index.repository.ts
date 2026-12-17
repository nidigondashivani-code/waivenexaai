import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { DbClient } from '../../prisma/unit-of-work.js';

export interface ChunkRow { id: string; versionId: string; ordinal: number; startOffset: number; endOffset: number; text: string }

/** Queue, lease and storage operations of the background indexer. */
@Injectable()
export class KnowledgeIndexRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Leases the next due revision (queued, or processing with an expired lease) for 30 minutes.
   * SKIP LOCKED lets several workers poll the same queue.
   */
  async claimNext(leaseToken: string): Promise<{ id: string } | undefined> {
    const [claim] = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE document_versions SET status = 'PROCESSING', "leaseUntil" = now() + interval '30 minutes', "leaseToken" = ${leaseToken}::uuid
      WHERE id = (SELECT id FROM document_versions
        WHERE (status = 'QUEUED' AND "runAfter" <= now()) OR (status = 'PROCESSING' AND "leaseUntil" < now())
        ORDER BY "runAfter", id FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING id
    `;
    return claim;
  }

  /** Deletes logs and superseded revisions past each organization's retention settings. */
  async purgeExpired(defaultRetentionDays: number): Promise<void> {
    await this.prisma.$executeRaw`DELETE FROM search_logs l WHERE l."createdAt" <
      now() - COALESCE((SELECT s."retentionDays" FROM knowledge_settings s WHERE s."organizationId" = l."organizationId"), ${defaultRetentionDays}) * interval '1 day'`;
    await this.prisma.$executeRaw`DELETE FROM retrieval_logs l WHERE l."createdAt" <
      now() - COALESCE((SELECT s."retentionDays" FROM knowledge_settings s WHERE s."organizationId" = l."organizationId"), ${defaultRetentionDays}) * interval '1 day'`;
    await this.prisma.$executeRaw`DELETE FROM document_versions v USING documents d, knowledge_settings s
      WHERE v."documentId" = d.id AND d."organizationId" = s."organizationId"
      AND s."versionRetentionDays" > 0 AND v.revision < d."currentRevision"
      AND v.status IN ('INDEXED', 'FAILED')
      AND v."createdAt" < now() - s."versionRetentionDays" * interval '1 day'`;
  }

  findVersionWithDocument(versionId: string) {
    return this.prisma.knowledgeDocumentVersion.findUnique({ where: { id: versionId }, include: { document: true } });
  }

  /** Extends the lease; false when another worker has taken the revision over. */
  async renewLease(versionId: string, leaseToken: string, until: Date): Promise<boolean> {
    const renewed = await this.prisma.knowledgeDocumentVersion.updateMany({ where: { id: versionId, leaseToken }, data: { leaseUntil: until } });
    return renewed.count > 0;
  }

  /** Marks the leased revision indexed and releases the lease; false when the lease was lost. */
  async markIndexed(versionId: string, leaseToken: string, db: DbClient = this.prisma): Promise<boolean> {
    const updated = await db.knowledgeDocumentVersion.updateMany({
      where: { id: versionId, leaseToken },
      data: { status: 'INDEXED', error: null, leaseToken: null, leaseUntil: null },
    });
    return updated.count > 0;
  }

  markFailed(versionId: string, leaseToken: string, error: string) {
    return this.prisma.knowledgeDocumentVersion.updateMany({
      where: { id: versionId, leaseToken },
      data: { status: 'FAILED', error, leaseToken: null, leaseUntil: null },
    });
  }

  /** Replaces the revision's chunks, inserting in batches of 500. */
  async replaceChunks(versionId: string, chunks: ChunkRow[], db: DbClient = this.prisma): Promise<void> {
    await db.knowledgeChunk.deleteMany({ where: { versionId } });
    for (let offset = 0; offset < chunks.length; offset += 500) {
      await db.knowledgeChunk.createMany({ data: chunks.slice(offset, offset + 500) });
    }
  }

  /** Stores one embedding per chunk; vectors are JSON-serialized arrays. */
  async insertEmbeddings(model: string, rows: { id: string; vector: string | undefined }[], db: DbClient = this.prisma): Promise<void> {
    await db.$executeRaw`INSERT INTO embeddings ("chunkId", model, vector)
      SELECT value.id::uuid, ${model}, value.vector::vector
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb)
        AS value(id text, vector text)`;
  }
}
