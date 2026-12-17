import { Injectable } from '@nestjs/common';

/**
 * The knowledge module's environment settings. Read on every access (not cached at boot), so a
 * changed variable applies to the next request, as it did before this provider existed. This is the
 * only place in the module that reads process.env.
 */
@Injectable()
export class KnowledgeConfig {
  /** Document text extraction service (PDF/DOCX/OCR/language detection). */
  get extractorUrl(): string | undefined {
    return process.env.KNOWLEDGE_EXTRACTOR_URL;
  }

  /** Website crawling service. */
  get crawlerUrl(): string | undefined {
    return process.env.KNOWLEDGE_CRAWLER_URL;
  }

  /** Bearer token sent to the extractor and crawler. */
  get ingestionToken(): string | undefined {
    return process.env.KNOWLEDGE_INGESTION_TOKEN;
  }

  /** JSON array of embedding providers: [{ id, endpoint, model, tokenEnv? }]. */
  get embeddingProvidersJson(): string {
    return process.env.KNOWLEDGE_EMBEDDING_PROVIDERS ?? '[]';
  }

  get indexerEnabled(): boolean {
    return process.env.KNOWLEDGE_INDEXER_ENABLED === 'true';
  }

  /** Reads a credential named by configuration (an embedding provider's tokenEnv). */
  secret(name: string): string | undefined {
    return process.env[name];
  }
}
