/** Loosely typed JSON body, validated field by field with validators/knowledge.validators.ts. */
export type Input = Record<string, unknown>;

export type Resource = 'bases' | 'collections' | 'documents';

/** What the caller may see: their organization, sectors (departments) and teams. */
export interface Scope {
  organizationId: string;
  /** Organization owners see and manage every base, including private ones. */
  all: boolean;
  userId: string | null;
  departmentIds: readonly string[];
  teams: string[];
}

export interface SearchHit {
  chunkId: string;
  documentId: string;
  collectionId: string | null;
  title: string;
  sourceUrl: string | null;
  text: string;
  revision: number;
  ordinal: number;
  startOffset: number;
  endOffset: number;
  score: number;
}

export type SearchMode = 'keyword' | 'semantic' | 'hybrid';

export interface SearchParams {
  scope: Scope;
  query: string;
  mode: SearchMode;
  topK: number;
  /** Serialized query embedding; absent for keyword-only search. */
  vector?: string;
  model: string;
  baseId: string | null;
  collectionId: string | null;
  language: string | null;
  tag: string | null;
  /** Search exactly these bases, whatever their visibility: the ones attached to a voice agent. */
  attachedBaseIds?: string[];
  excludeKinds?: string[];
}

/** A file received by POST /knowledge/upload. */
export interface UploadedKnowledgeFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
}

export interface KnowledgeSettingsValues {
  embeddingModel: string;
  chunkSize: number;
  chunkOverlap: number;
  detectLanguage: boolean;
  enableOcr: boolean;
  indexingDelay: number;
  retentionDays: number;
  versionRetentionDays: number;
}
