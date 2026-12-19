import { BadRequestException, ServiceUnavailableException } from '#app/utils/http-exceptions.js';
import type { ResolvedMembership } from '#app/types/express-augment.js';
import { defaults } from '#app/constants/knowledge/knowledge-settings.defaults.js';
import type { Input, KnowledgeSettingsValues, UploadedKnowledgeFile } from '#app/interfaces/knowledge/knowledge.interfaces.js';
import { IngestionClient } from '#app/services/knowledge/providers/ingestion.client.js';
import { KnowledgeConfig } from '#app/services/knowledge/providers/knowledge.config.js';
import { KnowledgeIngestionService } from '#app/services/knowledge/knowledge-ingestion.service.js';
import type { KnowledgeService } from '#app/services/knowledge/knowledge.service.js';

const BASE = '11111111-1111-4111-8111-111111111111';
const DOC = '22222222-2222-4222-8222-222222222222';
const member = { userId: 'u1', organizationId: 'o1' } as unknown as ResolvedMembership;

interface Harness {
  service: KnowledgeIngestionService;
  saved: { input: Input; documentId?: string }[];
  destinations: { input: Input; documentId?: string }[];
  extracted: FormData[];
  crawled: Record<string, unknown>[];
}

function harness(opts: {
  settings?: Partial<KnowledgeSettingsValues>;
  extractorUrl?: string;
  extractReply?: unknown;
  crawlReply?: unknown;
  realClient?: boolean;
} = {}): Harness {
  const h = { saved: [], destinations: [], extracted: [], crawled: [] } as unknown as Harness;
  const knowledge = {
    assertDestination: async (_m: ResolvedMembership, input: Input, documentId?: string) => { h.destinations.push({ input, documentId }); },
    settings: async () => ({ ...defaults, ...opts.settings }),
    saveDocument: async (_m: ResolvedMembership, input: Input, documentId?: string) => {
      h.saved.push({ input, documentId });
      return { id: `doc-${h.saved.length}`, title: input.title };
    },
  } as unknown as KnowledgeService;
  const config = Object.defineProperties(new KnowledgeConfig(), {
    extractorUrl: { get: () => opts.extractorUrl },
    crawlerUrl: { get: () => undefined },
    ingestionToken: { get: () => undefined },
  }) as KnowledgeConfig;
  const client = opts.realClient ? new IngestionClient(config) : {
    extract: async (form: FormData) => { h.extracted.push(form); return opts.extractReply; },
    crawl: async (request: Record<string, unknown>) => { h.crawled.push(request); return opts.crawlReply; },
  } as unknown as IngestionClient;
  h.service = new KnowledgeIngestionService(knowledge, client, config);
  return h;
}

const file = (originalname: string, text = 'hello world', mimetype = 'text/plain'): UploadedKnowledgeFile =>
  ({ originalname, mimetype, buffer: Buffer.from(text) });

describe('KnowledgeIngestionService.upload', () => {
  it('rejects a missing file and unsupported file types before any lookup', async () => {
    for (const upload of [undefined, file('payload.exe'), file('notes.txt.zip')]) {
      const h = harness();
      await expect(h.service.upload(member, { baseId: BASE }, upload)).rejects.toThrow(
        new BadRequestException('Select a supported document or transcript file.'));
      expect(h.destinations).toHaveLength(0);
    }
  });

  it('validates documentId before checking the destination', async () => {
    const h = harness();
    await expect(h.service.upload(member, { documentId: 'nope' }, file('a.txt'))).rejects.toThrow('Invalid resource ID.');
    expect(h.destinations).toHaveLength(0);
  });

  it('reads plain text directly when language detection is off, and saves tags and metadata', async () => {
    const h = harness({ settings: { detectLanguage: false }, extractorUrl: 'https://extractor.test' });
    await h.service.upload(member, { baseId: BASE, documentId: DOC, tags: ' a, b ,,c ' }, file('notes.md', 'Body text'));
    expect(h.extracted).toHaveLength(0);
    expect(h.destinations).toEqual([{ input: { baseId: BASE, documentId: DOC, tags: ' a, b ,,c ' }, documentId: DOC }]);
    expect(h.saved).toEqual([{ documentId: DOC, input: {
      baseId: BASE, documentId: DOC, title: 'notes.md', text: 'Body text', tags: ['a', 'b', 'c'],
      metadata: { filename: 'notes.md', mimeType: 'text/plain', originalBytes: 9 },
    } }]);
  });

  it('reads plain text directly when language detection is on but no extractor is configured', async () => {
    const h = harness({ settings: { detectLanguage: true } });
    await h.service.upload(member, { baseId: BASE, title: 'Mine' }, file('captions.vtt', 'WEBVTT'));
    expect(h.extracted).toHaveLength(0);
    expect(h.saved[0]!.input).toMatchObject({ title: 'Mine', text: 'WEBVTT' });
    expect(h.saved[0]!.input).not.toHaveProperty('language');
  });

  it('sends plain text to the extractor when it is configured and language detection is on', async () => {
    const h = harness({ settings: { detectLanguage: true }, extractorUrl: 'https://extractor.test', extractReply: { text: 'Hola', language: 'es' } });
    await h.service.upload(member, { baseId: BASE }, file('notes.txt'));
    expect(h.extracted).toHaveLength(1);
    expect(h.extracted[0]!.get('detectLanguage')).toBe('true');
    expect(h.extracted[0]!.get('ocr')).toBe('false');
    expect(h.saved[0]!.input).toMatchObject({ text: 'Hola', language: 'es' });
  });

  it('refuses images unless OCR is enabled, and sends them to the extractor when it is', async () => {
    const off = harness({ settings: { enableOcr: false }, extractorUrl: 'https://extractor.test' });
    await expect(off.service.upload(member, { baseId: BASE }, file('scan.JPEG', 'x', 'image/jpeg'))).rejects.toThrow(
      new BadRequestException('Enable OCR before uploading images.'));
    expect(off.extracted).toHaveLength(0);

    const on = harness({ settings: { enableOcr: true, detectLanguage: false }, extractorUrl: 'https://extractor.test', extractReply: { text: 'Scanned', language: 'en' } });
    await on.service.upload(member, { baseId: BASE }, file('scan.png', 'x', 'image/png'));
    expect(on.extracted[0]!.get('ocr')).toBe('true');
    expect(on.saved[0]!.input).toMatchObject({ text: 'Scanned' });
    expect(on.saved[0]!.input).not.toHaveProperty('language');
  });

  it('reports an unconfigured extractor for documents that need extraction', async () => {
    const h = harness({ realClient: true });
    await expect(h.service.upload(member, { baseId: BASE }, file('report.pdf', '%PDF', 'application/pdf'))).rejects.toThrow(
      new ServiceUnavailableException('This ingestion adapter is not configured.'));
  });

  it('rejects an extractor reply without usable text', async () => {
    const h = harness({ extractorUrl: 'https://extractor.test', extractReply: { text: '   ' } });
    await expect(h.service.upload(member, { baseId: BASE }, file('report.pdf'))).rejects.toThrow('Expected text of 1–500000 characters.');
    expect(h.saved).toHaveLength(0);
  });
});

