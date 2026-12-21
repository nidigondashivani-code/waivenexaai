import { Prisma } from '#app/prisma/generated/prisma/client.js';
import { PrismaService } from '#app/prisma/prisma.service.js';
import type { SearchHit, SearchParams } from '#app/interfaces/knowledge/knowledge.interfaces.js';

/** Hybrid (full-text + pgvector) chunk search, plus the search and retrieval logs it writes. */
export class KnowledgeSearchRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Ranks visible, indexed chunks by reciprocal rank fusion of keyword and vector candidates.
   * Keyword candidates are skipped in semantic mode; vector candidates when no vector is given.
   */
  async search(params: SearchParams): Promise<SearchHit[]> {
    const { scope, query, mode, topK, vector, model, baseId, collectionId, language, tag, attachedBaseIds, excludeKinds } = params;
    const user = scope.userId;
    const departments = [...scope.departmentIds];
    const teams = scope.teams;
    const baseAccess = attachedBaseIds
      ? Prisma.sql`b.id = ANY(${attachedBaseIds}::uuid[])`
      : Prisma.sql`(${scope.all} OR b.visibility IN ('ORGANIZATION', 'PUBLIC') OR b."ownerId" = ${user}::uuid
        OR (b.visibility = 'DEPARTMENT' AND b."departmentId" = ANY(${departments}::uuid[])))`;
    const visible = Prisma.sql`
      d."organizationId" = ${scope.organizationId}::uuid AND b."archivedAt" IS NULL AND v.status = 'INDEXED'
      AND v.revision = d."currentRevision"
      AND ${baseAccess}
      AND (${scope.all} OR d."collectionId" IS NULL OR c.visibility IN ('ORGANIZATION', 'PUBLIC') OR c."ownerId" = ${user}::uuid
        OR (c.visibility = 'DEPARTMENT' AND c."departmentId" = ANY(${departments}::uuid[]))
        OR (c.visibility = 'TEAM' AND c."teamId" = ANY(${teams}::uuid[])))
      ${baseId ? Prisma.sql`AND d."baseId" = ${baseId}::uuid` : Prisma.empty}
      ${collectionId ? Prisma.sql`AND d."collectionId" = ${collectionId}::uuid` : Prisma.empty}
      ${language ? Prisma.sql`AND d.language = ${language}` : Prisma.empty}
      ${excludeKinds?.length ? Prisma.sql`AND NOT (d.kind = ANY(${excludeKinds}::text[]))` : Prisma.empty}
      ${tag ? Prisma.sql`AND ${tag} = ANY(d.tags)` : Prisma.empty}`;
    const joins = Prisma.sql`JOIN document_versions v ON v.id = ch."versionId"
      JOIN documents d ON d.id = v."documentId" JOIN knowledge_bases b ON b.id = d."baseId"
      LEFT JOIN collections c ON c.id = d."collectionId"`;
    const candidateLimit = topK * 5;
    const empty = Prisma.sql`SELECT NULL::uuid AS id, NULL::double precision AS rank WHERE false`;
    const keyword = mode === 'semantic' ? empty : Prisma.sql`
      SELECT ch.id, ts_rank_cd(to_tsvector('simple', ch.text), websearch_to_tsquery('simple', ${query}))::double precision AS rank
      FROM chunks ch ${joins} WHERE ${visible}
      AND to_tsvector('simple', ch.text) @@ websearch_to_tsquery('simple', ${query})
      ORDER BY rank DESC, ch.id LIMIT ${candidateLimit}`;
    const semantic = !vector ? empty : Prisma.sql`
      SELECT ch.id, 1 - (e.vector <=> ${vector}::vector) AS rank
      FROM embeddings e JOIN chunks ch ON ch.id = e."chunkId" ${joins}
      WHERE ${visible} AND e.model = ${model}
      ORDER BY e.vector <=> ${vector}::vector LIMIT ${candidateLimit}`;
    const searchQuery = Prisma.sql`
      WITH terms AS (${keyword}), meaning AS (${semantic}),
      candidates AS (
        SELECT id, 1.0 / (60 + row_number() OVER (ORDER BY rank DESC, id)) AS score FROM terms
        UNION ALL
        SELECT id, 1.0 / (60 + row_number() OVER (ORDER BY rank DESC, id)) AS score FROM meaning WHERE rank > 0
      ), ranked AS (
        SELECT id, sum(score)::double precision AS score FROM candidates GROUP BY id
        ORDER BY score DESC, id LIMIT ${topK}
      )
      SELECT ch.id AS "chunkId", d.id AS "documentId", d."collectionId", d.title, d."sourceUrl",
        ch.text, v.revision, ch.ordinal, ch."startOffset", ch."endOffset", r.score
      FROM ranked r JOIN chunks ch ON ch.id = r.id ${joins} ORDER BY r.score DESC, ch.id
    `;
    if (!vector) return this.prisma.$queryRaw<SearchHit[]>(searchQuery);
    // The session setting must apply to the same connection as the query, hence the transaction.
    return this.prisma.$transaction(async (tx) => {
      // Keep walking the vector index when tenant, model or access filters reject candidates.
      await tx.$queryRaw`SELECT set_config('hnsw.iterative_scan', 'strict_order', true)`;
      return tx.$queryRaw<SearchHit[]>(searchQuery);
    });
  }

  logRetrieval(data: { organizationId: string; consumer: string; resultCount: number; latencyMs: number }) {
    return this.prisma.knowledgeRetrievalLog.create({ data });
  }

  logSearch(data: { organizationId: string; query: string; resultCount: number; documentIds: string[]; collectionIds: string[] }) {
    return this.prisma.knowledgeSearchLog.create({ data });
  }

  /** Search and retrieval figures since the given time. Top documents/collections are not access-filtered. */
  analytics(organizationId: string, since: Date) {
    const search = { organizationId, createdAt: { gte: since } };
    return Promise.all([
      this.prisma.knowledgeSearchLog.count({ where: search }),
      this.prisma.knowledgeSearchLog.count({ where: { ...search, resultCount: 0 } }),
      this.prisma.knowledgeRetrievalLog.aggregate({ where: search, _count: true, _avg: { latencyMs: true } }),
      this.prisma.knowledgeRetrievalLog.count({ where: { ...search, resultCount: 0 } }),
      this.prisma.knowledgeSearchLog.groupBy({ by: ['query'], where: search, _count: true, orderBy: { _count: { query: 'desc' } }, take: 10 }),
      this.prisma.knowledgeRetrievalLog.groupBy({ by: ['consumer'], where: search, _count: true, orderBy: { _count: { consumer: 'desc' } }, take: 10 }),
      this.prisma.$queryRaw<{ id: string; title: string; count: number }[]>`
        SELECT d.id, d.title, count(*)::int FROM search_logs s CROSS JOIN LATERAL unnest(s."documentIds") hit(id)
        JOIN documents d ON d.id = hit.id::uuid AND d."organizationId" = s."organizationId"
        WHERE s."organizationId" = ${organizationId}::uuid AND s."createdAt" >= ${since}
        GROUP BY d.id ORDER BY count(*) DESC LIMIT 10`,
      this.prisma.$queryRaw<{ id: string; name: string; count: number }[]>`
        SELECT c.id, c.name, count(*)::int FROM search_logs s CROSS JOIN LATERAL unnest(s."collectionIds") hit(id)
        JOIN collections c ON c.id = hit.id::uuid AND c."organizationId" = s."organizationId"
        WHERE s."organizationId" = ${organizationId}::uuid AND s."createdAt" >= ${since}
        GROUP BY c.id ORDER BY count(*) DESC LIMIT 10`,
    ]);
  }
}
