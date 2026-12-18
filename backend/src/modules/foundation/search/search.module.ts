import { Module } from '@nestjs/common';
import { SearchController } from './controllers/search.controller.js';
import { SearchRepository } from './models/repositories/search.repository.js';
import { SearchService } from './services/search.service.js';

/** Foundation › Global search (backs the dashboard command palette). */
@Module({
  controllers: [SearchController],
  providers: [SearchService, SearchRepository],
  exports: [SearchService],
})
export class SearchModule {}
