import { Test } from '@nestjs/testing';
import { PrismaModule } from '#database/prisma.module.js';
import { PrismaService } from '#database/prisma.service.js';
import { KnowledgeController } from './controllers/knowledge.controller.js';
import { KnowledgeModule } from './knowledge.module.js';
import { KnowledgeIndexer } from './services/knowledge-indexer.service.js';
import { KnowledgeIngestionService } from './services/knowledge-ingestion.service.js';
import { KnowledgeService } from './services/knowledge.service.js';

describe('KnowledgeModule', () => {
  it('wires controller, services and repositories with only the global PrismaModule', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [PrismaModule, KnowledgeModule] })
      .overrideProvider(PrismaService).useValue({})
      .compile();
    expect(moduleRef.get(KnowledgeController)).toBeInstanceOf(KnowledgeController);
    expect(moduleRef.get(KnowledgeService)).toBeInstanceOf(KnowledgeService);
    expect(moduleRef.get(KnowledgeIngestionService)).toBeInstanceOf(KnowledgeIngestionService);
    expect(moduleRef.get(KnowledgeIndexer)).toBeInstanceOf(KnowledgeIndexer);
    await moduleRef.close();
  });
});
