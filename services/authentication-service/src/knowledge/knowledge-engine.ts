import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';

export const VISIBILITIES = ['ORGANIZATION', 'PUBLIC', 'PRIVATE', 'TEAM', 'DEPARTMENT'] as const;
export const MAX_TEXT = 500_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Expected an object.');
  return value as Record<string, unknown>;
}

export function string(value: unknown, max: number, fallback?: string): string {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new BadRequestException(`Expected text of 1–${max} characters.`);
  return value.trim();
}

export function id(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw new BadRequestException('Invalid resource ID.');
  return value;
}

export function optionalId(value: unknown): string | null {
  return value ? id(value) : null;
}

export function integer(value: unknown, min: number, max: number, fallback: number) {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new BadRequestException(`Expected an integer between ${min} and ${max}.`);
  }
  return value;
}

export function boolean(value: unknown, fallback: boolean) {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw new BadRequestException('Expected a boolean.');
  return value;
}

export function choice<T extends string>(value: unknown, choices: readonly T[], fallback: T): T {
  if (value === undefined) return fallback;
  if (!choices.includes(value as T)) throw new BadRequestException('Invalid option.');
  return value as T;
}

export function tags(value: unknown, fallback: string[] = []) {
  if (value === undefined) return fallback;
  if (!Array.isArray(value) || value.length > 32) throw new BadRequestException('Use at most 32 tags.');
  return [...new Set(value.map((tag) => string(tag, 64)))];
}

export function url(value: unknown) {
  try {
    const parsed = new URL(string(value, 2048));
    if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) return parsed.href;
  } catch { /* Report a consistent validation error. */ }
  throw new BadRequestException('Enter a valid HTTP or HTTPS URL.');
}

export function splitText(text: string, size: number, overlap: number) {
  if (size < 1 || overlap < 0 || overlap >= size) throw new RangeError('Invalid chunk size or overlap.');
  const chunks = [];
  let startOffset = 0;
  while (startOffset < text.length) {
    let endOffset = Math.min(text.length, startOffset + size);
    if (endOffset < text.length) {
      const boundary = text.lastIndexOf(' ', endOffset);
      if (boundary >= startOffset + Math.max(Math.floor(size * 0.75), overlap + 2)) endOffset = boundary;
      if (/^[\uDC00-\uDFFF]$/.test(text[endOffset]!)) endOffset++;
    }
    const content = text.slice(startOffset, endOffset);
    if (content.trim()) chunks.push({ ordinal: chunks.length, startOffset, endOffset, text: content });
    if (endOffset === text.length) break;
    startOffset = endOffset - overlap;
    if (/^[\uDC00-\uDFFF]$/.test(text[startOffset]!)) startOffset++;
  }
  return chunks;
}

interface EmbeddingProvider { id: string; endpoint: string; model: string; tokenEnv?: string }

export function embeddingProviders(): EmbeddingProvider[] {
  const providers = JSON.parse(process.env.KNOWLEDGE_EMBEDDING_PROVIDERS ?? '[]') as EmbeddingProvider[];
  if (!Array.isArray(providers) || providers.some((p) => !p.id || !p.model || !p.endpoint) ||
      new Set(providers.map((p) => p.id)).size !== providers.length) {
    throw new Error('Invalid knowledge embedding provider configuration.');
  }
  return providers;
}

export async function embed(model: string, input: string[]): Promise<string[]> {
  const provider = embeddingProviders().find((item) => item.id === model);
  if (!provider) throw new ServiceUnavailableException('The selected embedding model is unavailable.');
  const token = provider.tokenEnv ? process.env[provider.tokenEnv] : undefined;
  if (provider.tokenEnv && !token) throw new ServiceUnavailableException('Embedding credentials are unavailable.');
  const response = await fetch(provider.endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ model: provider.model, input, dimensions: 384 }),
  });
  if (!response.ok) throw new ServiceUnavailableException('The embedding provider returned an error.');
  const body = await response.json() as { data?: { index: number; embedding: number[] }[] };
  const rows = body.data?.sort((a, b) => a.index - b.index);
  if (rows?.length !== input.length || rows.some((row, i) => row.index !== i || !Array.isArray(row.embedding) ||
    row.embedding.length !== 384 || row.embedding.some((n) => !Number.isFinite(n) || Math.abs(n) > 1e6) ||
    !row.embedding.some((n) => Math.abs(n) > 1e-12))) {
    throw new ServiceUnavailableException('The embedding provider returned invalid vectors.');
  }
  return rows.map((row) => JSON.stringify(row.embedding));
}

export async function ingestionAdapter(endpoint: string | undefined, body: FormData | string): Promise<unknown> {
  if (!endpoint) throw new ServiceUnavailableException('This ingestion adapter is not configured.');
  const token = process.env.KNOWLEDGE_INGESTION_TOKEN;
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

