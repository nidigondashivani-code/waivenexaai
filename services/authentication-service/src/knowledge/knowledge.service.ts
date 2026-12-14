import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { ResolvedMembership } from '../common/http/express-augment.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { boolean, choice, embed, embeddingProviders, id, integer, MAX_TEXT, object, optionalId, string, tags, url, VISIBILITIES } from './knowledge-engine.js';
import { defaults } from './knowledge-settings.js';

type Input = Record<string, unknown>;
type Resource = 'bases' | 'collections' | 'documents';
type Tx = Prisma.TransactionClient;

interface Scope {
  organizationId: string;
  userId: string | null;
  departmentId: string | null;
  teams: string[];
}

interface SearchHit {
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

const pageSize = 50;
const versionSummary = { id: true, revision: true, status: true, error: true, actorId: true, createdAt: true, bytes: true } as const;

@Injectable()
export class KnowledgeService {
  constructor(private readonly db: PrismaService) {}

  private async scope(member: ResolvedMembership): Promise<Scope> {
    if (!member.userId) return { organizationId: member.organizationId, userId: null, departmentId: null, teams: [] };
    const [membership, teams] = await Promise.all([
      this.db.membership.findUnique({ where: { userId_organizationId: { userId: member.userId, organizationId: member.organizationId } } }),
      this.db.teamMember.findMany({ where: { userId: member.userId, team: { organizationId: member.organizationId } }, select: { teamId: true } }),
    ]);
    return { organizationId: member.organizationId, userId: member.userId, departmentId: membership?.departmentId ?? null, teams: teams.map((t) => t.teamId) };
  }

  private baseFilter(scope: Scope, archived = false): Prisma.KnowledgeBaseWhereInput {
    return {
      organizationId: scope.organizationId, ...(archived ? {} : { archivedAt: null }),
      OR: [
        { visibility: { in: ['ORGANIZATION', 'PUBLIC'] } },
        ...(scope.userId ? [{ ownerId: scope.userId }] : []),
        ...(scope.departmentId ? [{ visibility: 'DEPARTMENT' as const, departmentId: scope.departmentId }] : []),
      ],
    };
  }

  private collectionFilter(scope: Scope): Prisma.KnowledgeCollectionWhereInput {
    return {
      OR: [
        { visibility: { in: ['ORGANIZATION', 'PUBLIC'] } },
        ...(scope.userId ? [{ ownerId: scope.userId }] : []),
        ...(scope.departmentId ? [{ visibility: 'DEPARTMENT' as const, departmentId: scope.departmentId }] : []),
        { visibility: 'TEAM', teamId: { in: scope.teams } },
      ],
    };
  }

  private documentFilter(scope: Scope, archived = false): Prisma.KnowledgeDocumentWhereInput {
    return { organizationId: scope.organizationId, base: this.baseFilter(scope, archived),
      OR: [{ collectionId: null }, { collection: this.collectionFilter(scope) }] };
  }

  async list(member: ResolvedMembership, resource: Resource, after?: string, kind?: string) {
    const scope = await this.scope(member);
    const paging = { ...(after ? { whereId: { gt: id(after) } } : {}), take: pageSize + 1 };
    const orderBy = { id: 'asc' as const };
    const rows = resource === 'bases'
      ? await this.db.knowledgeBase.findMany({ where: { ...this.baseFilter(scope, true), id: paging.whereId }, orderBy, take: paging.take })
      : resource === 'collections'
        ? await this.db.knowledgeCollection.findMany({
          where: { base: this.baseFilter(scope), ...this.collectionFilter(scope), id: paging.whereId }, orderBy, take: paging.take,
        })
        : await this.db.knowledgeDocument.findMany({
          where: { ...this.documentFilter(scope), id: paging.whereId, ...(kind === 'faq' ? { kind: 'faq' } : {}) },
          orderBy, take: paging.take, include: { faq: true, versions: { orderBy: { revision: 'desc' }, take: 1, select: versionSummary } },
        });
    return { items: rows.slice(0, pageSize), next: rows.length > pageSize ? rows[pageSize - 1]!.id : null };
  }

