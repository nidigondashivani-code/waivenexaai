import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { EMBEDDING_DIMENSIONS } from '#modules/knowledge-platform/models/constants/knowledge.constants.js';
import { KnowledgeConfig } from './knowledge.config.js';

export interface EmbeddingProvider { id: string; endpoint: string; model: string; tokenEnv?: string }

/** Calls the configured OpenAI-compatible embedding endpoints. */
@Injectable()
export class EmbeddingClient {
  constructor(private readonly config: KnowledgeConfig) {}

  providers(): EmbeddingProvider[] {
    const providers = JSON.parse(this.config.embeddingProvidersJson) as EmbeddingProvider[];
    if (!Array.isArray(providers) || providers.some((p) => !p.id || !p.model || !p.endpoint) ||
        new Set(providers.map((p) => p.id)).size !== providers.length) {
      throw new Error('Invalid knowledge embedding provider configuration.');
    }
    return providers;
  }

  /** Embeds each input; returns the vectors serialized as JSON arrays, in input order. */
  async embed(model: string, input: string[]): Promise<string[]> {
    const provider = this.providers().find((item) => item.id === model);
    if (!provider) throw new ServiceUnavailableException('The selected embedding model is unavailable.');
    const token = provider.tokenEnv ? this.config.secret(provider.tokenEnv) : undefined;
    if (provider.tokenEnv && !token) throw new ServiceUnavailableException('Embedding credentials are unavailable.');
    const response = await fetch(provider.endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ model: provider.model, input, dimensions: EMBEDDING_DIMENSIONS }),
    });
    if (!response.ok) throw new ServiceUnavailableException('The embedding provider returned an error.');
    const body = await response.json() as { data?: { index: number; embedding: number[] }[] };
    const rows = body.data?.sort((a, b) => a.index - b.index);
    if (rows?.length !== input.length || rows.some((row, i) => row.index !== i || !Array.isArray(row.embedding) ||
      row.embedding.length !== EMBEDDING_DIMENSIONS || row.embedding.some((n) => !Number.isFinite(n) || Math.abs(n) > 1e6) ||
      !row.embedding.some((n) => Math.abs(n) > 1e-12))) {
      throw new ServiceUnavailableException('The embedding provider returned invalid vectors.');
    }
    return rows.map((row) => JSON.stringify(row.embedding));
  }
}
