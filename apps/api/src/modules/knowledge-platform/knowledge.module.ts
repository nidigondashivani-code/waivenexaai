import { Module } from '@nestjs/common';
import { KnowledgeController } from './controllers/knowledge.controller.js';
import { EmbeddingClient } from './providers/embedding.client.js';
import { IngestionClient } from './providers/ingestion.client.js';
import { KnowledgeConfig } from './providers/knowledge.config.js';
import { KnowledgeAuditRepository } from './repositories/knowledge-audit.repository.js';
import { KnowledgeBasesRepository } from './repositories/knowledge-bases.repository.js';
import { KnowledgeCollectionsRepository } from './repositories/knowledge-collections.repository.js';
import { KnowledgeDirectoryRepository } from './repositories/knowledge-directory.repository.js';
import { KnowledgeDocumentsRepository } from './repositories/knowledge-documents.repository.js';
import { KnowledgeIndexRepository } from './repositories/knowledge-index.repository.js';
import { KnowledgeSearchRepository } from './repositories/knowledge-search.repository.js';
import { KnowledgeSettingsRepository } from './repositories/knowledge-settings.repository.js';
import { KnowledgeIndexer } from './services/knowledge-indexer.service.js';
import { KnowledgeIngestionService } from './services/knowledge-ingestion.service.js';
import { KnowledgeService } from './services/knowledge.service.js';

// PrismaService and UnitOfWork come from the global PrismaModule.
@Module({
  controllers: [KnowledgeController],
  providers: [
    KnowledgeService, KnowledgeIngestionService, KnowledgeIndexer,
    KnowledgeConfig, EmbeddingClient, IngestionClient,
    KnowledgeDirectoryRepository, KnowledgeBasesRepository, KnowledgeCollectionsRepository, KnowledgeDocumentsRepository,
    KnowledgeAuditRepository, KnowledgeSettingsRepository, KnowledgeSearchRepository, KnowledgeIndexRepository,
  ],
  exports: [KnowledgeService],
})
export class KnowledgeModule {}
