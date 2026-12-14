import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { KnowledgeController } from './knowledge.controller.js';
import { KnowledgeIndexer } from './knowledge-indexer.js';
import { KnowledgeService } from './knowledge.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [KnowledgeController],
  providers: [KnowledgeService, KnowledgeIndexer],
  exports: [KnowledgeService],
})
export class KnowledgeModule {}