  private async base(scope: Scope, baseId: string, archived = false) {
    const row = await this.db.knowledgeBase.findFirst({ where: { ...this.baseFilter(scope, archived), id: baseId } });
    if (!row) throw new NotFoundException('Knowledge base not found.');
    return row;
  }

  private async collection(scope: Scope, collectionId: string, baseId?: string) {
    const row = await this.db.knowledgeCollection.findFirst({
      where: { ...this.collectionFilter(scope), id: collectionId, baseId, base: this.baseFilter(scope) },
    });
    if (!row) throw new NotFoundException('Collection not found.');
    return row;
  }

  private async document(scope: Scope, documentId: string) {
    const row = await this.db.knowledgeDocument.findFirst({ where: { ...this.documentFilter(scope), id: documentId }, include: { faq: true } });
    if (!row) throw new NotFoundException('Document not found.');
    return row;
  }

  async assertDestination(member: ResolvedMembership, input: Input, documentId?: string) {
    this.actor(member);
    const scope = await this.scope(member);
    const previous = documentId ? await this.document(scope, documentId) : null;
    const base = await this.base(scope, previous?.baseId ?? id(input.baseId));
    const collectionId = input.collectionId === undefined ? previous?.collectionId : optionalId(input.collectionId);
    if (collectionId) await this.collection(scope, collectionId, base.id);
  }

  private actor(member: ResolvedMembership) {
    if (!member.userId) throw new ForbiddenException('Use a user session or personal access token for knowledge changes.');
    return member.userId;
  }

  private audit(tx: Tx, member: ResolvedMembership, resourceId: string, action: string) {
    return tx.knowledgeAuditEvent.create({ data: { organizationId: member.organizationId, actorId: member.userId, resourceId, action } });
  }

  async saveBase(member: ResolvedMembership, input: Input, baseId?: string) {
    const scope = await this.scope(member);
    const previous = baseId ? await this.base(scope, baseId, true) : null;
    const visibility = choice(input.visibility, VISIBILITIES.filter((v) => v !== 'TEAM'), previous?.visibility as Exclude<typeof VISIBILITIES[number], 'TEAM'> ?? 'ORGANIZATION');
    const ownerId = input.ownerId === undefined ? previous?.ownerId ?? this.actor(member) : id(input.ownerId);
    const departmentId = input.departmentId === undefined ? previous?.departmentId ?? null : optionalId(input.departmentId);
    if ((visibility === 'DEPARTMENT' && !departmentId) ||
        (departmentId && !await this.db.department.count({ where: { id: departmentId, organizationId: scope.organizationId } }))) {
      throw new BadRequestException('Select a department in this organization.');
    }
    if (!await this.db.membership.count({ where: { userId: ownerId, organizationId: scope.organizationId, status: 'ACTIVE' } })) {
      throw new BadRequestException('Select an active organization member as owner.');
    }
    this.actor(member);
    const data = {
      name: string(input.name, 160, previous?.name), description: input.description === '' ? '' : string(input.description, 4000, previous?.description ?? ''),
      visibility, ownerId, departmentId, language: string(input.language, 40, previous?.language ?? 'und'),
      tags: tags(input.tags, previous?.tags), archivedAt: boolean(input.archived, !!previous?.archivedAt) ? previous?.archivedAt ?? new Date() : null,
    };
    return this.db.$transaction(async (tx) => {
      const row = previous
        ? await tx.knowledgeBase.update({ where: { id: previous.id }, data })
        : await tx.knowledgeBase.create({ data: { ...data, organizationId: scope.organizationId } });
      await this.audit(tx, member, row.id, previous ? 'base.updated' : 'base.created');
      return row;
    });
  }

