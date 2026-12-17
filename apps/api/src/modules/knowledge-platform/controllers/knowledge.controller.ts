import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { UPLOAD_LIMIT_BYTES } from '../models/constants/knowledge.constants.js';
import type { UploadedKnowledgeFile } from '../models/interfaces/knowledge.interfaces.js';
import { KnowledgeIngestionService } from '../services/knowledge-ingestion.service.js';
import { KnowledgeService } from '../services/knowledge.service.js';
import { choice, id, integer, object } from './validators/knowledge.validators.js';

@ApiTags('knowledge')
@ApiBearerAuth()
@Controller('knowledge')
@Permissions('knowledge:read')
export class KnowledgeController {
  constructor(
    private readonly knowledge: KnowledgeService,
    private readonly ingestion: KnowledgeIngestionService,
  ) {}

  @Get('bases')
  listBases(@Req() req: Request, @Query('after') after?: string) {
    return this.knowledge.list(req.membership!, 'bases', after);
  }

  @Post('bases')
  @Permissions('knowledge:read', 'knowledge:manage')
  createBase(@Req() req: Request, @Body() body: unknown) {
    return this.knowledge.saveBase(req.membership!, object(body));
  }

  @Patch('bases/:id')
  @Permissions('knowledge:read', 'knowledge:manage')
  updateBase(@Req() req: Request, @Param('id') key: string, @Body() body: unknown) {
    return this.knowledge.saveBase(req.membership!, object(body), id(key));
  }

  @Delete('bases/:id')
  @Permissions('knowledge:read', 'knowledge:manage')
  deleteBase(@Req() req: Request, @Param('id') key: string) {
    return this.knowledge.remove(req.membership!, 'bases', id(key));
  }

  @Get('collections')
  listCollections(@Req() req: Request, @Query('after') after?: string) {
    return this.knowledge.list(req.membership!, 'collections', after);
  }

  @Post('collections')
  @Permissions('knowledge:read', 'knowledge:manage')
  createCollection(@Req() req: Request, @Body() body: unknown) {
    return this.knowledge.saveCollection(req.membership!, object(body));
  }

  @Patch('collections/:id')
  @Permissions('knowledge:read', 'knowledge:manage')
  updateCollection(@Req() req: Request, @Param('id') key: string, @Body() body: unknown) {
    return this.knowledge.saveCollection(req.membership!, object(body), id(key));
  }

  @Delete('collections/:id')
  @Permissions('knowledge:read', 'knowledge:manage')
  deleteCollection(@Req() req: Request, @Param('id') key: string) {
    return this.knowledge.remove(req.membership!, 'collections', id(key));
  }

  @Get('documents')
  listDocuments(@Req() req: Request, @Query('after') after?: string, @Query('kind') kind?: string) {
    return this.knowledge.list(req.membership!, 'documents', after, kind);
  }

  @Get('documents/:id')
  document(@Req() req: Request, @Param('id') key: string, @Query('revision') revision?: string, @Query('afterChunk') after?: string) {
    return this.knowledge.documentDetails(req.membership!, id(key), revision === undefined ? undefined : integer(Number(revision), 1, 1e9, 1),
      after === undefined ? undefined : integer(Number(after), 0, 1e9, 0));
  }

  @Post('documents')
  @Permissions('knowledge:read', 'knowledge:manage')
  createDocument(@Req() req: Request, @Body() body: unknown) {
    return this.knowledge.saveDocument(req.membership!, object(body));
  }

  @Patch('documents/:id')
  @Permissions('knowledge:read', 'knowledge:manage')
  updateDocument(@Req() req: Request, @Param('id') key: string, @Body() body: unknown) {
    return this.knowledge.saveDocument(req.membership!, object(body), id(key));
  }

  @Delete('documents/:id')
  @Permissions('knowledge:read', 'knowledge:manage')
  deleteDocument(@Req() req: Request, @Param('id') key: string) {
    return this.knowledge.remove(req.membership!, 'documents', id(key));
  }

  @Get('documents/:id/audit')
  audit(@Req() req: Request, @Param('id') key: string) {
    return this.knowledge.auditHistory(req.membership!, id(key));
  }

  @Post('documents/:id/revisions/:revision/:action')
  @Permissions('knowledge:read', 'knowledge:manage')
  revision(@Req() req: Request, @Param('id') key: string, @Param('revision') version: string, @Param('action') action: string) {
    return this.knowledge.revisionAction(req.membership!, id(key), integer(Number(version), 1, 1e9, 1), choice(action, ['rollback', 'retry'], 'retry'));
  }

  @Post('upload')
  @Permissions('knowledge:read', 'knowledge:manage')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: UPLOAD_LIMIT_BYTES, files: 1, fields: 10, fieldSize: 4096 } }))
  upload(@Req() req: Request, @Body() body: Record<string, string>, @UploadedFile() file?: UploadedKnowledgeFile) {
    return this.ingestion.upload(req.membership!, body, file);
  }

  @Post('crawl')
  @Permissions('knowledge:read', 'knowledge:manage')
  crawl(@Req() req: Request, @Body() body: unknown) {
    return this.ingestion.crawl(req.membership!, body);
  }

  @Post('search')
  search(@Req() req: Request, @Body() body: unknown) {
    return this.knowledge.search(req.membership!, object(body));
  }

  @Post('retrieve')
  retrieve(@Req() req: Request, @Body() body: unknown) {
    return this.knowledge.search(req.membership!, object(body), true);
  }

  @Get('settings')
  settings(@Req() req: Request) {
    return this.knowledge.settings(req.membership!);
  }

  @Put('settings')
  @Permissions('knowledge:read', 'knowledge:manage')
  updateSettings(@Req() req: Request, @Body() body: unknown) {
    return this.knowledge.updateSettings(req.membership!, object(body));
  }

  @Get('dashboard')
  dashboard(@Req() req: Request) {
    return this.knowledge.dashboard(req.membership!);
  }

  @Get('analytics')
  @Permissions('knowledge:read', 'knowledge:analytics')
  analytics(@Req() req: Request) {
    return this.knowledge.analytics(req.membership!);
  }

  @Get('models')
  models() {
    return this.knowledge.models();
  }
}
