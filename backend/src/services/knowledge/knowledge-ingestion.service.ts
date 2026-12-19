import { BadRequestException } from '#app/utils/http-exceptions.js';
import type { ResolvedMembership } from '#app/types/express-augment.js';
import {
  CRAWL_MAX_PAGES, CRAWL_MODES, IMAGE_EXTENSIONS, MAX_TEXT, PLAIN_TEXT_EXTENSIONS, UPLOAD_EXTENSIONS,
} from '#app/constants/knowledge/knowledge.constants.js';
import type { UploadedKnowledgeFile } from '#app/interfaces/knowledge/knowledge.interfaces.js';
import { IngestionClient } from '#app/services/knowledge/providers/ingestion.client.js';
import { KnowledgeConfig } from '#app/services/knowledge/providers/knowledge.config.js';
import { choice, id, object, string, url } from '#app/validators/knowledge/knowledge.validators.js';
import { KnowledgeService } from './knowledge.service.js';

/**
 * Turns uploaded files and crawled websites into knowledge documents. Text extraction, OCR,
 * language detection and crawling run in external adapters; documents are saved through
 * {@link KnowledgeService}, so the usual access checks, revisions and audit apply.
 */
export class KnowledgeIngestionService {
  constructor(
    private readonly knowledge: KnowledgeService,
    private readonly ingestion: IngestionClient,
    private readonly config: KnowledgeConfig,
  ) {}

  /**
   * Creates a document from a file, or a new revision of `body.documentId`. Plain-text files are read
   * directly unless language detection needs the extractor; everything else goes to the extractor,
   * and images only when OCR is enabled.
   */
  async upload(member: ResolvedMembership, body: Record<string, string>, file?: UploadedKnowledgeFile) {
    if (!file || !UPLOAD_EXTENSIONS.test(file.originalname)) throw new BadRequestException('Select a supported document or transcript file.');
    const documentId = body.documentId ? id(body.documentId) : undefined;
    await this.knowledge.assertDestination(member, body, documentId);
    const settings = await this.knowledge.settings(member);
    let extracted: { text?: unknown; language?: unknown };
    if (PLAIN_TEXT_EXTENSIONS.test(file.originalname) && (!settings.detectLanguage || !this.config.extractorUrl)) {
      extracted = { text: file.buffer.toString('utf8') };
    } else {
      const image = IMAGE_EXTENSIONS.test(file.originalname);
      if (image && !settings.enableOcr) throw new BadRequestException('Enable OCR before uploading images.');
      const form = new FormData();
      form.set('file', new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }), file.originalname);
      form.set('ocr', String(settings.enableOcr));
      form.set('detectLanguage', String(settings.detectLanguage));
      extracted = object(await this.ingestion.extract(form));
    }
    return this.knowledge.saveDocument(member, {
      ...body, title: body.title || file.originalname, text: string(extracted.text, MAX_TEXT),
      ...(body.tags === undefined ? {} : { tags: body.tags.split(',').map((tag) => tag.trim()).filter(Boolean) }),
      ...(settings.detectLanguage && typeof extracted.language === 'string' ? { language: extracted.language } : {}),
      metadata: { filename: file.originalname, mimeType: file.mimetype, originalBytes: file.buffer.length },
    }, documentId);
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
