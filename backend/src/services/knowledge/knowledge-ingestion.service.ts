import { BadRequestException } from '#app/utils/http-exceptions.js';
import { Logger } from '#app/logs/logger.js';
import type { ResolvedMembership } from '#app/types/express-augment.js';
import {
  CRAWL_MAX_PAGES, CRAWL_MODES, IMAGE_EXTENSIONS, MAX_TEXT, PLAIN_TEXT_EXTENSIONS, UPLOAD_EXTENSIONS,
} from '#app/constants/knowledge/knowledge.constants.js';
import type { UploadedKnowledgeFile } from '#app/interfaces/knowledge/knowledge.interfaces.js';
import { IngestionClient } from '#app/services/knowledge/providers/ingestion.client.js';
import { KnowledgeConfig } from '#app/services/knowledge/providers/knowledge.config.js';
import { extractDocumentText } from '#app/utils/knowledge/document-extractor.js';
import { choice, id, object, string, url } from '#app/validators/knowledge/knowledge.validators.js';
import { KnowledgeService } from './knowledge.service.js';

export class KnowledgeIngestionService {
  private readonly logger = new Logger('KnowledgeIngestion');

  constructor(
    private readonly knowledge: KnowledgeService,
    private readonly ingestion: IngestionClient,
    private readonly config: KnowledgeConfig,
  ) {}

  async upload(member: ResolvedMembership, body: Record<string, string>, file?: UploadedKnowledgeFile) {
    if (!file) throw new BadRequestException('Please choose a file to upload.');
    if (!UPLOAD_EXTENSIONS.test(file.originalname)) {
      throw new BadRequestException('Unsupported file type. Allowed formats: PDF, DOCX, DOC, TXT, CSV, XLSX, PPTX, MD, JSON.');
    }
    if (!file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('The uploaded file is empty.');
    }

    this.logger.log(`Upload started: "${file.originalname}" (${file.buffer.length} bytes) by user ${member.userId} in org ${member.organizationId}`);
    const documentId = body.documentId ? id(body.documentId) : undefined;
    await this.knowledge.assertDestination(member, body, documentId);
    const settings = await this.knowledge.settings(member);

    let extracted: { text?: unknown; language?: unknown };
    try {
      if (PLAIN_TEXT_EXTENSIONS.test(file.originalname) && (!settings.detectLanguage || !this.config.extractorUrl)) {
        extracted = { text: extractDocumentText(file.originalname, file.buffer) };
      } else if (this.config.extractorUrl) {
        const image = IMAGE_EXTENSIONS.test(file.originalname);
        if (image && !settings.enableOcr) throw new BadRequestException('Enable OCR before uploading images.');
        const form = new FormData();
        form.set('file', new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }), file.originalname);
        form.set('ocr', String(settings.enableOcr));
        form.set('detectLanguage', String(settings.detectLanguage));
        extracted = object(await this.ingestion.extract(form));
      } else {
        if (IMAGE_EXTENSIONS.test(file.originalname)) {
          throw new BadRequestException('Image OCR requires an external ingestion extractor. Upload PDF, DOCX, DOC, TXT, CSV, XLSX, PPTX, MD, or JSON.');
        }
        extracted = { text: extractDocumentText(file.originalname, file.buffer) };
      }
      this.logger.log(`Text extraction completed for "${file.originalname}"`);
    } catch (err) {
      this.logger.error(`Upload failed during text extraction for "${file.originalname}": ${(err as Error).message}`);
      throw err;
    }

    const baseTitle = (body.title || file.originalname).trim();
    const doc = await this.knowledge.saveDocument(member, {
      ...body,
      title: baseTitle,
      text: string(extracted.text, MAX_TEXT),
      ...(body.tags === undefined ? {} : { tags: body.tags.split(',').map((tag) => tag.trim()).filter(Boolean) }),
      ...(settings.detectLanguage && typeof extracted.language === 'string' ? { language: extracted.language } : {}),
      metadata: { filename: file.originalname, mimeType: file.mimetype, originalBytes: file.buffer.length },
    }, documentId);

    this.logger.log(`Upload completed: document ${doc.id} ("${baseTitle}") indexed by user ${member.userId}`);
    return doc;
  }

  /**
   * Crawls a page, sitemap or domain and saves each page as a website document. Every returned page
   * must be on the requested host; one page for `single`, at most 25 otherwise.
   */
  async crawl(member: ResolvedMembership, body: unknown) {
    const input = object(body);
    const target = url(input.url);
    const baseId = id(input.baseId);
    await this.knowledge.assertDestination(member, input);
    const mode = choice(input.mode, CRAWL_MODES, 'single');
    const maxPages = mode === 'single' ? 1 : CRAWL_MAX_PAGES;
    const settings = await this.knowledge.settings(member);
    const result = object(await this.ingestion.crawl({ url: target, mode, maxPages, detectLanguage: settings.detectLanguage }));
    if (!Array.isArray(result.pages)) throw new BadRequestException('The crawler returned an invalid page list.');
    const host = new URL(target).hostname;
    const pages = result.pages.slice(0, maxPages).map((page: unknown) => {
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
}