  async saveCollection(member: ResolvedMembership, input: Input, collectionId?: string) {
    const scope = await this.scope(member);
    const previous = collectionId ? await this.collection(scope, collectionId) : null;
    const baseId = previous?.baseId ?? id(input.baseId);
    await this.base(scope, baseId);
    const visibility = choice(input.visibility, VISIBILITIES, previous?.visibility ?? 'ORGANIZATION');
    const departmentId = visibility === 'DEPARTMENT' ? optionalId(input.departmentId ?? previous?.departmentId) : null;
    const teamId = visibility === 'TEAM' ? optionalId(input.teamId ?? previous?.teamId) : null;
    if (visibility === 'DEPARTMENT' && (!departmentId || !await this.db.department.count({ where: { id: departmentId, organizationId: scope.organizationId } }))) {
      throw new BadRequestException('Select a department in this organization.');
    }
    if (visibility === 'TEAM' && (!teamId || !await this.db.team.count({ where: { id: teamId, organizationId: scope.organizationId } }))) {
      throw new BadRequestException('Select a team in this organization.');
    }
    const actorId = this.actor(member);
    const data = { name: string(input.name, 160, previous?.name), visibility, departmentId, teamId };
    return this.db.$transaction(async (tx) => {
      const row = previous
        ? await tx.knowledgeCollection.update({ where: { id: previous.id }, data })
        : await tx.knowledgeCollection.create({ data: { ...data, baseId, ownerId: actorId, organizationId: scope.organizationId } });
      await this.audit(tx, member, row.id, previous ? 'collection.updated' : 'collection.created');
      return row;
    });
  }

  async remove(member: ResolvedMembership, resource: Resource, resourceId: string) {
    const scope = await this.scope(member);
    this.actor(member);
    if (resource === 'bases') await this.base(scope, resourceId, true);
    else if (resource === 'collections') await this.collection(scope, resourceId);
    else await this.document(scope, resourceId);
    await this.db.$transaction(async (tx) => {
      if (resource === 'bases') await tx.knowledgeBase.delete({ where: { id: resourceId } });
      else if (resource === 'collections') await tx.knowledgeCollection.delete({ where: { id: resourceId } });
      else await tx.knowledgeDocument.delete({ where: { id: resourceId } });
      await this.audit(tx, member, resourceId, `${resource}.deleted`);
    });
    return { deleted: true };
  }

  async documentDetails(member: ResolvedMembership, documentId: string, revision?: number, after?: number) {
    const document = await this.document(await this.scope(member), documentId);
    const [version, versions] = await Promise.all([
      this.db.knowledgeDocumentVersion.findUnique({
        where: { documentId_revision: { documentId, revision: revision ?? document.currentRevision } },
        include: { chunks: { where: { ordinal: { gt: after ?? -1 } }, orderBy: { ordinal: 'asc' }, take: 51 } },
      }),
      this.db.knowledgeDocumentVersion.findMany({ where: { documentId }, orderBy: { revision: 'desc' }, take: 100, select: versionSummary }),
    ]);
    if (!version) throw new NotFoundException('Document revision not found.');
    const { leaseToken, leaseUntil, chunks, ...summary } = version;
    return { document, version: { ...summary, chunks: chunks.slice(0, 50) }, versions, nextChunk: chunks.length > 50 ? chunks[49]!.ordinal : null };
  }

  async saveDocument(member: ResolvedMembership, input: Input, documentId?: string) {
    const scope = await this.scope(member);
    const actorId = this.actor(member);
    const previous = documentId ? await this.document(scope, documentId) : null;
    const base = await this.base(scope, previous?.baseId ?? id(input.baseId));
    const collectionId = input.collectionId === undefined ? previous?.collectionId ?? null : optionalId(input.collectionId);
    if (collectionId) await this.collection(scope, collectionId, base.id);
    const kind = previous?.kind ?? choice(input.kind, ['document', 'website', 'faq', 'audio-transcript', 'video-transcript'], 'document');
    const faq = kind === 'faq' ? {
      question: string(input.question, 1000, previous?.faq?.question), answer: string(input.answer, 50_000, previous?.faq?.answer),
      category: string(input.category, 160, previous?.faq?.category ?? 'General'),
    } : null;
    const text = faq ? JSON.stringify(faq) : input.text === undefined && previous ? undefined : string(input.text, MAX_TEXT);
    const settings = await this.settings(member);
    const data = {
      title: faq?.question ?? string(input.title, 240, previous?.title),
      collectionId, tags: tags(input.tags, previous?.tags),
      language: string(input.language, 40, previous?.language ?? base.language),
      sourceUrl: input.sourceUrl === undefined ? previous?.sourceUrl ?? null : input.sourceUrl ? url(input.sourceUrl) : null,
      ...(input.metadata === undefined ? {} : { metadata: object(input.metadata) as Prisma.InputJsonObject }),
    };
    return this.db.$transaction(async (tx) => {
      const document = previous
        ? await tx.knowledgeDocument.update({ where: { id: previous.id }, data: {
          ...data, ...(text === undefined ? {} : { currentRevision: { increment: 1 } }),
        } })
        : await tx.knowledgeDocument.create({ data: { ...data, kind, baseId: base.id, organizationId: scope.organizationId } });
      if (text !== undefined) {
        const version = await tx.knowledgeDocumentVersion.create({ data: {
          documentId: document.id, revision: document.currentRevision, actorId, text,
          bytes: Buffer.byteLength(text), runAfter: new Date(Date.now() + settings.indexingDelay * 60_000),
        } });
        if (faq) await tx.knowledgeFaq.upsert({
          where: { documentId: document.id }, update: { ...faq, versionId: version.id },
          create: { ...faq, versionId: version.id, documentId: document.id },
        });
      }
      await this.audit(tx, member, document.id, previous ? 'document.updated' : 'document.created');
      return document;
    });
  }

