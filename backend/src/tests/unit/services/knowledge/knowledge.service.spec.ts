import { BadRequestException, ForbiddenException, NotFoundException } from '#app/utils/http-exceptions.js';
import type { ResolvedMembership } from '#app/types/express-augment.js';
import type { Transaction, UnitOfWork } from '#app/prisma/unit-of-work.js';
import { defaults } from '#app/constants/knowledge/knowledge-settings.defaults.js';
import type { SearchParams } from '#app/interfaces/knowledge/knowledge.interfaces.js';
import type { EmbeddingClient } from '#app/services/knowledge/providers/embedding.client.js';
import type { KnowledgeAuditRepository } from '#app/repositories/knowledge/knowledge-audit.repository.js';
import type { KnowledgeBasesRepository } from '#app/repositories/knowledge/knowledge-bases.repository.js';
import type { KnowledgeCollectionsRepository } from '#app/repositories/knowledge/knowledge-collections.repository.js';
import type { KnowledgeDirectoryRepository } from '#app/repositories/knowledge/knowledge-directory.repository.js';
import type { KnowledgeDocumentsRepository } from '#app/repositories/knowledge/knowledge-documents.repository.js';
import type { KnowledgeSearchRepository } from '#app/repositories/knowledge/knowledge-search.repository.js';
import type { KnowledgeSettingsRepository } from '#app/repositories/knowledge/knowledge-settings.repository.js';
import type { AuditService } from '#app/services/audit/audit.service.js';
import { KnowledgeService } from '#app/services/knowledge/knowledge.service.js';

const ORG = 'o1';
const DOC = '22222222-2222-4222-8222-222222222222';
const sales = { all: false, userId: 'u1', departmentIds: ['d1'] };
const user = { userId: 'u1', organizationId: ORG, sector: sales } as unknown as ResolvedMembership;
const owner = { ...user, sector: { all: true, userId: 'u1', departmentIds: [] } } as ResolvedMembership;
const apiKey = { userId: null, organizationId: ORG, sector: { all: true, userId: null, departmentIds: [] } } as unknown as ResolvedMembership;
const TX = { tx: true } as unknown as Transaction;

/** Builds the service over in-memory repository stubs; `calls` records what reached the data layer. */
function setup(overrides: {
  base?: object;
  documents?: Partial<Record<keyof KnowledgeDocumentsRepository, unknown>>;
  settings?: unknown;
  hits?: unknown[];
  vectors?: string[];
} = {}) {
  const calls: { name: string; args: unknown[] }[] = [];
  const record = (name: string, result: unknown = undefined) => async (...args: unknown[]) => { calls.push({ name, args }); return result; };
  const transactions: unknown[] = [];
  const trail: string[] = [];
  const uow = { run: async (work: (tx: Transaction) => Promise<unknown>, options?: unknown) => { transactions.push(options); return work(TX); } } as unknown as UnitOfWork;
  const directory = {
    teamIds: async () => ['t1'],
    departmentExists: async () => true, teamExists: async () => true, isActiveMember: async () => true,
  } as unknown as KnowledgeDirectoryRepository;
  const bases = {
    findPage: async (_s: unknown, _c: unknown, take: number) => Array.from({ length: take }, (_, i) => ({ id: `b${i}` })),
    findVisible: async () => ({ id: 'b1', language: 'en', ownerId: 'u2', departmentId: 'd1', ...overrides.base }), delete: record('bases.delete'),
  } as unknown as KnowledgeBasesRepository;
  const collections = { findVisible: async () => null, delete: record('collections.delete'), findVisibleIds: async () => [] } as unknown as KnowledgeCollectionsRepository;
  const documents = {
    findVisible: async () => ({ id: DOC, kind: 'document', baseId: 'b1', collectionId: null, currentRevision: 1 }),
    delete: record('documents.delete'),
    findVersion: async () => ({ id: 'v1', status: 'FAILED', text: 'x', bytes: 1 }),
    requeueVersion: record('documents.requeueVersion', true),
    findVisibleIds: async () => [],
    ...overrides.documents,
  } as unknown as KnowledgeDocumentsRepository;
  const audit = { record: record('audit.record') } as unknown as KnowledgeAuditRepository;
  const settings = { find: async () => overrides.settings ?? null, upsert: record('settings.upsert', { saved: true }) } as unknown as KnowledgeSettingsRepository;
  const search = {
    search: async (params: SearchParams) => { calls.push({ name: 'search', args: [params] }); return overrides.hits ?? []; },
    logSearch: record('logSearch'), logRetrieval: record('logRetrieval'),
  } as unknown as KnowledgeSearchRepository;
  const embeddings = {
    providers: () => [{ id: 'mini', model: 'all-minilm', endpoint: 'https://embed.test' }],
    embed: async (...args: unknown[]) => { calls.push({ name: 'embed', args }); return overrides.vectors ?? ['[1]']; },
  } as unknown as EmbeddingClient;
  const organizationAudit = { record: async (action: string, entry: { entityType: string }) => { trail.push(`${action} ${entry.entityType}`); } } as unknown as AuditService;
  const service = new KnowledgeService(uow, directory, bases, collections, documents, audit, settings, search, embeddings, organizationAudit);
  return { service, calls, transactions, trail };
}

