import { SubscriptionGuard } from '#app/services/billing/subscription-guard.js';
import { Logger } from '#app/logs/logger.js';
import { randomUUID } from 'node:crypto';
import { UnitOfWork } from '#app/prisma/unit-of-work.js';
import { defaults } from '#app/constants/knowledge/knowledge-settings.defaults.js';
import { EmbeddingClient } from '#app/services/knowledge/providers/embedding.client.js';
import { KnowledgeConfig } from '#app/services/knowledge/providers/knowledge.config.js';
import { KnowledgeIndexRepository } from '#app/repositories/knowledge/knowledge-index.repository.js';
import { KnowledgeSettingsRepository } from '#app/repositories/knowledge/knowledge-settings.repository.js';
import { splitText } from '#app/utils/knowledge/split-text.js';

/**
 * Background worker (enabled by KNOWLEDGE_INDEXER_ENABLED=true): every 2 s it leases one queued
 * revision, chunks and embeds it, and stores the result; once a day it applies retention.
 */
export class KnowledgeIndexer {
  private readonly logger = new Logger(KnowledgeIndexer.name);
  private timer?: NodeJS.Timeout;
  private current?: Promise<void>;
  private daily = 0;

  constructor(
    private readonly uow: UnitOfWork,
    private readonly index: KnowledgeIndexRepository,
    private readonly settings: KnowledgeSettingsRepository,
    private readonly embeddings: EmbeddingClient,
    private readonly config: KnowledgeConfig,
    private readonly subscriptions?: SubscriptionGuard,
  ) {}

  start() {
    if (!this.config.indexerEnabled) return;
    this.timer = setInterval(() => {
      this.current ??= this.run().catch(() => this.logger.warn('Knowledge worker could not complete a polling cycle.'))
        .finally(() => { this.current = undefined; });
    }, 2000);
    this.timer.unref();
  }

  async stop() {
    clearInterval(this.timer);
    await this.current;
  }

  private async run() {
    const leaseToken = randomUUID();
    const claim = await this.index.claimNext(leaseToken);
    if (claim) await this.indexVersion(claim.id, leaseToken);
    if (Date.now() < this.daily) return;
    this.daily = Date.now() + 86_400_000;
    await this.index.purgeExpired(defaults.retentionDays);
  }

  private async indexVersion(versionId: string, leaseToken: string) {
    try {
      const version = await this.index.findVersionWithDocument(versionId);
      if (!version) return;
      await this.subscriptions?.operation(version.document.organizationId);
      const settings = await this.settings.find(version.document.organizationId) ?? defaults;
      const chunks = splitText(version.text, settings.chunkSize, settings.chunkOverlap)
        .map((chunk) => ({ ...chunk, id: randomUUID(), versionId }));
      const vectors: string[] = [];
      if (settings.embeddingModel) {
        for (let i = 0; i < chunks.length; i += 64) {
          if (!await this.index.renewLease(versionId, leaseToken, new Date(Date.now() + 1_800_000))) return;
          await this.subscriptions?.operation(version.document.organizationId, true);
          vectors.push(...await this.embeddings.embed(settings.embeddingModel, chunks.slice(i, i + 64).map((chunk) => chunk.text)));
        }
      }
      await this.uow.run(async (tx) => {
        if (!await this.index.markIndexed(versionId, leaseToken, tx)) return;
        await this.index.replaceChunks(versionId, chunks, tx);
        if (vectors.length) {
          await this.index.insertEmbeddings(settings.embeddingModel, chunks.map(({ id }, i) => ({ id, vector: vectors[i] })), tx);
        }
      }, { timeout: 30_000 });
    } catch {
      await this.index.markFailed(versionId, leaseToken, 'Indexing failed. Check the embedding configuration and retry.');
    }
  }
}
