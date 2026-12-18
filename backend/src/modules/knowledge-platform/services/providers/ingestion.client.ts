import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { KnowledgeConfig } from './knowledge.config.js';

/** Calls the external ingestion adapters: the document extractor and the website crawler. */
@Injectable()
export class IngestionClient {
  constructor(private readonly config: KnowledgeConfig) {}

  /** Sends a file (multipart) to the extractor; resolves to its JSON reply. */
  extract(form: FormData): Promise<unknown> {
    return this.post(this.config.extractorUrl, form);
  }

  /** Sends a crawl request (JSON) to the crawler; resolves to its JSON reply. */
  crawl(request: Record<string, unknown>): Promise<unknown> {
    return this.post(this.config.crawlerUrl, JSON.stringify(request));
  }

  private async post(endpoint: string | undefined, body: FormData | string): Promise<unknown> {
    if (!endpoint) throw new ServiceUnavailableException('This ingestion adapter is not configured.');
    const token = this.config.ingestionToken;
    const response = await fetch(endpoint, {
      method: 'POST', redirect: 'error', body, signal: AbortSignal.timeout(30_000),
      headers: {
        ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
    if (!response.ok) throw new ServiceUnavailableException('The ingestion adapter returned an error.');
    return response.json();
  }
}
