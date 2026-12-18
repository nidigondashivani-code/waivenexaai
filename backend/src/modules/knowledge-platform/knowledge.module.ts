import { Module } from '@nestjs/common';
import { KnowledgeController } from './controllers/knowledge.controller.js';
import { EmbeddingClient } from './services/providers/embedding.client.js';
import { IngestionClient } from './services/providers/ingestion.client.js';
import { KnowledgeConfig } from './services/providers/knowledge.config.js';
import { KnowledgeAuditRepository } from './models/repositories/knowledge-audit.repository.js';
import { KnowledgeBasesRepository } from './models/repositories/knowledge-bases.repository.js';
import { KnowledgeCollectionsRepository } from './models/repositories/knowledge-collections.repository.js';
import { KnowledgeDirectoryRepository } from './models/repositories/knowledge-directory.repository.js';
import { KnowledgeDocumentsRepository } from './models/repositories/knowledge-documents.repository.js';
import { KnowledgeIndexRepository } from './models/repositories/knowledge-index.repository.js';
import { KnowledgeSearchRepository } from './models/repositories/knowledge-search.repository.js';
import { KnowledgeSettingsRepository } from './models/repositories/knowledge-settings.repository.js';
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