  async revisionAction(member: ResolvedMembership, documentId: string, revision: number, action: 'rollback' | 'retry') {
    this.actor(member);
    const row = await this.document(await this.scope(member), documentId);
    return this.db.$transaction(async (tx) => {
      const version = await tx.knowledgeDocumentVersion.findUnique({ where: { documentId_revision: { documentId, revision } } });
      if (!version) throw new NotFoundException('Document revision not found.');
      if (action === 'retry') {
        const retries = await tx.knowledgeDocumentVersion.updateMany({
          where: { id: version.id, status: { in: ['FAILED', 'INDEXED'] } },
          data: { status: 'QUEUED', runAfter: new Date(), error: null },
        });
        if (!retries.count) throw new BadRequestException('Only failed or indexed revisions can be queued again.');
      } else {
        if (version.status !== 'INDEXED') throw new BadRequestException('Choose an indexed revision.');
        // Append a version so history stays monotonic, including after a rollback.
        const faq = row.kind === 'faq' ? JSON.parse(version.text) as { question: string; answer: string; category: string } : null;
        const document = await tx.knowledgeDocument.update({
          where: { id: documentId },
          data: { currentRevision: { increment: 1 }, ...(faq ? { title: faq.question } : {}) },
        });
        const copy = await tx.knowledgeDocumentVersion.create({ data: {
          documentId, revision: document.currentRevision, actorId: member.userId, bytes: version.bytes, text: version.text,
        } });
        if (faq) await tx.knowledgeFaq.update({ where: { documentId }, data: { ...faq, versionId: copy.id } });
      }
      await this.audit(tx, member, documentId, `document.${action}`);
      return { accepted: true };
    });
  }

  async settings(member: ResolvedMembership) {
    return await this.db.knowledgeSettings.findUnique({ where: { organizationId: member.organizationId } }) ?? defaults;
  }

  async updateSettings(member: ResolvedMembership, input: Input) {
    this.actor(member);
    const previous = await this.settings(member);
    const embeddingModel = choice(input.embeddingModel, ['', ...embeddingProviders().map((p) => p.id)], previous.embeddingModel);
    const chunkSize = integer(input.chunkSize, 250, 10_000, previous.chunkSize);
    const chunkOverlap = integer(input.chunkOverlap, 0, chunkSize - 25, previous.chunkOverlap);
    if (chunkOverlap >= chunkSize - 24) throw new BadRequestException('Chunk overlap must leave at least 25 characters of progress.');
    const data = {
      embeddingModel, chunkSize, chunkOverlap, detectLanguage: boolean(input.detectLanguage, previous.detectLanguage),
      enableOcr: boolean(input.enableOcr, previous.enableOcr),
      indexingDelay: integer(input.indexingDelay, 0, 10_080, previous.indexingDelay),
      retentionDays: integer(input.retentionDays, 1, 3650, previous.retentionDays),
      versionRetentionDays: integer(input.versionRetentionDays, 0, 3650, previous.versionRetentionDays),
    };
    return this.db.$transaction(async (tx) => {
      const result = await tx.knowledgeSettings.upsert({ where: { organizationId: member.organizationId }, update: data,
        create: { ...data, organizationId: member.organizationId } });
      await this.audit(tx, member, member.organizationId, 'settings.updated');
      return result;
    });
  }