describe('KnowledgeService', () => {
  it('pages lists 50 at a time with the last returned id as the cursor', async () => {
    const { service } = setup();
    const page = await service.list(user, 'bases');
    expect(page.items).toHaveLength(50);
    expect(page.next).toBe('b49');
    await expect(service.list(user, 'bases', 'not-a-uuid')).rejects.toThrow('Invalid resource ID.');
  });

  it('falls back to default settings when the organization has none', async () => {
    expect(await setup().service.settings(user)).toBe(defaults);
    expect(await setup({ settings: { ...defaults, chunkSize: 900 } }).service.settings(user)).toMatchObject({ chunkSize: 900 });
  });

  it('refuses changes from API keys', async () => {
    await expect(setup().service.remove(apiKey, 'documents', DOC)).rejects.toThrow(ForbiddenException);
    await expect(setup().service.assertDestination(apiKey, {})).rejects.toThrow(
      'Use a user session or personal access token for knowledge changes.');
  });

  it('deletes a visible resource and audits it in the same transaction', async () => {
    const { service, calls, trail } = setup();
    expect(await service.remove(user, 'documents', DOC)).toEqual({ deleted: true });
    expect(trail).toEqual(['DELETE KnowledgeDocument']);
    expect(calls).toEqual([
      { name: 'documents.delete', args: [DOC, TX] },
      { name: 'audit.record', args: [{ organizationId: ORG, actorId: 'u1', resourceId: DOC, action: 'documents.deleted' }, TX] },
    ]);
  });

  it('changes only bases of the caller\'s own department or their own, owners change all', async () => {
    const shared = { ownerId: 'u2', departmentId: null };
    const refused = setup({ base: shared });
    await expect(refused.service.remove(user, 'documents', DOC)).rejects.toThrow(ForbiddenException);
    await expect(refused.service.assertDestination(user, {}, DOC)).rejects.toThrow('belongs to someone else');
    await expect(setup({ base: { ownerId: 'u2', departmentId: 'd2' } }).service.revisionAction(user, DOC, 1, 'retry')).rejects.toThrow(ForbiddenException);
    expect(refused.calls).toHaveLength(0);
    expect(await setup({ base: { ownerId: 'u1', departmentId: null } }).service.remove(user, 'documents', DOC)).toEqual({ deleted: true });
    expect(await setup({ base: shared }).service.remove(owner, 'documents', DOC)).toEqual({ deleted: true });
  });

  it('lets a voice agent search exactly its attached bases, matching any keyword', async () => {
    const { service, calls } = setup({ hits: [{ documentId: 'd1', collectionId: null }] });
    expect(await service.retrieveForAgent(ORG, { baseIds: ['b1'], departmentId: 'd1', query: 'How much does the Pro plan cost?' })).toHaveLength(1);
    expect(calls[0]!.args[0]).toMatchObject({ query: 'pro or plan or plans or cost or costs', attachedBaseIds: ['b1'], scope: { all: false, userId: null, departmentIds: ['d1'] } });
    expect(await service.retrieveForAgent(ORG, { baseIds: [], departmentId: 'd1', query: 'price' })).toEqual([]);
  });

  it('reports a document the caller cannot see as not found', async () => {
    const { service, calls } = setup({ documents: { findVisible: async () => null } });
    await expect(service.remove(user, 'documents', DOC)).rejects.toThrow(new NotFoundException('Document not found.'));
    expect(calls).toHaveLength(0);
  });

  it('only re-queues failed or indexed revisions', async () => {
    const ok = setup();
    expect(await ok.service.revisionAction(user, DOC, 1, 'retry')).toEqual({ accepted: true });
    expect(ok.calls.map((c) => c.name)).toEqual(['documents.requeueVersion', 'audit.record']);

    const refused = setup({ documents: { requeueVersion: async () => false } });
    await expect(refused.service.revisionAction(user, DOC, 1, 'retry')).rejects.toThrow(
      new BadRequestException('Only failed or indexed revisions can be queued again.'));
  });

  it('rolls back only to indexed revisions', async () => {
    const { service } = setup();
    await expect(service.revisionAction(user, DOC, 1, 'rollback')).rejects.toThrow('Choose an indexed revision.');
  });

  it('validates settings against chunk size and the configured embedding models', async () => {
    const { service, calls } = setup();
    await expect(service.updateSettings(user, { chunkSize: 500 })).rejects.toThrow('Only an organization owner');
    await expect(service.updateSettings(owner, { chunkSize: 300, chunkOverlap: 276 })).rejects.toThrow('Expected an integer between 0 and 275.');
    await expect(service.updateSettings(owner, { embeddingModel: 'unknown' })).rejects.toThrow('Invalid option.');
    expect(await service.updateSettings(owner, { embeddingModel: 'mini', chunkSize: 500 })).toEqual({ saved: true });
    expect(calls[0]).toEqual({ name: 'settings.upsert', args: [ORG, { ...defaults, embeddingModel: 'mini', chunkSize: 500 }, TX] });
    expect(calls[1]!.args[0]).toMatchObject({ action: 'settings.updated', resourceId: ORG });
  });

  it('lists embedding models with their fixed dimensions', () => {
    expect(setup().service.models()).toEqual([{ id: 'mini', model: 'all-minilm', dimensions: 384 }]);
  });

  describe('search', () => {
    const hit = (documentId: string, collectionId: string | null) => ({ documentId, collectionId });

    it('requires an embedding model for semantic search', async () => {
      await expect(setup().service.search(user, { query: 'q', mode: 'semantic' })).rejects.toThrow(
        'Select an embedding model to run semantic search.');
    });

    it('runs keyword search without embedding when no model is set, and logs distinct hits', async () => {
      const { service, calls } = setup({ hits: [hit('d1', 'c1'), hit('d1', null), hit('d2', 'c1')] });
      const result = await service.search(user, { query: ' refunds ', tag: 'billing' });
      expect(result.effectiveMode).toBe('keyword');
      expect(calls.some((c) => c.name === 'embed')).toBe(false);
      expect(calls[0]!.args[0]).toMatchObject({
        query: 'refunds', mode: 'hybrid', topK: 8, vector: undefined, tag: 'billing',
        scope: { organizationId: ORG, userId: 'u1', departmentIds: ['d1'], teams: ['t1'] },
      });
      expect(calls[1]).toEqual({ name: 'logSearch', args: [{ organizationId: ORG, query: 'refunds', resultCount: 3, documentIds: ['d1', 'd2'], collectionIds: ['c1'] }] });
    });

    it('embeds the query for hybrid search when a model is set and logs retrievals separately', async () => {
      const { service, calls } = setup({ settings: { ...defaults, embeddingModel: 'mini' }, vectors: ['[0.5]'] });
      const result = await service.search(user, { query: 'q', consumer: 'agent' }, true);
      expect(result.effectiveMode).toBe('hybrid');
      expect(calls[0]).toEqual({ name: 'embed', args: ['mini', ['q']] });
      expect(calls[1]!.args[0]).toMatchObject({ vector: '[0.5]', model: 'mini' });
      expect(calls[2]).toMatchObject({ name: 'logRetrieval', args: [{ organizationId: ORG, consumer: 'agent', resultCount: 0 }] });
    });
  });
});
