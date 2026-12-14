import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Permissions } from '../common/decorators/permissions.decorator.js';
import { choice, id, ingestionAdapter, integer, MAX_TEXT, object, string, url } from './knowledge-engine.js';
import { KnowledgeService } from './knowledge.service.js';

type Upload = { buffer: Buffer; originalname: string; mimetype: string };
const uploadLimit = 20 * 1024 * 1024;
const fileExtensions = /\.(pdf|docx|txt|csv|md|markdown|html?|png|jpe?g|webp|tiff?|bmp|vtt|srt)$/i;
const plainText = /\.(txt|csv|md|markdown|vtt|srt)$/i;

@ApiTags('knowledge')
@ApiBearerAuth()
@Controller('knowledge')
@Permissions('knowledge:read')
export class KnowledgeController {
  constructor(private readonly knowledge: KnowledgeService) {}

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
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: uploadLimit, files: 1, fields: 10, fieldSize: 4096 } }))
  async upload(@Req() req: Request, @Body() body: Record<string, string>, @UploadedFile() file?: Upload) {
    if (!file || !fileExtensions.test(file.originalname)) throw new BadRequestException('Select a supported document or transcript file.');
    const member = req.membership!;
    const documentId = body.documentId ? id(body.documentId) : undefined;
    await this.knowledge.assertDestination(member, body, documentId);
    const settings = await this.knowledge.settings(member);
    let extracted: { text?: unknown; language?: unknown };
    if (plainText.test(file.originalname) && (!settings.detectLanguage || !process.env.KNOWLEDGE_EXTRACTOR_URL)) {
      extracted = { text: file.buffer.toString('utf8') };
    } else {
      const image = /\.(png|jpe?g|webp|tiff?|bmp)$/i.test(file.originalname);
      if (image && !settings.enableOcr) throw new BadRequestException('Enable OCR before uploading images.');
      const form = new FormData();
      form.set('file', new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }), file.originalname);
      form.set('ocr', String(settings.enableOcr));
      form.set('detectLanguage', String(settings.detectLanguage));
      extracted = object(await ingestionAdapter(process.env.KNOWLEDGE_EXTRACTOR_URL, form));
    }
    return this.knowledge.saveDocument(member, {
      ...body, title: body.title || file.originalname, text: string(extracted.text, MAX_TEXT),
      ...(body.tags === undefined ? {} : { tags: body.tags.split(',').map((tag) => tag.trim()).filter(Boolean) }),
      ...(settings.detectLanguage && typeof extracted.language === 'string' ? { language: extracted.language } : {}),
      metadata: { filename: file.originalname, mimeType: file.mimetype, originalBytes: file.buffer.length },
    }, documentId);
  }

  @Post('crawl')
  @Permissions('knowledge:read', 'knowledge:manage')
  async crawl(@Req() req: Request, @Body() body: unknown) {
    const input = object(body);
    const member = req.membership!;
    const target = url(input.url);
    const baseId = id(input.baseId);
    await this.knowledge.assertDestination(member, input);
    const mode = choice(input.mode, ['single', 'sitemap', 'domain'], 'single');
    const settings = await this.knowledge.settings(member);
    const result = object(await ingestionAdapter(process.env.KNOWLEDGE_CRAWLER_URL,
      JSON.stringify({ url: target, mode, maxPages: mode === 'single' ? 1 : 25, detectLanguage: settings.detectLanguage })));
    if (!Array.isArray(result.pages)) throw new BadRequestException('The crawler returned an invalid page list.');
    const host = new URL(target).hostname;
    const pages = result.pages.slice(0, mode === 'single' ? 1 : 25).map((page: unknown) => {
      const data = object(page);
      const sourceUrl = url(data.url);
      if (new URL(sourceUrl).hostname !== host) throw new BadRequestException('Crawl results must belong to the requested host.');
      return { baseId, collectionId: input.collectionId, kind: 'website', title: string(data.title, 240, sourceUrl.slice(0, 240)),
        ...(settings.detectLanguage && typeof data.language === 'string' && data.language.trim() ? { language: string(data.language, 40) } : {}),
        text: string(data.text, MAX_TEXT), sourceUrl };
    });
    const documents = [];
    for (const page of pages) documents.push(await this.knowledge.saveDocument(member, page));
    return { documents };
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