  models() {
    return embeddingProviders().map(({ id, model }) => ({ id, model, dimensions: 384 }));
  }

  async search(member: ResolvedMembership, input: Input, retrieve = false) {
    const started = performance.now();
    const scope = await this.scope(member);
    const query = string(input.query, 1000);
    const consumer = string(input.consumer, 80, 'dashboard');
    const topK = integer(input.topK, 1, 50, 8);
    const mode = choice(input.mode, ['keyword', 'semantic', 'hybrid'], 'hybrid');
    const settings = await this.settings(member);
    const model = settings.embeddingModel;
    if (mode === 'semantic' && !model) throw new BadRequestException('Select an embedding model to run semantic search.');
    const [vector] = mode !== 'keyword' && model ? await embed(model, [query]) : [];
    const baseId = optionalId(input.baseId);
    const collectionId = optionalId(input.collectionId);
    const language = input.language ? string(input.language, 40) : null;
    const tag = input.tag ? string(input.tag, 64) : null;
    const user = scope.userId;
    const department = scope.departmentId;
    const teams = scope.teams;
    const visible = Prisma.sql`
      d."organizationId" = ${scope.organizationId}::uuid AND b."archivedAt" IS NULL AND v.status = 'INDEXED'
      AND v.revision = d."currentRevision"
      AND (b.visibility IN ('ORGANIZATION', 'PUBLIC') OR b."ownerId" = ${user}::uuid
        OR (b.visibility = 'DEPARTMENT' AND b."departmentId" = ${department}::uuid))
      AND (d."collectionId" IS NULL OR c.visibility IN ('ORGANIZATION', 'PUBLIC') OR c."ownerId" = ${user}::uuid
        OR (c.visibility = 'DEPARTMENT' AND c."departmentId" = ${department}::uuid)
        OR (c.visibility = 'TEAM' AND c."teamId" = ANY(${teams}::uuid[])))
      ${baseId ? Prisma.sql`AND d."baseId" = ${baseId}::uuid` : Prisma.empty}
      ${collectionId ? Prisma.sql`AND d."collectionId" = ${collectionId}::uuid` : Prisma.empty}
      ${language ? Prisma.sql`AND d.language = ${language}` : Prisma.empty}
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
    const hits = vector
      ? await this.db.$transaction(async (tx) => {
        // Keep walking the vector index when tenant, model or access filters reject candidates.
        await tx.$queryRaw`SELECT set_config('hnsw.iterative_scan', 'strict_order', true)`;
        return tx.$queryRaw<SearchHit[]>(searchQuery);
      })
      : await this.db.$queryRaw<SearchHit[]>(searchQuery);
    const latencyMs = Math.round(performance.now() - started);
    if (retrieve) {
      await this.db.knowledgeRetrievalLog.create({ data: { organizationId: scope.organizationId, consumer, resultCount: hits.length, latencyMs } });
    } else {
      await this.db.knowledgeSearchLog.create({ data: {
        organizationId: scope.organizationId, query, resultCount: hits.length,
        documentIds: [...new Set(hits.map((hit) => hit.documentId))],
        collectionIds: [...new Set(hits.flatMap((hit) => hit.collectionId ? [hit.collectionId] : []))],
      } });
    }
    return { hits, latencyMs, effectiveMode: mode === 'hybrid' && !vector ? 'keyword' : mode };
  }

  async dashboard(member: ResolvedMembership) {
    const scope = await this.scope(member);
    const where = this.documentFilter(scope);
    const indexed = { document: where, status: 'INDEXED' as const };
    const [bases, versions, latest, languages, storage, queue, indexedDocuments] = await Promise.all([
      this.db.knowledgeBase.count({ where: this.baseFilter(scope) }),
      this.db.knowledgeDocumentVersion.groupBy({ by: ['status'], where: { document: where }, _count: true }),
      this.db.knowledgeDocument.findMany({ where, orderBy: { createdAt: 'desc' }, take: 8, select: { id: true, title: true, createdAt: true } }),
      this.db.knowledgeDocument.groupBy({ by: ['language'], where, _count: true, orderBy: { _count: { language: 'desc' } }, take: 20 }),
      this.db.knowledgeDocumentVersion.aggregate({ where: { document: where }, _sum: { bytes: true } }),
      this.db.knowledgeDocumentVersion.findMany({ where: { document: where, status: { in: ['QUEUED', 'PROCESSING', 'FAILED'] } },
        orderBy: { createdAt: 'desc' }, take: 12, select: { ...versionSummary, document: { select: { id: true, title: true } } } }),
      this.db.knowledgeDocument.count({ where: { ...where, versions: { some: indexed } } }),
    ]);
    return { bases, versions, latest, languages, storageBytes: storage._sum.bytes ?? 0, queue, indexedDocuments };
  }

  async analytics(member: ResolvedMembership) {
    const organizationId = member.organizationId;
    const since = new Date(Date.now() - 30 * 86_400_000);
    const search = { organizationId, createdAt: { gte: since } };
    const [searches, failedSearches, retrievals, failedRetrievals, topics, usage, documents, collections] = await Promise.all([
      this.db.knowledgeSearchLog.count({ where: search }),
      this.db.knowledgeSearchLog.count({ where: { ...search, resultCount: 0 } }),
      this.db.knowledgeRetrievalLog.aggregate({ where: search, _count: true, _avg: { latencyMs: true } }),
      this.db.knowledgeRetrievalLog.count({ where: { ...search, resultCount: 0 } }),
      this.db.knowledgeSearchLog.groupBy({ by: ['query'], where: search, _count: true, orderBy: { _count: { query: 'desc' } }, take: 10 }),
      this.db.knowledgeRetrievalLog.groupBy({ by: ['consumer'], where: search, _count: true, orderBy: { _count: { consumer: 'desc' } }, take: 10 }),
      this.db.$queryRaw<{ id: string; title: string; count: number }[]>`
        SELECT d.id, d.title, count(*)::int FROM search_logs s CROSS JOIN LATERAL unnest(s."documentIds") hit(id)
        JOIN documents d ON d.id = hit.id::uuid AND d."organizationId" = s."organizationId"
        WHERE s."organizationId" = ${organizationId}::uuid AND s."createdAt" >= ${since}
        GROUP BY d.id ORDER BY count(*) DESC LIMIT 10`,
      this.db.$queryRaw<{ id: string; name: string; count: number }[]>`
        SELECT c.id, c.name, count(*)::int FROM search_logs s CROSS JOIN LATERAL unnest(s."collectionIds") hit(id)
        JOIN collections c ON c.id = hit.id::uuid AND c."organizationId" = s."organizationId"
        WHERE s."organizationId" = ${organizationId}::uuid AND s."createdAt" >= ${since}
        GROUP BY c.id ORDER BY count(*) DESC LIMIT 10`,
    ]);
    const scope = await this.scope(member);
    const [visibleDocuments, visibleCollections] = await Promise.all([
      this.db.knowledgeDocument.findMany({ where: { ...this.documentFilter(scope), id: { in: documents.map((item) => item.id) } }, select: { id: true } }),
      this.db.knowledgeCollection.findMany({ where: { ...this.collectionFilter(scope), base: this.baseFilter(scope), id: { in: collections.map((item) => item.id) } }, select: { id: true } }),
    ]);
    return { searches, failedSearches, retrievals: retrievals._count, failedRetrievals, latencyMs: retrievals._avg.latencyMs,
      topics, usage, documents: documents.filter((item) => visibleDocuments.some(({ id }) => id === item.id)),
      collections: collections.filter((item) => visibleCollections.some(({ id }) => id === item.id)) };
  }

  async auditHistory(member: ResolvedMembership, documentId: string) {
    await this.document(await this.scope(member), documentId);
    return this.db.knowledgeAuditEvent.findMany({ where: { organizationId: member.organizationId, resourceId: documentId },
      orderBy: { createdAt: 'desc' }, take: 100 });
  }
}
