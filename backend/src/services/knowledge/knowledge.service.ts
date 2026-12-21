import type { SubscriptionGuard } from '#app/services/billing/subscription-guard.js';
import { BadRequestException, ForbiddenException, NotFoundException } from '#app/utils/http-exceptions.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import type { ResolvedMembership } from '#app/types/express-augment.js';
import { type Transaction, UnitOfWork } from '#app/prisma/unit-of-work.js';
import { DOCUMENT_KINDS, EMBEDDING_DIMENSIONS, MAX_TEXT, PAGE_SIZE, VISIBILITIES } from '#app/constants/knowledge/knowledge.constants.js';
import { defaults } from '#app/constants/knowledge/knowledge-settings.defaults.js';
import type { Input, KnowledgeSettingsValues, Resource, Scope } from '#app/interfaces/knowledge/knowledge.interfaces.js';
import { EmbeddingClient } from '#app/services/knowledge/providers/embedding.client.js';
import { KnowledgeAuditRepository } from '#app/repositories/knowledge/knowledge-audit.repository.js';
import { KnowledgeBasesRepository } from '#app/repositories/knowledge/knowledge-bases.repository.js';
import { KnowledgeCollectionsRepository } from '#app/repositories/knowledge/knowledge-collections.repository.js';
import { KnowledgeDirectoryRepository } from '#app/repositories/knowledge/knowledge-directory.repository.js';
import { KnowledgeDocumentsRepository } from '#app/repositories/knowledge/knowledge-documents.repository.js';
import { KnowledgeSearchRepository } from '#app/repositories/knowledge/knowledge-search.repository.js';
import { KnowledgeSettingsRepository } from '#app/repositories/knowledge/knowledge-settings.repository.js';
import { boolean, choice, id, integer, object, optionalId, string, tags, url } from '#app/validators/knowledge/knowledge.validators.js';

/**
 * Knowledge bases, collections and documents (with revisions and FAQs), search, settings, dashboard
 * and analytics. Every read is limited to what the caller's scope (organization, department, teams,
 * ownership) may see; every write is audited in the same transaction.
 */
