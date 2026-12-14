export interface Base {
  id: string; name: string; description: string; language: string; tags: string[];
  ownerId: string; departmentId: string | null; visibility: string; archivedAt: string | null;
}

export interface Collection {
  id: string; name: string; baseId: string; visibility: string; teamId: string | null; departmentId: string | null;
}

export interface Version {
  id: string; revision: number; status: string; createdAt: string; bytes: number; error?: string; actorId?: string;
}

export interface Chunk {
  id: string; ordinal: number; startOffset: number; endOffset: number; text: string;
}

export interface Document {
  id: string; title: string; baseId: string; collectionId: string | null; kind: string; language: string; tags: string[];
  sourceUrl: string | null; metadata: Record<string, unknown>; currentRevision: number;
  faq?: { question: string; answer: string; category: string };
  versions: Version[];
}

export interface DocumentDetails {
  document: Document;
  version: Version & { text: string; chunks: Chunk[] };
  versions: Version[];
  nextChunk: number | null;
}

export interface Settings {
  embeddingModel: string; chunkSize: number; chunkOverlap: number; detectLanguage: boolean;
  enableOcr: boolean; indexingDelay: number; retentionDays: number;
  versionRetentionDays: number;
}

export interface Hit extends Omit<Chunk, "id"> {
  chunkId: string; documentId: string; collectionId: string | null; title: string;
  sourceUrl: string | null; revision: number; score: number;
}

export interface SearchResponse { hits: Hit[]; latencyMs: number; effectiveMode: string }
export interface PageResult<T> { items: T[]; next: string | null }
