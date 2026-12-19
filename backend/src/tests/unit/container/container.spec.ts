import { describe, expect, it } from '@jest/globals';
import { createContainer } from '#app/container/index.js';
import type { PrismaService } from '#app/prisma/prisma.service.js';
import { KnowledgeIndexer } from '#app/services/knowledge/knowledge-indexer.service.js';
import { KnowledgeIngestionService } from '#app/services/knowledge/knowledge-ingestion.service.js';
import { KnowledgeService } from '#app/services/knowledge/knowledge.service.js';
import { createMailMock } from '../../support/mail-mock.js';

describe('container', () => {
  it('creates every repository and service from configuration and a database client alone', () => {
    const { repositories, services } = createContainer({ prisma: {} as PrismaService, mail: createMailMock() });
    for (const instance of [...Object.values(repositories), ...Object.values(services)]) expect(instance).toBeInstanceOf(Object);
    expect(services.knowledgeService).toBeInstanceOf(KnowledgeService);
    expect(services.knowledgeIngestionService).toBeInstanceOf(KnowledgeIngestionService);
    expect(services.knowledgeIndexer).toBeInstanceOf(KnowledgeIndexer);
  });
});