export class KnowledgeService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly directory: KnowledgeDirectoryRepository,
    private readonly bases: KnowledgeBasesRepository,
    private readonly collections: KnowledgeCollectionsRepository,
    private readonly documents: KnowledgeDocumentsRepository,
    private readonly auditLog: KnowledgeAuditRepository,
    private readonly settingsStore: KnowledgeSettingsRepository,
    private readonly searchIndex: KnowledgeSearchRepository,
    private readonly embeddings: EmbeddingClient,
    private readonly subscriptions?: SubscriptionGuard,
  ) {}

  private async scope(member: ResolvedMembership): Promise<Scope> {
    if (!member.userId) return { organizationId: member.organizationId, userId: null, departmentId: null, teams: [] };
    const [membership, teams] = await this.directory.membershipAndTeams(member.organizationId, member.userId);
    return { organizationId: member.organizationId, userId: member.userId, departmentId: membership?.departmentId ?? null, teams: teams.map((t) => t.teamId) };
  }

  async list(member: ResolvedMembership, resource: Resource, after?: string, kind?: string) {
    const scope = await this.scope(member);
    const cursor = after ? { gt: id(after) } : undefined;
    const take = PAGE_SIZE + 1;
    const rows = resource === 'bases'
      ? await this.bases.findPage(scope, cursor, take)
      : resource === 'collections'
        ? await this.collections.findPage(scope, cursor, take)
        : await this.documents.findPage(scope, cursor, take, kind);
    return { items: rows.slice(0, PAGE_SIZE), next: rows.length > PAGE_SIZE ? rows[PAGE_SIZE - 1]!.id : null };
  }

  private async base(scope: Scope, baseId: string, archived = false) {
    const row = await this.bases.findVisible(scope, baseId, archived);
    if (!row) throw new NotFoundException('Knowledge base not found.');
    return row;
  }

  private async collection(scope: Scope, collectionId: string, baseId?: string) {
    const row = await this.collections.findVisible(scope, collectionId, baseId);
    if (!row) throw new NotFoundException('Collection not found.');
    return row;
  }

  private async document(scope: Scope, documentId: string) {
    const row = await this.documents.findVisible(scope, documentId);
    if (!row) throw new NotFoundException('Document not found.');
    return row;
  }

  /** Checks the caller may write a document into the given base/collection (or the document's current one). */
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

  private audit(tx: Transaction, member: ResolvedMembership, resourceId: string, action: string) {
    return this.auditLog.record({ organizationId: member.organizationId, actorId: member.userId, resourceId, action }, tx);
  }

  async saveBase(member: ResolvedMembership, input: Input, baseId?: string) {
    const scope = await this.scope(member);
    const previous = baseId ? await this.base(scope, baseId, true) : null;
    const visibility = choice(input.visibility, VISIBILITIES.filter((v) => v !== 'TEAM'), previous?.visibility as Exclude<typeof VISIBILITIES[number], 'TEAM'> ?? 'ORGANIZATION');
    const ownerId = input.ownerId === undefined ? previous?.ownerId ?? this.actor(member) : id(input.ownerId);
    const departmentId = input.departmentId === undefined ? previous?.departmentId ?? null : optionalId(input.departmentId);
    if ((visibility === 'DEPARTMENT' && !departmentId) ||
        (departmentId && !await this.directory.departmentExists(scope.organizationId, departmentId))) {
      throw new BadRequestException('Select a department in this organization.');
    }
    if (!await this.directory.isActiveMember(scope.organizationId, ownerId)) {
      throw new BadRequestException('Select an active organization member as owner.');
    }
    this.actor(member);
    const data = {
      name: string(input.name, 160, previous?.name), description: input.description === '' ? '' : string(input.description, 4000, previous?.description ?? ''),
      visibility, ownerId, departmentId, language: string(input.language, 40, previous?.language ?? 'und'),
      tags: tags(input.tags, previous?.tags), archivedAt: boolean(input.archived, !!previous?.archivedAt) ? previous?.archivedAt ?? new Date() : null,
    };
    return this.uow.run(async (tx) => {
      const row = previous
        ? await this.bases.update(previous.id, data, tx)
        : await this.bases.create({ ...data, organizationId: scope.organizationId }, tx);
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
    if (visibility === 'DEPARTMENT' && (!departmentId || !await this.directory.departmentExists(scope.organizationId, departmentId))) {
      throw new BadRequestException('Select a department in this organization.');
    }
    if (visibility === 'TEAM' && (!teamId || !await this.directory.teamExists(scope.organizationId, teamId))) {
      throw new BadRequestException('Select a team in this organization.');
    }
    const actorId = this.actor(member);
    const data = { name: string(input.name, 160, previous?.name), visibility, departmentId, teamId };
    return this.uow.run(async (tx) => {
      const row = previous
        ? await this.collections.update(previous.id, data, tx)
        : await this.collections.create({ ...data, baseId, ownerId: actorId, organizationId: scope.organizationId }, tx);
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
    await this.uow.run(async (tx) => {
      if (resource === 'bases') await this.bases.delete(resourceId, tx);
      else if (resource === 'collections') await this.collections.delete(resourceId, tx);
      else await this.documents.delete(resourceId, tx);
      await this.audit(tx, member, resourceId, `${resource}.deleted`);
    });
    return { deleted: true };
  }

  async documentDetails(member: ResolvedMembership, documentId: string, revision?: number, after?: number) {
    const document = await this.document(await this.scope(member), documentId);
    const [version, versions] = await Promise.all([
      this.documents.findVersionWithChunks(documentId, revision ?? document.currentRevision, after),
      this.documents.listVersions(documentId),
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
    const kind = previous?.kind ?? choice(input.kind, DOCUMENT_KINDS, 'document');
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
    return this.uow.run(async (tx) => {
      const document = previous
        ? await this.documents.update(previous.id, {
          ...data, ...(text === undefined ? {} : { currentRevision: { increment: 1 } }),
        }, tx)
        : await this.documents.create({ ...data, kind, baseId: base.id, organizationId: scope.organizationId }, tx);
      if (text !== undefined) {
        const version = await this.documents.createVersion({
          documentId: document.id, revision: document.currentRevision, actorId, text,
          bytes: Buffer.byteLength(text), runAfter: new Date(Date.now() + settings.indexingDelay * 60_000),
        }, tx);
        if (faq) await this.documents.upsertFaq(document.id, faq, version.id, tx);
      }
      await this.audit(tx, member, document.id, previous ? 'document.updated' : 'document.created');
      return document;
    });
  }

  async revisionAction(member: ResolvedMembership, documentId: string, revision: number, action: 'rollback' | 'retry') {
    this.actor(member);
    const row = await this.document(await this.scope(member), documentId);
    return this.uow.run(async (tx) => {
      const version = await this.documents.findVersion(documentId, revision, tx);
      if (!version) throw new NotFoundException('Document revision not found.');
      if (action === 'retry') {
        if (!await this.documents.requeueVersion(version.id, tx)) {
          throw new BadRequestException('Only failed or indexed revisions can be queued again.');
        }
      } else {
        if (version.status !== 'INDEXED') throw new BadRequestException('Choose an indexed revision.');
        // Append a version so history stays monotonic, including after a rollback.
        const faq = row.kind === 'faq' ? JSON.parse(version.text) as { question: string; answer: string; category: string } : null;
        const document = await this.documents.update(documentId,
          { currentRevision: { increment: 1 }, ...(faq ? { title: faq.question } : {}) }, tx);
        const copy = await this.documents.createVersion({
          documentId, revision: document.currentRevision, actorId: member.userId, bytes: version.bytes, text: version.text,
        }, tx);
        if (faq) await this.documents.updateFaq(documentId, faq, copy.id, tx);
      }
      await this.audit(tx, member, documentId, `document.${action}`);
      return { accepted: true };
    });
  }

  async settings(member: ResolvedMembership) {
    return await this.settingsStore.find(member.organizationId) ?? defaults;
  }

  async updateSettings(member: ResolvedMembership, input: Input) {
    this.actor(member);
    const previous = await this.settings(member);
    const embeddingModel = choice(input.embeddingModel, ['', ...this.embeddings.providers().map((p) => p.id)], previous.embeddingModel);
    const chunkSize = integer(input.chunkSize, 250, 10_000, previous.chunkSize);
    const chunkOverlap = integer(input.chunkOverlap, 0, chunkSize - 25, previous.chunkOverlap);
    if (chunkOverlap >= chunkSize - 24) throw new BadRequestException('Chunk overlap must leave at least 25 characters of progress.');
    const data: KnowledgeSettingsValues = {
      embeddingModel, chunkSize, chunkOverlap, detectLanguage: boolean(input.detectLanguage, previous.detectLanguage),
      enableOcr: boolean(input.enableOcr, previous.enableOcr),
      indexingDelay: integer(input.indexingDelay, 0, 10_080, previous.indexingDelay),
      retentionDays: integer(input.retentionDays, 1, 3650, previous.retentionDays),
      versionRetentionDays: integer(input.versionRetentionDays, 0, 3650, previous.versionRetentionDays),
    };
    return this.uow.run(async (tx) => {
      const result = await this.settingsStore.upsert(member.organizationId, data, tx);
      await this.audit(tx, member, member.organizationId, 'settings.updated');
      return result;
    });
  }

  models() {
    return this.embeddings.providers().map(({ id, model }) => ({ id, model, dimensions: EMBEDDING_DIMENSIONS }));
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
    if (mode !== 'keyword' && model) await this.subscriptions?.provider(member.organizationId);
    const [vector] = mode !== 'keyword' && model ? await this.embeddings.embed(model, [query]) : [];
    const baseId = optionalId(input.baseId);
    const collectionId = optionalId(input.collectionId);
    const language = input.language ? string(input.language, 40) : null;
    const tag = input.tag ? string(input.tag, 64) : null;
    const hits = await this.searchIndex.search({ scope, query, mode, topK, vector, model, baseId, collectionId, language, tag });
    const latencyMs = Math.round(performance.now() - started);
    if (retrieve) {
      await this.searchIndex.logRetrieval({ organizationId: scope.organizationId, consumer, resultCount: hits.length, latencyMs });
    } else {
      await this.searchIndex.logSearch({
        organizationId: scope.organizationId, query, resultCount: hits.length,
        documentIds: [...new Set(hits.map((hit) => hit.documentId))],
        collectionIds: [...new Set(hits.flatMap((hit) => hit.collectionId ? [hit.collectionId] : []))],
      });
    }
    return { hits, latencyMs, effectiveMode: mode === 'hybrid' && !vector ? 'keyword' : mode };
  }

  async dashboard(member: ResolvedMembership) {
    const scope = await this.scope(member);
    const [bases, [versions, latest, languages, storage, queue, indexedDocuments]] = await Promise.all([
      this.bases.countVisible(scope),
      this.documents.dashboardStats(scope),
    ]);
    return { bases, versions, latest, languages, storageBytes: storage._sum.bytes ?? 0, queue, indexedDocuments };
  }

  async analytics(member: ResolvedMembership) {
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [searches, failedSearches, retrievals, failedRetrievals, topics, usage, documents, collections] =
      await this.searchIndex.analytics(member.organizationId, since);
    const scope = await this.scope(member);
    // The log aggregates are organization-wide; only report documents and collections the caller can see.
    const [visibleDocuments, visibleCollections] = await Promise.all([
      this.documents.findVisibleIds(scope, documents.map((item) => item.id)),
      this.collections.findVisibleIds(scope, collections.map((item) => item.id)),
    ]);
    return { searches, failedSearches, retrievals: retrievals._count, failedRetrievals, latencyMs: retrievals._avg.latencyMs,
      topics, usage, documents: documents.filter((item) => visibleDocuments.some(({ id }) => id === item.id)),
      collections: collections.filter((item) => visibleCollections.some(({ id }) => id === item.id)) };
  }

  async auditHistory(member: ResolvedMembership, documentId: string) {
    await this.document(await this.scope(member), documentId);
    return this.auditLog.findForResource(member.organizationId, documentId);
  }
}
