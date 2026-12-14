import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { embed, splitText } from './knowledge-engine.js';
import { defaults } from './knowledge-settings.js';

@Injectable()
export class KnowledgeIndexer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(KnowledgeIndexer.name);
  private timer?: NodeJS.Timeout;
  private current?: Promise<void>;
  private daily = 0;

  constructor(private readonly db: PrismaService) {}

  onModuleInit() {
    if (process.env.KNOWLEDGE_INDEXER_ENABLED !== 'true') return;
    this.timer = setInterval(() => {
      this.current ??= this.run().catch(() => this.logger.warn('Knowledge worker could not complete a polling cycle.'))
        .finally(() => { this.current = undefined; });
    }, 2000);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.current;
  }

  private async run() {
    const leaseToken = randomUUID();
    const [claim] = await this.db.$queryRaw<{ id: string }[]>`
      UPDATE document_versions SET status = 'PROCESSING', "leaseUntil" = now() + interval '30 minutes', "leaseToken" = ${leaseToken}::uuid
      WHERE id = (SELECT id FROM document_versions
        WHERE (status = 'QUEUED' AND "runAfter" <= now()) OR (status = 'PROCESSING' AND "leaseUntil" < now())
        ORDER BY "runAfter", id FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING id
    `;
    if (claim) await this.index(claim.id, leaseToken);
    if (Date.now() < this.daily) return;
    this.daily = Date.now() + 86_400_000;
    await this.db.$executeRaw`DELETE FROM search_logs l WHERE l."createdAt" <
      now() - COALESCE((SELECT s."retentionDays" FROM knowledge_settings s WHERE s."organizationId" = l."organizationId"), ${defaults.retentionDays}) * interval '1 day'`;
    await this.db.$executeRaw`DELETE FROM retrieval_logs l WHERE l."createdAt" <
      now() - COALESCE((SELECT s."retentionDays" FROM knowledge_settings s WHERE s."organizationId" = l."organizationId"), ${defaults.retentionDays}) * interval '1 day'`;
    await this.db.$executeRaw`DELETE FROM document_versions v USING documents d, knowledge_settings s
      WHERE v."documentId" = d.id AND d."organizationId" = s."organizationId"
      AND s."versionRetentionDays" > 0 AND v.revision < d."currentRevision"
      AND v.status IN ('INDEXED', 'FAILED')
      AND v."createdAt" < now() - s."versionRetentionDays" * interval '1 day'`;
  }

  private async index(versionId: string, leaseToken: string) {
    try {
      const version = await this.db.knowledgeDocumentVersion.findUnique({ where: { id: versionId }, include: { document: true } });
      if (!version) return;
      const settings = await this.db.knowledgeSettings.findUnique({ where: { organizationId: version.document.organizationId } }) ?? defaults;
      const chunks = splitText(version.text, settings.chunkSize, settings.chunkOverlap)
        .map((chunk) => ({ ...chunk, id: randomUUID(), versionId }));
      const vectors: string[] = [];
      if (settings.embeddingModel) {
        for (let i = 0; i < chunks.length; i += 64) {
          const renewed = await this.db.knowledgeDocumentVersion.updateMany({
            where: { id: versionId, leaseToken }, data: { leaseUntil: new Date(Date.now() + 1_800_000) },
          });
          if (!renewed.count) return;
          vectors.push(...await embed(settings.embeddingModel, chunks.slice(i, i + 64).map((chunk) => chunk.text)));
        }
      }
      await this.db.$transaction(async (tx) => {
        const updated = await tx.knowledgeDocumentVersion.updateMany({
          where: { id: versionId, leaseToken },
          data: { status: 'INDEXED', error: null, leaseToken: null, leaseUntil: null },
        });
        if (!updated.count) return;
        await tx.knowledgeChunk.deleteMany({ where: { versionId } });
        for (let offset = 0; offset < chunks.length; offset += 500) {
          await tx.knowledgeChunk.createMany({ data: chunks.slice(offset, offset + 500) });
        }
        if (vectors.length) {
          await tx.$executeRaw`INSERT INTO embeddings ("chunkId", model, vector)
            SELECT value.id::uuid, ${settings.embeddingModel}, value.vector::vector
            FROM jsonb_to_recordset(${JSON.stringify(chunks.map(({ id }, i) => ({ id, vector: vectors[i] })))}::jsonb)
              AS value(id text, vector text)`;
        }
      }, { timeout: 30_000 });
    } catch {
      await this.db.knowledgeDocumentVersion.updateMany({
        where: { id: versionId, leaseToken },
        data: { status: 'FAILED', error: 'Indexing failed. Check the embedding configuration and retry.', leaseToken: null, leaseUntil: null },
      });
    }
  }
}
