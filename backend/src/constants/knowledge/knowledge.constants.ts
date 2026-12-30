export const VISIBILITIES = ['ORGANIZATION', 'PUBLIC', 'PRIVATE', 'TEAM', 'DEPARTMENT'] as const;
export const MAX_TEXT = 500_000;

/** Page size of the cursor-paginated list endpoints. */
export const PAGE_SIZE = 50;

export const DOCUMENT_KINDS = ['document', 'website', 'faq', 'audio-transcript', 'video-transcript'] as const;

/** Upload limits and accepted file types for POST /knowledge/upload. */
export const UPLOAD_LIMIT_BYTES = 20 * 1024 * 1024;
export const UPLOAD_EXTENSIONS = /\.(pdf|docx?|txt|csv|xlsx|pptx|md|markdown|json|html?|png|jpe?g|webp|tiff?|bmp|vtt|srt)$/i;
export const PLAIN_TEXT_EXTENSIONS = /\.(txt|csv|md|markdown|json|vtt|srt)$/i;
export const IMAGE_EXTENSIONS = /\.(png|jpe?g|webp|tiff?|bmp)$/i;

/** Pages accepted from one crawl, by mode. */
export const CRAWL_MODES = ['single', 'sitemap', 'domain'] as const;
export const CRAWL_MAX_PAGES = 25;

/** Embedding vectors are stored as pgvector(384). */
export const EMBEDDING_DIMENSIONS = 384;
