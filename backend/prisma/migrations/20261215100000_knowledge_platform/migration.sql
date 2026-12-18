CREATE EXTENSION IF NOT EXISTS vector;
-- CreateEnum
CREATE TYPE "KnowledgeVisibility" AS ENUM ('ORGANIZATION', 'PUBLIC', 'PRIVATE', 'TEAM', 'DEPARTMENT');

-- CreateEnum
CREATE TYPE "KnowledgeIndexStatus" AS ENUM ('QUEUED', 'PROCESSING', 'INDEXED', 'FAILED');

-- CreateTable
CREATE TABLE "knowledge_bases" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "ownerId" UUID NOT NULL,
    "departmentId" UUID,
    "visibility" "KnowledgeVisibility" NOT NULL DEFAULT 'ORGANIZATION',
    "language" TEXT NOT NULL DEFAULT 'und',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "knowledge_bases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "collections" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "baseId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "ownerId" UUID NOT NULL,
    "visibility" "KnowledgeVisibility" NOT NULL DEFAULT 'ORGANIZATION',
    "teamId" UUID,
    "departmentId" UUID,

    CONSTRAINT "collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "baseId" UUID NOT NULL,
    "collectionId" UUID,
    "title" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "language" TEXT NOT NULL DEFAULT 'und',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "currentRevision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_versions" (
    "id" UUID NOT NULL,
    "documentId" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "actorId" UUID,
    "status" "KnowledgeIndexStatus" NOT NULL DEFAULT 'QUEUED',
    "error" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "leaseToken" UUID,
    "runAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chunks" (
    "id" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "ordinal" INTEGER NOT NULL,
    "startOffset" INTEGER NOT NULL,
    "endOffset" INTEGER NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "chunks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "embeddings" (
    "chunkId" UUID NOT NULL,
    "model" TEXT NOT NULL,
    "vector" vector(384) NOT NULL,

    CONSTRAINT "embeddings_pkey" PRIMARY KEY ("chunkId","model")
);

-- CreateTable
CREATE TABLE "faq_items" (
    "documentId" UUID NOT NULL,
    "versionId" UUID NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "category" TEXT NOT NULL,

    CONSTRAINT "faq_items_pkey" PRIMARY KEY ("documentId")
);

-- CreateTable
CREATE TABLE "search_logs" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "query" TEXT NOT NULL,
    "resultCount" INTEGER NOT NULL,
    "documentIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "collectionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "search_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retrieval_logs" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "consumer" TEXT NOT NULL,
    "resultCount" INTEGER NOT NULL,
    "latencyMs" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "retrieval_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "knowledge_settings" (
    "organizationId" UUID NOT NULL,
    "embeddingModel" TEXT NOT NULL DEFAULT '',
    "chunkSize" INTEGER NOT NULL DEFAULT 1200,
    "chunkOverlap" INTEGER NOT NULL DEFAULT 150,
    "detectLanguage" BOOLEAN NOT NULL DEFAULT true,
    "enableOcr" BOOLEAN NOT NULL DEFAULT false,
    "indexingDelay" INTEGER NOT NULL DEFAULT 0,
    "retentionDays" INTEGER NOT NULL DEFAULT 90,
    "versionRetentionDays" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "knowledge_settings_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "knowledge_audit_events" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "actorId" UUID,
    "resourceId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "knowledge_audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "knowledge_bases_organizationId_archivedAt_id_idx" ON "knowledge_bases"("organizationId", "archivedAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_bases_organizationId_id_key" ON "knowledge_bases"("organizationId", "id");

-- CreateIndex
CREATE INDEX "collections_organizationId_baseId_id_idx" ON "collections"("organizationId", "baseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "collections_organizationId_baseId_id_key" ON "collections"("organizationId", "baseId", "id");

-- CreateIndex
CREATE INDEX "documents_organizationId_id_idx" ON "documents"("organizationId", "id");

-- CreateIndex
CREATE INDEX "documents_organizationId_createdAt_idx" ON "documents"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "documents_organizationId_baseId_collectionId_id_idx" ON "documents"("organizationId", "baseId", "collectionId", "id");

-- CreateIndex
CREATE INDEX "document_versions_status_runAfter_leaseUntil_idx" ON "document_versions"("status", "runAfter", "leaseUntil");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_documentId_revision_key" ON "document_versions"("documentId", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "chunks_versionId_ordinal_key" ON "chunks"("versionId", "ordinal");

-- CreateIndex
CREATE UNIQUE INDEX "faq_items_versionId_key" ON "faq_items"("versionId");

-- CreateIndex
CREATE INDEX "search_logs_organizationId_createdAt_idx" ON "search_logs"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "retrieval_logs_organizationId_createdAt_idx" ON "retrieval_logs"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "knowledge_audit_events_organizationId_createdAt_id_idx" ON "knowledge_audit_events"("organizationId", "createdAt", "id");

-- AddForeignKey
ALTER TABLE "knowledge_bases" ADD CONSTRAINT "knowledge_bases_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "collections" ADD CONSTRAINT "collections_organizationId_baseId_fkey" FOREIGN KEY ("organizationId", "baseId") REFERENCES "knowledge_bases"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_organizationId_baseId_fkey" FOREIGN KEY ("organizationId", "baseId") REFERENCES "knowledge_bases"("organizationId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_organizationId_baseId_collectionId_fkey" FOREIGN KEY ("organizationId", "baseId", "collectionId") REFERENCES "collections"("organizationId", "baseId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chunks" ADD CONSTRAINT "chunks_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "document_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "embeddings" ADD CONSTRAINT "embeddings_chunkId_fkey" FOREIGN KEY ("chunkId") REFERENCES "chunks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faq_items" ADD CONSTRAINT "faq_items_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faq_items" ADD CONSTRAINT "faq_items_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "document_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "search_logs" ADD CONSTRAINT "search_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retrieval_logs" ADD CONSTRAINT "retrieval_logs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_settings" ADD CONSTRAINT "knowledge_settings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_audit_events" ADD CONSTRAINT "knowledge_audit_events_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX knowledge_chunks_keyword_idx ON "chunks" USING GIN (to_tsvector('simple', "text"));
CREATE INDEX knowledge_embeddings_cosine_idx ON "embeddings" USING hnsw ("vector" vector_cosine_ops);
