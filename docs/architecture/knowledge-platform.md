# Knowledge Platform

The Knowledge Platform is the source of organizational documents, FAQs, and cited passages for AI modules. The Nest module exports `KnowledgeService`. The web module exports `searchKnowledge` and `retrieveKnowledgeContext` from `modules/knowledge-platform/shared/api`. Service clients use the HTTP API with a scoped organization key or an authenticated session.

## Run with PostgreSQL

1. Start the Foundation API dependencies using the repo's Docker Compose configuration. The PostgreSQL image includes pgvector. Existing PostgreSQL installations must have permission to enable the `vector` extension before applying the Knowledge migration.
2. Configure the Foundation API environment and apply migrations with `npm run prisma:deploy -w @wavenexa/authentication-service`. Set `KNOWLEDGE_INDEXER_ENABLED=true` on workers. Workers can share the database queue. For the local Compose ingestion service, set `KNOWLEDGE_EXTRACTOR_URL=http://127.0.0.1:4101/extract` and `KNOWLEDGE_CRAWLER_URL=http://127.0.0.1:4101/crawl`. The full-stack Compose file sets these automatically.
3. Start the Foundation API, and set `NEXT_PUBLIC_AUTH_PROVIDER=api` and `NEXT_PUBLIC_DATA_SOURCE=api` in the web environment. Start the web app and open `/dashboard/knowledge`. The web alias `/api/knowledge/*` proxies to the Foundation API, using `KNOWLEDGE_API_ORIGIN` when configured. Include the Foundation API version prefix in that upstream URL.

`knowledge:read` permits viewing and retrieving material the caller can access. `knowledge:manage` permits editing and ingestion, and `knowledge:analytics` permits reading organization search queries and metrics. An organization API key can retrieve organization-visible material. Department, team, and owner access require a user principal. Public collections are discoverable within the authenticated organization. Base and collection rules both apply.

## HTTP API

The Foundation API routes are relative to `/api/v1/knowledge`. The web alias exposes the same routes under `/api/knowledge`. Send `x-organization-id` with a bearer token, or authenticate with an organization-bound `x-api-key`.

| Method | Route | Purpose |
| --- | --- | --- |
| GET, POST | `/bases`, `/collections`, `/documents` | List or create. Lists accept an `after` cursor. Documents accept `kind=faq`. |
| PATCH, DELETE | `/bases/:id`, `/collections/:id`, `/documents/:id` | Update or remove. Set `archived` on a base to exclude it from retrieval. |
| GET | `/documents/:id` | Preview a version and chunk page. Uses optional `revision` and `afterChunk`. |
| GET | `/documents/:id/audit` | Document change history. |
| POST | `/documents/:id/revisions/:revision/retry`, `/documents/:id/revisions/:revision/rollback` | Reindex a revision or restore its content as a new version. |
| POST | `/upload` | Multipart upload with `file`, `baseId`, optional `collectionId`, and optional `documentId` for replacement. |
| POST | `/crawl` | Create documents from a URL, sitemap, or domain crawl. |
| POST | `/search`, `/retrieve` | Return ranked chunks, source information, and versioned citation offsets. |
| GET | `/dashboard`, `/analytics`, `/models` | Processing metrics, usage analytics, and configured model IDs. |
| GET, PUT | `/settings` | Read or change indexing and retention defaults. |

Search and retrieval accept `query`, `topK` (1–50), `mode` (keyword, semantic, hybrid), and optional `baseId`, `collectionId`, `language`, `tag`, and `consumer`. Pass a stable consumer such as `voice`, `workflow` or `crm` to retrieval. Results contain untrusted source text. Keep it in the retrieval context when passing it to a model. A Voice demo source can target Knowledge Platform documents tagged `voice-source:<source ID>`.

## Providers and ingestion

- `KNOWLEDGE_EMBEDDING_PROVIDERS` is a JSON array of provider ID, endpoint, model, and optional credential environment-variable name. Endpoints use an embeddings request and response with indexed floats and support 384 dimensions. Use a stable provider ID per model version. With no default model, keyword search works and hybrid uses keyword ranking.
- `KNOWLEDGE_EXTRACTOR_URL` accepts multipart `file`, `ocr`, and `detectLanguage` and returns JSON with `text` and optional `language`. The bundled ingestion service extracts PDF, DOCX and HTML and runs English OCR on supported images. TXT, CSV, Markdown, SRT, and VTT load directly. The service stores extracted text and original file metadata, with uploads capped at 20 MiB and extracted text capped at 500,000 characters.
- `KNOWLEDGE_CRAWLER_URL` accepts JSON with `url`, `mode` (single, sitemap, domain), and `maxPages` (up to 25). It returns `{ "pages": [{ "url": "...", "title": "...", "text": "..." }] }`. Run the crawler as a separately isolated adapter that enforces public-only network egress, including redirects and DNS resolution. The Foundation API validates returned hosts and avoids fetching user-supplied URLs itself.
- Set `KNOWLEDGE_INGESTION_TOKEN` for adapters that require a bearer token.

Indexing uses database leases and chunk transactions, with PostgreSQL full-text and HNSW cosine indexes for keyword and vector candidates. Hybrid ranking merges candidate lists by reciprocal rank. A revision becomes searchable once indexing completes. Changing the default model or chunking settings applies to future jobs. Reindex existing revisions to rebuild their chunks and vectors under the new settings. Workers enforce retention for search logs, retrieval logs, and optionally superseded document revisions. Validate filtered vector recall, queue throughput, and analytics query cost with representative tenant sizes before selecting a production capacity target.
