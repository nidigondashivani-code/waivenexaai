import type { CreditService } from '#app/services/billing/credit.service.js';
import type { PlanAccessService } from '#app/services/billing/plan-access.service.js';
import { BadRequestException, ForbiddenException, NotFoundException } from '#app/utils/http-exceptions.js';
import { Logger } from '#app/logs/logger.js';
import { AuditService, type AuditActionName } from '#app/services/audit/audit.service.js';
import { assertEverySector, sectorFor } from '#app/utils/sector-scope.js';
import { keywordsOf } from '#app/utils/knowledge/keywords.js';
import { canWriteBase } from '#app/repositories/knowledge/knowledge-access.filters.js';
import type { KnowledgeBase, Prisma } from '#app/prisma/generated/prisma/client.js';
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
 * and analytics. Every read is limited to what the caller's scope (organization, departments, teams,
 * ownership) may see. Writes need more than visibility: the base must be the caller's own or belong
 * to their department (owners may change everything). Every write is recorded in the knowledge history
 * in the same transaction, and in the organization's audit log.
 */
export class KnowledgeService {
  private readonly logger = new Logger('Knowledge');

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
    private readonly organizationAudit: AuditService,
    /** Charges one credit per search (absent in unit tests that do not meter credits) */
    private readonly credits?: Pick<CreditService, 'assertAvailable' | 'charge'>,
    private readonly planAccess?: PlanAccessService,
  ) {}

  private async scope(member: ResolvedMembership): Promise<Scope> {
    const { organizationId, userId, sector } = member;
    // Organization API keys read what is shared with everyone.
    if (!userId) return { organizationId, all: false, userId: null, departmentIds: [], teams: [] };
    return { organizationId, all: sector.all, userId, departmentIds: sector.departmentIds, teams: await this.directory.teamIds(organizationId, userId) };
  }

  /** The organization's audit log entry for a change (the knowledge history is written by `audit`). */
  private log(member: ResolvedMembership, action: AuditActionName, entityType: string, entityId: string, values: { before?: object | null; after?: object }) {
    return this.organizationAudit.record(action, { module: 'knowledge', entityType, entityId, organizationId: member.organizationId, ...values });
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
    const items = rows.slice(0, PAGE_SIZE);
    return { items: resource === 'bases' ? (items as KnowledgeBase[]).map((b) => ({ ...b, canEdit: canWriteBase(scope, b) })) : items, next: rows.length > PAGE_SIZE ? rows[PAGE_SIZE - 1]!.id : null };
  }

  private async base(scope: Scope, baseId: string, archived = false) {
    const row = await this.bases.findVisible(scope, baseId, archived);
    if (!row) throw new NotFoundException('Knowledge base not found.');
    return row;
  }

  /** A base the caller may change: seeing it is not enough. */
  private async writableBase(scope: Scope, baseId: string, archived = false) {
    const row = await this.base(scope, baseId, archived);
    if (!canWriteBase(scope, row)) {
      throw new ForbiddenException({ message: 'This knowledge base belongs to someone else. Only its owner, its department or an organization owner can change it.', code: 'SECTOR_FORBIDDEN' });
    }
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
    const base = await this.writableBase(scope, previous?.baseId ?? id(input.baseId));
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
    const previous = baseId ? await this.writableBase(scope, baseId, true) : null;
    const actorId = this.actor(member);
    // People who work in a department create knowledge for it; owners share with everyone unless they say otherwise.
    const initial = scope.all ? 'ORGANIZATION' : 'DEPARTMENT';
    const visibility = choice(input.visibility, VISIBILITIES.filter((v) => v !== 'TEAM'), previous?.visibility as Exclude<typeof VISIBILITIES[number], 'TEAM'> ?? initial);
    const ownerId = input.ownerId === undefined ? previous?.ownerId ?? actorId : id(input.ownerId);
    if (!scope.all && ownerId !== (previous?.ownerId ?? actorId)) {
      throw new ForbiddenException({ message: 'Only an organization owner can hand a knowledge base to someone else.', code: 'OWNER_ONLY' });
    }
    const requested = input.departmentId === undefined ? previous?.departmentId ?? null : optionalId(input.departmentId);
    const departmentId = previous && requested === previous.departmentId ? requested : sectorFor(requested, member.sector);
    if ((visibility === 'DEPARTMENT' && !departmentId) ||
        (departmentId && !await this.directory.departmentExists(scope.organizationId, departmentId))) {
      throw new BadRequestException('Select a department in this organization.');
    }
    if (!await this.directory.isActiveMember(scope.organizationId, ownerId)) {
      throw new BadRequestException('Select an active organization member as owner.');
    }
    const data = {
      name: string(input.name, 160, previous?.name), description: input.description === '' ? '' : string(input.description, 4000, previous?.description ?? ''),
      visibility, ownerId, departmentId, language: string(input.language, 40, previous?.language ?? 'und'),
      tags: tags(input.tags, previous?.tags), archivedAt: boolean(input.archived, !!previous?.archivedAt) ? previous?.archivedAt ?? new Date() : null,
    };
    const saved = await this.uow.run(async (tx) => {
      const row = previous
        ? await this.bases.update(previous.id, data, tx)
        : await this.bases.create({ ...data, organizationId: scope.organizationId }, tx);
      await this.audit(tx, member, row.id, previous ? 'base.updated' : 'base.created');
      return row;
    });
    await this.log(member, previous ? 'UPDATE' : 'CREATE', 'KnowledgeBase', saved.id, { before: previous, after: saved });
    return { ...saved, canEdit: canWriteBase(scope, saved) };
  }

  async saveCollection(member: ResolvedMembership, input: Input, collectionId?: string) {
    const scope = await this.scope(member);
    const previous = collectionId ? await this.collection(scope, collectionId) : null;
    const baseId = previous?.baseId ?? id(input.baseId);
    await this.writableBase(scope, baseId);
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
    const saved = await this.uow.run(async (tx) => {
      const row = previous
        ? await this.collections.update(previous.id, data, tx)
        : await this.collections.create({ ...data, baseId, ownerId: actorId, organizationId: scope.organizationId }, tx);
      await this.audit(tx, member, row.id, previous ? 'collection.updated' : 'collection.created');
      return row;
    });
    await this.log(member, previous ? 'UPDATE' : 'CREATE', 'KnowledgeCollection', saved.id, { before: previous, after: saved });
    return saved;
  }

  async remove(member: ResolvedMembership, resource: Resource, resourceId: string) {
    const scope = await this.scope(member);
    this.actor(member);
    let before: { id: string; name?: string; title?: string; baseId?: string };
    if (resource === 'bases') before = await this.writableBase(scope, resourceId, true);
    else {
      const row = resource === 'collections' ? await this.collection(scope, resourceId) : await this.document(scope, resourceId);
      await this.writableBase(scope, row.baseId, true);
      before = row;
    }
    await this.uow.run(async (tx) => {
      if (resource === 'bases') await this.bases.delete(resourceId, tx);
      else if (resource === 'collections') await this.collections.delete(resourceId, tx);
      else await this.documents.delete(resourceId, tx);
      await this.audit(tx, member, resourceId, `${resource}.deleted`);
    });
    const entityType = { bases: 'KnowledgeBase', collections: 'KnowledgeCollection', documents: 'KnowledgeDocument' }[resource];
    await this.log(member, 'DELETE', entityType, resourceId, { before: { id: resourceId, name: before.name ?? before.title, baseId: before.baseId } });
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
    if (!documentId) await this.planAccess?.assertCanAdd(scope.organizationId, 'documents');
    const actorId = this.actor(member);
    const previous = documentId ? await this.document(scope, documentId) : null;
    const base = await this.writableBase(scope, previous?.baseId ?? id(input.baseId));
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
    const saved = await this.uow.run(async (tx) => {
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
    const summary = (d: { title: string; kind: string; baseId: string; collectionId: string | null; tags: string[]; currentRevision: number }) =>
      ({ title: d.title, kind: d.kind, baseId: d.baseId, collectionId: d.collectionId, tags: d.tags, revision: d.currentRevision });
    await this.log(member, previous ? 'UPDATE' : 'CREATE', 'KnowledgeDocument', saved.id, { before: previous && summary(previous), after: summary(saved) });
    return saved;
  }

  async revisionAction(member: ResolvedMembership, documentId: string, revision: number, action: 'rollback' | 'retry') {
    this.actor(member);
    const scope = await this.scope(member);
    const row = await this.document(scope, documentId);
    await this.writableBase(scope, row.baseId);
    const result = await this.uow.run(async (tx) => {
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
    await this.log(member, 'UPDATE', 'KnowledgeDocument', documentId, { after: { [action]: revision } });
    return result;
  }

  async settings(member: ResolvedMembership) {
    return await this.settingsStore.find(member.organizationId) ?? defaults;
  }

  async updateSettings(member: ResolvedMembership, input: Input) {
    this.actor(member);
    assertEverySector('change how the whole organization\'s knowledge is processed', member.sector);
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
    const saved = await this.uow.run(async (tx) => {
      const result = await this.settingsStore.upsert(member.organizationId, data, tx);
      await this.audit(tx, member, member.organizationId, 'settings.updated');
      return result;
    });
    await this.log(member, 'UPDATE', 'KnowledgeSettings', member.organizationId, { before: previous, after: data });
    return saved;
  }

  models() {
    return this.embeddings.providers().map(({ id, model }) => ({ id, model, dimensions: EMBEDDING_DIMENSIONS }));
  }

  async search(member: ResolvedMembership, input: Input, retrieve = false) {
    const started = performance.now();
    const scope = await this.scope(member);
    await this.credits?.assertAvailable(scope.organizationId, 'knowledge_search');
    const query = string(input.query, 1000);
    const consumer = string(input.consumer, 80, 'dashboard');
    const topK = integer(input.topK, 1, 50, 8);
    const mode = choice(input.mode, ['keyword', 'semantic', 'hybrid'], 'hybrid');
    const settings = await this.settings(member);
    const model = settings.embeddingModel;
    if (mode === 'semantic' && !model) throw new BadRequestException('Select an embedding model to run semantic search.');
    const [vector] = mode !== 'keyword' && model ? await this.embeddings.embed(model, [query]) : [];
    const baseId = optionalId(input.baseId);
    const collectionId = optionalId(input.collectionId);
    const language = input.language ? string(input.language, 40) : null;
    const tag = input.tag ? string(input.tag, 64) : null;
    const hits = await this.searchIndex.search({ scope, query, mode, topK, vector, model, baseId, collectionId, language, tag });
    const latencyMs = Math.round(performance.now() - started);
    await this.credits?.charge({ organizationId: scope.organizationId, userId: member.userId, feature: 'knowledge_search', metadata: { consumer, mode, results: hits.length } });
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

  /**
   * What a voice agent knows about a question: the best passages of the bases attached to it.
   * Attaching a base is the access decision (checked when it is made), so the agent answers everyone
   * from it; restricted collections inside stay limited to the agent's department. Spoken questions
   * rarely contain every word of the answer, so any keyword may match, ranked by how many do.
   */
  async retrieveForAgent(organizationId: string, input: { baseIds: string[]; departmentId: string | null; query: string; excludeKinds?: string[]; topK?: number }) {
    const terms = keywordsOf(input.query);
    if (!input.baseIds.length || !terms.length) return [];
    const started = performance.now();
    const model = (await this.settingsStore.find(organizationId) ?? defaults).embeddingModel;
    let vector: string | undefined;
    if (model) {
      try {
        [vector] = await this.embeddings.embed(model, [input.query.slice(0, 1000)]);
      } catch (e) {
        this.logger.warn(`Embedding failed, agent answers from keyword matches: ${(e as Error).message}`);
      }
    }
    const hits = await this.searchIndex.search({
      scope: { organizationId, all: false, userId: null, departmentIds: input.departmentId ? [input.departmentId] : [], teams: [] },
      query: terms.join(' or '), mode: 'hybrid', topK: input.topK ?? 5, vector, model,
      baseId: null, collectionId: null, language: null, tag: null, attachedBaseIds: input.baseIds, excludeKinds: input.excludeKinds,
    });
    await this.searchIndex.logRetrieval({ organizationId, consumer: 'voice-agent', resultCount: hits.length, latencyMs: Math.round(performance.now() - started) });
    return hits;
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