describe('KnowledgeIngestionService.crawl', () => {
  const page = (url: string, extra: Record<string, unknown> = {}) => ({ url, title: 'Page', text: 'Content', ...extra });

  it('validates the URL and base before calling the crawler', async () => {
    const h = harness({ crawlReply: { pages: [] } });
    await expect(h.service.crawl(member, { url: 'ftp://example.com', baseId: BASE })).rejects.toThrow('Enter a valid HTTP or HTTPS URL.');
    await expect(h.service.crawl(member, { url: 'https://user:pw@example.com', baseId: BASE })).rejects.toThrow('Enter a valid HTTP or HTTPS URL.');
    await expect(h.service.crawl(member, { url: 'https://example.com', baseId: 'x' })).rejects.toThrow('Invalid resource ID.');
    await expect(h.service.crawl(member, { url: 'https://example.com', baseId: BASE, mode: 'everything' })).rejects.toThrow('Invalid option.');
    await expect(h.service.crawl(member, [])).rejects.toThrow('Expected an object.');
    expect(h.crawled).toHaveLength(0);
  });

  it('rejects pages from another host and saves nothing', async () => {
    const h = harness({ crawlReply: { pages: [page('https://example.com/a'), page('https://evil.test/b')] } });
    await expect(h.service.crawl(member, { url: 'https://example.com/', baseId: BASE, mode: 'domain' })).rejects.toThrow(
      new BadRequestException('Crawl results must belong to the requested host.'));
    expect(h.saved).toHaveLength(0);
  });

  it('treats a subdomain as another host', async () => {
    const h = harness({ crawlReply: { pages: [page('https://docs.example.com/a')] } });
    await expect(h.service.crawl(member, { url: 'https://example.com/', baseId: BASE })).rejects.toThrow('Crawl results must belong to the requested host.');
  });

  it('rejects a reply without a page list', async () => {
    const h = harness({ crawlReply: { pages: 'none' } });
    await expect(h.service.crawl(member, { url: 'https://example.com/', baseId: BASE })).rejects.toThrow('The crawler returned an invalid page list.');
  });

  it('keeps only the first page in single mode and maps pages to website documents', async () => {
    const h = harness({ settings: { detectLanguage: true }, crawlReply: { pages: [
      page('https://example.com/a', { language: 'fr', title: undefined }), page('https://example.com/b'),
    ] } });
    const result = await h.service.crawl(member, { url: 'https://example.com/', baseId: BASE, collectionId: null });
    expect(h.crawled).toEqual([{ url: 'https://example.com/', mode: 'single', maxPages: 1, detectLanguage: true }]);
    expect(h.saved).toEqual([{ documentId: undefined, input: {
      baseId: BASE, collectionId: null, kind: 'website', title: 'https://example.com/a', language: 'fr', text: 'Content', sourceUrl: 'https://example.com/a',
    } }]);
    expect(result).toEqual({ documents: [{ id: 'doc-1', title: 'https://example.com/a' }] });
  });

  it('accepts up to 25 pages for sitemap and domain crawls and drops language when detection is off', async () => {
    const pages = Array.from({ length: 30 }, (_, i) => page(`https://example.com/${i}`, { language: 'de' }));
    const h = harness({ settings: { detectLanguage: false }, crawlReply: { pages } });
    const result = await h.service.crawl(member, { url: 'https://example.com', baseId: BASE, mode: 'sitemap' });
    expect(h.crawled[0]).toMatchObject({ mode: 'sitemap', maxPages: 25, detectLanguage: false });
    expect(result.documents).toHaveLength(25);
    expect(h.saved.every(({ input }) => !('language' in input))).toBe(true);
  });
});
